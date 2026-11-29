# Changelog do projeto

Mudanças relevantes em ordem cronológica inversa. Não registrar cada alteração trivial; registrar decisões, marcos, contratos e mudanças de comportamento.

## Unreleased

### 2026-11-28 — Autenticação JWT + Refresh rotativo, RBAC, Multi-tenancy e LGPD [RF-001..005, RF-080..082]
- Added: modelos e migration Alembic (`038996967862_identity_rbac_tenants`) para `users`, `roles`, `user_roles`, `refresh_tokens`, `password_reset_tokens`, `organizations`, `organization_memberships`, `classes`, `enrollments` e `audit_logs`.
- Added: endpoints `/api/v1/auth/*` com Argon2id, Access JWT curto, Refresh Token rotativo com detecção de reuso por família, cookies `HttpOnly` + CSRF double-submit e modo Capacitor.
- Added: endpoints `/api/v1/users/me*` (perfil, preferências, exportação e anonimização LGPD), `/api/v1/admin/users*`, `/api/v1/audit-logs` e `/api/v1/organizations/*` (membros, turmas e matrículas).
- Security: suíte de testes de isolamento cross-tenant e detecção de reuso de refresh token validada em PostgreSQL 16 (9/9 passando).

### 2026-11-28 — Fundação do monorepo, ADRs, Docker Compose, CI e PWA shell
- Added: estrutura monorepo (`backend/`, `frontend/`, `infra/`, `.github/workflows/ci.yml`).
- Added: Flask 3.1 app factory com OpenAPI (`/api/v1/openapi.json`), `/api/v1/health`, `/api/v1/ready`, logging JSON, Alembic, Celery e Dockerfile multi-stage.
- Added: React 19 + Vite 6 + TypeScript strict + Tailwind CSS 4 + `vite-plugin-pwa` + Nginx reverse proxy e ícones PWA originais.
- Added: `docker-compose.yml`, `docker-compose.dev.yml`, `docker-compose.dokploy.yml` e `.env.example`.
- Docs: registrados ADRs 007–014 em `docs/15-DECISIONS-ADRS.md` e atualizado guia de deploy em `docs/18-DEPLOYMENT-OPERATIONS.md`.

### Inicial
- Criada estrutura inicial de documentação de produto e engenharia.
- Stack proposta: React/Vite/TypeScript, Flask, PostgreSQL, Docker Compose e Dokploy.
- Requisito mobile-first, PWA e preparação futura para Capacitor.
- Memória portátil definida em `PROJECT_MEMORY.md`.
