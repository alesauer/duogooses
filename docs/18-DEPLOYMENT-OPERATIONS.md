# Deploy e operação — Docker Compose + Dokploy

## Princípios
- Deploy reproduzível.
- PostgreSQL e Redis não expostos publicamente.
- Persistência em volumes.
- Segredos configurados no Dokploy/environment, nunca no repositório.
- Healthchecks e logs.
- Backup fora do container e teste de restauração.
- Migrations executadas de forma controlada antes/na liberação da versão.

## Serviços previstos
- frontend: build React servido por Nginx.
- backend: Flask via Gunicorn.
- postgres: banco principal.
- redis: broker/cache quando necessário.
- worker: Celery worker quando tarefas assíncronas forem introduzidas.
- beat: scheduler, apenas se houver tarefas agendadas e uma única instância ativa.

## Rede
- Frontend e backend acessíveis via roteamento Dokploy/Traefik.
- PostgreSQL e Redis apenas em rede interna.
- Configurar domínios e certificados no Dokploy.
- Não assumir que `depends_on` garante readiness; usar healthchecks/retries.

## Domínios sugeridos
- `app.<dominio>`: frontend.
- `api.<dominio>`: backend.
Admin pode começar como rota protegida da aplicação.

## Deploy
1. CI valida lint, typecheck, testes e build.
2. Imagem é construída e identificada por versão/commit.
3. Configurar variáveis no Dokploy.
4. Executar backup antes de migrations de risco.
5. Executar migration controlada.
6. Atualizar serviços.
7. Rodar smoke tests.
8. Monitorar logs e métricas.
9. Ter procedimento de rollback.

## Variáveis
Criar `.env.example` sem valores secretos. Documentar nomes, finalidade e se são obrigatórias. Não registrar valores reais.

## Backups
- Definir frequência e retenção.
- Backup PostgreSQL consistente.
- Cópia externa à VPS.
- Criptografia.
- Teste periódico de restauração.
- Definir RPO/RTO após validar criticidade.

## Observabilidade
- Logs estruturados.
- Health endpoint.
- Monitoramento de disponibilidade.
- Rastreamento de exceções.
- Alertas de disco, memória, CPU e banco.
- Não logar tokens, senhas, conteúdo privado ou dados pessoais desnecessários.
