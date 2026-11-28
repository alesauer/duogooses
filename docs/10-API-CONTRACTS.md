# Contratos da API

## Convenções
- Prefixo `/api/v1`.
- JSON UTF-8.
- OpenAPI como contrato verificável.
- Códigos HTTP semânticos.
- Paginação explícita.
- Erros padronizados com `code`, `message`, `details` e `request_id`.
- Datas em ISO 8601; persistência UTC.
- Não expor stack traces ao cliente.

## Domínios e rotas iniciais (proposta)
### Auth
- POST `/auth/register`
- POST `/auth/login`
- POST `/auth/refresh`
- POST `/auth/logout`
- POST `/auth/password/forgot`
- POST `/auth/password/reset`

### Usuário
- GET `/users/me`
- PATCH `/users/me`
- GET `/users/me/preferences`

### Acadêmico/conteúdo
- GET `/subjects`
- GET `/subjects/{subject_id}`
- GET `/learning-paths`
- GET `/learning-paths/{path_id}`
- GET `/lessons/{lesson_id}`

### Execução
- POST `/lesson-sessions`
- POST `/attempts`
- GET `/attempts/{attempt_id}`
- GET `/progress/me`

### Gamificação
- GET `/gamification/me`
- GET `/achievements`
- GET `/users/me/achievements`

### Professor/admin
- CRUD de disciplinas, unidades, trilhas, lições e atividades conforme permissões.
- POST `/content/{id}/submit-review`
- POST `/content/{id}/publish`

### Offline
- POST `/sync/batch`
- Requisições carregam `client_event_id`/idempotency key.
- Resposta informa eventos aceitos, rejeitados e conflitos.

## Segurança
- Nunca aceitar `user_id` do cliente como autoridade para dados próprios.
- Verificar tenant e papel em cada operação.
- Não retornar gabarito/answer key em endpoints de atividade antes da submissão.
- Rate limit em login, refresh e IA.
- Registrar operações sensíveis.

## Idempotência
Submissão de resposta, conclusão de lição, concessão de XP e sincronização devem suportar repetição segura. Definir chave e janela de retenção em ADR antes da implementação.

## Versionamento
Mudanças incompatíveis exigem nova versão ou período de compatibilidade documentado.
