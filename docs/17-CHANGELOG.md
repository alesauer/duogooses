# Changelog do projeto

Mudanças relevantes em ordem cronológica inversa. Não registrar cada alteração trivial; registrar decisões, marcos, contratos e mudanças de comportamento.

## Unreleased

### 2026-11-28 — Content Builder completo, fluxo editorial e versionamento imutável [RF-010..014, RF-020..029]
- Added: migration `0002_content_builder` (`degree_programs`, `subjects`, `competencies`, `units`, `learning_paths`, `modules`, `lessons`, `lesson_versions`, `activities`, `activity_versions`).
- Added: API `/api/v1/builder/*` para criar, editar, duplicar, reordenar transacionalmente (drag-and-drop), importar e exportar JSON toda a hierarquia acadêmica sem disciplina piloto fixa.
- Added: contratos validados por Pydantic v2 para 6 tipos de atividade (`multiple_choice`, `true_false`, `matching`, `ordering`, `flashcard`, `fill_blank`).
- Added: fluxo editorial `draft → in_review → approved → published → archived` com snapshots imutáveis `lesson_versions` e `activity_versions`, além de pré-visualização antes da publicação.
- Security: catálogo do aluno (`/api/v1/subjects*`, `/api/v1/lessons/*`) nunca serializa `answer_key` (caso crítico #4) e respeita isolamento multi-tenant.

### 2026-11-28 — Autenticação JWT, Refresh rotativo, RBAC, Multi-tenancy e LGPD [RF-001..005, RF-080..082]
- Added: migration `0001_identity_rbac_tenants` e rotas `/api/v1/auth/*`, `/api/v1/users/me*`, `/api/v1/organizations*`, turmas, matrículas e `/api/v1/audit-logs`.
- Security: Argon2id, access JWT curto, refresh token rotativo com detecção de reuso de família, CSRF double-submit e isolamento multi-tenant verificado.

### 2026-11-28 — Fundação do monorepo, ADRs, Docker Compose, CI e PWA shell
- Added: estrutura monorepo (`backend/`, `frontend/`, `infra/`, `.github/workflows/ci.yml`), Docker Compose local/Dokploy e ADRs 007–014.
