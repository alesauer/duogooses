# Session Handoff

Data: 2026-11-29

## Estado Atual (CONFIRMADO)

- **Refinamento Funcional e de Experiência do Studio (Fases 1 a 8 concluídas)**:
  - Hierarquia aprovada preservada: **Meu Studio (Cursos) → Curso (5 abas) → Disciplina → Unidades (opcionais) → Módulos → Lições → Atividades**, com **Trilhas de Aprendizagem** independentes no nível do Curso.
  - **Assistente de IA para criação de conteúdo** deliberadamente **não desenvolvido** nesta rodada (etapa futura).
  - **Backend**:
    - `GET /api/v1/builder/catalog`: rollups mutuamente exclusivos (`published_subject_count`, `archived_subject_count`, `subject_count`) independentes do status do curso.
    - `GET /api/v1/builder/trails`: métricas completas (`subject_count`, `module_count`, `lesson_count`, `estimated_minutes`, `updated_at`) + `GET /api/v1/builder/subjects/<id>/referenced-trails` (somente leitura para a aba Trilhas da disciplina).
    - `PATCH /api/v1/builder/lessons/<id>`: controle de concorrência otimista via `expected_updated_at` retornando `409 VERSION_CONFLICT` com `details.server_updated_at`.
    - `POST /api/v1/builder/duplicate`: suporte a `include_content: bool = True` para duplicar módulos *com conteúdo e atividades* ou *somente estrutura (títulos)* sem duplicar referências em trilhas.
    - `GET /api/v1/builder/lessons/<id>/validation` + `publish_lesson_snapshot`: validação estruturada retornando `issues` e `warnings` acionáveis.
    - `GET /api/v1/builder/lessons/<id>/versions`: histórico imutável de versões publicadas preservando snapshots anteriores.
    - `POST /api/v1/builder/modules/<id>/publish`: publicação explícita de módulo reportando lições publicadas e ignoradas por pendências.
    - Qualidade verificada: `ruff check app tests` sem erros; `pytest` **23/23 testes passando** contra PostgreSQL 16.
  - **Frontend**:
    - `CoursesCatalogView.tsx` e `CourseDetailView.tsx`: filtros/contadores 100% consistentes (`Todos === Publicados + Rascunhos + Arquivados`) e resumo independente de disciplinas nos cards de curso.
    - `TrailsManagerView.tsx` e `SubjectTrailsInfoView.tsx`: métricas completas das trilhas, pré-visualização da visão do aluno, ações rápidas publicar/arquivar e visão informativa somente leitura dentro da disciplina.
    - `useAutosave.ts`, `draftRecoveryStore.ts` e `ContentBuilderPage.tsx`: salvamento automático confirmado pelo servidor, indicadores explícitos (`Salvando...`, `Salvo às HH:MM`, `Alterações não salvas`, `Reconectando...`, `Conflito de versão`), recuperação de rascunho em IndexedDB e diálogos Radix seguros (zero `window.confirm` / `window.prompt` no Studio).
    - `RichTextEditor.tsx`, `LessonEditorPane.tsx` e `MathText.tsx`: 3 modos de largura (`Confortável`, `Ampla`, `Foco`), menu `+ Bloco` via Radix `DropdownMenu` em portal (sem recorte), modais dedicados (Imagem com alt/legenda/tamanho, Vídeo, Áudio, Material, Link, KaTeX com preview em tempo real, Código com linguagem e botão copiar na visão do aluno), desfazer/refazer, mover/duplicar/excluir bloco atual, barra contextual de tabela e preview responsivo (Desktop / Tablet / Celular).
    - `SubjectManagerView.tsx`: numeração automática (`Módulo 01`, `001`, `002`...), métricas por módulo (publicadas, rascunhos, minutos, % completo), modal de escolha de duplicação de módulo e resumo prévio de publicação de módulo.
    - Qualidade verificada: `npm run typecheck`, `npm run lint`, `npm test` (**14/14 testes passando**) e `npm run build` PWA.
  - **Infra / Docker & Persistência de Dados (`CONFIRMADO`)**:
    - Stack Docker Compose reconstruída (`backend`, `frontend`, `worker`, `postgres`, `redis`) preservando o volume `postgres_data` e os dados criados pelo responsável no banco `duogooses`.
    - **Regra obrigatória**: `pytest` roda exclusivamente contra o banco isolado `duogooses_test` (com trava anti-destruição em `backend/tests/conftest.py`); nunca executar `pytest`, `TRUNCATE` ou `docker compose down -v` contra `duogooses`.
    - Contas demo locais: `admin@duogooses.edu.br` (`AdminDemo123!`), `prof@duogooses.edu.br` (`ProfDemo123!`), `aluno@duogooses.edu.br` (`AlunoDemo123!`).

## Próximos Passos (PENDENTE)

- Quando o responsável autorizar a etapa futura: projetar e implementar o assistente de criação de conteúdo com IA (fora de escopo nesta entrega).
- Para deploy em produção via Dokploy: fornecer domínio/DNS e credenciais do ambiente (`docker-compose.dokploy.yml` pronto).
