# DuoGooses — Plataforma de Aprendizagem Gamificada

Plataforma SaaS mobile-first de aprendizagem gamificada para disciplinas de graduação, com arquitetura genérica (sem acoplamento a disciplina piloto), Content Builder visual completo, PWA instalável com suporte offline seguro e preparação para futuro empacotamento Capacitor.

> **Aviso:** `DuoGooses` é o nome provisório de trabalho (`Nome comercial` e domínio final permanecem configuráveis via `VITE_APP_NAME` / `.env`).

## Arquitetura do Monorepo

```text
├── backend/                # Monólito modular Python 3.12 + Flask 3.1 + SQLAlchemy 2 + Alembic
│   ├── app/                # App factory, core, módulos de domínio, CLI e Celery worker
│   ├── migrations/         # Migrations Alembic (PostgreSQL 16)
│   └── tests/              # Suite Pytest (unitários, integração PostgreSQL, segurança/tenant)
├── frontend/               # SPA/PWA React 19 + TypeScript strict + Vite 6 + Tailwind CSS 4
│   ├── public/icons/       # Ícones PWA originais
│   └── src/                # Design system, learning-ui, features, adaptadores offline/Capacitor
├── infra/                  # Configurações Nginx e suporte operacional
├── docs/                   # Documentação canônica de produto, arquitetura, ADRs e operação
├── docker-compose.yml      # Stack completa local (PostgreSQL/Redis em rede interna)
├── docker-compose.dev.yml  # Override local para expor DB/Redis apenas em 127.0.0.1
└── docker-compose.dokploy.yml # Stack pronta para produção no Dokploy/Traefik
```

## Execução rápida com Docker Compose

```bash
cp .env.example .env
docker compose up -d --build
docker compose exec backend alembic upgrade head
```

- Aplicação web / PWA: `http://localhost:3080`
- API OpenAPI / Swagger UI: `http://localhost:3080/api/v1/docs` (ou `http://localhost:5080/api/v1/docs`)
- Healthcheck API: `http://localhost:3080/api/v1/health`

### Carregar dados demonstrativos (opcional)

A instalação inicia **vazia** de disciplinas acadêmicas por padrão. Para demonstração e testes locais, execute:

```bash
docker compose exec backend python -m app.cli seed-demo
```

## Desenvolvimento local

### Banco e Redis (isolados em localhost)
```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres redis
```

### Backend
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate | Linux/macOS: source .venv/bin/activate
pip install -e ".[dev]"
alembic upgrade head
ruff check .
pytest -v
```

### Frontend
```bash
cd frontend
npm ci
npm run typecheck
npm run lint
npm test
npm run build
npm run dev
```

## Documentação obrigatória

1. [`AGENTS.md`](AGENTS.md) — regras e autonomia do projeto.
2. [`PROJECT_MEMORY.md`](PROJECT_MEMORY.md) — memória canônica e decisões.
3. [`docs/00-INDEX.md`](docs/00-INDEX.md) — índice completo da documentação.
4. [`docs/15-DECISIONS-ADRS.md`](docs/15-DECISIONS-ADRS.md) — ADRs arquiteturais.
5. [`docs/16-SESSION-HANDOFF.md`](docs/16-SESSION-HANDOFF.md) — passagem de contexto entre sessões.
