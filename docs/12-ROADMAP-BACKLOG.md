# Roadmap e backlog inicial

## Fase 0 — Discovery e fundação documental
- [x] Definir nome provisório de trabalho configurável (`DuoGooses` via `VITE_APP_NAME`; nome comercial definitivo permanece `PENDENTE` sem bloquear desenvolvimento).
- [ ] Validar personas com usuários reais (pós-entrega técnica).
- [ ] Confirmar critérios comerciais de sucesso do piloto.
- [x] Criar repositório monorepo, CI (`.github/workflows/ci.yml`) e estrutura inicial.
- [x] Aprovar e registrar ADRs arquiteturais essenciais (`ADR-001` a `ADR-014`).

## Fase 1 — Design System e fundação técnica
- [x] React 19 / Vite 6 / TypeScript strict.
- [x] Tailwind CSS 4 e tokens visuais mobile-first.
- [x] Componentes base (`components/ui/`) e biblioteca `components/learning-ui/` completa (19 componentes + mascote original).
- [x] Flask 3.1 app factory, logging JSON estruturado, OpenAPI e configuração segura.
- [x] PostgreSQL 16 e migrations Alembic (`0001` a `0004`, testadas em upgrade e downgrade).
- [x] Docker Compose local (`docker-compose.yml` + `docker-compose.dev.yml`) e produção Dokploy (`docker-compose.dokploy.yml`).
- [x] CI frontend/backend no GitHub Actions.
- [ ] Deploy remoto no Dokploy (stack pronta em `docker-compose.dokploy.yml`; aguardando domínio e credenciais/acesso do painel Dokploy).

## Fase 2 — Identidade e conteúdo
- [x] Content Builder administrativo completo pela interface web para cursos, disciplinas, competências, unidades, trilhas, módulos, lições e atividades.
- [x] Plataforma entregue 100% genérica e vazia por padrão, com comando opt-in `seed-demo` claramente marcado `[Exemplo]`.
- [x] Cadastro/login/refresh rotativo com detecção de reuso/logout/recuperação de senha.
- [x] Papéis e permissões RBAC (`platform_admin`, `org_admin`, `teacher`, `student`) validados no servidor.
- [x] Organizações, memberships, turmas e matrículas com isolamento multi-tenant testado.
- [x] Catálogo de disciplinas publicadas.
- [x] Unidades, trilhas, módulos e lições com reordenação drag-and-drop (`@dnd-kit`), duplicação e import/export JSON.
- [x] Editor rico TipTap + KaTeX, preview antes da publicação e fluxo editorial (`draft` → `in_review` → `approved` → `published` → `archived`).
- [x] Versionamento imutável (`lesson_versions` e `activity_versions`).

## Fase 3 — Motor de aprendizagem
- [x] Contrato polimórfico extensível de atividades validado por Pydantic v2.
- [x] Múltipla escolha e verdadeiro/falso.
- [x] Associação de pares e ordenação lógica (`@dnd-kit` + controles acessíveis de teclado).
- [x] Flashcards e preenchimento de lacunas.
- [x] Tentativas e correção autoritativa no backend sem exposição de gabarito.
- [x] Feedback explicativo pedagógico.
- [x] Progresso por lição/disciplina e retomada de sessões interrompidas.

## Fase 4 — Gamificação
- [x] Ledger imutável de XP (`xp_transactions`).
- [x] Regras idempotentes e proteção anti-farming (cooldown 12h).
- [x] Níveis configuráveis (`level_definitions`).
- [x] Streak diário com fuso horário explícito IANA (`timezone`).
- [x] Conquistas e missões diárias/semanais.
- [x] Jornada visual (`LearningPath` + `LessonNode` + `CompletionCelebration`).
- [x] Metas diárias (`DailyGoal`).

## Fase 5 — PWA e offline
- [x] Manifest e instalação PWA (`vite-plugin-pwa`, ícones originais).
- [x] Service worker com cache exclusivo de assets estáticos (`/api/*` em `NetworkOnly`).
- [x] IndexedDB atrás do adaptador `src/adapters/storage.ts` (preparado para Capacitor).
- [x] Download explícito de lições sanitizadas (sem gabarito).
- [x] Fila offline idempotente (`client_event_id`).
- [x] Endpoint `POST /api/v1/sync/batch` com preservação de respostas em conflitos de versão.
- [x] Testes de conflito, idempotência e limpeza de dados locais no logout.

## Fase 6 — Professor, IA e adaptação
- [x] Painel do professor com gráficos Recharts e fila editorial.
- [x] Indicadores de turma e desempenho individual por organização.
- [x] AI provider abstraction (`AIProvider` configurável + fallback local pedagógico gratuito).
- [x] Explicação contextual de erros isolada por tentativa do próprio estudante.
- [x] Assistência de criação de questões como rascunho IA com aprovação obrigatória.
- [x] Revisão inteligente com repetição espaçada (`review_items`, `ReviewSession`).
- [x] Domínio por competência (`mastery_records`, `SkillMastery`) separado de XP.

## Fase 7 — Piloto e evolução
- [x] Validar o fluxo de cadastro de conteúdo com dados demonstrativos, sem exigir disciplina piloto fixa.
- [ ] Testes piloto com 30–50 estudantes reais.
- [ ] Medir retenção e evolução de aprendizagem em campo.
- [ ] Avaliar empacotamento Capacitor Android/iOS após validação PWA.
