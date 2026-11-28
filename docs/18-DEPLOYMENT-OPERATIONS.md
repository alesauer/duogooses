# Deploy e operação — Docker Compose + Dokploy

## Princípios
- Deploy reproduzível com builds multi-stage (`backend/Dockerfile`, `frontend/Dockerfile`).
- PostgreSQL e Redis restritos à rede interna Docker (`internal: true`), sem exposição pública.
- Persistência em volumes nomeados (`duogooses_pgdata`, `duogooses_redisdata`).
- Segredos configurados exclusivamente no Dokploy / variáveis de ambiente, nunca no repositório.
- Healthchecks em todos os serviços críticos (`/api/v1/health`, `/api/v1/ready`, `/healthz`).
- Migrations executadas de forma controlada antes da subida da API (`alembic upgrade head`).

## Arquivos de infraestrutura
- `docker-compose.yml` — stack completa local (`frontend` na porta `3080`, `backend` em `127.0.0.1:5080`, `postgres`, `redis`, `worker`).
- `docker-compose.dev.yml` — override local para expor PostgreSQL (`127.0.0.1:5439`) e Redis (`127.0.0.1:6389`) apenas em loopback durante desenvolvimento.
- `docker-compose.dokploy.yml` — stack pronta para produção no Dokploy/Traefik com serviço dedicado `migrate` (`alembic upgrade head`), `COOKIE_SECURE=true`, sem exposição de portas de banco/cache.
- `.env.example` — referência de todas as variáveis de ambiente (sem valores secretos).

## Passo a passo de deploy no Dokploy
1. Criar projeto Compose no Dokploy apontando para este repositório GitHub e arquivo `docker-compose.dokploy.yml`.
2. Configurar as variáveis obrigatórias no painel do Dokploy:
   - `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`
   - `SECRET_KEY` (mínimo 32 caracteres aleatórios)
   - `JWT_SECRET_KEY` (mínimo 32 caracteres aleatórios distintos)
   - `CORS_ORIGINS` (ex.: `https://app.seudominio.com.br`)
   - `VITE_APP_NAME` (nome comercial quando definido)
   - Opcionais: `AI_PROVIDER`, `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL`, `SMTP_*`
3. Associar domínio/HTTPS no Dokploy ao serviço `frontend` (porta interna `80`). O Nginx encaminha `/api/*` para `backend:5000` na rede interna, evitando CORS cross-site e permitindo cookies `HttpOnly` + `Secure` + `SameSite=Lax`.
4. Executar deploy: o serviço `migrate` roda `alembic upgrade head` antes de `backend` e `worker` ficarem prontos.
5. Executar smoke tests pós-deploy:
   - `GET https://<dominio>/healthz` → `200 ok`
   - `GET https://<dominio>/api/v1/health` → `200 ok`
   - `GET https://<dominio>/api/v1/ready` → `200 ready` (`database: ok`, `redis: ok`)
   - Login, carregamento do catálogo, abertura do Content Builder e verificação de headers de segurança.

## Backup e restauração (PostgreSQL)
Antes de migrations de risco ou releases maiores:
```bash
docker compose exec -T postgres pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom > backup_$(date -u +%Y%m%dT%H%M%SZ).dump
```
Restauração validada em ambiente isolado:
```bash
docker compose exec -T postgres pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists < backup.dump
```
Armazenar backups criptografados fora da VPS e testar restauração periodicamente.

## Procedimento de rollback
1. Identificar commit/tag anterior estável no GitHub.
2. Caso a release inclua migration de schema, validar compatibilidade ou executar `alembic downgrade -1` (ou restaurar backup pré-deploy em caso de mudança destrutiva).
3. Reimplantar a revisão anterior no Dokploy e confirmar `/api/v1/ready` e logs.

## Observabilidade
- Logs estruturados em JSON com `request_id`, `method`, `path`, `status_code` e `duration_ms` (sem tokens, senhas ou PII).
- Healthchecks integrados nos Dockerfiles e Compose.
- Alertas de disco, memória, CPU e disponibilidade devem ser habilitados no ambiente de produção.
