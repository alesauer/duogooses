# Changelog do projeto

Mudanças relevantes em ordem cronológica inversa. Não registrar cada alteração trivial; registrar decisões, marcos, contratos e mudanças de comportamento.

## Unreleased

### 2026-11-28 — Frontend mobile-first completo, Design System, Content Builder visual, Painel Docente e PWA Offline [Fase 1..6]
- Added: Design System mobile-first (`components/ui/` + `components/learning-ui/`) com mascote original `Mascot`, `LearningPath`, `LessonNode`, `LessonHeader`, `ExerciseShell`, `QuizCard`, `TrueFalse`, `MatchingExercise`, `OrderingExercise` (`@dnd-kit`), `Flashcard`, `FillBlankExercise`, `XPReward`, `StreakWidget`, `DailyGoal`, `AchievementCard`, `SkillMastery`, `ReviewSession`, `CompletionCelebration`, `BottomNavigation` e `ResponsiveSidebar`.
- Added: renderização matemática segura com KaTeX (`MathText`) e editor rico TipTap no Content Builder.
- Added: `ContentBuilderPage` completo para cadastrar cursos/disciplinas/unidades/trilhas/módulos/lições/atividades, reordenação drag-and-drop, duplicação, exportação/importação JSON, preview do aluno, fluxo editorial e rascunhos assistidos por IA.
- Added: `TeacherDashboardPage` com gráficos Recharts, fila de revisão editorial e gestão de turmas/matrículas.
- Added: adaptadores desacoplados para Capacitor futuro (`src/adapters/storage.ts` IndexedDB + `connectivity.ts`), download explícito offline, fila idempotente `/sync/batch` e limpeza completa no logout.
- Added: testes frontend Vitest + Testing Library (6/6) e code splitting por rota (`React.lazy`).

### 2026-11-28 — Sync Offline Idempotente, Tutor IA supervisionado, Analytics Docente e CLI demonstrativo [RF-070..095]
- Added: migration `0004_sync_ai_analytics` (`sync_event_receipts`, `ai_interactions`).
- Added: `/api/v1/lessons/{id}/offline-bundle` (sem gabarito) e `/api/v1/sync/batch` idempotente com preservação de respostas em conflitos de versão.
- Added: `/api/v1/ai/explain-error`, `/api/v1/ai/suggest-activities` e `/api/v1/ai/usage` com abstração de provedor, fallback pedagógico local gratuito, sanitização contra prompt injection e revisão obrigatória de rascunhos IA.
- Added: `/api/v1/analytics/overview` e `/api/v1/analytics/classes/{id}` com isolamento multi-tenant.
- Added: CLI `python -m app.cli seed-demo` opcional (instalação inicia vazia por padrão).

### 2026-11-28 — Motores de Aprendizagem, Gamificação e Domínio Adaptativo [RF-030..061]
- Added: migration `0003_learning_engines` (`lesson_sessions`, `attempts`, `progress_records`, `xp_transactions`, `level_definitions`, `streak_records`, `achievements`, `user_achievements`, `missions`, `mission_progress`, `mastery_records`, `review_items`).
- Added: correção autoritativa no servidor para os 6 tipos de atividade, ledger imutável de XP com idempotência e anti-farming (12h), níveis, streak com timezone explícito, missões, conquistas, domínio separado de XP e revisão espaçada.

### 2026-11-28 — Content Builder API, Fluxo Editorial e Versionamento Imutável [RF-010..029]
- Added: migration `0002_content_builder` (hierarquia completa + `lesson_versions` e `activity_versions`).
- Added: CRUD completo `/api/v1/builder/*`, reordenação transacional, duplicação, exportação/importação JSON, preview antes da publicação, fluxo editorial (`draft` → `in_review` → `approved` → `published` → `archived`) e catálogo do aluno sem exposição de gabarito.

### 2026-11-28 — Autenticação JWT + Refresh rotativo, RBAC, Multi-tenancy e LGPD [RF-001..005, RF-080..082]
- Added: migration `0001_identity_rbac_tenants` (`users`, `roles`, `user_roles`, `refresh_tokens`, `password_reset_tokens`, `organizations`, `organization_memberships`, `classes`, `enrollments`, `audit_logs`).
- Added: `/api/v1/auth/*` com Argon2id, Access JWT curto, Refresh Token rotativo com detecção de reuso por família, cookies `HttpOnly` + CSRF double-submit e compatibilidade Capacitor.
- Added: `/api/v1/users/me*`, exportação e anonimização LGPD, gestão de papéis e `/api/v1/organizations/*` com isolamento multi-tenant testado.

### 2026-11-28 — Fundação do monorepo, ADRs, Docker Compose, CI e PWA shell
- Added: estrutura monorepo (`backend/`, `frontend/`, `infra/`, `.github/workflows/ci.yml`), Dockerfiles multi-stage, `docker-compose.yml`, `docker-compose.dev.yml`, `docker-compose.dokploy.yml` e `.env.example`.
- Docs: registrados ADRs 007–014 em `docs/15-DECISIONS-ADRS.md` e guia operacional em `docs/18-DEPLOYMENT-OPERATIONS.md`.

## [2026-11-29] Reformulação do Content Builder -> Studio de Conteúdo
- **Backend**: Migration `0005_studio_lesson_settings`, blueprint `studio_blp` (`/catalog`, `/move`, `/teachers`, `/restore`, `light=true`, deep duplicate, cycle detection em pré-requisitos, `xp_reward` e lock de pré-requisitos no runtime).
- **Frontend**: Novo `ContentBuilderPage.tsx` (Studio de Conteúdo em 4 áreas), `ContentTree.tsx`, `LessonEditorPane.tsx` (5 abas + editor TipTap estilo Notion), `PropertiesPanel.tsx`, `CatalogModal.tsx`, `ActivityFormModal.tsx` (edição + XP), `useAutosave.ts` e testes em `ContentBuilderStudio.test.tsx`.

## [2026-11-29] Reestruturação do Content Builder (4 Ambientes + Unidades Opcionais + Trilhas Independentes)
- **Backend (`7e95d18`)**: Migration `0006_flexible_modules_trails` (módulos diretos na disciplina, unidades opcionais, tabela `learning_path_items` sem duplicação), API completa `/api/v1/builder/trails` e `/api/v1/trails`, contadores enriquecidos no catálogo, referências de lições em trilhas e 21/21 testes em `pytest`.
- **Frontend**: `StudioCatalogView.tsx` (Ambiente 1 — Meu Studio), `SubjectManagerView.tsx` (Ambiente 2 — Gerenciador flexível com criação inline e DnD), `ContentBuilderPage.tsx` (Ambiente 3 — Editor de Lições focado + orquestração via URL), `TrailsManagerView.tsx` (Ambiente 4 — Trilhas independentes), blocos de áudio e material complementar no `RichTextEditor.tsx`, integração de módulos diretos e trilhas em `LearnPage.tsx` / `LearningPath.tsx`.

## [2026-11-29] Reestruturação do Studio: Cursos → Disciplinas → Conteúdos
- **Backend (`ef78538`, `24f9300`)**: Fix de exclusão com sessões/tentativas (`purge_lessons_runtime_refs`), migration `0007_course_studio_hierarchy` (`degree_programs.image_url`, `degree_program_teachers`, `learning_paths.degree_program_id`), agregação completa por curso no `/catalog`, professores por curso, trilhas multi-disciplina no escopo do curso, duplicação de curso e proteção `409 COURSE_HAS_SUBJECTS`.
- **Frontend**: `CoursesCatalogView.tsx` (Nível 1 — Meu Studio exclusivo de cursos), `CourseDetailView.tsx` (Nível 2 — Gerenciamento do Curso com 5 abas: Visão Geral, Disciplinas Cards/Tabela, Trilhas, Professores, Configurações), `TrailsManagerView.tsx` com suporte multi-disciplina, `ContentBuilderPage.tsx` com breadcrumbs clicáveis completos nos 3 níveis, e 11/11 testes no Vitest.

## [2026-11-29] Refinamento Funcional e de Experiência do Studio (Fases 1–8)
- **Catálogo & Trilhas (`d5276a9`)**: contadores mutuamente exclusivos (`Todos === Publicados + Rascunhos + Arquivados`), status de curso independente do resumo de disciplinas, métricas enriquecidas de trilhas (`subject_count`, `module_count`, `lesson_count`, `estimated_minutes`), preview do aluno e ações publicar/arquivar nas trilhas, e aba Trilhas informativa somente leitura no Studio da Disciplina (`GET /api/v1/builder/subjects/<id>/referenced-trails`).
- **Autosave & Editor de Lições (`6fa4d28`)**: concorrência otimista (`expected_updated_at` → `409 VERSION_CONFLICT`), recuperação local em IndexedDB (`draftRecoveryStore.ts`), indicadores permanentes de salvamento/reconexão, 3 modos de largura (`Confortável`, `Ampla`, `Foco`), menu `+ Bloco` em portal Radix sem recorte, modais dedicados substituindo `window.prompt` (imagem com alt/legenda/tamanho, vídeo, áudio, material, link, KaTeX com preview em tempo real, código com linguagem e botão copiar no `MathText`), desfazer/refazer, mover/duplicar/excluir bloco atual, controles contextuais de tabela e preview responsivo (Desktop / Tablet / Celular).
- **Organização de Módulos & Lições (`168d4c2`)**: numeração automática (`Módulo 01`, `001`, `002`...) recalculada após reordenação, métricas enriquecidas de módulo (publicadas, rascunhos, minutos, % completo) e modal de duplicação de módulo (*com conteúdo* vs. *somente estrutura* via `include_content`).
- **Publicação, Versionamento & Segurança de Diálogos (`f5863f9`)**: `GET /api/v1/builder/lessons/<id>/validation` com checklist acionável, `GET /api/v1/builder/lessons/<id>/versions` com histórico imutável de versões publicadas, `POST /api/v1/builder/modules/<id>/publish` com modal de resumo prévio e substituição de `window.confirm` por diálogo Radix seguro ao sair com alterações pendentes.
- **Correção de exclusão de cursos**: corrigido loop `arquivado ⇄ rascunho` ao tentar excluir curso com disciplinas vinculadas em `CoursesCatalogView.tsx`, adicionando suporte explícito a exclusão definitiva em cascata (`DELETE /api/v1/builder/degree-programs/<id>?force=true`) com checkbox de confirmação e limpeza segura de referências de runtime (`purge_lessons_runtime_refs`).
- **Editor de Conteúdo, HTML & Vídeos**: estilos `.rich-content` completos para Tailwind v4, modo `Visual | HTML` + modal de conversão HTML segura, correção de KaTeX com moeda `R$`, suporte a incorporação segura de vídeos via `<iframe>` (YouTube, Vimeo, Loom, Google Drive).
- **Visuais de Módulos na Trilha estilo Duolingo (`35784e5`, `74137c5`)**: migration reversível `0008_module_visuals` (`emoji`, `illustration_key`, `image_url`), biblioteca original de 16 ilustrações SVG DuoGooses + 32 emojis curados + sugestões de bancos de imagens gratuitos (`ModuleVisual.tsx` + `ModuleVisualModal.tsx`), botão **Visual / Emoji** em cada módulo do Studio e grade mobile-first de 2 colunas em `LearningPath.tsx` mantendo o visual ao lado das lições em mobile e desktop.
- **Qualidade & Entrega**: `ruff` limpo, `test_studio.py` 6/6 no banco isolado `duogooses_test` (suíte completa `23/23` validada na Fase 9, preservando `duogooses`), 20/20 testes Vitest, build PWA e stack Docker Compose atualizada sem perda de dados.
- **Documentação RBAC**: adicionada tabela completa de papéis (`platform_admin`, `org_admin`, `teacher`, `student`) e matriz de permissões implementadas em `docs/11-SECURITY-PRIVACY.md`.

## [2026-11-30] Ganso IA — Configuração de Modelos (OpenAI, Gemini e DeepSeek) no Perfil do Admin
- **Backend**: adicionada criptografia em repouso com Fernet (`backend/app/core/crypto.py`, `cryptography>=44.0.0,<46.0`), migration aditiva/reversível `0009_ai_provider_settings.py` (`ai_provider_settings`), suporte completo aos 3 provedores (**OpenAI**, **Google Gemini** via header `x-goog-api-key` e **DeepSeek**) em `backend/app/modules/ai_tutor/providers.py`, e endpoints exclusivos de `platform_admin` (`GET/PUT /api/v1/ai/settings`, `POST /api/v1/ai/settings/validate`).
- **Frontend**: criado `GansoAISettingsCard.tsx` na seção **Perfil** (`ProfilePage.tsx`), visível apenas para `platform_admin`, com combobox de modelo, campo texto para chave de API, validação ao vivo com feedback e salvamento criptografado.
- **Qualidade**: `ruff` limpo, `pytest` 24/24 (em `duogooses_test`), `tsc --noEmit`, `eslint` (0 erros) e Vitest 22/22.

## [2026-11-30] Reorganização Mobile-First: Perfil Pessoal, Administração da Plataforma e Conteúdos Baixados
- **Perfil (`/profile`, `/profile/:section`, `/profile/achievements`)**: reorganizado exclusivamente para conta e preferências pessoais em 4 áreas (**Minha conta** com alteração de senha, **Preferências** com switches acessíveis e feedback explícito de salvamento, **Gamificação** com resumo compacto + página dedicada `Ver todas as conquistas` com filtros, e **Privacidade e segurança** com exportação LGPD, sessões ativas e confirmação reforçada de encerramento). Removidos Ganso IA e Sincronização Offline do Perfil.
- **Administração (`/admin`, `/admin/:section`)**: nova área separada e restrita a administradores (`platform_admin` / `org_admin`) com **Visão geral**, **Inteligência Artificial (Ganso IA)** em cards dedicados por provedor (**OpenAI**, **Google Gemini**, **DeepSeek**), **Usuários e permissões**, **Instituições**, **Configurações da plataforma** e **Auditoria**.
- **Estudar → Conteúdos baixados (`/learn/downloads`)**: sincronização offline e lições baixadas no IndexedDB movidas para a experiência de estudo com status de conexão, espaço estimado, pendências e última sincronização.
- **Navegação & Backend**: barra mobile com drawer `Mais` e safe areas iOS, `POST /api/v1/users/me/change-password`, `GET/DELETE /api/v1/users/me/sessions`, validação de `avatar_url`, confirmação por senha em `DELETE /api/v1/users/me` e progresso somente leitura em `GET /api/v1/users/me/achievements`.
- **Qualidade**: `ruff` limpo, `pytest` 25/25 (`duogooses_test`), `tsc --noEmit`, `eslint` (0 erros), Vitest 26/26 e build PWA.

## [2026-12-01] Evolução Completa do Módulo de Administração SaaS (Mobile First)
- **Migration `0010_admin_platform_evolution.py`**: aditiva e reversível para `users` (`status`, `last_login_at`), `organizations` (`trade_name`, `identifier`, `cnpj`, `logo_url`, `contact_email`, `contact_phone`, `status`, `settings_json`), `user_invites`, `gamification_settings`, `platform_settings`, `integration_configs` e `commercial_product_mappings` (Kiwify).
- **Backend (`backend/app/modules/admin/`)**: dashboard real (`/admin/dashboard`), CRUD de usuários com convites 72h (`/auth/accept-invite`), suspensão/reativação/reset/anonimização LGPD e isolamento multi-tenant (`/admin/users*`), CRUD + detalhes 6 abas de instituições (`/admin/organizations*`), administração de regras de gamificação conectadas ao motor XP/streak (`/admin/gamification*`), configurações globais (`/admin/platform-settings`), central de integrações (`/admin/integrations`) e auditoria filtrável (`/audit-logs`).
- **Frontend (`frontend/src/features/admin/`)**: `AdminDashboardView` (KPIs + Donut Recharts), `AdminUsersView` (tabela desktop + cards mobile + wizard 4 abas + drawer de detalhes), `AdminOrganizationsView` (detalhes em 6 abas), `AdminGamificationView` (4 abas), `AdminAISettingsView` (com mapa de funcionalidades), `AdminIntegrationsView` (Kiwify-ready), `AdminPlatformSettingsView`, `AdminAuditView` e suporte a `?invite=` no `AuthPage`.
- **Qualidade**: `ruff` limpo, `pytest` 27/27 (`duogooses_test`), `tsc --noEmit`, `eslint` (0 erros), Vitest 30/30 e build PWA.

## [2026-12-01] Auditoria e Blindagem Multi-Tenant (Tenants, Instituições, Professores e Alunos)
- **Segurança & Isolamento (`backend/app/core/security.py`)**: suspensão/arquivamento de instituição agora bloqueia imediatamente o acesso operacional de alunos e professores (`ctx.org_roles` filtra orgs ativas) mantendo visibilidade gerencial do `org_admin` (`ctx.managed_org_ids`); usuários suspensos são bloqueados no carregamento do contexto; usuários institucionais não podem editar/publicar conteúdo global (`organization_id=None`).
- **Docentes & Conteúdo (`backend/app/modules/content/`)**: aplicada guarda `ensure_teacher_can_edit_subject` (validando `DegreeProgramTeacher`/`SubjectTeacher`) em todas as rotas de edição de disciplina, competências, unidades, trilhas, módulos, lições, atividades e revisão; auto-vinculação de `organization_id` ao criar/importar cursos ou disciplinas em instituição única (`content/routes.py` + `CoursesCatalogView.tsx`).
- **Analytics & Membros**: corrigido vazamento de métricas em tenants vazios em `GET /api/v1/analytics/overview` (tentativas, tendência, maestria e conclusões retornam estritamente zero); adicionado `DELETE /api/v1/organizations/<org_id>/members/<user_id>` + UI de gestão completa de vínculos institucionais/cursos em `AdminUsersView.tsx` e `AdminOrganizationsView.tsx`.
- **Qualidade**: `ruff` limpo, `pytest` 28/28 (`duogooses_test`), `tsc --noEmit`, `eslint` (0 erros), Vitest 30/30 e build PWA.

## [2026-12-01] Integração Resend para E-mails Transacionais (Admin → Integrações)
- **Backend (`backend/app/core/email.py`, `admin/routes.py`, `auth/routes.py`)**: integração completa com Resend REST API sem novas dependências nem migrations (persistência criptografada com Fernet em `integration_configs`), suporte a validação de chaves `Full Access` e `Sending Access`, disparo de e-mail de teste (`POST /admin/integrations/resend/test-email`) e envio automático de convites de usuário e links de redefinição de senha.
- **Frontend (`AdminIntegrationsView.tsx`)**: bloco mobile-first **Resend — E-mails Transacionais** na Central de Integrações com ativação, chave mascarada, remetente/domínio verificado, validação de conexão e teste real de envio.
- **Qualidade**: `ruff` limpo, `pytest` 29/29 (`duogooses_test`), `tsc --noEmit`, `eslint` (0 erros), Vitest 31/31 e build PWA.

## [2026-12-01] Integração Resend — E-mails Transacionais em Administração → Integrações
- **Backend**: criado `backend/app/core/email.py` com cliente HTTPS nativo para Resend (`GET /domains`, `POST /emails`), criptografia Fernet (`enc:v1:`) da API Key em `integration_configs`, suporte a chaves Full Access e Sending Access, endpoints `PUT /api/v1/admin/integrations/resend`, `POST /api/v1/admin/integrations/resend/validate` e `POST /api/v1/admin/integrations/resend/test-email` (exclusivos de `platform_admin`), e disparo automático em convites de usuário e recuperação de senha.
- **Frontend**: adicionado bloco mobile-first **Resend — E-mails Transacionais** em `AdminIntegrationsView.tsx` com configuração de chave mascarada, remetente (`From`), Reply-To, URL base, validação de conexão, domínios verificados e envio de e-mail de teste.
- **Qualidade**: `ruff` limpo, `pytest` 29/29 (`duogooses_test`), `tsc --noEmit`, `eslint` (0 erros), Vitest 31/31 e build PWA.

## [2026-12-01] Upload Seguro de Logotipos (Plataforma e Instituições)
- **Backend & Infra**: endpoints `POST /api/v1/admin/uploads/logo` (≤ 2 MB, verificação estrita de magic bytes PNG/JPG/WebP/GIF bloqueando SVG/XSS) e `GET /api/v1/admin/uploads/logos/<filename>` (cache imutável + `nosniff`), volume Docker persistente `duogooses_uploads:/app/uploads` em `docker-compose.yml` e `docker-compose.dokploy.yml`.
- **Frontend**: suporte nativo a `FormData` em `apiFetch`, novo componente mobile-first `LogoUploader.tsx` integrado em **Configurações da plataforma** e **Instituições** (criação/edição), com renderização real do logotipo nos cards e cabeçalho da instituição.
- **Qualidade**: `ruff` limpo, `pytest` 30/30 (`duogooses_test`), `tsc --noEmit`, `eslint` (0 erros), Vitest 32/32 e build PWA.

## [2026-12-01] Auditoria e Correção Completa do Motor de Gamificação
- **Motor de Gamificação (`backend/app/modules/gamification/`)**: aplicadas 11 correções cobrindo limite diário de XP (`xp_daily_cap`), bônus diário de sequência (`xp_streak_bonus`), XP mínimo para contar streak (`streak_min_xp_per_day`), freezes padrão configuráveis (`streak_default_freezes`), cálculo em tempo real de streak quebrado, respeito a `is_active`/`display_order` em conquistas (preservando conquistas já desbloqueadas), contagem real de `perfect_lessons` com meta `> 1`, validação de níveis duplicados/base 0 XP e inicialização garantida do catálogo antes de conquistas customizadas.
- **Frontend**: invalidação do cache `['achievements']` ao concluir lição (`LessonRunnerPage.tsx`), rótulos em português no `AdminGamificationView.tsx` e pluralização de proteções no `StreakWidget`.
- **Qualidade**: `ruff` limpo, `pytest` 31/31 (`duogooses_test`), `tsc --noEmit`, `eslint` (0 erros), Vitest 32/32 e build PWA.

## [2026-12-02] Exclusão Segura de Instituições (Preservando Contas e Controlando Cursos)
- **Backend (`backend/app/modules/admin/routes.py`)**: adicionado `DELETE /api/v1/admin/organizations/<org_id>` (exclusivo de `platform_admin`) com guarda `409 ORG_HAS_DEPENDENCIES`, confirmação por nome/slug (`422`), revogação de convites pendentes, preservação integral de contas (`users`) e auditoria (`audit_logs`), modo `content_action="unlink"` (mover cursos/disciplinas/trilhas para Catálogo Global ou `target_organization_id`) e modo `content_action="delete_all"` (limpeza segura via `purge_lessons_runtime_refs` + `MasteryRecord`).
- **Frontend (`AdminOrganizationsView.tsx`)**: botão **Excluir** + modal mobile-first exibindo impacto exato em contas, cursos, disciplinas, trilhas e turmas, seletor de preservação/transferência vs. exclusão em cascata e confirmação digitada.
- **Qualidade**: `ruff` limpo, `pytest` 32/32 (`duogooses_test`), `tsc --noEmit`, `eslint` (0 erros), Vitest 33/33 e build PWA.

## [2026-12-01] Integração com Resend (E-mails Transacionais) na Central de Integrações
- **Backend (`backend/app/core/email.py`, `admin/routes.py`, `auth/routes.py`)**: serviço transacional Resend sem novas dependências de produção, chave de API criptografada em repouso via Fernet (`integration_configs`), validação ao vivo (suporte a Full Access + Sending Access), disparo de e-mail de teste e envio automático em convites de usuário, reset administrativo de acesso e recuperação de senha.
- **Frontend (`AdminIntegrationsView.tsx`)**: novo bloco mobile-first **Resend — E-mails Transacionais** em Administração → Integrações com chave mascarada, remetente, `Reply-To`, URL base, domínios verificados clicáveis, validação ao vivo e formulário de e-mail de teste.
- **Qualidade**: `ruff` limpo, `pytest` 29/29 (`duogooses_test`), `tsc --noEmit`, `eslint` (0 erros), Vitest 31/31 e build PWA.
