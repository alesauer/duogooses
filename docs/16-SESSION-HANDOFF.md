# Session Handoff

Data: 2026-11-29

## Estado Atual (CONFIRMADO)

- **Reestruturação Completa do Content Builder (Arquitetura em 4 Ambientes + Trilhas Independentes — ADR-015)**:
  - **Backend**:
    - Migration reversível `0006_flexible_modules_trails` aplicada (`modules.subject_id` obrigatório, `modules.unit_id` opcional, `learning_paths` independente com `image_url`, `objective`, `target_audience`, `difficulty`, tabela `learning_path_items` sem duplicação de conteúdo e conversão automática dos vínculos legados preservando todos os IDs).
    - Rotas flexíveis: `POST /api/v1/builder/subjects/<id>/modules`, `POST /api/v1/builder/units/<id>/modules`, `POST /api/v1/builder/move` suportando raiz da disciplina ou unidade, `GET /api/v1/builder/lessons/<id>/references`, e CRUD completo de trilhas independentes (`/api/v1/builder/trails`, `/items`, `/items/reorder`) + rotas de aluno (`/api/v1/trails`, `/api/v1/learning-paths`).
    - `ruff check app migrations tests` e `pytest -v` (**21/21 testes passando**) verificados.
  - **Frontend**:
    - **Ambiente 1 — Catálogo (`Meu Studio`)** (`StudioCatalogView.tsx`): tela inicial em cards full-width para Cursos e Disciplinas, filtros (`Todos`, `Publicados`, `Rascunhos`, `Arquivados`), pesquisa, contadores de módulos/lições/alunos/trilhas, criação rápida e import/export JSON.
    - **Ambiente 2 — Gerenciador de Conteúdo** (`SubjectManagerView.tsx`): interface espaçada inspirada em Hotmart/Kiwify com unidades opcionais, módulos diretos na disciplina, criação inline contextual de unidades/módulos/lições, busca, filtros, badges de estado/incompletude/referências e drag-and-drop (`@dnd-kit`).
    - **Ambiente 3 — Editor de Lições** (`ContentBuilderPage.tsx` + `LessonEditorPane.tsx` + `RichTextEditor.tsx`): workspace amplo focado com 5 abas (Conteúdo estilo Notion com suporte a texto, mídia, áudio, links, tabelas, código, KaTeX e materiais complementares; Atividades; Configurações; Competências; Pré-visualização), autosave, atalho `Ctrl+S` e drawers opcionais de navegação/propriedades fechados por padrão.
    - **Ambiente 4 — Trilhas de Aprendizagem** (`TrailsManagerView.tsx`): criação e composição drag-and-drop de percursos independentes referenciando módulos e lições existentes sem duplicação.
    - **Aluno (`LearnPage.tsx` + `LearningPath.tsx`)**: suporte a módulos diretos sem unidade e seletor de Trilhas de Aprendizagem publicadas.
    - `npm run typecheck`, `npm run lint`, `npm test` (**9/9 testes passando**) e `npm run build` — todos aprovados.
  - **Infra / Docker**:
    - Stack Docker Compose (`backend`, `frontend`, `postgres`, `redis`, `worker`) reconstruída, migration `0006_flexible_modules_trails` aplicada e seed demo (`admin@duogooses.edu.br` / `AdminDemo123!`) carregado em `http://localhost:3080`.
