# Session Handoff

Data: 2026-11-29 (sync pós-commit `74137c5`)

## Estado Atual (CONFIRMADO)

- **Refinamento Funcional do Studio + Editor HTML/Vídeos + Visuais de Módulos na Trilha (concluído e no `origin/main` até `74137c5`)**:
  - Hierarquia aprovada preservada: **Meu Studio (Cursos) → Curso (5 abas) → Disciplina → Unidades (opcionais) → Módulos → Lições → Atividades**, com **Trilhas de Aprendizagem** independentes no nível do Curso.
  - **Assistente de IA para criação de conteúdo** deliberadamente **não desenvolvido** nesta rodada (etapa futura).
  - **Backend**:
    - Migrations aplicadas até `0008_module_visuals` (`modules.emoji`, `modules.illustration_key`, `modules.image_url` com validação `https?://`).
    - `GET /api/v1/builder/catalog`: rollups mutuamente exclusivos (`published_subject_count`, `archived_subject_count`, `subject_count`) independentes do status do curso.
    - `DELETE /api/v1/builder/degree-programs/<id>?force=true`: exclusão definitiva em cascata restrita a admin com limpeza segura de referências de runtime (`purge_lessons_runtime_refs`) e auditoria (corrigindo o loop `arquivado ⇄ rascunho`).
    - `GET /api/v1/builder/trails` + `GET /api/v1/builder/subjects/<id>/referenced-trails`: métricas completas e visualização informativa na disciplina.
    - `PATCH /api/v1/builder/lessons/<id>`: concorrência otimista via `expected_updated_at` (`409 VERSION_CONFLICT`).
    - `POST /api/v1/builder/duplicate`: `include_content: bool = True` para duplicar módulos com conteúdo ou somente estrutura.
    - `GET /api/v1/builder/lessons/<id>/validation`, `GET /api/v1/builder/lessons/<id>/versions` e `POST /api/v1/builder/modules/<id>/publish`.
    - Qualidade verificada: `ruff check app migrations tests` sem erros; `pytest -v tests/test_studio.py` **6/6** no banco isolado `duogooses_test` (suíte completa `23/23` validada na Fase 9).
  - **Frontend**:
    - `CoursesCatalogView.tsx` e `CourseDetailView.tsx`: contadores consistentes, arquivamento separado de exclusão e exclusão em cascata com checkbox explícito.
    - `TrailsManagerView.tsx` e `SubjectTrailsInfoView.tsx`: métricas completas das trilhas, pré-visualização do aluno e visão informativa na disciplina.
    - `useAutosave.ts`, `draftRecoveryStore.ts` e `ContentBuilderPage.tsx`: autosave confirmado pelo servidor, recuperação em IndexedDB, flush antes do preview em tela cheia e diálogos Radix seguros.
    - `RichTextEditor.tsx`, `LessonEditorPane.tsx`, `MathText.tsx` e `utils/safeHtml.ts`:
      - Estilos `.rich-content` completos em `index.css` (Tailwind v4), 3 modos de largura, menu `+ Bloco` em portal Radix, modais sem `window.prompt`, desfazer/refazer protegido, mover/duplicar/excluir bloco, barra contextual de código/tabela e preview responsivo.
      - Seletor `Visual | HTML` com prévia ao vivo + botão *Converter para Visual* e modal `+ Bloco → Colar / Converter HTML`.
      - Parser KaTeX seguro fora de tags HTML e `<pre>`/`<code>` (imune a moeda `R$`).
      - Incorporação segura de vídeo via `<iframe>` com allowlist (`YouTube`, `Vimeo`, `Loom`, `Google Drive`) e nó TipTap `VideoEmbed`.
    - `SubjectManagerView.tsx`, `ModuleVisual.tsx`, `ModuleVisualModal.tsx` e `LearningPath.tsx`:
      - Numeração automática, métricas por módulo, modal de duplicação/publicação e botão **Visual / Emoji** em cada módulo (16 SVGs originais DuoGooses, 32 emojis, URL de imagem externa e sugestões de bancos gratuitos).
      - Exibição mobile-first em grade 2 colunas no `LearningPath.tsx` mantendo o visual/emoji **ao lado** das lições em mobile e desktop.
    - Qualidade verificada: `npm run typecheck`, `npm run lint` (0 erros; 4 avisos não bloqueantes `react-refresh/only-export-components` em `ModuleVisual.tsx`), `npm test` (**20/20 testes passando**) e `vite build` PWA.
  - **Infra / Docker & Persistência de Dados (`CONFIRMADO`)**:
    - Stack Docker Compose em execução (`http://localhost:3080` frontend, `http://127.0.0.1:5080` backend, `postgres` 16, `redis`, `worker`) preservando o volume `postgres_data` e todos os dados criados pelo responsável no banco `duogooses`.
    - **Regra obrigatória**: `pytest` roda exclusivamente contra o banco isolado `duogooses_test` (trava anti-destruição em `backend/tests/conftest.py`); nunca executar `pytest`, `TRUNCATE`, `seed-demo` destrutivo ou `docker compose down -v` contra `duogooses`.
    - Nota Windows: executar Alembic dentro do container (`docker compose exec -T backend alembic upgrade head`) ou com `.\.venv\Scripts\python.exe -m alembic` caso `alembic.exe` seja bloqueado pelo Controle de Aplicativos do Windows.
    - Contas demo locais: `admin@duogooses.edu.br` (`AdminDemo123!`), `prof@duogooses.edu.br` (`ProfDemo123!`), `aluno@duogooses.edu.br` (`AlunoDemo123!`).

## Próximos Passos (PENDENTE)

- Quando o responsável autorizar a etapa futura: projetar e implementar o assistente de criação de conteúdo com IA (fora de escopo nesta entrega).
- Para deploy em produção via Dokploy: fornecer domínio/DNS e credenciais do ambiente (`docker-compose.dokploy.yml` pronto).
