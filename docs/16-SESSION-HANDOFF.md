# Session Handoff

Data: 2026-12-02 (Exclusão Segura de Instituições com Diagnóstico de Vínculos)

## Estado Atual (CONFIRMADO)

- **Exclusão Segura de Instituições (`DELETE /api/v1/admin/organizations/<id>`) — CONFIRMADO**:
  - **Regra de integridade**: contas de usuários (`users`) e auditoria (`audit_logs`) **nunca são excluídas**; apenas `organization_memberships` desta instituição são removidos, convites pendentes revogados e turmas/matrículas encerradas.
  - **Cursos/disciplinas/trilhas**: quando houver vínculos, o endpoint exige confirmação por nome/slug (`409`/`422`) e oferece 2 modos explícitos: `content_action="unlink"` (preserva conteúdo movendo para outra `target_organization_id` ou Catálogo Global) ou `content_action="delete_all"` (exclusão em cascata segura com `purge_lessons_runtime_refs` + `MasteryRecord`).
  - **Frontend (`AdminOrganizationsView.tsx`)**: botão **Excluir** (exclusivo de `platform_admin`) + modal mobile-first com impacto detalhado, seletor de destino de cursos e confirmação digitada.
  - **Qualidade verificada**: Backend `ruff` limpo + `pytest` **`32/32`** (`duogooses_test`); Frontend `tsc --noEmit`, `eslint` (0 erros), Vitest **`33/33`** e build PWA no Docker.

- **Auditoria & Correção Completa da Gamificação — CONFIRMADO**:
  - Conectadas integralmente ao motor (`backend/app/modules/gamification/service.py` + `routes.py` + `learning/service.py` + `admin/routes.py`) todas as regras configuradas no Admin: **limite diário de XP (`xp_daily_cap`)**, **bônus por sequência (`xp_streak_bonus`)**, **XP mínimo diário para contar streak (`streak_min_xp_per_day`)**, **freezes padrão (`streak_default_freezes`)**, **conquistas ativas/inativas e ordenação (`is_active`/`display_order`)**, **contagem real de `perfect_lessons` com meta > 1**, **cálculo em tempo real de streak quebrado**, **validação de níveis (sem duplicados e nível inicial em 0 XP)** e **inicialização segura do catálogo antes de criar conquista customizada**.
  - Frontend: invalidação de `['achievements']` ao concluir lição em `LessonRunnerPage.tsx`, rótulos em português no `AdminGamificationView.tsx` e pluralização correta no `StreakWidget`.
  - **Qualidade verificada**: Backend `ruff` limpo + `pytest` **`31/31`** (`duogooses_test`); Frontend `tsc --noEmit`, `eslint` (0 erros), Vitest **`32/32`** e build PWA no Docker.

- **Upload Seguro de Logotipos (Plataforma e Instituições) — CONFIRMADO**:
  - **Backend**: `POST /api/v1/admin/uploads/logo` (≤ 2 MB, validação por magic bytes PNG/JPG/WebP/GIF, nome aleatório seguro, auditoria) + `GET /api/v1/admin/uploads/logos/<filename>` (`nosniff`, cache imutável, regex estrita) com volume persistente `duogooses_uploads:/app/uploads` em `docker-compose.yml` e `docker-compose.dokploy.yml`.
  - **Frontend**: `apiFetch` com suporte nativo a `FormData`, componente mobile-first `LogoUploader.tsx` (upload por toque/drag-and-drop, prévia, remover e opção recolhível de URL externa) integrado em `AdminPlatformSettingsView.tsx` e `AdminOrganizationsView.tsx` (criação, edição e exibição real do logotipo nos cards/cabeçalho).
  - **Qualidade verificada**: Backend `ruff` limpo + `pytest` **`30/30`** (`duogooses_test`); Frontend `tsc --noEmit`, `eslint` (0 erros), Vitest **`32/32`** e build PWA no Docker.

- **Integração Resend (E-mails Transacionais) — CONFIRMADO**:
  - **Backend (`backend/app/core/email.py` + `backend/app/modules/admin/routes.py` + `backend/app/modules/auth/routes.py`)**:
    - Persistência criptografada em repouso (`enc:v1:` Fernet) em `integration_configs` (`provider="resend"`), sem exigir migration adicional e sem dependências externas novas.
    - Endpoints exclusivos de `platform_admin`: `PUT /api/v1/admin/integrations/resend`, `POST /api/v1/admin/integrations/resend/validate` (suporta chaves `Full Access` listando domínios verificados e chaves `Sending Access`) e `POST /api/v1/admin/integrations/resend/test-email`.
    - Disparo automático via Resend (quando ativo) nos convites de usuário (`POST /admin/users`, `POST /admin/users/<id>/invite`), redefinição de acesso (`POST /admin/users/<id>/reset-access`) e esqueci minha senha (`POST /auth/password/forgot`).
  - **Frontend (`AdminIntegrationsView.tsx`)**:
    - Bloco completo **Resend — E-mails Transacionais** na seção **Administração → Integrações** com switch de ativação, chave mascarada + mostrar/ocultar/remover, nome e e-mail remetente, `Reply-To`, URL base, domínios verificados clicáveis, **Validar conexão**, **Salvar configuração** e **Enviar e-mail de teste**.
  - **Qualidade verificada**: Backend `ruff` limpo + `pytest` **`29/29`** (`duogooses_test`); Frontend `tsc --noEmit`, `eslint` (0 erros), Vitest **`31/31`** e build PWA no Docker (`http://localhost:3080`) com banco `duogooses` preservado.

- **Auditoria & Blindagem End-to-End Multi-Tenant (Tenants, Instituições, Professores e Alunos) — CONFIRMADO**:
  - **Instituições suspensas/arquivadas bloqueiam acesso operacional**: `load_access_context` (`backend/app/core/security.py`) exclui orgs inativas de `ctx.org_roles` (alunos/professores recebem `403` imediatamente e recuperam acesso ao reativar, preservando dados), mantendo `ctx.managed_org_ids` para `org_admin` inspecionar/auditar sua org em `/admin/organizations`. Usuários com `status == "suspended"` recebem `401` imediato.
  - **Isolamento global + auto-vinculação de tenant**: usuários institucionais (não-`platform_admin`) não podem editar/publicar conteúdo global (`organization_id=None`); criação/importação de cursos e disciplinas sem `organization_id` vincula automaticamente à instituição do autor (`content/routes.py` + `CoursesCatalogView.tsx`).
  - **Vínculo docente efetivo (`DegreeProgramTeacher`/`SubjectTeacher`)**: `ensure_teacher_can_edit_subject` (`content/service.py`) aplicado a todas as rotas de autoria de disciplina, competências, unidades, trilhas, módulos, lições, atividades e revisão editorial.
  - **Analytics zero-leak (`analytics/routes.py`)**: corrigido vazamento em tenants com 0 alunos/0 atividades/0 lições (tentativas, tendência, maestria e conclusões retornam estritamente zeros).
  - **Gestão completa de vínculos na UI & API**: `DELETE /api/v1/organizations/<org_id>/members/<user_id>` + edição de instituições/papéis/cursos no `AdminUsersView.tsx` + vincular/desvincular membro na aba Usuários do `AdminOrganizationsView.tsx`.
  - **Qualidade verificada**: Backend `ruff` limpo + `pytest` **`28/28`** (`duogooses_test`); Frontend `tsc --noEmit`, `eslint` (0 erros), Vitest **`30/30`** e build PWA no Docker (`http://localhost:3080`) com 100% dos dados em `duogooses` preservados.
  - **Contas locais de teste no banco `duogooses`**: `admin@duogooses.edu.br` (`AdminDemo123!`, `platform_admin`), `gestor@duogooses.edu.br` (`GestorDemo123!`, `org_admin`), `prof@duogooses.edu.br` (`ProfDemo123!`, `teacher`) e `aluno@duogooses.edu.br` (`AlunoDemo123!`, `student`).

- **Módulo de Administração SaaS Completo (`/admin/*` + `backend/app/modules/admin/`) — CONFIRMADO**:
  - **Migration `0010_admin_platform_evolution.py`**: aditiva e reversível (aplicada no banco preservado `duogooses`), adicionando `users.status/last_login_at`, metadados/status em `organizations`, `user_invites`, `gamification_settings`, `platform_settings`, `integration_configs` e `commercial_product_mappings` (Kiwify-ready).
  - **8 Seções Administrativas Mobile-First (`AdminPage.tsx`, `max-w-7xl` no desktop, lista-para-tela no smartphone)**:
    1. **Visão geral (`AdminDashboardView.tsx`)**: KPIs reais do PostgreSQL, gráfico Donut Recharts de usuários por perfil, atividades recentes, convites pendentes, status de IA e integrações.
    2. **Usuários (`AdminUsersView.tsx`)**: busca/filtros/ordenação/paginação server-side, tabela desktop + cards mobile, wizard `+ Novo usuário` em 4 abas com convite temporário 72h (`POST /api/v1/auth/accept-invite` em `AuthPage.tsx`), drawer de detalhes e ações completas com isolamento multi-tenant e anti-elevação de privilégio.
    3. **Instituições (`AdminOrganizationsView.tsx`)**: CRUD completo com unicidade de `slug`/`identifier`, suspensão/arquivamento sem apagar dados e página de detalhes em 6 abas (`Visão geral`, `Usuários`, `Cursos`, `Configurações`, `Administradores`, `Auditoria`).
    4. **Gamificação (`AdminGamificationView.tsx`)**: 4 abas (`XP`, `Níveis`, `Streak`, `Conquistas`) persistidas no PostgreSQL e consumidas pelo motor de gamificação no backend com versionamento e auditoria.
    5. **Inteligência Artificial (`AdminAISettingsView.tsx`)**: OpenAI, Google Gemini e DeepSeek com chaves criptografadas, validação ao vivo, erros registrados e mapa de funcionalidades do Gateway IA.
    6. **Integrações (`AdminIntegrationsView.tsx`)**: central com fluxo conceitual Kiwify preparado (`Produto Kiwify → Mapeamento Comercial → Curso DuoGooses → Disciplinas e Trilhas → Acesso do Aluno`), SMTP e S3.
    7. **Configurações (`AdminPlatformSettingsView.tsx`)**: central categorizada com persistência real (`Geral`, `Segurança`, `Limites IA`) e rótulos transparentes (`Disponível` vs `Planejada`).
    8. **Auditoria (`AdminAuditView.tsx`)**: filtros por categoria, operação, período e instituição, paginação server-side, nomes resolvidos e diffs expansíveis.
  - **Qualidade verificada**: Backend `ruff` limpo + `pytest` **`27/27`** em `duogooses_test`; Frontend `tsc --noEmit`, `eslint` (0 erros), Vitest **`30/30`** e build PWA no Docker.

- **Reorganização Arquitetural de Perfil, Administração e Conteúdos Baixados — CONFIRMADO**:
  - **Perfil (`/profile`, `/profile/:section`, `/profile/achievements`) — Estritamente Pessoal**:
    - 4 áreas organizadas (`ProfileAccountSection`, `ProfilePreferencesSection`, `ProfileGamificationSection`, `ProfilePrivacySection` + `AchievementsPage`): **Minha conta** (avatar, nome, e-mail somente leitura, ID, cadastro, alteração de senha), **Preferências** (meta diária XP, fuso horário, switches acessíveis com feedback `Salvando...` / `Salvo` / `Erro ao salvar`), **Gamificação** (resumo compacto + página dedicada `Ver todas as conquistas` com filtros `Todas`, `Desbloqueadas`, `Em progresso`, `Bloqueadas`), e **Privacidade e segurança** (exportar JSON LGPD, sessões ativas reais e modal de confirmação reforçada para encerrar conta).
    - Removidos do Perfil: Ganso IA e Offline & Sincronização.
  - **Administração (`/admin`, `/admin/:section`) — Somente Administradores (`RequireAdmin` + RBAC backend)**:
    - `AdminPage.tsx` com **Visão geral**, **Inteligência Artificial (`AdminAISettingsView.tsx`)** com cards dedicados para **OpenAI**, **Google Gemini** e **DeepSeek** (modelo, chave criptografada mascarada, validar conexão, salvar/ativar, remover chave, provedor ativo), **Usuários e permissões (`AdminUsersView.tsx`)**, **Instituições (`AdminOrganizationsView.tsx`)**, **Configurações da plataforma (`AdminPlatformSettingsView.tsx`)** e **Auditoria (`AdminAuditView.tsx`)**.
  - **Estudar → Conteúdos baixados (`/learn/downloads`)**:
    - `DownloadedContentPage.tsx` com status da conexão, espaço estimado, pendências, última sincronização (`lastSyncedAt`), lista de lições offline do IndexedDB, botão Sincronizar e remoção de downloads — preservando todos os dados locais.
  - **Navegação mobile-first (`Navigation.tsx`, `AppShell.tsx`)**:
    - Menu desktop com `Início`, `Estudar`, `Revisar`, `Builder`, `Docente`, `Perfil` e `Administração` (somente admins).
    - Menu mobile com até 5 itens + drawer `Mais` com safe-area iOS (`env(safe-area-inset-top/bottom)`).
  - **Backend**:
    - Novos endpoints sem migration: `POST /api/v1/users/me/change-password`, `GET /api/v1/users/me/sessions`, `DELETE /api/v1/users/me/sessions/<id>`, verificação opcional de senha em `DELETE /api/v1/users/me`, validação de `avatar_url` e campos de progresso somente leitura em `GET /api/v1/users/me/achievements`.
    - Qualidade verificada: `ruff check app migrations tests` limpo; `pytest` **`25/25`** no banco isolado `duogooses_test`.
  - **Frontend**:
    - Qualidade verificada: `npm run typecheck`, `npm run lint` (0 erros), `npm test` (**`26/26`** passando) e build PWA no Docker.

- **Ganso IA — Infraestrutura Multi-Provedor e Criptografia em Repouso — CONFIRMADO**:
  - **Backend**:
    - Migration aditiva/reversível `0009_ai_provider_settings.py` (tabela `ai_provider_settings`) + `backend/app/core/crypto.py` (criptografia Fernet `enc:v1:` em repouso via `cryptography`, máscara `mask_api_key`).
    - `backend/app/modules/ai_tutor/providers.py`: suporte unificado para **OpenAI**, **Google Gemini** (`x-goog-api-key`) e **DeepSeek**, validação leve de chave (`validate_provider_api_key`), resolução automática de provedor ativo (`get_ai_provider()` lendo DB → env → fallback local) e método base `generate_text` pronto para futuras features de IA.
    - `backend/app/modules/ai_tutor/routes.py`: `GET /api/v1/ai/settings`, `PUT /api/v1/ai/settings` e `POST /api/v1/ai/settings/validate` protegidos exclusivamente com `@require_roles("platform_admin")` e auditoria sem exposição de segredos.
    - Qualidade verificada: `ruff check app migrations tests` sem erros; `pytest` **`24/24`** no banco isolado `duogooses_test`.
  - **Frontend**:
    - `GansoAISettingsCard.tsx` renderizado em `ProfilePage.tsx` apenas para `isPlatformAdmin(user)`: combobox de modelo (OpenAI, Google Gemini, DeepSeek), campo texto para chave de API, botão **Checar e validar chave**, **Salvar configuração** e **Remover chave**.
    - Qualidade verificada: `npm run typecheck`, `npm run lint` (0 erros) e `npm test` (**`22/22`** testes passando).

- **Refinamento Funcional do Studio + Editor HTML/Vídeos + Visuais de Módulos na Trilha (concluído e no `origin/main` até `238c485`)**:
  - Hierarquia aprovada preservada: **Meu Studio (Cursos) → Curso (5 abas) → Disciplina → Unidades (opcionais) → Módulos → Lições → Atividades**, com **Trilhas de Aprendizagem** independentes no nível do Curso.
  - **Assistente de IA para criação de conteúdo** deliberadamente **não desenvolvido** nesta rodada (etapa futura).
  - **Backend**:
    - Migrations aplicadas até `0008_module_visuals` (`modules.emoji`, `modules.illustration_key`, `modules.image_url` com validação `https?://`).
    - `GET /api/v1/builder/catalog`: rollups mutuamente exclusivos (`published_subject_count`, `archived_subject_count`, `subject_count`) independentes do status do curso.
    - `DELETE /api/v1/builder/degree-programs/<id>?force=true`: exclusão definitiva em cascata restrita a admin com limpeza segura de referências de runtime (`purge_lessons_runtime_refs`) e auditoria (corrigindo o loop `arquivado ⇄ rascunho`).
    - `GET /api/v1/builder/trails` + `GET /api/v1/builder/subjects/<id>/referenced-trails`: métricas completas e visualização informativa na disciplina.
    - `PATCH /api/v1/builder/lessons/<id>`: concorrência otimista via `expected_updated_at` (`409 VERSION_CONFLICT`).
    - `POST /api/v1/builder/duplicate`: `include_content: bool = True` para duplicar módulos com conteúdo ou somente estrutura.
    - `GET /api/v1/builder/lessons/<id>/validation`, `GET /api/v1/builder/lessons/<id>/versions` e `POST /api/v1/builder/modules/<id>/publish`.
    - Qualidade verificada: `ruff check app migrations tests` sem erros; `pytest -v tests/test_studio.py` **6/6** no banco isolado `duogooses_test` (suíte completa `23/23` validada na Fase 9).
  - **Frontend**:
    - `CoursesCatalogView.tsx` e `CourseDetailView.tsx`: contadores consistentes, arquivamento separado de exclusão e exclusão em cascata com checkbox explícito.
    - `TrailsManagerView.tsx` e `SubjectTrailsInfoView.tsx`: métricas completas das trilhas, pré-visualização do aluno e visão informativa na disciplina.
    - `useAutosave.ts`, `draftRecoveryStore.ts` e `ContentBuilderPage.tsx`: autosave confirmado pelo servidor, recuperação em IndexedDB, flush antes do preview em tela cheia e diálogos Radix seguros.
    - `RichTextEditor.tsx`, `LessonEditorPane.tsx`, `MathText.tsx` e `utils/safeHtml.ts`:
      - Estilos `.rich-content` completos em `index.css` (Tailwind v4), 3 modos de largura, menu `+ Bloco` em portal Radix, modais sem `window.prompt`, desfazer/refazer protegido, mover/duplicar/excluir bloco, barra contextual de código/tabela e preview responsivo.
      - Seletor `Visual | HTML` com prévia ao vivo + botão *Converter para Visual* e modal `+ Bloco → Colar / Converter HTML`.
      - Parser KaTeX seguro fora de tags HTML e `<pre>`/`<code>` (imune a moeda `R$`).
      - Incorporação segura de vídeo via `<iframe>` com allowlist (`YouTube`, `Vimeo`, `Loom`, `Google Drive`) e nó TipTap `VideoEmbed`.
    - `SubjectManagerView.tsx`, `ModuleVisual.tsx`, `ModuleVisualModal.tsx` e `LearningPath.tsx`:
      - Numeração automática, métricas por módulo, modal de duplicação/publicação e botão **Visual / Emoji** em cada módulo (16 SVGs originais DuoGooses, 32 emojis, URL de imagem externa e sugestões de bancos gratuitos).
      - Exibição mobile-first em grade 2 colunas no `LearningPath.tsx` mantendo o visual/emoji **ao lado** das lições em mobile e desktop.
    - Qualidade verificada: `npm run typecheck`, `npm run lint` (0 erros; 4 avisos não bloqueantes `react-refresh/only-export-components` em `ModuleVisual.tsx`), `npm test` (**20/20 testes passando**) e `vite build` PWA.
  - **Infra / Docker & Persistência de Dados (`CONFIRMADO`)**:
    - Stack Docker Compose em execução (`http://localhost:3080` frontend, `http://127.0.0.1:5080` backend, `postgres` 16, `redis`, `worker`) preservando o volume `postgres_data` e todos os dados criados pelo responsável no banco `duogooses`.
    - **Regra obrigatória**: `pytest` roda exclusivamente contra o banco isolado `duogooses_test` (trava anti-destruição em `backend/tests/conftest.py`); nunca executar `pytest`, `TRUNCATE`, `seed-demo` destrutivo ou `docker compose down -v` contra `duogooses`.
    - Nota Windows: executar Alembic dentro do container (`docker compose exec -T backend alembic upgrade head`) ou com `.\.venv\Scripts\python.exe -m alembic` caso `alembic.exe` seja bloqueado pelo Controle de Aplicativos do Windows.
    - Contas demo locais: `admin@duogooses.edu.br` (`AdminDemo123!`), `prof@duogooses.edu.br` (`ProfDemo123!`), `aluno@duogooses.edu.br` (`AlunoDemo123!`).

## Próximos Passos (PENDENTE)

- Quando o responsável autorizar a etapa futura: projetar e implementar o assistente de criação de conteúdo com IA (fora de escopo nesta entrega).
- Para deploy em produção via Dokploy: fornecer domínio/DNS e credenciais do ambiente (`docker-compose.dokploy.yml` pronto).
