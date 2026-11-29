# Session Handoff

Data: 2026-11-29

## Estado Atual (CONFIRMADO)

- **Reestruturação do Studio: Cursos → Disciplinas → Conteúdos**:
  - **Backend**:
    - Migration reversível `0007_course_studio_hierarchy` aplicada (`degree_programs.image_url`, `learning_paths.degree_program_id` para trilhas multi-disciplina no escopo do curso, tabela `degree_program_teachers`).
    - APIs atualizadas: `GET /api/v1/builder/catalog` com agregação completa por curso (`subject_count`, `module_count`, `lesson_count`, `trail_count`, `student_count`, `teachers`), `GET/PUT /api/v1/builder/degree-programs/<id>/teachers`, `GET /api/v1/builder/degree-programs/<id>/content-options`, duplicação de curso (`entity_type="degree_program"`), proteção de exclusão (`409 COURSE_HAS_SUBJECTS`), validação de escopo de instituição ao associar disciplina a curso, e `purge_lessons_runtime_refs` / `purge_activities_runtime_refs` para exclusão segura de conteúdos já tentados por alunos.
    - `ruff check app migrations tests` e `pytest -v tests/test_studio.py` (**5/5 testes passando**).
  - **Frontend**:
    - **Nível 1 — Meu Studio (`CoursesCatalogView.tsx`)**: exibe **exclusivamente Cursos** em grid full-width responsivo, pesquisa, filtros (`Todos`, `Publicados`, `Rascunhos`, `Arquivados`), contadores (`Disciplinas`, `Módulos`, `Lições`), estado vazio dedicado e modal de criação/edição de curso (instituição opcional).
    - **Nível 2 — Gerenciamento do Curso (`CourseDetailView.tsx`)**: breadcrumb `Meu Studio › Curso` e 5 abas (**Visão Geral**, **Disciplinas** com alternância Cards/Tabela, **Trilhas de Aprendizagem** multi-disciplina, **Professores** por curso e por disciplina, **Configurações**).
    - **Nível 3 — Studio da Disciplina (`ContentBuilderPage.tsx`, `SubjectManagerView.tsx`, `LessonEditorPane.tsx`, `TrailsManagerView.tsx`)**: breadcrumbs clicáveis completos (`Meu Studio › Curso › Disciplina › [Unidade ›] Módulo › Lição`), unidades opcionais, módulos diretos, editor focado com 5 abas e trilhas independentes.
    - `npm run typecheck`, `npm run lint`, `npm test` (**11/11 testes passando**) e `npm run build` — todos aprovados.
  - **Infra / Docker**:
    - Stack Docker Compose reconstruída com migration `0007_course_studio_hierarchy`, seed demo e smoke tests validados em `http://localhost:3080`.
