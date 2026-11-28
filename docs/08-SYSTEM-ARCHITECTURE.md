# Arquitetura do sistema

## Visão
Monólito modular no backend e frontend React independente. API versionada. Um único produto web/PWA e futura embalagem Capacitor.

## Blocos
1. Frontend: experiência aluno, professor e administração.
2. API Flask: autenticação, autorização, conteúdo, tentativas, progresso e relatórios.
3. Learning Engine: conteúdo, atividades, submissões, correção e domínio.
4. Gamification Engine: ledger de XP, níveis, streak e conquistas.
5. Adaptive Learning Engine: recomendações e revisões.
6. AI Provider: abstração de provedores e contexto pedagógico.
7. PostgreSQL: persistência.
8. Redis/Celery: tarefas assíncronas quando justificadas.
9. Storage: arquivos e mídia.
10. PWA sync: armazenamento local e fila de sincronização.

## Módulos Flask sugeridos
auth, users, organizations, academic, courses, learning_paths, lessons, activities, attempts, progress, mastery, gamification, achievements, reviews, ai_tutor, notifications, analytics.

Cada módulo deve separar rotas, schemas, serviços, modelos e políticas de acesso conforme complexidade. Não criar abstrações vazias sem necessidade.

## Limites de confiança
- Frontend é não confiável.
- API valida autorização, resposta, XP e domínio.
- IA é não confiável até validação/curadoria.
- Conteúdo offline é cópia local; servidor é autoridade final.
- Dados de tenant devem ser filtrados/validados em cada operação.

## Fluxo de resposta
Cliente → API → autenticação/autorização → serviço de domínio → transação PostgreSQL → resposta. Tarefas longas vão para fila e retornam estado consultável.

## Escalabilidade
Escalar primeiro processos HTTP/worker e otimizar consultas. Separar serviços somente quando houver necessidade operacional mensurável e ADR aprovado.
