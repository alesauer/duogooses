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
  - Migrations `0005_studio_lesson_settings`, `0006_flexible_modules_trails` e `0007_course_studio_hierarchy` aplicadas e validadas.
  - Navegação hierárquica estrita full-width: **Nível 1 — Meu Studio** (catálogo exclusivo de Cursos, sem misturar disciplinas) → **Nível 2 — Gerenciamento do Curso** (5 abas: Visão Geral, Disciplinas Cards/Tabela, Trilhas de Aprendizagem multi-disciplina, Professores, Configurações) → **Nível 3 — Studio da Disciplina** (unidades opcionais, módulos diretos, editor focado de lições e trilhas independentes sem duplicação).
- **Fase 9 (Refinamento Funcional e de Experiência do Studio — Fases 1..8) — CONFIRMADO**:
  - Contadores mutuamente exclusivos (`Todos === Publicados + Rascunhos + Arquivados`) no catálogo de cursos e na aba Disciplinas, com status do curso independente do resumo de disciplinas.
  - Administração de trilhas no nível do curso enriquecida (`subject_count`, `module_count`, `lesson_count`, `estimated_minutes`, `updated_at`, pré-visualização fiel do aluno, publicar/arquivar) e aba Trilhas somente informativa no Studio da Disciplina (`GET /api/v1/builder/subjects/<id>/referenced-trails`).
  - Autosave confiável com confirmação do servidor (`Salvando...`, `Salvo às HH:MM`, `Alterações não salvas`, `Reconectando...`, `Conflito de versão`), controle de concorrência otimista (`expected_updated_at` → `409 VERSION_CONFLICT`), recuperação local via IndexedDB (`draftRecoveryStore.ts`) e diálogo seguro ao sair com alterações pendentes.
  - Editor de lições evoluído com 3 modos de largura (`Confortável`, `Ampla`, `Foco`), menu `+ Bloco` em portal Radix (nunca cortado), modais sem `window.prompt` (imagem com alt/legenda/tamanho, vídeo, áudio, material, link, fórmula KaTeX com preview em tempo real, bloco de código com linguagem e botão copiar na visão do aluno), desfazer/refazer, mover/duplicar/excluir bloco atual e barra contextual de tabela.
  - Organização de módulos e lições com numeração automática (`Módulo 01`, `001`, `002`...) recalculada após reordenação, métricas por módulo (publicadas, rascunhos, duração total, % completo) e duplicação de módulo com escolha (*com conteúdo e atividades* vs. *somente estrutura* via `include_content`).
  - Publicação e versionamento com pré-validação estruturada (`GET /api/v1/builder/lessons/<id>/validation`), histórico imutável de versões publicadas (`GET /api/v1/builder/lessons/<id>/versions`), publicação explícita de módulo com resumo prévio (`POST /api/v1/builder/modules/<id>/publish`) e pré-visualização responsiva do aluno (Desktop / Tablet / Celular) sem conceder XP.
  - Assistente de criação de conteúdo com IA mantido fora de escopo nesta rodada conforme instrução explícita.
  - Validado: Backend `ruff` + `pytest` (`23/23`), Frontend `tsc --noEmit` + `eslint` + Vitest (`14/14`) + `vite build` PWA, e stack Docker Compose + `infra/smoke_test.py`.
- **Fase 10 (Exclusão Segura de Cursos, Editor Visual/HTML/Vídeos e Visuais de Módulos na Trilha — `accbfbb`..`74137c5`) — CONFIRMADO**:
  - **Exclusão segura de cursos (`accbfbb`)**: corrigido loop `arquivado ⇄ rascunho` ao tentar excluir curso com disciplinas vinculadas em `CoursesCatalogView.tsx`; adicionado suporte a exclusão definitiva em cascata restrita a admin (`DELETE /api/v1/builder/degree-programs/<id>?force=true`) com limpeza de referências de runtime (`purge_lessons_runtime_refs`), log de auditoria e checkbox explícito de confirmação em `CoursesCatalogView.tsx` e `CourseDetailView.tsx`.
  - **Revisão completa do Editor de Conteúdo, Modo HTML e Vídeos (`7ba9ca9`, `f45b97a`, `4d12d42`, `08484bb`)**:
    - Adicionados estilos completos `.rich-content` em `frontend/src/index.css` (Tailwind v4 não usa `@tailwindcss/typography`), tornando H2/H3, listas, citações, blocos de código, tabelas, links, iframes e placeholders visíveis e fiéis.
    - Corrigida perda de foco da toolbar (`onMouseDown` com `preventDefault`), sincronização de seleção (`onSelectionUpdate`/`onTransaction`), preservação do histórico Undo/Redo (`lastEmittedRef`), inserção estruturada de nós TipTap e barra contextual de bloco de código (linguagem + botão *Sair do código*).
    - Adicionado seletor `Visual | HTML` na toolbar do `RichTextEditor.tsx` (com prévia ao vivo lado a lado e botão *Converter para Visual*) e opção `+ Bloco → Colar / Converter HTML` (inserir no cursor ou substituir tudo) com sanitização.
    - Corrigido bug na pré-visualização onde pares de cifrão de moeda (`R$ 0,00` ... `R$ 50,00`) faziam a regex KaTeX engolir tags HTML: o parser em `MathText.tsx` agora tokeniza HTML e aplica regras estritas estilo Pandoc apenas em texto fora de tags e fora de `<pre>`/`<code>`, além de salvar rascunho pendente antes de abrir o preview em tela cheia.
    - Criado `frontend/src/utils/safeHtml.ts` (`toTrustedVideoEmbedUrl`, `sanitizeLessonHtml`) com allowlist estrita de incorporação de vídeo via `<iframe>` (`YouTube`, `Vimeo`, `Loom`, `Google Drive`), nó TipTap `VideoEmbed` no editor e player responsivo 16:9 no editor e no preview/aluno.
  - **Visuais de Módulos na Trilha estilo Duolingo (`35784e5`, `74137c5`)**:
    - Migration aditiva e reversível `0008_module_visuals.py` adicionando `emoji`, `illustration_key` e `image_url` (validado `https?://`) na tabela `modules` (`ModuleUpdate` + serialização completa no Studio e na trilha do aluno).
    - Criados `frontend/src/components/learning-ui/ModuleVisual.tsx` (16 ilustrações SVG originais DuoGooses, 32 emojis curados e 4 bancos de imagens gratuitos sugeridos: unDraw, Storyset, Open Peeps, Unsplash) e `frontend/src/features/builder/ModuleVisualModal.tsx`, acionado pelo botão **Visual / Emoji** ao lado de cada módulo no `SubjectManagerView.tsx`.
    - Layout mobile-first em grade de 2 colunas em `LearningPath.tsx` (`grid-cols-[minmax(0,1fr)_88px]` / `grid-cols-[88px_minmax(0,1fr)]`, expandindo para `124px` em `sm:`) garantindo que o visual/emoji do módulo permaneça **ao lado** das lições tanto em telas mobile quanto em desktop.
  - **Qualidade validada**: Backend `ruff check app migrations tests` sem erros e `pytest -v tests/test_studio.py` (`6/6` no banco isolado `duogooses_test`; suíte completa `23/23` validada na Fase 9); Frontend `npm run typecheck`, `npm run lint` (0 erros; 4 avisos não bloqueantes `react-refresh/only-export-components` em `ModuleVisual.tsx`), Vitest **`20/20`** (com polyfill `getClientRects` em `frontend/src/test/setup.ts`) e `vite build` PWA no container Docker.
  - **Nota operacional Windows**: `backend/.venv/Scripts/alembic.exe` pode ser bloqueado pelo Controle de Aplicativos do Windows; executar migrations via `docker compose exec -T backend alembic upgrade head` ou `.\.venv\Scripts\python.exe -m alembic`.
- **Fase 11 (Ganso IA — Configuração de Provedores OpenAI, Gemini e DeepSeek com Validação e Criptografia em Repouso) — CONFIRMADO**:
  - Dependência `cryptography>=44.0.0,<46.0` (Apache-2.0/BSD-3-Clause, PyCA) adicionada ao `backend/pyproject.toml` para criptografia autenticada Fernet (`backend/app/core/crypto.py`, prefixo `enc:v1:`) das chaves de API em repouso, com derivação via `AI_ENCRYPTION_KEY` (opcional) ou `SECRET_KEY`.
  - Migration aditiva e reversível `0009_ai_provider_settings.py` criando a tabela `ai_provider_settings` (armazenando provedor/modelo ativo e configurações criptografadas por provedor em `provider_configs_json`, preservando chaves ao alternar entre provedores).
  - Suporte completo e unificado para os 3 provedores em `backend/app/modules/ai_tutor/providers.py`: **OpenAI** (`gpt-4o-mini`, `gpt-4.1-mini`, `gpt-4o`), **Google Gemini** (`gemini-2.5-flash`, `gemini-2.5-pro`, `gemini-2.0-flash`, enviando chave apenas via header `x-goog-api-key`) e **DeepSeek** (`deepseek-chat`, `deepseek-reasoner`), com `generate_text`, `explain_error`, `suggest_activities` (sempre rascunho + fallback seguro local) e `validate_provider_api_key` (checagem leve sem consumo de tokens via `GET /models`).
  - Endpoints restritos exclusivamente a `platform_admin`: `GET /api/v1/ai/settings` (nunca expõe chave bruta, apenas máscara), `PUT /api/v1/ai/settings` e `POST /api/v1/ai/settings/validate` (com rate limit e auditoria sem segredos).
  - Bloco **Ganso IA** em `ProfilePage.tsx` (`GansoAISettingsCard.tsx`), visível apenas para `platform_admin`, com combobox de modelo (OpenAI, Gemini, DeepSeek), campo texto para chave de API com alternância de visibilidade, indicador de chave salva mascarada, botão **Checar e validar chave**, **Salvar configuração** e **Remover chave**.
  - Validado: Backend `ruff check app migrations tests` limpo + `pytest` **`24/24`** no banco isolado `duogooses_test`; Frontend `tsc --noEmit` + `eslint` (0 erros) + Vitest **`22/22`**.
- **Fase 12 (Reorganização Mobile-First de Perfil, Administração da Plataforma e Conteúdos Baixados) — CONFIRMADO**:
  - **Separação estrita de responsabilidades**:
    - **Perfil (`/profile`, `/profile/:section`, `/profile/achievements`)** exclusivamente pessoal em 4 áreas (**Minha conta**, **Preferências**, **Gamificação** com página dedicada `Ver todas as conquistas`, e **Privacidade e segurança** com exportação LGPD, sessões ativas e modal de confirmação reforçada para encerramento de conta). Zero configuração de IA e zero sincronização offline no Perfil.
    - **Administração (`/admin`, `/admin/:section`)** separada e restrita a administradores (`platform_admin` e `org_admin`, oculta para alunos/professores e bloqueada no backend): **Visão geral**, **Inteligência Artificial (Ganso IA)** com cards separados para OpenAI, Google Gemini e DeepSeek + status de provedor ativo + chaves criptografadas mascaradas, **Usuários e permissões**, **Instituições**, **Configurações da plataforma** e **Auditoria**.
    - **Estudar → Conteúdos baixados (`/learn/downloads`)**: toda a gestão offline (lições baixadas no IndexedDB, espaço estimado, conexão, última sincronização, pendências e botão Sincronizar) transferida do Perfil para Estudar preservando dados e fila idempotente.
  - **Backend**: adicionados `POST /api/v1/users/me/change-password`, `GET/DELETE /api/v1/users/me/sessions`, verificação opcional de senha no `DELETE /api/v1/users/me`, validação de esquema de `avatar_url` e metadados de progresso somente leitura no `GET /api/v1/users/me/achievements` (sem alterar regras de XP ou exigir migration).
  - **Navegação mobile-first**: barra inferior limitada a até 5 alvos confortáveis + drawer `Mais` com `env(safe-area-inset-bottom)` para áreas secundárias (`Builder`, `Docente`, `Administração`, `Conteúdos baixados`); Perfil e Administração usam lista-para-tela no smartphone e abas verticais no desktop.
  - **Qualidade validada**: Backend `ruff` limpo + `pytest` **`25/25`** no banco isolado `duogooses_test`; Frontend `tsc --noEmit`, `eslint` (0 erros), Vitest **`26/26`** e build PWA no Docker (checagem visual em Chrome multi-viewport pendente de Chrome com depuração remota ativa).
- **Fase 13 (Evolução Completa do Módulo de Administração SaaS — Mobile First) — CONFIRMADO**:
  - Migration aditiva e reversível `0010_admin_platform_evolution.py`: `users.status` + `users.last_login_at`, metadados completos em `organizations` (`trade_name`, `identifier`, `cnpj`, `logo_url`, `contact_email`, `contact_phone`, `status`, `settings_json`), tabela `user_invites` (fluxo de convite temporário 72h sem senha pré-definida + `POST /api/v1/auth/accept-invite`), tabela `gamification_settings` (versionada e integrada ao motor de XP/streak no backend) + `level_definitions.description` + `achievements.is_active/display_order`, tabela `platform_settings` e domínio de integrações (`integration_configs`, `commercial_product_mappings` preparado para Kiwify).
  - Novo blueprint modular `backend/app/modules/admin/` (`/api/v1/admin/*`):
    - **Dashboard real (`GET /api/v1/admin/dashboard`)**: KPIs agregados do PostgreSQL, distribuição de usuários por perfil (Donut Recharts), atividades recentes, convites pendentes, status de IA e integrações, com isolamento multi-tenant.
    - **Usuários & Permissões CRUD (`/api/v1/admin/users*`)**: busca, filtros (instituição, papel, status, período), ordenação, paginação server-side, tabela desktop + cards mobile, wizard `+ Novo usuário` em 4 abas (`Dados`, `Papéis`, `Cursos`, `Resumo`), drawer de detalhes com ações (editar, suspender/reativar, enviar/reenviar convite com link copiável, redefinir acesso, anonimizar LGPD) e travas anti-elevação de privilégio e anti-auto-suspensão.
    - **Instituições CRUD (`/api/v1/admin/organizations*`)**: criação/edição com unicidade de `slug`/`identifier`, suspensão/arquivamento sem apagar dados, página de detalhes em 6 abas (`Visão geral`, `Usuários`, `Cursos`, `Configurações`, `Administradores`, `Auditoria`) e isolamento multi-tenant validado.
    - **Gamificação Admin (`/api/v1/admin/gamification*`)**: 4 sub-abas (`XP`, `Níveis`, `Streak`, `Conquistas`) alterando regras versionadas e auditadas no servidor sem perder XP/conquistas existentes.
    - **Central de Configurações (`/api/v1/admin/platform-settings`) & Integrações (`/api/v1/admin/integrations`)**: categorias rotuladas (`Disponível`/`Planejada`) e arquitetura conceitual **Kiwify → Mapeamento Comercial → Curso → Acesso do Aluno** preparada.
    - **Auditoria aprimorada (`GET /api/v1/audit-logs`)**: filtros por categoria, operação, período, ator e instituição com nomes resolvidos e diffs antes/depois.
  - **Qualidade validada**: Backend `ruff` limpo + `pytest` **`27/27`** (incluindo `test_admin_module.py` + chain completa `0001..0010` em `duogooses_test`); Frontend `tsc --noEmit`, `eslint` (0 erros), Vitest **`30/30`** (incluindo `AdminModule.test.tsx`) e build PWA no Docker.
- **Fase 14 (Auditoria e Blindagem End-to-End Multi-Tenant: Instituições, Professores e Alunos) — CONFIRMADO**:
  - **Suspensão/arquivamento de instituição efetivo (`backend/app/core/security.py`)**: `load_access_context` passa a carregar `OrganizationMembership.organization` e excluir instituições inativas/suspensas/arquivadas de `ctx.org_roles` (bloqueando imediatamente acesso operacional de alunos/professores sem apagar dados), mantendo `ctx.managed_org_ids` para que o `org_admin` ainda visualize/audite sua instituição suspensa em `/admin/organizations`. Usuários com `status == "suspended"` também são bloqueados diretamente no carregamento de contexto (`401`).
  - **Isolamento de escopo global (`organization_id=None`)**: autores não-`platform_admin` vinculados a instituições (`all_org_roles`) não podem criar/editar/publicar conteúdo global; ao omitir `organization_id` na criação/importação de cursos ou disciplinas com vínculo único, o backend (`backend/app/modules/content/routes.py`) e o Studio (`CoursesCatalogView.tsx`) vinculam automaticamente à instituição do autor.
  - **Vínculo efetivo de professores (`DegreeProgramTeacher` / `SubjectTeacher`)**: adicionada guarda `ensure_teacher_can_edit_subject` em `backend/app/modules/content/service.py` e aplicada em todas as rotas de edição do Builder (disciplina, competências, unidades, trilhas, módulos, lições, atividades e submissão editorial): quando há docentes explicitamente atribuídos ao curso/disciplina, outro professor da mesma instituição (não criador e não vinculado) recebe `403`, enquanto docentes atribuídos e administradores editam normalmente.
  - **Analytics zero-leak (`backend/app/modules/analytics/routes.py`)**: eliminados fallbacks `scoped_user_ids or [ctx.user_id]` e filtros ignorados em listas vazias (tentativas, tendência diária, maestria de competências e conclusões) para que tenants vazios retornem estritamente zeros sem vazamento de escopo.
  - **Desvinculação de membros + UI Multi-Tenant**: adicionado `DELETE /api/v1/organizations/<org_id>/members/<user_id>` (com auditoria e trava anti-auto-desvinculação para não-`platform_admin`), controles completos de edição de **Instituições & papéis por instituição** e **Cursos vinculados** no drawer de edição do `AdminUsersView.tsx`, e formulário **Vincular usuário existente** + botão **Desvincular** na aba Usuários do `AdminOrganizationsView.tsx`.
  - **Qualidade validada**: Backend `ruff` limpo + `pytest` **`28/28`** em `duogooses_test` (novo teste `test_multi_tenant_hardening_suspended_org_teacher_binding_analytics_and_member_unlink`); Frontend `tsc --noEmit`, `eslint` (0 erros), Vitest **`30/30`** e build PWA no Docker com 100% dos dados do banco `duogooses` preservados.
- **Fase 15 (Integração Resend para E-mails Transacionais em Administração → Integrações) — CONFIRMADO**:
  - Serviço transacional `backend/app/core/email.py` sem dependências extras (HTTPS via `urllib.request` para `https://api.resend.com`), reutilizando `integration_configs` (`provider="resend"`, sem migration) e criptografia Fernet (`enc:v1:`) de `backend/app/core/crypto.py` para armazenar a chave de API em repouso.
  - Endpoints exclusivos de `platform_admin` em `backend/app/modules/admin/routes.py`: `GET /api/v1/admin/integrations` (retornando bloco `resend` com chave mascarada), `PUT /api/v1/admin/integrations/resend`, `POST /api/v1/admin/integrations/resend/validate` (compatível com chaves `Full Access` listando domínios verificados e chaves `Sending Access`) e `POST /api/v1/admin/integrations/resend/test-email`.
  - Disparo automático integrado aos fluxos reais quando Resend está ativo: criação de usuário com convite (`POST /admin/users`), reenvio de convite (`POST /admin/users/<id>/invite`), redefinição administrativa de acesso (`POST /admin/users/<id>/reset-access`) e recuperação de senha (`POST /auth/password/forgot`).
  - Bloco mobile-first **Resend — E-mails Transacionais** adicionado no topo de `frontend/src/features/admin/AdminIntegrationsView.tsx` com toggle de ativação, campo de chave com máscara/remover, remetente (`from_name`, `from_email`, `reply_to`, `app_base_url`), detecção de domínios verificados, validação de conexão e formulário **Enviar e-mail de teste**.
  - **Qualidade validada**: Backend `ruff` limpo + `pytest` **`29/29`** (`duogooses_test`); Frontend `tsc --noEmit`, `eslint` (0 erros), Vitest **`31/31`** e build PWA no Docker; chave de teste validada ao vivo contra Resend (`Sending Access`, remetente `noreply@mail.gooses.cc`) e salva criptografada apenas no banco local `duogooses` (nunca versionada no Git).
- **Fase 15 (Integração Resend — E-mails Transacionais em Administração → Integrações) — CONFIRMADO**:
  - **Serviço de e-mail (`backend/app/core/email.py`)**: integração nativa via HTTPS (`urllib.request`, sem novas dependências de produção) com a API REST do Resend (`GET /domains`, `POST /emails`), criptografia em repouso da chave de API com Fernet (`enc:v1:`) na tabela `integration_configs` (`provider="resend"`, sem migration adicional), suporte a chaves **Full Access** e **Sending Access** (`restricted_api_key`), e templates HTML responsivos da marca DuoGooses.
  - **Endpoints administrativos (`backend/app/modules/admin/routes.py`, restritos a `platform_admin`)**: `GET /api/v1/admin/integrations` (retorna estado seguro mascarado do Resend), `PUT /api/v1/admin/integrations/resend` (salva chave criptografada, remetente, Reply-To, URL base e status ativo), `POST /api/v1/admin/integrations/resend/validate` (validação ao vivo + descoberta de domínios verificados) e `POST /api/v1/admin/integrations/resend/test-email` (envio de e-mail de teste real), todos auditados sem exposição de segredos.
  - **Disparo automático conectado**: convites de novos usuários (`POST /api/v1/admin/users` e `POST /api/v1/admin/users/<id>/invite`), redefinição administrativa (`POST /api/v1/admin/users/<id>/reset-access`) e esqueci minha senha (`POST /api/v1/auth/password/forgot`) passam a disparar e-mails reais via Resend quando a integração está ativa.
  - **Frontend Mobile-First (`frontend/src/features/admin/AdminIntegrationsView.tsx`)**: bloco dedicado **Resend — E-mails Transacionais** na Central de Integrações com switch de ativação, chave de API mascarada com mostrar/ocultar e remover, remetente/Reply-To/URL base, lista clicável de domínios verificados, validação ao vivo e sub-bloco de **Enviar e-mail de teste**.
  - **Qualidade validada**: Backend `ruff` limpo + `pytest` **`29/29`** em `duogooses_test`; Frontend `tsc --noEmit`, `eslint` (0 erros), Vitest **`31/31`** e build PWA no Docker; integração local configurada e validada ao vivo com o domínio verificado `mail.gooses.cc` (sem segredos no repositório).
- **Fase 16 (Upload Seguro de Logotipos — Plataforma e Instituições) — CONFIRMADO**:
  - **Backend (`backend/app/modules/admin/routes.py`, `backend/app/config.py`, `backend/Dockerfile`)**:
    - `POST /api/v1/admin/uploads/logo` (`platform_admin`/`org_admin`, rate-limit 30/min): validação estrita de tamanho (≤ 2 MB) e **magic bytes** (aceita apenas PNG, JPG, WebP e GIF — rejeita SVG/HTML/disfarçados para evitar XSS), gera nome aleatório `logo_<uuid>.<ext>`, grava em `UPLOAD_DIR/logos` (volume nomeado persistente `duogooses_uploads:/app/uploads` em `docker-compose.yml` e `docker-compose.dokploy.yml`) e audita `admin.logo_uploaded`.
    - `GET /api/v1/admin/uploads/logos/<filename>`: serve o logotipo com regex estrita anti-traversal, `X-Content-Type-Options: nosniff` e cache imutável. `_validate_http_url` aceita tanto URLs externas `https?://` quanto caminhos internos `/api/v1/admin/uploads/logos/...`.
  - **Frontend (`frontend/src/api/client.ts`, `LogoUploader.tsx`, `AdminPlatformSettingsView.tsx`, `AdminOrganizationsView.tsx`)**:
    - `apiFetch` agora suporta `FormData` nativamente; criado componente reutilizável mobile-first `LogoUploader` (pré-visualização, envio por toque ou arrastar-e-soltar, remover e opção secundária de URL externa).
    - Integrado em **Configurações da plataforma**, modal **Nova instituição** e aba **Configurações** da instituição, com exibição real da imagem do logotipo nos cards e cabeçalho de instituições.
  - **Qualidade validada**: Backend `ruff` limpo + `pytest` **`30/30`** (`duogooses_test`); Frontend `tsc --noEmit`, `eslint` (0 erros), Vitest **`32/32`** e build PWA no Docker.
- **Fase 17 (Auditoria e Correção Completa do Motor de Gamificação) — CONFIRMADO**:
  - **11 correções reais no motor e na UI de Gamificação** (`backend/app/modules/gamification/service.py`, `gamification/routes.py`, `learning/service.py`, `admin/routes.py`, `LessonRunnerPage.tsx`, `AdminGamificationView.tsx`, `GamificationWidgets.tsx`):
    1. Enforced `xp_daily_cap` (limite diário de XP no fuso do aluno) em `award_xp_idempotent` para XP de estudo (`apply_daily_cap=True`), preservando bônus de conquista/missão/streak.
    2. Conectado `xp_streak_bonus`: concedido automaticamente 1x/dia local (`source_type="streak_bonus"`, idempotente) ao estender sequência para `≥ 2` dias.
    3. Substituído `freeze_tokens=1` hardcoded por `streak_default_freezes` configurado no Admin.
    4. Enforced `streak_min_xp_per_day` (`enforce_min_xp=True` nas chamadas de aprendizagem): respostas erradas com `0 XP` não ativam mais o dia de streak.
    5. Respeitados `Achievement.is_active` e `Achievement.display_order` no motor de desbloqueio e em `/users/me/achievements` (conquistas inativas não desbloqueiam nem aparecem se bloqueadas, mas conquistas já desbloqueadas pelo aluno permanecem sempre visíveis).
    6. Corrigida avaliação de conquistas `perfect_lessons` com meta `> 1` (conta sessões concluídas com `score_pct >= 100.0`).
    7. `GET /api/v1/gamification/me` passa a calcular `streak.current` efetivo em tempo real (mostra `0` se a sequência foi quebrada por ausência de >2 dias ou >1 dia sem freeze, preservando `longest`).
    8. Validação em `PUT /api/v1/admin/gamification/levels` contra níveis duplicados e `min_xp != 0` no nível inicial, além de `ensure_gamification_catalog()` antes de criar conquistas customizadas ou editar níveis.
    9. `LessonRunnerPage.tsx` invalida cache `['achievements']` ao concluir lição e usa fallback seguro `0` para streak; `AdminGamificationView.tsx` exibe critérios em português e `StreakWidget` pluraliza `proteção`/`proteções`.
  - **Qualidade validada**: Backend `ruff` limpo + `pytest` **`31/31`** em `duogooses_test` (novo teste completo `test_gamification_full_rules_daily_cap_streak_freeze_bonus_min_xp_and_achievements`); Frontend `tsc --noEmit`, `eslint` (0 erros), Vitest **`32/32`** e build PWA no Docker.
- **Fase 18 (Exclusão Segura de Instituições com Diagnóstico de Cursos e Contas) — CONFIRMADO**:
  - **Backend (`backend/app/modules/admin/routes.py`)**:
    - `GET /api/v1/admin/organizations/<org_id>` passou a retornar `classes_count`, `enrollments_count` e `trails_count` no `summary` para transparência total antes da exclusão.
    - `DELETE /api/v1/admin/organizations/<org_id>` (exclusivo de `platform_admin`):
      - **Contas de usuários (`users`) e histórico de auditoria (`audit_logs`) NUNCA são apagados**: apenas os vínculos `organization_memberships` são removidos (preservando contas, XP, conquistas e vínculos em outras instituições) e convites pendentes são revogados.
      - Instituição vazia exclui diretamente; se possuir vínculos sem `content_action`, bloqueia com `409 ORG_HAS_DEPENDENCIES` detalhando contadores e exige confirmação por nome/slug (`422 CONFIRMATION_REQUIRED`).
      - Suporta `content_action="unlink"` (padrão seguro: move cursos, disciplinas, competências e trilhas para outra `target_organization_id` ou para o Catálogo Global `None`) e `content_action="delete_all"` (purga segura via `purge_lessons_runtime_refs` + `MasteryRecord` evitando erros de FK em tentativas/sessões).
  - **Frontend (`AdminOrganizationsView.tsx`, `endpoints.ts`, `types.ts`)**: botão **Excluir** (visível apenas para `platform_admin`) abrindo modal mobile-first com resumo de impacto (contas preservadas vs. cursos/disciplinas/trilhas/turmas), escolha entre preservar/transferir ou excluir conteúdo em cascata e confirmação digitando nome/slug.
  - **Qualidade validada**: Backend `ruff` limpo + `pytest` **`32/32`** (`duogooses_test`); Frontend `tsc --noEmit`, `eslint` (0 erros), Vitest **`33/33`** e build PWA no Docker.
- **Fase 15 (Integração Transacional Resend na Central de Integrações) — CONFIRMADO**:
  - **Serviço de e-mail transacional (`backend/app/core/email.py`)**: integração direta com a API REST do Resend (`https://api.resend.com`, zero dependências adicionais de produção) com armazenamento criptografado da chave de API via Fernet (`enc:v1:`) na tabela `integration_configs` (`provider="resend"`), validação ao vivo compatível com chaves `Full Access` (listando domínios verificados) e `Sending Access`, templates HTML responsivos da marca DuoGooses e fallback opcional via variáveis de ambiente (`RESEND_API_KEY`, `RESEND_FROM_NAME`, `RESEND_FROM_EMAIL`, `APP_PUBLIC_URL`).
  - **Endpoints administrativos (`@require_roles("platform_admin")`)**: `GET /api/v1/admin/integrations` (expondo bloco `resend` sem nunca retornar a chave bruta), `PUT /api/v1/admin/integrations/resend`, `POST /api/v1/admin/integrations/resend/validate` e `POST /api/v1/admin/integrations/resend/test-email`, todos auditados sem exposição de segredos.
  - **Fluxos automáticos conectados**: convites de novos usuários (`POST /api/v1/admin/users`, `POST /api/v1/admin/users/<id>/invite`), redefinição administrativa de acesso (`POST /api/v1/admin/users/<id>/reset-access`) e recuperação de senha (`POST /api/v1/auth/password/forgot`).
  - **Frontend Mobile-First (`AdminIntegrationsView.tsx`)**: novo bloco **Resend — E-mails Transacionais** na área Administração → Integrações com toggle de ativação, campo de chave de API mascarada/oculta + remover chave, remetente (`from_name`/`from_email`), `reply_to`, `app_base_url`, chips clicáveis de domínios verificados, botão **Validar conexão**, **Salvar configuração** e disparo de **Enviar e-mail de teste**.
  - **Qualidade validada**: Backend `ruff` limpo + `pytest` **`29/29`** em `duogooses_test`; Frontend `tsc --noEmit`, `eslint` (0 erros), Vitest **`31/31`** e build PWA no Docker com 100% dos dados de `duogooses` preservados.
- **Política obrigatória de preservação de dados locais (`CONFIRMADO`)**:
  - Os dados criados pelo responsável no banco principal `duogooses` (volume Docker `postgres_data`) devem ser **sempre preservados** entre alterações, rebuilds e testes.
  - **Nunca** executar `pytest`, `TRUNCATE`, `docker compose down -v` ou resets destrutivos contra o banco principal `duogooses`.
  - A suíte `pytest` (`backend/tests/conftest.py`) usa exclusivamente um banco isolado (`duogooses_test`, criado automaticamente se ausente) e possui trava que recusa executar contra qualquer banco cujo nome não contenha `test`.
  - Em atualizações, aplicar apenas migrations aditivas/reversíveis (`alembic upgrade head`) e `docker compose up -d --build` sem remover volumes.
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
