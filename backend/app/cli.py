from __future__ import annotations

import argparse
import sys

from sqlalchemy import select

from app import create_app
from app.core.security import ensure_system_roles, hash_password, load_access_context
from app.core.time import utcnow
from app.extensions import db
from app.modules.auth.models import (
    ClassRoom,
    Enrollment,
    Organization,
    OrganizationMembership,
    User,
    UserRole,
)
from app.modules.content.models import (
    Activity,
    Competency,
    DegreeProgram,
    LearningPath,
    LearningPathItem,
    Lesson,
    Module,
    Subject,
    Unit,
)
from app.modules.content.service import publish_lesson_snapshot
from app.modules.gamification.service import ensure_gamification_catalog


def _upsert_user(email: str, password: str, full_name: str, roles: list[str]) -> User:
    roles_map = ensure_system_roles()
    user = db.session.scalar(select(User).where(User.email == email.lower()))
    if user is None:
        user = User(
            email=email.lower(),
            password_hash=hash_password(password),
            full_name=full_name,
            timezone="America/Sao_Paulo",
            daily_goal_xp=50,
        )
        db.session.add(user)
        db.session.flush()
    existing_roles = {
        ur.role_id for ur in db.session.scalars(select(UserRole).where(UserRole.user_id == user.id))
    }
    for slug in roles:
        rid = roles_map[slug].id
        if rid not in existing_roles:
            db.session.add(UserRole(user_id=user.id, role_id=rid))
    db.session.flush()
    return user


def cmd_create_admin(email: str, password: str, full_name: str) -> None:
    app = create_app()
    with app.app_context():
        user = _upsert_user(email, password, full_name, ["platform_admin", "teacher", "student"])
        ensure_gamification_catalog()
        db.session.commit()
        print(f"Administrador criado/atualizado: {user.email} ({user.id})")


def cmd_seed_demo() -> None:
    """Opt-in demonstrativo seed clearly labeled as [Exemplo]. Never auto-run in migrations."""
    app = create_app()
    with app.app_context():
        ensure_system_roles()
        ensure_gamification_catalog()

        admin = _upsert_user(
            "admin@duogooses.edu.br",
            "AdminDemo123!",
            "Admin Demonstração",
            ["platform_admin", "org_admin", "teacher", "student"],
        )
        teacher = _upsert_user(
            "prof@duogooses.edu.br",
            "ProfDemo123!",
            "Profa. Helena (Exemplo)",
            ["teacher", "student"],
        )
        student = _upsert_user(
            "aluno@duogooses.edu.br",
            "AlunoDemo123!",
            "Lucas Estudante (Exemplo)",
            ["student"],
        )

        # Demo Institution (B2B example)
        org = db.session.scalar(
            select(Organization).where(Organization.slug == "instituicao-exemplo")
        )
        if org is None:
            org = Organization(
                name="[Exemplo] Universidade Demonstrativa",
                slug="instituicao-exemplo",
                description="Organização demonstrativa para validar gestão B2B, turmas e relatórios.",
                timezone="America/Sao_Paulo",
            )
            db.session.add(org)
            db.session.flush()
            for u, role in [(admin, "org_admin"), (teacher, "teacher"), (student, "student")]:
                db.session.add(
                    OrganizationMembership(organization_id=org.id, user_id=u.id, role=role)
                )
            cls = ClassRoom(
                organization_id=org.id,
                name="[Exemplo] Turma A — Calouros",
                code="DEMO-2026-1",
                term="2026.1",
                teacher_id=teacher.id,
            )
            db.session.add(cls)
            db.session.flush()
            db.session.add(Enrollment(class_id=cls.id, user_id=student.id, organization_id=org.id))

        # Check if demo subjects already exist
        if db.session.scalar(select(Subject).where(Subject.slug == "exemplo-estatistica-aplicada")):
            db.session.commit()
            print("Dados demonstrativos [Exemplo] já estão presentes.")
            return

        dp = DegreeProgram(
            organization_id=None,
            title="[Exemplo] Formação Interdisciplinar de Graduação",
            code="DEMO-GRAD",
            description="Curso genérico demonstrativo. Cadastre seus cursos reais no Content Builder.",
            status="published",
            created_by_id=admin.id,
        )
        db.session.add(dp)
        db.session.flush()

        # Subject 1: Statistics with KaTeX formulas & all 6 activity types
        subj1 = Subject(
            organization_id=None,
            degree_program_id=dp.id,
            title="[Exemplo] Estatística e Análise de Dados",
            slug="exemplo-estatistica-aplicada",
            code="EX-EST101",
            description=(
                "Disciplina demonstrativa cobrindo medidas descritivas, probabilidade e "
                "interpretação de gráficos com fórmulas matemáticas."
            ),
            icon="bar-chart-3",
            accent_color="#58CC02",
            license_type="cc-by-4.0",
            is_reusable=True,
            status="published",
            created_by_id=teacher.id,
            published_at=utcnow(),
        )
        db.session.add(subj1)
        db.session.flush()

        c1 = Competency(
            subject_id=subj1.id,
            code="EST-MED",
            name="Interpretar medidas de tendência central",
            description="Diferenciar média, mediana e moda diante de outliers.",
            bloom_level="understand",
        )
        c2 = Competency(
            subject_id=subj1.id,
            code="EST-DISP",
            name="Analisar variância e desvio-padrão",
            description="Avaliar dispersão de conjuntos de dados acadêmicos.",
            bloom_level="apply",
        )
        db.session.add_all([c1, c2])
        db.session.flush()

        u1 = Unit(
            subject_id=subj1.id,
            title="Unidade 1 — Estatística Descritiva",
            description="Conceitos fundamentais para resumir conjuntos de dados.",
            position=0,
            status="published",
            created_by_id=teacher.id,
        )
        db.session.add(u1)
        db.session.flush()

        lp1 = LearningPath(
            unit_id=u1.id,
            subject_id=subj1.id,
            title="Trilha 1 — Tendência Central e Dispersão",
            description="Sessões curtas com prática ativa e revisão inteligente.",
            objective="Dominar medidas de posição e dispersão em amostras reais.",
            target_audience="Estudantes iniciantes de graduação",
            difficulty="easy",
            position=0,
            status="published",
            created_by_id=teacher.id,
        )
        db.session.add(lp1)
        db.session.flush()

        m1 = Module(
            subject_id=subj1.id,
            unit_id=u1.id,
            learning_path_id=lp1.id,
            title="Módulo 1 — Média, Mediana e Moda",
            description="Quando cada medida representa melhor uma amostra.",
            position=0,
            status="published",
            created_by_id=teacher.id,
        )
        db.session.add(m1)
        db.session.flush()
        db.session.add(
            LearningPathItem(
                learning_path_id=lp1.id,
                item_type="module",
                module_id=m1.id,
                position=0,
            )
        )

        lesson1 = Lesson(
            module_id=m1.id,
            title="Lição 1 — Escolhendo a Medida Certa",
            summary="Compare média aritmética e mediana em dados com valores extremos.",
            objective="Selecionar a medida de posição adequada para distribuições assimétricas.",
            content_html=(
                "<p>A <strong>média aritmética</strong> é definida por $\\bar{x} = \\frac{1}{n}\\sum_{i=1}^{n} x_i$.</p>"
                "<p>Quando há <em>outliers</em> (valores muito distantes do restante), a <strong>mediana</strong> "
                "costuma representar melhor o centro da distribuição por ser robusta a extremos.</p>"
            ),
            estimated_minutes=5,
            position=0,
            status="approved",
            created_by_id=teacher.id,
        )
        db.session.add(lesson1)
        db.session.flush()

        demo_acts_1 = [
            Activity(
                lesson_id=lesson1.id,
                competency_id=c1.id,
                activity_type="multiple_choice",
                difficulty="easy",
                bloom_level="understand",
                prompt="Em uma amostra de salários com um valor 20x maior que os demais, qual medida representa melhor o valor típico?",
                instruction="Selecione a alternativa mais adequada.",
                content_payload={
                    "options": [
                        {"id": "a", "text": "Mediana, pois não é distorcida por valores extremos"},
                        {
                            "id": "b",
                            "text": "Média aritmética, pois ignora outliers automaticamente",
                        },
                        {"id": "c", "text": "Amplitude total, pois depende apenas dos extremos"},
                        {"id": "d", "text": "Soma acumulada da amostra"},
                    ],
                    "multi_select": False,
                },
                answer_key={"correct_option_ids": ["a"]},
                explanation="A mediana depende apenas da posição central ordenada, mantendo-se estável mesmo diante de outliers extremos.",
                position=0,
                created_by_id=teacher.id,
            ),
            Activity(
                lesson_id=lesson1.id,
                competency_id=c1.id,
                activity_type="true_false",
                difficulty="easy",
                bloom_level="remember",
                prompt="Analise a proposição abaixo:",
                instruction="Indique se a afirmação é Verdadeira ou Falsa.",
                content_payload={
                    "statement": "Em uma distribuição perfeitamente simétrica unimodal, média, mediana e moda coincidem."
                },
                answer_key={"correct": True},
                explanation="Na distribuição simétrica unimodal (como a Normal), o pico, o ponto central e o centro de massa coincidem.",
                position=1,
                created_by_id=teacher.id,
            ),
            Activity(
                lesson_id=lesson1.id,
                competency_id=c1.id,
                activity_type="matching",
                difficulty="medium",
                bloom_level="understand",
                prompt="Associe cada medida estatística à sua definição:",
                instruction="Toque ou selecione um item à esquerda e conecte ao correspondente à direita.",
                content_payload={
                    "left_items": [
                        {"id": "l1", "text": "Média"},
                        {"id": "l2", "text": "Mediana"},
                        {"id": "l3", "text": "Moda"},
                    ],
                    "right_items": [
                        {"id": "r1", "text": "Soma dos valores dividida por n"},
                        {"id": "r2", "text": "Valor central após ordenação"},
                        {"id": "r3", "text": "Valor mais frequente"},
                    ],
                },
                answer_key={"pairs": {"l1": "r1", "l2": "r2", "l3": "r3"}},
                explanation="Cada medida captura uma perspectiva diferente: centro de massa (média), posição central (mediana) e frequência (moda).",
                position=2,
                created_by_id=teacher.id,
            ),
            Activity(
                lesson_id=lesson1.id,
                competency_id=c1.id,
                activity_type="ordering",
                difficulty="medium",
                bloom_level="apply",
                prompt="Ordene as etapas para calcular a mediana de um conjunto de dados:",
                instruction="Arraste ou use os botões para ordenar do primeiro ao último passo.",
                content_payload={
                    "items": [
                        {"id": "s1", "text": "Coletar todos os valores da amostra"},
                        {"id": "s2", "text": "Ordenar os valores em ordem crescente"},
                        {
                            "id": "s3",
                            "text": "Identificar o termo central (ou média dos dois centrais)",
                        },
                    ]
                },
                answer_key={"correct_order": ["s1", "s2", "s3"]},
                explanation="A ordenação prévia é indispensável para localizar a posição mediana corretamente.",
                position=3,
                created_by_id=teacher.id,
            ),
            Activity(
                lesson_id=lesson1.id,
                competency_id=c2.id,
                activity_type="flashcard",
                difficulty="easy",
                bloom_level="remember",
                prompt="Cartão de memória ativa:",
                instruction="Tente lembrar a definição antes de virar o cartão e avalie sua recordação.",
                content_payload={
                    "front": "O que mede o Desvio-Padrão ($\\sigma$)?",
                    "hint": "Pense na raiz quadrada da variância.",
                },
                answer_key={
                    "back": "Mede o grau médio de dispersão dos valores em torno da média, na mesma unidade dos dados originais."
                },
                explanation="Diferente da variância (unidade ao quadrado), o desvio-padrão mantém a mesma unidade da variável medida.",
                position=4,
                created_by_id=teacher.id,
            ),
            Activity(
                lesson_id=lesson1.id,
                competency_id=c2.id,
                activity_type="fill_blank",
                difficulty="hard",
                bloom_level="apply",
                prompt="Complete a relação entre variância e desvio-padrão:",
                instruction="Digite o termo conceitual que completa corretamente a frase.",
                content_payload={
                    "template": "O desvio-padrão é igual à raiz quadrada da {{b1}}.",
                    "blanks": [{"id": "b1", "placeholder": "medida de dispersão"}],
                },
                answer_key={"accepted_answers": {"b1": ["variancia", "variância"]}},
                explanation="Matematicamente, $\\sigma = \\sqrt{\\sigma^2}$, onde $\\sigma^2$ é a variância.",
                position=5,
                created_by_id=teacher.id,
            ),
        ]
        db.session.add_all(demo_acts_1)
        db.session.flush()

        # Lesson 2 in same path to showcase multi-node LearningPath!
        lesson2 = Lesson(
            module_id=m1.id,
            title="Lição 2 — Dispersão e Desvio-Padrão",
            summary="Entenda por que duas turmas com a mesma média podem ter perfis muito diferentes.",
            objective="Comparar dispersão entre dois conjuntos de notas.",
            content_html=(
                "<p>Duas amostras podem ter exatamente a mesma média e comportamentos opostos. "
                "A <strong>variância</strong> $\\sigma^2 = \\frac{1}{n}\\sum(x_i - \\bar{x})^2$ quantifica o espalhamento.</p>"
            ),
            estimated_minutes=4,
            position=1,
            status="approved",
            created_by_id=teacher.id,
        )
        db.session.add(lesson2)
        db.session.flush()
        db.session.add_all(
            [
                Activity(
                    lesson_id=lesson2.id,
                    competency_id=c2.id,
                    activity_type="multiple_choice",
                    difficulty="medium",
                    bloom_level="analyze",
                    prompt="Se todos os alunos de uma turma tiraram exatamente nota 7,0, qual é o desvio-padrão?",
                    instruction="Escolha a resposta correta.",
                    content_payload={
                        "options": [
                            {"id": "a", "text": "0"},
                            {"id": "b", "text": "7"},
                            {"id": "c", "text": "1"},
                        ],
                        "multi_select": False,
                    },
                    answer_key={"correct_option_ids": ["a"]},
                    explanation="Sem variação em torno da média, todas as diferenças $(x_i - \\bar{x})$ são zero.",
                    position=0,
                    created_by_id=teacher.id,
                ),
                Activity(
                    lesson_id=lesson2.id,
                    competency_id=c2.id,
                    activity_type="true_false",
                    difficulty="easy",
                    bloom_level="understand",
                    prompt="Avalie:",
                    content_payload={
                        "statement": "Quanto maior o desvio-padrão, mais homogêneo é o conjunto de dados."
                    },
                    answer_key={"correct": False},
                    explanation="Maior desvio-padrão indica maior dispersão (dados mais heterogêneos).",
                    position=1,
                    created_by_id=teacher.id,
                ),
            ]
        )
        db.session.flush()

        admin_ctx = load_access_context(admin.id)
        publish_lesson_snapshot(lesson1, admin_ctx)
        publish_lesson_snapshot(lesson2, admin_ctx)

        # Subject 2: Scientific Methodology (shows multi-subject generic platform)
        subj2 = Subject(
            organization_id=None,
            degree_program_id=dp.id,
            title="[Exemplo] Metodologia Científica e Pensamento Crítico",
            slug="exemplo-metodologia-cientifica",
            code="EX-MET101",
            description="Disciplina demonstrativa sobre hipóteses, desenho experimental e leitura crítica de artigos.",
            icon="flask-conical",
            accent_color="#1CB0F6",
            license_type="cc-by-4.0",
            is_reusable=True,
            status="published",
            created_by_id=teacher.id,
            published_at=utcnow(),
        )
        db.session.add(subj2)
        db.session.flush()
        c_met = Competency(
            subject_id=subj2.id,
            code="MET-HIP",
            name="Formular hipóteses falseáveis",
            description="Distinguir hipóteses testáveis de afirmações vagas.",
            bloom_level="analyze",
        )
        db.session.add(c_met)
        u2 = Unit(
            subject_id=subj2.id,
            title="Unidade 1 — Método Científico",
            position=0,
            status="published",
        )
        db.session.add(u2)
        db.session.flush()
        lp2 = LearningPath(
            unit_id=u2.id,
            subject_id=subj2.id,
            title="Trilha 1 — Hipóteses e Evidências",
            description="Percurso essencial de pensamento crítico e validação empírica.",
            objective="Distinguir evidência causal de correlação espúria.",
            target_audience="Estudantes de graduação",
            difficulty="medium",
            position=0,
            status="published",
        )
        db.session.add(lp2)
        db.session.flush()
        m2 = Module(
            subject_id=subj2.id,
            unit_id=u2.id,
            learning_path_id=lp2.id,
            title="Módulo 1 — Causalidade vs Correlação",
            position=0,
            status="published",
        )
        db.session.add(m2)
        db.session.flush()
        db.session.add(
            LearningPathItem(
                learning_path_id=lp2.id,
                item_type="module",
                module_id=m2.id,
                position=0,
            )
        )
        l_met = Lesson(
            module_id=m2.id,
            title="Lição 1 — Correlação Não É Causalidade",
            summary="Evite falácias comuns na interpretação de pesquisas empíricas.",
            objective="Reconhecer variáveis de confusão em estudos observacionais.",
            content_html="<p>Observar duas variáveis variando juntas não basta para provar que uma causa a outra.</p>",
            estimated_minutes=4,
            position=0,
            status="approved",
            created_by_id=teacher.id,
        )
        db.session.add(l_met)
        db.session.flush()
        db.session.add_all(
            [
                Activity(
                    lesson_id=l_met.id,
                    competency_id=c_met.id,
                    activity_type="true_false",
                    difficulty="easy",
                    bloom_level="analyze",
                    prompt="Avalie o argumento:",
                    content_payload={
                        "statement": "Se o consumo de sorvete e o número de afogamentos sobem juntos, comer sorvete causa afogamentos."
                    },
                    answer_key={"correct": False},
                    explanation="A temperatura elevada (verão) é uma variável de confusão que aumenta ambos os fenômenos.",
                    position=0,
                    created_by_id=teacher.id,
                ),
                Activity(
                    lesson_id=l_met.id,
                    competency_id=c_met.id,
                    activity_type="multiple_choice",
                    difficulty="medium",
                    bloom_level="evaluate",
                    prompt="Qual recurso experimental ajuda a isolar relações causais?",
                    content_payload={
                        "options": [
                            {
                                "id": "a",
                                "text": "Alocação aleatória entre grupo tratamento e grupo controle",
                            },
                            {
                                "id": "b",
                                "text": "Escolher apenas participantes favoráveis à hipótese",
                            },
                            {"id": "c", "text": "Aumentar o tamanho do título do artigo"},
                        ],
                        "multi_select": False,
                    },
                    answer_key={"correct_option_ids": ["a"]},
                    explanation="A randomização equilibra variáveis de confusão conhecidas e desconhecidas entre os grupos.",
                    position=1,
                    created_by_id=teacher.id,
                ),
            ]
        )
        db.session.flush()
        publish_lesson_snapshot(l_met, admin_ctx)

        print("Seed demonstrativo [Exemplo] concluído!")
        print("  Admin:     admin@duogooses.edu.br / AdminDemo123!")
        print("  Professor: prof@duogooses.edu.br  / ProfDemo123!")
        print("  Estudante: aluno@duogooses.edu.br / AlunoDemo123!")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="DuoGooses CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    p_admin = sub.add_parser("create-admin", help="Create or promote a platform administrator")
    p_admin.add_argument("--email", required=True)
    p_admin.add_argument("--password", required=True)
    p_admin.add_argument("--name", default="Administrador")

    sub.add_parser("seed-demo", help="Load opt-in [Exemplo] demo data for local testing")

    args = parser.parse_args(argv)
    if args.command == "create-admin":
        cmd_create_admin(args.email, args.password, args.name)
    elif args.command == "seed-demo":
        cmd_seed_demo()


if __name__ == "__main__":
    main(sys.argv[1:])
