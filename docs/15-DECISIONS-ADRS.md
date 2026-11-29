# Registro de decisões arquiteturais (ADR)

Use ADR para decisões que alteram estrutura, dependências centrais, segurança, dados, deploy ou contratos.

## ADR-001 — Monólito modular Flask
- Status: CONFIRMADO
- Data: 2026-11-28
- Decisão: iniciar com um backend Flask modular dividido por domínios em `backend/app/modules/`, sem microsserviços.
- Motivo: menor custo operacional, transações ACID unificadas no PostgreSQL e alta velocidade de entrega.
- Consequência: manter limites claros entre Learning Engine, Gamification Engine e Adaptive Learning Engine, sem acoplamento direto de banco entre módulos fora de serviços de domínio.

## ADR-002 — React/Vite como frontend único
- Status: CONFIRMADO
- Decisão: React + Vite + TypeScript para web/PWA e futura base para Capacitor.
- Consequência: componentes responsivos mobile-first e adaptadores isolados para armazenamento, conectividade e APIs nativas.

## ADR-003 — PWA no MVP, Capacitor depois
- Status: CONFIRMADO
- Decisão: entregar PWA instalável no MVP; avaliar empacotamento Capacitor após validação.
- Consequência: lógica de domínio desacoplada de APIs de browser via camada `src/adapters/`.

## ADR-004 — PostgreSQL como banco principal
- Status: CONFIRMADO
- Decisão: PostgreSQL 16 como fonte de verdade persistente.
- Consequência: Redis atua apenas como cache, rate-limit store e broker de fila; nunca substitui persistência relacional.

## ADR-005 — XP separado de domínio
- Status: CONFIRMADO
- Decisão: gamificação e domínio acadêmico são modelos e serviços distintos.
- Consequência: ledger de XP (`xp_transactions`) e registros de domínio (`mastery_records`) evoluem independentemente.

## ADR-006 — Docker Compose e Dokploy
- Status: CONFIRMADO
- Decisão: containers orquestrados por Docker Compose e deploy via Dokploy/Traefik.
- Consequência: PostgreSQL e Redis ficam restritos à rede interna dos containers; sem Kubernetes nesta fase.

## ADR-007 — Estrutura de monorepo e versões estáveis da stack
- Status: CONFIRMADO
- Data: 2026-11-28
- Contexto: padronizar estrutura de repositório e versões estáveis compatíveis antes de implementar recursos de negócio.
- Decisão:
  - Monorepo com `backend/` (Python 3.12, Flask 3.1, Flask-Smorest/OpenAPI 3.1, Flask-JWT-Extended, SQLAlchemy 2.0, Alembic, psycopg 3, Pydantic 2, Argon2-cffi, Flask-Limiter, Gunicorn, Celery + Redis, Pytest, Ruff), `frontend/` (Node 24 LTS, React 19, TypeScript 5.8 strict, Vite 6, Tailwind CSS 4, Radix UI, Motion, Lucide React, dnd-kit, React Router 7, TanStack Query 5, Zustand 5, React Hook Form + Zod, TipTap, Recharts, KaTeX, vite-plugin-pwa + Workbox, idb, Vitest + Testing Library + Playwright) e `infra/` (Nginx, scripts de operação).
  - Nome comercial permanece `PENDENTE`; rótulo configurável via `VITE_APP_NAME` (padrão provisório de desenvolvimento: `DuoGooses`).
- Consequências: build reproduzível via lockfiles (`package-lock.json`, `pyproject.toml`), CI automatizado e zero acoplamento a uma disciplina piloto.

## ADR-008 — Autenticação JWT, Refresh Token rotativo e compatibilidade Web/Capacitor
- Status: CONFIRMADO
- Data: 2026-11-28
- Contexto: equilibrar proteção contra XSS/CSRF na web com futura compatibilidade Capacitor.
- Decisão:
  - Senhas com Argon2id (`argon2-cffi`).
  - Access JWT curto (15 minutos) enviado em `Authorization: Bearer <token>`, mantido apenas em memória no frontend (nunca em `localStorage`).
  - Refresh Token opaco/JWT de longa duração (14 dias), armazenado apenas como hash SHA-256 na tabela `refresh_tokens` com `family_id`, `revoked_at` e `replaced_by_id`.
  - Cada chamada a `/api/v1/auth/refresh` rotaciona o refresh token e invalida o anterior; se um token já rotacionado/revogado for reapresentado, toda a `family_id` é imediatamente revogada (detecção de reuso).
  - Na web, o refresh token é trafegado em cookie `HttpOnly`, `SameSite=Lax`, `Secure` (ativado em produção HTTPS via `COOKIE_SECURE=true`) protegido por validação CSRF double-submit (`X-CSRF-Token` + cookie legível `dg_csrf_token`). Para clientes nativos futuros (`X-Client-Platform: capacitor`) e testes de API explícitos, o endpoint aceita e retorna o refresh token no payload JSON de forma controlada.
- Consequências: refresh token inacessível a JS na web, proteção contra CSRF em cookies e transição limpa para Capacitor Secure Storage.

## ADR-009 — Multi-tenancy com isolamento obrigatório por `organization_id`
- Status: CONFIRMADO
- Data: 2026-11-28
- Contexto: suportar B2C (catálogo global) e B2B (instituições isoladas) na mesma base PostgreSQL.
- Decisão:
  - Tabelas multi-tenant carregam `organization_id` (UUID nullable). `NULL` indica catálogo global da plataforma acessível a estudantes B2C e instituições conforme visibilidade; valor não nulo pertence exclusivamente à organização proprietária.
  - Todo endpoint protegido resolve o contexto de autorização (`UserAccessContext`: papéis globais + memberships organizacionais) no servidor e aplica filtros explícitos de tenant nas consultas e mutações.
  - Nenhum `user_id` ou `organization_id` enviado pelo cliente é aceito sem verificação de vínculo e papel no servidor.
  - Testes automatizados negativos garantem que usuários da organização A nunca leiam ou alterem recursos da organização B.
- Consequências: isolamento auditável e simples de manter em ORM, mantendo porta aberta para PostgreSQL RLS em escala futura.

## ADR-010 — Identificadores UUIDv4 e timestamps UTC com timezone explícito
- Status: CONFIRMADO
- Data: 2026-11-28
- Decisão:
  - Chaves primárias de entidades de domínio usam UUIDv4 (`UUID(as_uuid=True)`).
  - Todas as datas persistidas são armazenadas em UTC (`TIMESTAMP WITH TIME ZONE`) e serializadas em ISO 8601 com sufixo `Z`.
  - Usuários e organizações possuem campo `timezone` IANA (padrão `America/Sao_Paulo`), usado explicitamente no cálculo de streak diário e meta diária.
- Consequências: IDs seguros contra enumeração e consistência global de calendário acadêmico.

## ADR-011 — Contrato polimórfico de atividades e versionamento editorial imutável
- Status: CONFIRMADO
- Data: 2026-11-28
- Decisão:
  - Hierarquia administrável pela interface: `Organization` (opcional) → `DegreeProgram` → `Subject` → `Unit` → `LearningPath` → `Module` → `Lesson` → `Activity`, com suporte a reordenação transacional por coluna `position` e vinculação a `Competency`.
  - Fluxo editorial explícito: `draft` → `in_review` → `approved` → `published` → `archived`.
  - Ao publicar uma lição, o sistema gera snapshots imutáveis em `lesson_versions` e `activity_versions`. Tentativas (`attempts`) referenciam sempre `lesson_version_id` e `activity_version_id`.
  - O payload de apresentação (`prompt`, `content_payload` JSONB) é armazenado e validado por Pydantic v2 por `activity_type` (`multiple_choice`, `true_false`, `matching`, `ordering`, `flashcard`, `fill_blank`), estritamente separado de `answer_key` (JSONB), que nunca é serializado em rotas de aluno antes da submissão.
- Consequências: histórico pedagógico imutável mesmo após revisões posteriores de conteúdo e zero vazamento de gabarito.

## ADR-012 — Regras iniciais configuráveis de Gamificação, Domínio e Revisão Espaçada
- Status: PROPOSTO (ativo no MVP, calibrável após piloto)
- Data: 2026-11-28
- Decisão:
  - **Gamificação**: `xp_transactions` é um ledger append-only com restrição única `(user_id, idempotency_key)`. Primeira resposta correta de uma atividade concede XP base por dificuldade (`easy=10`, `medium=15`, `hard=20`), conclusão de lição concede bônus único de `25 XP` (com bônus de precisão ≥80% de `+10 XP`). Repetição imediata na mesma janela (<12h) não concede XP duplicado (anti-farming); revisões espaçadas vencidas concedem `50%` do XP base. Níveis são derivados de `level_definitions`.
  - **Domínio (Mastery)**: mantido separadamente em `mastery_records` (`score` de `0.0` a `1.0`, `evidence_count`, `consecutive_correct`, `last_practiced_at`). Uma única atividade concluída não eleva domínio a `1.0`; o domínio usa média exponencial ponderada por dificuldade e exige múltiplas evidências (≥3) para atingir estágio `mastered` (≥0.85).
  - **Revisão espaçada**: `review_items` usa intervalos explícitos inspirados em SM-2 (`1d → 3d → 7d → 14d → 30d`), resetando para `1d` em erro e priorizando itens vencidos e competências com menor domínio.
- Consequências: separação estrita entre engajamento (XP) e competência real (Mastery).

## ADR-013 — Sincronização Offline Idempotente e Privacidade no Dispositivo
- Status: CONFIRMADO
- Data: 2026-11-28
- Decisão:
  - PWA em `vite-plugin-pwa` faz cache apenas de App Shell e assets estáticos; chamadas `/api/*` usam estratégia `NetworkOnly` no Service Worker para impedir vazamento de dados privados entre contas.
  - Downloads explícitos de lições e fila de submissões offline residem no IndexedDB (`idb`) atrás de `src/adapters/storage.ts`, segregados por `userId` e sem nenhum `answer_key`.
  - Cada evento offline carrega `client_event_id` (UUID). `POST /api/v1/sync/batch` processa eventos idempotentemente (retenção de 90 dias via tabela `sync_event_receipts`), revalida respostas contra a `activity_version_id` referenciada e retorna status individual (`accepted`, `duplicate`, `conflict`, `rejected`) sem descartar respostas do aluno.
  - O logout limpa imediatamente o IndexedDB do usuário, o cache do TanStack Query e o estado em memória.
- Consequências: uso offline confiável e seguro em dispositivos compartilhados, sem confiar no cliente para correção ou XP.

## ADR-014 — Abstração de Provedor de IA e Modo Assistido Seguro
- Status: CONFIRMADO
- Data: 2026-11-28
- Decisão:
  - Camada `app/modules/ai_tutor/providers.py` define interface `AIProvider` com implementação configurável para API compatível com OpenAI (`AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL`) e fallback local pedagógico determinístico (`LocalGroundedAIProvider`) quando nenhuma chave externa estiver configurada.
  - Prompts são montados apenas com o contexto da lição/atividade autorizada do tenant atual, com sanitização contra prompt injection e sem dados de outros alunos ou organizações.
  - Toda invocação registra métricas em `ai_interactions` e `ai_usage`. Sugestões de atividades para professores são salvas exclusivamente como `draft` com `ai_generated=true` e exigem revisão/aprovação antes da publicação.
- Consequências: zero custo surpresa, zero segredo hardcoded e supervisão editorial garantida.

## Pendências externas (não bloqueiam MVP técnico)
- Nome comercial definitivo, domínio de produção e identidade visual final (`PENDENTE`).
- Credenciais/acesso do servidor Dokploy, DNS e SMTP de produção (`PENDENTE`).
- Definição de storage S3 externo para uploads binários pesados (MVP suporta URLs seguras e validação de mídia; adapter pronto para S3) (`PENDENTE`).
- Política comercial/preços e revisão jurídica final de Termos/LGPD (`PENDENTE`).

## Template de novo ADR
### ADR-NNN — Título
- Status: PROPOSTO | APROVADO | REJEITADO | SUPERSEDIDO
- Data:
- Contexto:
- Opções consideradas:
- Decisão:
- Consequências:
- Riscos:
- Referências:

## ADR-015 — Arquitetura Flexível do Studio (Unidades Opcionais, Módulos Diretos e Trilhas Independentes)
- Status: CONFIRMADO
- Data: 2026-11-29
- Contexto: A hierarquia rígida de 5 níveis (`Subject → Unit → LearningPath → Module → Lesson`) exigia cadastros intermediários obrigatórios antes de criar uma lição, reduzindo a produtividade docente.
- Decisão:
  - `Module` passa a referenciar diretamente `subject_id` (obrigatório) e `unit_id` (opcional, `ON DELETE SET NULL`), permitindo módulos diretamente na disciplina ou agrupados em unidades opcionais.
  - `LearningPath` (Trilha de Aprendizagem) deixa de ser nível obrigatório da árvore curricular e passa a ser uma entidade independente com tabela de referência ordenada `learning_path_items` (`item_type = 'module' | 'lesson'`), sem duplicar conteúdo original.
  - Migration reversível `0006_flexible_modules_trails` preserva todos os IDs e converte vínculos legados `modules.learning_path_id` em entradas de `learning_path_items`.
  - O frontend `/builder` passa a operar em 4 ambientes full-width focados: Catálogo (`Meu Studio`), Gerenciador de Conteúdo (inspirado em Hotmart/Kiwify), Editor de Lições focado e Trilhas de Aprendizagem independentes.
- Consequências: criação de aulas em poucos cliques, compatibilidade preservada com dados existentes e trilhas reutilizáveis para o aluno em `/learn`.
