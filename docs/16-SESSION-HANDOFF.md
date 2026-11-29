# Session Handoff

Data: 2026-11-29

## Estado Atual (CONFIRMADO)

- **Studio de Conteúdo (Reformulação do Content Builder)**:
  - **Backend**:
    - Migration `0005_studio_lesson_settings` aplicada com sucesso (`difficulty`, `xp_reward`, `availability`, `available_from`, `learning_objectives`, `content_changed_at`, `LessonPrerequisite`, `LessonCompetency`, `SubjectTeacher`).
    - Blueprint `studio_blp` (`/api/v1/builder`) com `/catalog`, `/degree-programs/<id>`, `/subjects/<id>/restore`, `/teachers`, `/subjects/<id>/teachers`, `/move`, `duplicate_any`, `light=true` tree summary, validação de ciclos em pré-requisitos e lock de lição no runtime do aluno (`learning/service.py`).
    - `ruff check app tests` passou sem erros.
  - **Frontend**:
    - `ContentBuilderPage.tsx` reescrito como Studio de Conteúdo com 4 áreas: cabeçalho fixo (curso, disciplina, status, autosave, preview, salvar, publicar), árvore hierárquica (`ContentTree.tsx` com `@dnd-kit`, busca, menu contextual), editor central (`LessonEditorPane.tsx` com 5 abas: Conteúdo estilo Notion via TipTap, Atividades, Configurações, Competências, Pré-visualização), e painel direito contextual recolhível (`PropertiesPanel.tsx`).
    - `CatalogModal.tsx` integrado para gestão de cursos, disciplinas, professores, duplicação e arquivamento.
    - Responsivo para mobile/tablet com drawers para árvore e propriedades.
    - `npm run typecheck`, `npm run lint`, `npm test` (8/8 testes passando, incluindo `ContentBuilderStudio.test.tsx`) e `npm run build` passaram sem erros.
  - **Infra / Docker**:
    - Stack Docker Compose (`backend`, `frontend`, `postgres`, `redis`, `worker`) reconstruída e rodando saudável em `http://127.0.0.1:3080` e `http://127.0.0.1:5080`.
    - `smoke_test.py` validou SPA, PWA, headers, `/health`, `/ready` (DB+Redis) e OpenAPI.

## Riscos / Pendências

- `pytest` local no Windows sofreu `ConnectionTimeout` / `AdminShutdown` do Postgres via WSL2 durante execução longa; `tests/test_studio.py` foi criado e `ruff check` passou, mas a execução completa de `pytest` em ambiente contínuo deve ser observada.
- `smoke_test.py` retornou 401 no login porque o banco local não estava populado com o usuário padrão do smoke test.
