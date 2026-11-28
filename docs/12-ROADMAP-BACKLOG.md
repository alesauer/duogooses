# Roadmap e backlog inicial

## Fase 0 — Discovery e fundação documental
- [ ] Definir nome provisório da plataforma (não bloquear desenvolvimento por escolha de disciplina).
- [ ] Validar personas com usuários.
- [ ] Confirmar critérios de sucesso do piloto.
- [ ] Criar repositório, CI e estrutura inicial.
- [ ] Aprovar ADRs de arquitetura essenciais.

## Fase 1 — Design System e fundação técnica
- [ ] React/Vite/TypeScript.
- [ ] Tailwind e tokens visuais.
- [ ] Componentes base e learning-ui inicial.
- [ ] Flask app factory e configuração.
- [ ] PostgreSQL e migrations.
- [ ] Docker Compose local.
- [ ] CI frontend/backend.
- [ ] Deploy inicial no Dokploy.

## Fase 2 — Identidade e conteúdo
- [ ] Implementar Content Builder administrativo completo para cadastrar cursos, disciplinas e toda a hierarquia de conteúdo.
- [ ] Garantir que a plataforma possa ser entregue vazia e populada posteriormente pela interface.
- [ ] Cadastro/login/refresh/logout.
- [ ] Papéis e permissões.
- [ ] Organizações e memberships.
- [ ] Catálogo de disciplina.
- [ ] Unidades, trilhas, módulos e lições.
- [ ] Editor e fluxo editorial.
- [ ] Versionamento básico de conteúdo.

## Fase 3 — Motor de aprendizagem
- [ ] Contrato extensível de atividades.
- [ ] Múltipla escolha e verdadeiro/falso.
- [ ] Associação e ordenação.
- [ ] Flashcards.
- [ ] Tentativas e correção no backend.
- [ ] Feedback explicativo.
- [ ] Progresso e retomada.

## Fase 4 — Gamificação
- [ ] Ledger de XP.
- [ ] Regras idempotentes.
- [ ] Níveis.
- [ ] Streak e timezone.
- [ ] Conquistas.
- [ ] Jornada visual.
- [ ] Metas diárias.

## Fase 5 — PWA e offline
- [ ] Manifest e instalação.
- [ ] Service worker e estratégia de cache.
- [ ] IndexedDB.
- [ ] Download explícito de lições.
- [ ] Fila offline.
- [ ] Endpoint de sincronização.
- [ ] Testes de conflito e logout.

## Fase 6 — Professor, IA e adaptação
- [ ] Painel de professor.
- [ ] Indicadores de turma.
- [ ] AI provider abstraction.
- [ ] Explicação contextual de erros.
- [ ] Assistência de criação de questões.
- [ ] Revisão inteligente inicial.
- [ ] Domínio por competência.

## Fase 7 — Piloto e evolução
- [ ] Validar o fluxo de cadastro de conteúdo com dados demonstrativos, sem exigir disciplina real/piloto.
- [ ] Testes com 30–50 estudantes como hipótese inicial.
- [ ] Medir retenção e aprendizagem.
- [ ] Corrigir UX e pedagogia.
- [ ] Validar cadastro de uma segunda disciplina pela interface, sem alteração de código.
- [ ] Avaliar Capacitor após validação PWA.

## Regra
Não iniciar várias fases em paralelo sem capacidade e dependências claras. Cada épico precisa de critérios de aceite e evidências de teste.
