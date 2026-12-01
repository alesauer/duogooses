# Segurança, privacidade e LGPD

## Autenticação
- Hash de senha Argon2id recomendado.
- Access JWT de curta duração.
- Refresh token rotativo e revogável.
- Avaliar cookie HttpOnly/Secure/SameSite para web.
- Se usar cookie, implementar proteção CSRF.
- Capacitor pode exigir estratégia de armazenamento/troca de token distinta; não assumir que o fluxo web serve sem adaptação.

## Autorização
- RBAC e verificação de tenant no servidor (`backend/app/core/security.py`).
- Menor privilégio.
- Testes negativos para acesso cruzado entre organizações.
- Ações administrativas auditadas (`audit_logs`).

### Papéis (tipos de usuário) — `CONFIRMADO`

Um usuário pode possuir **papéis globais** (`user_roles`) e/ou **papéis por organização** (`organization_memberships`, com `status = 'active'`). No auto-cadastro (`POST /api/v1/auth/register`), o papel padrão atribuído é `student`.

| Slug | Nome | Escopo | Resumo do papel |
|---|---|---|---|
| `platform_admin` | Administrador da Plataforma | Global | Governança total da plataforma, de todos os usuários/papéis, organizações, auditoria e catálogo. |
| `org_admin` | Administrador Institucional | Organizacional (ou catálogo global se atribuído globalmente) | Gestão completa da(s) sua(s) organização(ões), membros, turmas, aprovação/publicação/exclusão de conteúdo e auditoria da organização. |
| `teacher` | Professor / Autor | Organizacional (ou catálogo global se atribuído globalmente) | Criação e edição de cursos/disciplinas/módulos/lições/trilhas/atividades no Studio, envio para revisão, gestão de turmas/matrículas e painel docente. |
| `student` | Estudante | Padrão (B2C) e/ou Organizacional (B2B) | Execução de trilhas, lições, atividades, revisões adaptativas, gamificação, offline/sync e gestão da própria conta (LGPD). |

> **Isolamento multi-tenant (`CONFIRMADO`)**: `platform_admin` tem acesso global. `org_admin`, `teacher` e `student` enxergam apenas conteúdos públicos (`organization_id IS NULL`) e recursos pertencentes às organizações em que possuem vínculo ativo.

### Matriz de permissões implementadas — `CONFIRMADO`

| Área / Permissão | `platform_admin` | `org_admin` | `teacher` | `student` |
|---|:---:|:---:|:---:|:---:|
| **Conta própria e LGPD** (perfil, preferências, exportar dados, anonimizar/excluir própria conta) | Sim | Sim | Sim | Sim |
| **Jornada de estudo** (ver catálogo publicado, iniciar/concluir lições, tentativas, XP, domínio, revisões, offline/sync) | Sim | Sim | Sim | Sim |
| **Tutor IA — explicar erro e ver próprio consumo** (`/api/v1/ai/explain-error`, `/usage/me`) | Sim | Sim | Sim | Sim |
| **Acessar Studio (`/builder`) e Painel Docente (`/teacher`)** | Sim | Sim | Sim | Não |
| **Criar, editar, duplicar, reordenar, exportar/importar conteúdo** (cursos, disciplinas, unidades, trilhas, módulos, lições, atividades) | Sim (global) | Sim (sua org) | Sim (sua org) | Não |
| **Pré-visualizar lição/trilha, validar publicação e ver histórico de versões** | Sim | Sim (sua org) | Sim (sua org) | Não |
| **Enviar conteúdo para revisão editorial** (`submit-review`) | Sim | Sim (sua org) | Sim (sua org) | Não |
| **Sugerir atividades com IA** (`/api/v1/ai/suggest-activities`, sempre rascunho) | Sim | Sim (sua org) | Sim (sua org) | Não |
| **Aprovar, rejeitar, publicar, arquivar ou restaurar conteúdo** (disciplinas, módulos, lições, status de cursos/trilhas) | Sim (global) | Sim (sua org) | Não | Não |
| **Excluir cursos** (incluindo cascata `?force=true`) **e excluir disciplinas** | Sim (global) | Sim (sua org) | Não | Não |
| **Definir professores vinculados a cursos e disciplinas** (`PUT .../teachers`) | Sim (global) | Sim (sua org) | Não | Não |
| **Analytics e relatórios docentes** (`/api/v1/analytics/overview`, `/classes/<id>`) | Sim (global) | Sim (sua org) | Sim (sua org) | Não |
| **Listar turmas da própria organização** (`GET /organizations/<id>/classes`) | Sim (todas) | Sim (sua org) | Sim (sua org) | Sim (sua org) |
| **Criar turmas, listar membros e matricular alunos** (`POST .../classes`, `GET .../members`, `GET/POST .../enrollments`) | Sim (global) | Sim (sua org) | Sim (sua org) | Não |
| **Criar organização** (`POST /organizations`) | Sim | Sim | Não | Não |
| **Editar organização e adicionar/gerir membros** (`PATCH /organizations/<id>`, `POST .../members`) | Sim (global) | Sim (sua org) | Não | Não |
| **Consultar logs de auditoria** (`GET /api/v1/audit-logs`) | Sim (todos) | Sim (sua org) | Não | Não |
| **Dashboard e gestão de usuários com escopo** (`/api/v1/admin/dashboard`, `/api/v1/admin/users*`) | Sim (global) | Sim (sua org; sem `platform_admin`) | Não | Não |
| **Gestão completa de instituições e detalhes** (`/api/v1/admin/organizations*`) | Sim (criar + gerir todas) | Sim (gerir sua org) | Não | Não |
| **Configurar Ganso IA, Gamificação, Plataforma e Integrações** (`/api/v1/ai/settings*`, `/api/v1/admin/gamification*`, `/platform-settings`, `/integrations`) | Sim | Não | Não | Não |
| **Alterar papéis globais** (`PATCH /admin/users/<id>/roles`) | Sim | Não | Não | Não |

> **Regra de validação**: as verificações no frontend (`isAuthorUser`, `isAdminPublisher` em `frontend/src/stores/authStore.ts`) servem apenas para UX/navegação; toda autorização é revalidada obrigatoriamente no backend (`@require_auth`, `@require_roles` e métodos de `UserAccessContext`).
>
> **Invariantes multi-tenant (CONFIRMADO)**:
> - Instituições suspensas ou arquivadas (`is_active=False` ou `status != "active"`) têm o acesso operacional imediatamente bloqueado para alunos e professores (`ctx.org_roles`), sem exclusão de dados; o `org_admin` mantém acesso gerencial (`ctx.managed_org_ids`) para auditoria/acompanhamento.
> - Usuários vinculados a instituições (não-`platform_admin`) não podem criar, editar ou publicar conteúdo global (`organization_id=None`).
> - Quando professores são explicitamente atribuídos a um curso (`DegreeProgramTeacher`) ou disciplina (`SubjectTeacher`), apenas docentes vinculados, o criador ou administradores podem editar o conteúdo (`ensure_teacher_can_edit_subject`).
> - Relatórios de analytics (`GET /api/v1/analytics/overview`) garantem zero vazamento em tenants sem alunos, lições ou atividades.
> - Desvinculação de membro (`DELETE /api/v1/organizations/<org_id>/members/<user_id>`) revoga imediatamente o acesso do usuário aos conteúdos daquela instituição e gera evento de auditoria.

## Dados
- Minimização e finalidade explícita.
- Política de retenção.
- Exportação e exclusão conforme obrigações legais.
- Evitar dados sensíveis em logs.
- Criptografia em trânsito e proteção de backups.
- Controle de acesso a arquivos privados.

## IA
- Não enviar dados pessoais desnecessários.
- Não misturar contexto de diferentes organizações/alunos.
- Definir retenção e fornecedor.
- Limitar conteúdo de entrada e saída.
- Tratar prompt injection em materiais importados como conteúdo não confiável.
- Registrar consumo/custo sem armazenar dados além do necessário.

## PWA/offline
- Cache público e privado separados.
- Limpar dados locais no logout quando apropriado.
- Não cachear respostas de API privadas indiscriminadamente.
- Proteger dados em dispositivos compartilhados.
- Sincronização autenticada e idempotente.

## Operação
- Segredos no gerenciador de variáveis do Dokploy, nunca no Git.
- PostgreSQL e Redis sem exposição pública.
- Atualizar imagens e dependências.
- Backup criptografado e teste de restauração.
- Rate limiting e monitoramento.
- Plano de resposta a incidentes.

## Pendências legais
Revisar política de privacidade, termos, base legal, contratos com instituições, direitos autorais de conteúdo e eventual tratamento de dados de menores com assessoria apropriada.
