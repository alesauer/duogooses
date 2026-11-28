# Modelo conceitual de dados

Este documento é conceitual; não substitui schema SQL ou migrations.

## Identidade
- users
- roles
- permissions
- user_roles
- refresh_tokens/sessions (conforme estratégia de auth)

## Multi-tenancy e acadêmico
- organizations
- organization_memberships
- degree_programs
- subjects/courses
- classes
- enrollments

## Conteúdo
- content_owners
- content_licenses
- units
- learning_paths
- modules
- lessons
- lesson_versions
- competencies
- content_competencies

## Atividades
- activities
- activity_versions
- activity_options
- activity_pairs
- activity_items
- rubrics (futuro)
Os payloads específicos podem usar JSONB quando apropriado, com validação por tipo. Não criar uma tabela diferente para cada tipo de questão sem avaliar necessidade.

## Execução e aprendizagem
- lesson_sessions
- attempts
- attempt_answers
- progress_records
- mastery_records
- review_items
- review_sessions

## Gamificação
- xp_transactions (ledger imutável)
- level_definitions
- streak_records
- achievements
- user_achievements
- missions
- mission_progress

## IA e auditoria
- ai_interactions
- ai_usage
- audit_logs
- outbox_events (se necessário para eventos confiáveis)

## Regras
- IDs estáveis (UUID recomendado, confirmar ADR).
- timestamps em UTC; fuso do usuário/organização para streak e calendário.
- índices para FKs, filtros tenant, histórico e consultas frequentes.
- constraints e transações para impedir XP duplicado.
- conteúdo publicado deve ser versionado.
- registrar origem da concessão de XP.
- não armazenar segredos em tabelas de perfil.
- retenção e anonimização devem ser consideradas desde o desenho.

## Questões pendentes
- modelo de ownership de conteúdo compartilhado.
- política de exclusão/anonimização.
- estratégia de tenant (tenant_id por linha; RLS pode ser avaliado).
- regras de snapshot/versionamento de atividade em tentativas.


## Princípios do catálogo e autoria
- A instalação deve iniciar sem disciplina piloto obrigatória e sem conteúdo acadêmico fixo no código.
- Cursos, disciplinas, unidades, trilhas, módulos, lições e atividades são entidades administráveis pela interface.
- A hierarquia deve permitir associações e reutilização controlada, sem acoplar uma lição a uma única disciplina quando o modelo de autoria/licenciamento permitir compartilhamento.
- Registrar autoria, organização proprietária, estado editorial, datas e versões relevantes.
- A reordenação deve usar posição/ordem explícita e transações para evitar estruturas inconsistentes.
- Conteúdo publicado deve preservar versão imutável ou snapshot auditável para que alterações posteriores não modifiquem retroativamente o histórico do aluno.
