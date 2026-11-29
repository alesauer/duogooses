# PROJECT MEMORY — Memória canônica do projeto

> Este arquivo é a memória portátil do projeto. Deve ser versionado no Git. Não depende do histórico de chat, da máquina ou da memória interna do agente.

## 1. Identidade e objetivo

- Produto: plataforma SaaS de aprendizagem gamificada para disciplinas de graduação.
- Nome comercial: `PENDENTE`.
- Proposta: transformar o estudo acadêmico em jornadas curtas, interativas, progressivas e motivadoras.
- Referência de experiência: Duolingo (mecânicas e princípios de UX), sem copiar marca, mascote, ilustrações ou ativos proprietários.
- Público: B2C e B2B.
- Escopo inicial: plataforma genérica, sem disciplina piloto obrigatória; arquitetura preparada para múltiplos cursos, disciplinas e instituições.
- Conteúdo: conteúdo próprio e conteúdo produzido por professores/autores.
- Produção: administradores e professores; IA pode auxiliar; publicação exige revisão/aprovação editorial.

## 2. Decisões confirmadas pelo responsável

| Tema | Decisão |
|---|---|
| Público | B2C + B2B |
| Conteúdo | Próprio + professores |
| Abrangência inicial | Plataforma vazia e genérica; disciplinas cadastradas posteriormente pela interface |
| Produção de conteúdo | Administradores + professores, com apoio de IA e aprovação |
| Experiência | Jornada inspirada no Duolingo |
| Frontend | React + Vite |
| Linguagem frontend | TypeScript |
| Backend | Python + Flask |
| Autenticação | JWT |
| Banco | PostgreSQL |
| Containers | Docker Compose |
| Deploy | Dokploy |
| UX | Mobile first |
| Distribuição web | PWA |
| Aplicativos futuros | Preparar para Capacitor Android/iOS |

## 3. Stack proposta (ainda sujeita a validação de versões)

### Frontend
- React, Vite, TypeScript
- Tailwind CSS
- shadcn/ui e Radix UI como base customizável
- Motion para animações
- Lucide React
- Lottie e/ou Rive para animações ilustradas
- dnd-kit para associação/ordenação
- React Router
- TanStack Query
- Zustand
- React Hook Form + Zod
- TipTap para edição de conteúdo
- Recharts para gráficos
- KaTeX para fórmulas
- vite-plugin-pwa + Workbox
- IndexedDB para dados offline
- Capacitor numa fase posterior

### Backend
- Python + Flask
- Flask-JWT-Extended
- SQLAlchemy 2
- Alembic
- Pydantic para validação/contratos onde apropriado
- Flask-Smorest/OpenAPI a avaliar
- Gunicorn
- Celery + Redis para tarefas assíncronas quando necessário
- Pytest

### Dados e infraestrutura
- PostgreSQL
- pgvector apenas quando houver caso de uso de busca semântica/RAG
- Docker Compose
- Dokploy e Traefik do ambiente de deploy
- Nginx para servir o frontend
- Armazenamento de arquivos compatível com S3 a definir
- Cloudflare, se mantido no ambiente

## 4. Arquitetura acordada

- Monólito modular Flask inicialmente.
- Frontend separado do backend.
- Uma API versionada em `/api/v1`.
- PostgreSQL como fonte persistente principal.
- Redis para cache/broker quando necessário.
- Worker assíncrono separado quando houver tarefas demoradas.
- Uma única aplicação frontend consumida por navegador, PWA e futuro Capacitor.
- Nenhuma regra crítica de negócio confiada ao cliente.

## 5. Três motores conceituais independentes

1. Learning Engine: conteúdo, atividades, tentativas, correção e domínio.
2. Gamification Engine: XP, níveis, streaks, missões e conquistas.
3. Adaptive Learning Engine: recomendações, revisão espaçada e personalização.

Eles se integram, mas não devem ser acoplados de forma que uma alteração em XP exija alterar a correção pedagógica.

## 6. Princípios pedagógicos e regras críticas

- XP não é medida de domínio acadêmico.
- Atividade concluída não significa necessariamente conhecimento dominado.
- O servidor valida respostas, pontuação, permissões e progressão.
- Feedback de erro deve ser construtivo e explicar o conceito.
- Evitar premiar apenas velocidade ou volume.
- Conteúdo gerado por IA não é publicado automaticamente.
- Revisão espaçada e domínio por competência são objetivos do produto.
- A primeira versão deve suportar diferentes tipos de atividade por contratos extensíveis.

## 7. MVP proposto

- Conteúdo demonstrativo para validar o construtor; nenhuma disciplina real precisa ser escolhida antes do desenvolvimento.
- Cadastro/login e papéis básicos.
- Catálogo e estrutura de conteúdo.
- Editor de disciplina/trilha/lição.
- Tipos iniciais: múltipla escolha, verdadeiro/falso, associação, ordenação e flashcards.
- Execução de lições, feedback e histórico de tentativas.
- XP, nível, streak e conquistas básicas.
- Progresso do aluno.
- Painel básico do professor.
- PWA instalável.
- Offline parcial apenas para conteúdos explicitamente baixados; servidor valida resultados na sincronização.

Fora do primeiro MVP: marketplace público, ligas avançadas, aplicativo publicado nas lojas, editor de código, integrações acadêmicas complexas, certificações e IA adaptativa avançada.

## 8. Decisões pendentes

- Nome do produto, domínio e identidade visual final.
- Público inicial de validação e dados demonstrativos; disciplinas reais serão cadastradas após a plataforma estar pronta.
- Personas detalhadas e instituições-alvo.
- Modelo de preços e limites dos planos.
- Regras exatas de XP, níveis, streak e missões.
- Modelo matemático de domínio e repetição espaçada.
- Política de conteúdo, direitos autorais e licenciamento.
- Provedor de IA e orçamento/limites de uso.
- Provedor de e-mail e armazenamento de arquivos.
- Estratégia final de notificações web/nativas.
- Política de sincronização offline e resolução de conflitos.
- Versões exatas de runtime, imagens Docker e bibliotecas.

## 9. Estado de implementação

- **Fase 0 & 1 (Fundação técnica e ADRs) — CONFIRMADO**:
  - ADRs ADR-001 e ADR-007 a ADR-014 registrados em `docs/15-DECISIONS-ADRS.md`.
  - Monorepo criado com `backend/`, `frontend/`, `infra/`, `docker-compose*.yml`, `.env.example` e CI `.github/workflows/ci.yml`.
- **Fase 2, 3, 4, 5 e 6 (Backend + Frontend + PWA + Docker Compose) — CONFIRMADO**:
  - Migrations `0001_identity_rbac_tenants`, `0002_content_builder`, `0003_learning_engines`, `0004_sync_ai_analytics` validadas (`downgrade base` → `upgrade head`) no PostgreSQL 16.
  - Backend completo e validado (17/17 testes Pytest contra PostgreSQL 16 + Ruff sem erros): `auth`, `users` (LGPD), `organizations` (multi-tenancy + turmas + matrículas), `content` (Content Builder + fluxo editorial + versionamento imutável + reorder + duplicação + import/export), `learning`, `gamification`, `adaptive`, `sync`, `ai_tutor`, `analytics` e `cli.py` (`seed-demo` opcional).
  - Frontend completo mobile-first e PWA validado (`tsc --noEmit`, `eslint .` sem warnings, Vitest 6/6, build PWA `dist/sw.js` + `manifest.webmanifest`): Design System, 19 componentes `learning-ui` + mascote original, 6 tipos de atividade interativos, Content Builder visual (TipTap + `@dnd-kit` + KaTeX + Preview + IA), Painel Docente (Recharts + turmas/matrículas) e adaptadores offline IndexedDB preparados para Capacitor.
  - Stack Docker Compose completo em execução e validado com smoke tests (`infra/smoke_test.py`) com todos os 5 serviços saudáveis (`frontend`, `backend`, `worker`, `postgres`, `redis`).
- **Fase 7 & 8 (Studio em 3 Níveis: Cursos → Disciplinas → Conteúdos + Trilhas Independentes — ADR-015) — CONFIRMADO**:
  - Migrations `0005_studio_lesson_settings`, `0006_flexible_modules_trails` e `0007_course_studio_hierarchy` aplicadas e validadas (`ruff check` sem erros, `test_studio.py` 5/5 + suíte completa Pytest validada).
  - Navegação hierárquica estrita full-width: **Nível 1 — Meu Studio** (catálogo exclusivo de Cursos, sem misturar disciplinas) → **Nível 2 — Gerenciamento do Curso** (5 abas: Visão Geral, Disciplinas Cards/Tabela, Trilhas de Aprendizagem multi-disciplina, Professores, Configurações) → **Nível 3 — Studio da Disciplina** (unidades opcionais, módulos diretos, editor focado de lições e trilhas independentes sem duplicação).
  - Frontend validado (`tsc --noEmit`, `eslint .`, Vitest `11/11`, `vite build` PWA).
- **Pendência externa para deploy remoto**: credenciais/acesso do painel Dokploy e domínio de produção (`docker-compose.dokploy.yml` pronto para publicação imediata).

## 10. Como retomar em outra máquina

1. Clonar o repositório.
2. Ler `AGENTS.md`.
3. Ler este arquivo integralmente.
4. Ler `docs/00-INDEX.md`.
5. Ler `docs/16-SESSION-HANDOFF.md`.
6. Consultar o backlog e o estado do Git.
7. Confirmar com o responsável qualquer decisão marcada `PENDENTE` que seja necessária para a tarefa.
8. Nunca reconstruir decisões a partir de suposições ou conversas antigas quando a documentação atual for explícita.


## 11. Autonomia operacional autorizada

O responsável autorizou o agente a conduzir autonomamente o projeto de ponta a ponta: implementação, testes, revisões, correções, documentação, commits, pushes para GitHub e deploy até colocar o sistema no ar.

Regras:
- Não solicitar confirmação para cada tarefa rotineira já coberta pelo escopo e documentação.
- Ao concluir cada requisito/entrega atômica, validar, documentar, commitar e fazer push.
- Não enviar código quebrado, inseguro, com segredos ou com testes críticos falhando.
- Não inventar credenciais, domínio, dados, custos ou configurações.
- Não realizar ações destrutivas, perda de dados, custos externos relevantes ou mudanças de produção arriscadas sem salvaguarda e autorização específica.
- Se houver bloqueio de credencial, acesso, domínio ou configuração externa, continuar tudo que for possível e registrar exatamente o bloqueio.
- O deploy em produção está dentro do objetivo autorizado, condicionado à disponibilidade de credenciais, configuração e ambiente adequados.
- Consultar `docs/21-AUTONOMY-GIT-DELIVERY.md`.

## 12. Política de GitHub

- O remoto `origin` do GitHub será o destino oficial.
- Cada requisito/entrega atômica concluída e validada gera commit e push.
- Não fazer push de código quebrado ou com segredos.
- Não usar force push nem sobrescrever histórico compartilhado.
- Se autenticação/remote não estiver disponível, continuar localmente e reportar o bloqueio.


## Decisão funcional — cadastro posterior de disciplinas
- A plataforma deve ser desenvolvida como produto genérico de autoria e aprendizagem.
- Não exigir escolha de disciplina piloto para iniciar ou concluir a implementação.
- O painel administrativo/professor deve incluir um Content Builder para cadastrar cursos, disciplinas, unidades, trilhas, módulos, lições, atividades e materiais complementares.
- O administrador deve conseguir criar, editar, duplicar, ordenar por arrastar e soltar, pré-visualizar, revisar e publicar conteúdo sem alterar código ou acessar o banco diretamente.
- Usar dados demonstrativos e seed técnico apenas para testes; não acoplar o produto a uma disciplina específica.
