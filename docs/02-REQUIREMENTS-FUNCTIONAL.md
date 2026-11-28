# Requisitos funcionais

Prioridades: `MUST` obrigatório no MVP; `SHOULD` desejável; `COULD` futuro.

## Identidade e acesso
- RF-001 MUST: cadastro, login, logout e recuperação de acesso.
- RF-002 MUST: perfil do usuário e preferências básicas.
- RF-003 MUST: papéis e permissões (admin plataforma, admin organização, professor/autor, aluno).
- RF-004 MUST: associação opcional do usuário a organizações.
- RF-005 MUST: autorização validada no backend em toda operação protegida.

## Organização acadêmica
- RF-010 MUST: cadastro e gerenciamento visual de cursos, disciplinas, unidades, trilhas, módulos, lições e atividades, sem necessidade de alterar código ou acessar diretamente o banco de dados.
- RF-011 MUST: associação de disciplina a cursos e organizações.
- RF-012 MUST: publicação, rascunho e arquivamento de conteúdo.
- RF-013 SHOULD: versionamento de conteúdo publicado.
- RF-014 SHOULD: reutilização de conteúdo com regras de autoria/licença.

## Construtor de conteúdo (Content Builder)
- O sistema deve ser genérico e iniciar sem depender de uma disciplina piloto ou de conteúdo acadêmico previamente cadastrado.
- Administradores e professores autorizados devem cadastrar e manter todo o conteúdo pela interface web.
- O construtor deve oferecer navegação hierárquica, formulários adequados ao tipo de conteúdo, editor rico, pré-visualização e publicação controlada.
- Deve ser possível começar com a plataforma vazia e cadastrar disciplinas posteriormente, sem intervenção de desenvolvimento.

## Editor e conteúdo
- RF-020 MUST: professor autorizado cria e edita trilhas e lições.
- RF-021 MUST: editor permite enunciado, instrução, explicação, mídia e metadados.
- RF-022 MUST: pré-visualização da lição antes da publicação.
- RF-023 MUST: fluxo editorial rascunho → revisão → aprovado → publicado.
- RF-024 MUST: construtor de conteúdo (Content Builder) na interface administrativa, com criação, edição, duplicação, organização e publicação de cursos, disciplinas, unidades, trilhas, módulos, lições e atividades.
- RF-025 MUST: reordenação de unidades, trilhas, módulos, lições e atividades por arrastar e soltar, respeitando a hierarquia e validando dependências.
- RF-026 MUST: pré-visualização da experiência do aluno antes da publicação.
- RF-027 MUST: salvamento de rascunho, validação de campos obrigatórios e fluxo de revisão/aprovação/publicação.
- RF-028 SHOULD: importação/exportação de conteúdo e questões por formatos documentados.
- RF-029 SHOULD: duplicação de cursos, disciplinas, trilhas, módulos e lições, preservando referências válidas e autoria.
- RF-025 SHOULD: IA sugere questões, mas não publica automaticamente.

## Motor de atividades
- RF-030 MUST: múltipla escolha.
- RF-031 MUST: verdadeiro/falso.
- RF-032 MUST: flashcards.
- RF-033 MUST: associação de pares.
- RF-034 MUST: ordenação.
- RF-035 SHOULD: preenchimento de lacunas.
- RF-036 COULD: resposta textual com rubrica.
- RF-037 COULD: exercício de programação em sandbox isolado.
- RF-038 MUST: cada atividade possui tipo, enunciado, dificuldade, objetivo/competência, critérios de correção e explicação.
- RF-039 MUST: correção autoritativa no backend.

## Jornada e progresso
- RF-040 MUST: aluno acessa disciplinas disponíveis.
- RF-041 MUST: visualiza trilha e próxima atividade.
- RF-042 MUST: inicia e conclui lições.
- RF-043 MUST: respostas e tentativas são persistidas.
- RF-044 MUST: sessão interrompida pode ser retomada.
- RF-045 MUST: progresso por lição e trilha.
- RF-046 SHOULD: diagnóstico inicial e recomendação de conteúdo.

## Gamificação
- RF-050 MUST: XP concedido pelo servidor através de transações auditáveis.
- RF-051 MUST: níveis derivados de regras configuráveis.
- RF-052 MUST: streak diário com fuso horário explícito.
- RF-053 MUST: conquistas básicas.
- RF-054 SHOULD: missões diárias/semanais.
- RF-055 COULD: ligas e rankings.
- RF-056 MUST: regras de repetição impedem XP duplicado indevido.
- RF-057 MUST: XP não equivale a domínio acadêmico.

## Aprendizagem adaptativa
- RF-060 SHOULD: registrar domínio por competência/assunto.
- RF-061 SHOULD: recomendar revisão baseada em erros e recência.
- RF-062 COULD: repetição espaçada configurável.
- RF-063 COULD: recomendação adaptativa avançada.

## IA
- RF-070 SHOULD: explicar erro usando contexto da lição.
- RF-071 SHOULD: apoiar professor na elaboração de questões.
- RF-072 SHOULD: gerar exemplos e explicações alternativas.
- RF-073 MUST: registrar uso/custo de IA conforme política definida.
- RF-074 MUST: não expor dados de outro aluno/organização ao modelo.
- RF-075 MUST: conteúdo gerado por IA passa por revisão antes de publicação.

## Instituições e relatórios
- RF-080 MUST: cadastro de organização.
- RF-081 MUST: turmas e matrículas básicas no escopo B2B do piloto, se ativado.
- RF-082 MUST: isolamento de dados entre organizações.
- RF-083 SHOULD: painel do professor com atividade e desempenho da turma.
- RF-084 SHOULD: relatórios de progresso por disciplina/turma.

## PWA e offline
- RF-090 MUST: manifest e instalação PWA.
- RF-091 MUST: cache de assets estáticos com política de atualização.
- RF-092 SHOULD: permitir baixar lições selecionadas.
- RF-093 SHOULD: armazenar respostas offline em fila local.
- RF-094 MUST: servidor revalida respostas e calcula XP/domínio na sincronização.
- RF-095 MUST: sincronização idempotente e com tratamento de conflito.

## Fora do MVP
Aplicativos publicados nas lojas, marketplace, certificações, integrações SIS/LMS complexas, rankings avançados, editor de código e proctoring.
