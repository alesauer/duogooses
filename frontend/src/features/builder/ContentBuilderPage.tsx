import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import * as Dialog from "@radix-ui/react-dialog";
import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
  Download,
  Eye,
  FolderKanban,
  Layers,
  Loader2,
  Menu,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Save,
  Send,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
} from "lucide-react";

import { api } from "@/api/endpoints";
import type { AuthorActivity } from "@/api/types";
import { isAdminPublisher, useAuthStore } from "@/stores/authStore";
import { ActivityFormModal } from "./ActivityFormModal";
import { CatalogModal } from "./CatalogModal";
import { ContentTree, type TreeAction } from "./ContentTree";
import { LessonEditorPane, type LessonDraft } from "./LessonEditorPane";
import { PropertiesPanel } from "./PropertiesPanel";
import type {
  LessonTab,
  SelectedNode,
  StudioCatalog,
  StudioLessonDetail,
  StudioSubjectTree,
} from "./studioTypes";
import { useAutosave } from "./useAutosave";

type PromptDialogState =
  | {
      mode: "create";
      kind: "unit" | "learning_path" | "module" | "lesson";
      parentId: string;
    }
  | {
      mode: "rename";
      kind: "unit" | "learning_path" | "module" | "lesson";
      id: string;
      currentTitle: string;
    }
  | null;

type DeleteDialogState = {
  kind: "unit" | "learning_path" | "module" | "lesson" | "activity";
  id: string;
  title: string;
} | null;

type MoveDialogState = {
  kind: "learning_path" | "module" | "lesson";
  id: string;
  title: string;
} | null;

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
  published: {
    label: "Publicado",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  in_review: {
    label: "Em revisão",
    className: "bg-amber-50 text-amber-700 border-amber-200",
  },
  draft: {
    label: "Rascunho",
    className: "bg-slate-100 text-slate-600 border-slate-200",
  },
  archived: {
    label: "Arquivado",
    className: "bg-slate-100 text-slate-500 border-slate-200",
  },
};

function toDraft(lesson: StudioLessonDetail): LessonDraft {
  return {
    title: lesson.title,
    summary: lesson.summary ?? "",
    objective: lesson.objective ?? "",
    content_html: lesson.content_html ?? "",
    estimated_minutes: lesson.estimated_minutes ?? 8,
    difficulty: lesson.difficulty ?? "medium",
    xp_reward: lesson.xp_reward ?? null,
    availability: lesson.availability ?? "available",
    available_from: lesson.available_from ?? null,
    learning_objectives: lesson.learning_objectives ?? [],
    prerequisite_ids: lesson.prerequisite_ids ?? [],
    competency_ids: lesson.competency_ids ?? [],
  };
}

function findLessonBreadcrumb(
  tree: StudioSubjectTree | null,
  lessonId: string
): string[] {
  if (!tree) return [];
  for (const unit of tree.units) {
    for (const path of unit.learning_paths) {
      for (const mod of path.modules) {
        if (mod.lessons.some((l) => l.id === lessonId)) {
          return [tree.title, unit.title, path.title, mod.title];
        }
      }
    }
  }
  return [tree.title];
}

function findFirstLessonId(tree: StudioSubjectTree | null): string | null {
  if (!tree) return null;
  for (const unit of tree.units) {
    for (const path of unit.learning_paths) {
      for (const mod of path.modules) {
        if (mod.lessons.length > 0) {
          return mod.lessons[0].id;
        }
      }
    }
  }
  return null;
}

export function ContentBuilderPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const canPublish = isAdminPublisher(user);

  // Catalog & selection
  const [catalog, setCatalog] = useState<StudioCatalog>({
    degree_programs: [],
    subjects: [],
  });
  const [selectedProgramId, setSelectedProgramId] = useState<string>("");
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>("");

  // Tree & active lesson
  const [tree, setTree] = useState<StudioSubjectTree | null>(null);
  const [selectedNode, setSelectedNode] = useState<SelectedNode | null>(null);
  const [activeLesson, setActiveLesson] = useState<StudioLessonDetail | null>(null);
  const [draft, setDraft] = useState<LessonDraft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [activeTab, setActiveTab] = useState<LessonTab>("content");
  const [lessonLoading, setLessonLoading] = useState(false);

  // UI state
  const [loading, setLoading] = useState(true);
  const [treeLoading, setTreeLoading] = useState(false);
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [mobileTreeOpen, setMobileTreeOpen] = useState(false);
  const [mobilePropsOpen, setMobilePropsOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);

  // Modals
  const [promptDialog, setPromptDialog] = useState<PromptDialogState>(null);
  const [promptTitle, setPromptTitle] = useState("");
  const [deleteDialog, setDeleteDialog] = useState<DeleteDialogState>(null);
  const [moveDialog, setMoveDialog] = useState<MoveDialogState>(null);
  const [moveTargetId, setMoveTargetId] = useState("");
  const [activityModal, setActivityModal] = useState<{
    open: boolean;
    initial: (AuthorActivity & { xp_reward?: number | null }) | null;
  }>({ open: false, initial: null });

  // Feedback
  const [toast, setToast] = useState<{ message: string; tone: "success" | "error" } | null>(
    null
  );
  const [aiLoading, setAiLoading] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((message: string, tone: "success" | "error" = "success") => {
    setToast({ message, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3500);
  }, []);

  const activeSubjects = useMemo(
    () =>
      catalog.subjects.filter(
        (s) => s.status !== "archived" && (!selectedProgramId || s.degree_program_id === selectedProgramId)
      ),
    [catalog.subjects, selectedProgramId]
  );

  // Load catalog
  const loadCatalog = useCallback(
    async (preferredSubjectId?: string) => {
      try {
        const cat = await api.builderGetCatalog();
        setCatalog(cat);
        const nonArchived = cat.subjects.filter((s) => s.status !== "archived");
        const target =
          (preferredSubjectId && nonArchived.find((s) => s.id === preferredSubjectId)) ||
          nonArchived[0] ||
          null;
        if (target) {
          setSelectedSubjectId(target.id);
          setSelectedProgramId(target.degree_program_id ?? "");
        } else if (cat.degree_programs.length > 0) {
          setSelectedProgramId(cat.degree_programs[0].id);
          setSelectedSubjectId("");
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Erro ao carregar catálogo.", "error");
      } finally {
        setLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  // Load light tree when subject changes
  const loadTree = useCallback(
    async (subjectId: string, preserveSelection = true) => {
      if (!subjectId) {
        setTree(null);
        setSelectedNode(null);
        setActiveLesson(null);
        setDraft(null);
        return;
      }
      setTreeLoading(true);
      try {
        const data = await api.builderGetLightTree(subjectId);
        setTree(data);
        if (!preserveSelection) {
          const firstLessonId = findFirstLessonId(data);
          if (firstLessonId) {
            setSelectedNode({ kind: "lesson", id: firstLessonId });
          } else {
            setSelectedNode({ kind: "subject", id: data.id });
          }
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Erro ao carregar estrutura.", "error");
      } finally {
        setTreeLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (selectedSubjectId) {
      void loadTree(selectedSubjectId, false);
    }
  }, [selectedSubjectId, loadTree]);

  // Load full lesson when a lesson node is selected
  const loadLesson = useCallback(
    async (lessonId: string) => {
      setLessonLoading(true);
      try {
        const detail = await api.builderGetLesson(lessonId);
        setActiveLesson(detail);
        setDraft(toDraft(detail));
        setDirty(false);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Erro ao carregar lição.", "error");
      } finally {
        setLessonLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (selectedNode?.kind === "lesson") {
      void loadLesson(selectedNode.id);
    } else {
      setActiveLesson(null);
      setDraft(null);
      setDirty(false);
    }
  }, [selectedNode, loadLesson]);

  // Autosave
  const handlePersistLesson = useCallback(
    async (currentDraft: LessonDraft | null) => {
      if (!currentDraft || !activeLesson) return;
      const updated = await api.builderUpdateLesson(activeLesson.id, {
        title: currentDraft.title,
        summary: currentDraft.summary,
        objective: currentDraft.objective,
        content_html: currentDraft.content_html,
        estimated_minutes: currentDraft.estimated_minutes,
        difficulty: currentDraft.difficulty,
        xp_reward: currentDraft.xp_reward,
        availability: currentDraft.availability,
        available_from: currentDraft.available_from,
        learning_objectives: currentDraft.learning_objectives,
        prerequisite_ids: currentDraft.prerequisite_ids,
        competency_ids: currentDraft.competency_ids,
      });
      setDirty(false);
      setActiveLesson((prev) => (prev ? { ...prev, ...updated } : prev));
      setTree((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          units: prev.units.map((u) => ({
            ...u,
            learning_paths: u.learning_paths.map((p) => ({
              ...p,
              modules: p.modules.map((m) => ({
                ...m,
                lessons: m.lessons.map((l) =>
                  l.id === updated.id
                    ? {
                        ...l,
                        title: currentDraft.title,
                        summary: currentDraft.summary,
                        estimated_minutes: currentDraft.estimated_minutes,
                        difficulty: currentDraft.difficulty,
                        availability: currentDraft.availability,
                        has_content: Boolean(currentDraft.content_html?.trim()),
                      }
                    : l
                ),
              })),
            })),
          })),
        };
      });
    },
    [activeLesson]
  );

  const { status: saveStatus, flush: flushSave, setStatus: setSaveStatus } = useAutosave<LessonDraft | null>({
    value: draft,
    dirty,
    delayMs: 1200,
    onSave: handlePersistLesson,
  });

  const handleDraftChange = useCallback((patch: Partial<LessonDraft>) => {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
    setDirty(true);
  }, []);

  // Keyboard shortcut Ctrl/Cmd + S
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void flushSave();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [flushSave]);

  const breadcrumb = useMemo(
    () => (activeLesson ? findLessonBreadcrumb(tree, activeLesson.id) : []),
    [tree, activeLesson]
  );

  // Tree actions dispatcher
  const handleTreeAction = useCallback(
    async (action: TreeAction) => {
      if (action.type === "select") {
        setSelectedNode(action.node);
        if (action.node.kind === "lesson") setMobileTreeOpen(false);
        return;
      }
      if (action.type === "add") {
        setPromptTitle("");
        setPromptDialog({ mode: "create", kind: action.kind, parentId: action.parentId });
        return;
      }
      if (action.type === "rename") {
        setPromptTitle(action.title);
        setPromptDialog({
          mode: "rename",
          kind: action.kind,
          id: action.id,
          currentTitle: action.title,
        });
        return;
      }
      if (action.type === "duplicate") {
        try {
          await api.builderDuplicate(action.kind, action.id);
          if (selectedSubjectId) await loadTree(selectedSubjectId, true);
          showToast("Elemento duplicado.");
        } catch (err) {
          showToast(err instanceof Error ? err.message : "Erro ao duplicar.", "error");
        }
        return;
      }
      if (action.type === "move") {
        setMoveTargetId("");
        setMoveDialog({ kind: action.kind, id: action.id, title: action.title });
        return;
      }
      if (action.type === "delete") {
        setDeleteDialog({ kind: action.kind, id: action.id, title: action.title });
        return;
      }
      if (action.type === "reorder") {
        try {
          await api.builderReorder({
            entity_type: action.entityType,
            parent_id: action.parentId,
            ordered_ids: action.orderedIds,
          });
          if (selectedSubjectId) await loadTree(selectedSubjectId, true);
        } catch (err) {
          showToast(err instanceof Error ? err.message : "Erro ao reordenar.", "error");
        }
      }
    },
    [loadTree, selectedSubjectId, showToast]
  );

  const handleSubmitPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promptDialog || !promptTitle.trim()) return;
    const title = promptTitle.trim();
    try {
      if (promptDialog.mode === "create") {
        if (promptDialog.kind === "unit") {
          const created = await api.builderCreateUnit(promptDialog.parentId, { title });
          setSelectedNode({ kind: "unit", id: created.id });
        } else if (promptDialog.kind === "learning_path") {
          const created = await api.builderCreatePath(promptDialog.parentId, { title });
          setSelectedNode({ kind: "learning_path", id: created.id });
        } else if (promptDialog.kind === "module") {
          const created = await api.builderCreateModule(promptDialog.parentId, { title });
          setSelectedNode({ kind: "module", id: created.id });
        } else if (promptDialog.kind === "lesson") {
          const created = await api.builderCreateLesson(promptDialog.parentId, {
            title,
            summary: "",
            content_html: "",
            estimated_minutes: 8,
          });
          setSelectedNode({ kind: "lesson", id: created.id });
        }
        showToast("Elemento criado.");
      } else {
        if (promptDialog.kind === "unit") await api.builderUpdateUnit(promptDialog.id, { title });
        if (promptDialog.kind === "learning_path") await api.builderUpdatePath(promptDialog.id, { title });
        if (promptDialog.kind === "module") await api.builderUpdateModule(promptDialog.id, { title });
        if (promptDialog.kind === "lesson") {
          await api.builderUpdateLesson(promptDialog.id, { title });
          if (activeLesson?.id === promptDialog.id) {
            setDraft((prev) => (prev ? { ...prev, title } : prev));
          }
        }
        showToast("Nome atualizado.");
      }
      setPromptDialog(null);
      if (selectedSubjectId) await loadTree(selectedSubjectId, true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao salvar.", "error");
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteDialog) return;
    try {
      if (deleteDialog.kind === "unit") await api.builderDeleteUnit(deleteDialog.id);
      if (deleteDialog.kind === "learning_path") await api.builderDeletePath(deleteDialog.id);
      if (deleteDialog.kind === "module") await api.builderDeleteModule(deleteDialog.id);
      if (deleteDialog.kind === "lesson") await api.builderDeleteLesson(deleteDialog.id);
      if (deleteDialog.kind === "activity") await api.builderDeleteActivity(deleteDialog.id);

      if (selectedNode?.id === deleteDialog.id) {
        setSelectedNode(tree ? { kind: "subject", id: tree.id } : null);
      }
      if (deleteDialog.kind === "activity" && activeLesson) {
        await loadLesson(activeLesson.id);
      }
      if (selectedSubjectId) await loadTree(selectedSubjectId, true);
      setDeleteDialog(null);
      showToast("Elemento excluído.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao excluir.", "error");
    }
  };

  const handleSubmitMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveDialog || !moveTargetId) {
      setMoveDialog(null);
      return;
    }
    try {
      await api.builderMove({
        entity_type: moveDialog.kind,
        id: moveDialog.id,
        new_parent_id: moveTargetId,
      });
      if (selectedSubjectId) await loadTree(selectedSubjectId, true);
      setMoveDialog(null);
      showToast("Elemento movido.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao mover.", "error");
    }
  };

  const handleSaveActivity = async (payload: Record<string, unknown>, activityId?: string) => {
    if (!activeLesson) return;
    if (activityId) {
      await api.builderUpdateActivity(activityId, payload);
      showToast("Atividade atualizada.");
    } else {
      await api.builderCreateActivity(activeLesson.id, payload);
      showToast("Atividade criada.");
    }
    await loadLesson(activeLesson.id);
    if (selectedSubjectId) await loadTree(selectedSubjectId, true);
  };

  const handleAISuggest = async () => {
    if (!activeLesson || !draft) return;
    setAiLoading(true);
    try {
      const res = await api.suggestActivitiesWithAI({
        lesson_id: activeLesson.id,
        topic: draft.title,
        activity_type: "multiple_choice",
        count: 2,
        save_as_drafts: true,
      });
      await loadLesson(activeLesson.id);
      if (selectedSubjectId) await loadTree(selectedSubjectId, true);
      showToast(`${res.suggestions.length} atividades sugeridas adicionadas.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "IA indisponível no momento.", "error");
    } finally {
      setAiLoading(false);
    }
  };

  const handlePublish = async () => {
    if (!tree) return;
    await flushSave();
    const targetType = activeLesson ? "lesson" : "subject";
    const targetId = activeLesson ? activeLesson.id : tree.id;
    const action = canPublish ? "publish" : "submit-review";
    try {
      await api.editorialAction(targetType, targetId, action);
      if (activeLesson) await loadLesson(activeLesson.id);
      if (selectedSubjectId) await loadTree(selectedSubjectId, true);
      showToast(canPublish ? "Conteúdo publicado!" : "Enviado para revisão.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao publicar.", "error");
    }
  };

  const handleExport = async () => {
    if (!tree) return;
    try {
      const data = await api.builderExportSubject(tree.id);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${tree.code.toLowerCase()}-studio.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("Disciplina exportada.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao exportar.", "error");
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text) as Record<string, unknown>;
      const res = await api.builderImportSubject(json);
      await loadCatalog(res.id);
      showToast("Disciplina importada com sucesso.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Arquivo JSON inválido.", "error");
    } finally {
      e.target.value = "";
    }
  };

  const moveTargets = useMemo(() => {
    if (!tree || !moveDialog) return [];
    if (moveDialog.kind === "learning_path") {
      return tree.units.map((u) => ({ id: u.id, label: u.title }));
    }
    if (moveDialog.kind === "module") {
      return tree.units.flatMap((u) =>
        u.learning_paths.map((p) => ({ id: p.id, label: `${u.title} › ${p.title}` }))
      );
    }
    return tree.units.flatMap((u) =>
      u.learning_paths.flatMap((p) =>
        p.modules.map((m) => ({
          id: m.id,
          label: `${u.title} › ${p.title} › ${m.title}`,
        }))
      )
    );
  }, [tree, moveDialog]);

  const activeStatusKey = activeLesson?.status ?? tree?.status ?? "draft";
  const statusInfo = STATUS_BADGE[activeStatusKey] ?? STATUS_BADGE.draft;

  if (loading) {
    return (
      <div className="w-full max-w-none space-y-4 p-6">
        <div className="h-14 animate-pulse rounded-2xl bg-slate-200" />
        <div className="h-96 animate-pulse rounded-2xl bg-slate-200" />
      </div>
    );
  }

  return (
    <div className="box-border flex h-[calc(100dvh-57px)] w-full max-w-none min-w-0 flex-1 flex-col overflow-hidden bg-[#F7F8F5]">
      {/* A. FIXED TOP HEADER */}
      <header className="flex w-full max-w-none shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => setMobileTreeOpen(true)}
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
            aria-label="Abrir árvore de conteúdo"
          >
            <Menu className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#58CC02] text-white shadow-sm">
              <Layers className="h-4 w-4" />
            </div>
            <div className="hidden sm:block">
              <h1 className="text-sm font-bold leading-tight text-slate-900">
                Studio de Conteúdo
              </h1>
              <p className="text-[11px] text-slate-400">Autoria de cursos</p>
            </div>
          </div>

          <div className="hidden h-5 w-px bg-slate-200 sm:block" />

          {/* Course selector */}
          <div className="relative hidden md:block">
            <select
              value={selectedProgramId}
              onChange={(e) => {
                const nextProg = e.target.value;
                setSelectedProgramId(nextProg);
                const firstSubj = catalog.subjects.find(
                  (s) => s.status !== "archived" && (!nextProg || s.degree_program_id === nextProg)
                );
                if (firstSubj) setSelectedSubjectId(firstSubj.id);
              }}
              aria-label="Selecionar curso"
              className="h-8 max-w-[160px] appearance-none rounded-lg border border-slate-200 bg-slate-50 pl-2.5 pr-7 text-xs font-semibold text-slate-700 focus:border-[#58CC02] focus:outline-none"
            >
              <option value="">Todos os cursos</option>
              {catalog.degree_programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 top-2 h-4 w-4 text-slate-400" />
          </div>

          {/* Subject selector */}
          <div className="relative">
            <select
              value={selectedSubjectId}
              onChange={(e) => {
                setSaveStatus("idle");
                setSelectedSubjectId(e.target.value);
              }}
              aria-label="Selecionar disciplina"
              className="h-8 max-w-[170px] appearance-none rounded-lg border border-slate-200 bg-white pl-2.5 pr-7 text-xs font-bold text-slate-900 focus:border-[#58CC02] focus:outline-none sm:max-w-[220px]"
            >
              {activeSubjects.length === 0 ? (
                <option value="">Nenhuma disciplina</option>
              ) : (
                activeSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.title}
                  </option>
                ))
              )}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 top-2 h-4 w-4 text-slate-400" />
          </div>

          <button
            type="button"
            onClick={() => setCatalogOpen(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            title="Gerenciar cursos e disciplinas"
          >
            <FolderKanban className="h-3.5 w-3.5 text-slate-500" />
            <span className="hidden xl:inline">Catálogo</span>
          </button>
        </div>

        {/* Right actions */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <span
            className={`hidden rounded-full border px-2.5 py-0.5 text-[11px] font-bold sm:inline-flex ${statusInfo.className}`}
          >
            {statusInfo.label}
          </span>

          <span
            className="hidden items-center gap-1 text-xs font-medium text-slate-500 md:inline-flex"
            aria-live="polite"
          >
            {saveStatus === "saving" && (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />
                Salvando...
              </>
            )}
            {saveStatus === "saved" && (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                Salvo
              </>
            )}
            {dirty && saveStatus !== "saving" && (
              <span className="text-amber-600">Alterações pendentes</span>
            )}
            {saveStatus === "error" && (
              <span className="inline-flex items-center gap-1 text-rose-600">
                <AlertCircle className="h-3.5 w-3.5" />
                Erro ao salvar
              </span>
            )}
          </span>

          {activeLesson && (
            <button
              type="button"
              onClick={() => navigate(`/lesson/${activeLesson.id}?preview=1`)}
              className="hidden h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:inline-flex"
              title="Visualizar como aluno"
            >
              <Eye className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Visualizar</span>
            </button>
          )}

          {activeLesson && (
            <button
              type="button"
              onClick={() => void flushSave()}
              disabled={saveStatus === "saving"}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              title="Salvar (Ctrl+S)"
            >
              <Save className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Salvar</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handlePublish()}
            disabled={!tree}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#58CC02] px-3 text-xs font-bold text-white shadow-sm hover:bg-[#4cb402] disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{canPublish ? "Publicar" : "Enviar"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (window.innerWidth < 1200) {
                setMobilePropsOpen(true);
              } else {
                setRightPanelOpen((v) => !v);
              }
            }}
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
            aria-label="Alternar painel de propriedades"
            title="Propriedades"
          >
            {rightPanelOpen ? (
              <PanelRightClose className="hidden h-4 w-4 min-[1200px]:block" />
            ) : (
              <PanelRightOpen className="hidden h-4 w-4 min-[1200px]:block" />
            )}
            <SlidersHorizontal className="h-4 w-4 min-[1200px]:hidden" />
          </button>
        </div>
      </header>

      {/* MAIN 3-PANE WORKSPACE */}
      <div
        className={`grid min-h-0 w-full max-w-none min-w-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[280px_minmax(0,1fr)] ${
          rightPanelOpen
            ? "min-[1200px]:grid-cols-[280px_minmax(0,1fr)_300px]"
            : "min-[1200px]:grid-cols-[280px_minmax(0,1fr)]"
        }`}
      >
        {/* B. LEFT SIDEBAR — CONTENT TREE (Desktop) */}
        <aside className="hidden min-h-0 min-w-0 flex-col overflow-hidden border-r border-slate-200 bg-white lg:flex">
          {treeLoading || !tree ? (
            <div className="space-y-2 p-4 text-xs text-slate-400">
              {treeLoading ? "Carregando estrutura..." : "Selecione uma disciplina."}
            </div>
          ) : (
            <ContentTree
              tree={tree}
              selected={selectedNode}
              onAction={(a) => void handleTreeAction(a)}
            />
          )}
          {tree && (
            <div className="flex items-center justify-between border-t border-slate-100 px-3 py-2">
              <button
                type="button"
                onClick={() => void handleExport()}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                Exportar
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                <Upload className="h-3.5 w-3.5" />
                Importar
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept="application/json"
                onChange={(e) => void handleImportFile(e)}
                className="hidden"
              />
            </div>
          )}
        </aside>

        {/* C. CENTER PANEL — EDITOR */}
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-white">
          {!tree ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <BookOpen className="mb-3 h-10 w-10 text-slate-300" />
              <h2 className="text-lg font-bold text-slate-900">Nenhuma disciplina selecionada</h2>
              <p className="mt-1 max-w-md text-sm text-slate-500">
                Crie ou selecione uma disciplina no Catálogo para começar a estruturar unidades,
                trilhas, módulos, lições e atividades.
              </p>
              <button
                type="button"
                onClick={() => setCatalogOpen(true)}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#58CC02] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#4cb402]"
              >
                <Plus className="h-4 w-4" />
                Abrir Catálogo
              </button>
            </div>
          ) : selectedNode?.kind === "lesson" ? (
            lessonLoading || !activeLesson || !draft ? (
              <div className="space-y-4 p-6">
                <div className="h-10 animate-pulse rounded-xl bg-slate-100" />
                <div className="h-64 animate-pulse rounded-xl bg-slate-100" />
              </div>
            ) : (
              <LessonEditorPane
                tree={tree}
                lesson={activeLesson}
                draft={draft}
                tab={activeTab}
                breadcrumb={breadcrumb}
                aiLoading={aiLoading}
                onTabChange={setActiveTab}
                onDraftChange={handleDraftChange}
                onAddActivity={() => setActivityModal({ open: true, initial: null })}
                onEditActivity={(act) => setActivityModal({ open: true, initial: act })}
                onDuplicateActivity={(actId) =>
                  void api.builderDuplicate("activity", actId).then(() => loadLesson(activeLesson.id))
                }
                onDeleteActivity={(actId) =>
                  setDeleteDialog({ kind: "activity", id: actId, title: "Atividade" })
                }
                onReorderActivities={(ids) =>
                  void api
                    .builderReorder({
                      entity_type: "activity",
                      parent_id: activeLesson.id,
                      ordered_ids: ids,
                    })
                    .then(() => loadLesson(activeLesson.id))
                }
                onAISuggest={() => void handleAISuggest()}
                onCreateCompetency={async (payload) => {
                  await api.builderCreateCompetency({ subject_id: tree.id, ...payload });
                  await loadTree(tree.id, true);
                  showToast("Competência adicionada.");
                }}
                onOpenFullPreview={() => navigate(`/lesson/${activeLesson.id}?preview=1`)}
              />
            )
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <Sparkles className="mb-3 h-10 w-10 text-[#58CC02]" />
              <h2 className="text-lg font-bold text-slate-900">{tree.title}</h2>
              <p className="mt-1 max-w-md text-sm text-slate-500">
                Selecione uma lição na árvore à esquerda para abrir o editor de blocos,
                atividades e configurações, ou crie uma nova unidade.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void handleTreeAction({ type: "add", kind: "unit", parentId: tree.id })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#58CC02] px-4 py-2 text-sm font-bold text-white hover:bg-[#4cb402]"
                >
                  <Plus className="h-4 w-4" />
                  Nova unidade
                </button>
                <button
                  type="button"
                  onClick={() => setCatalogOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <FolderKanban className="h-4 w-4" />
                  Gerenciar disciplina
                </button>
              </div>
            </div>
          )}
        </main>

        {/* D. RIGHT SIDEBAR — PROPERTIES (Desktop >= 1200px) */}
        {rightPanelOpen && (
          <aside className="hidden min-h-0 min-w-0 flex-col overflow-hidden border-l border-slate-200 bg-white min-[1200px]:flex">
            <PropertiesPanel
              tree={tree}
              selected={selectedNode}
              lesson={activeLesson}
              draft={draft}
              onDraftChange={handleDraftChange}
              onRenameContainer={async (kind, id, title, description) => {
                if (kind === "subject") await api.builderUpdateSubject(id, { title, description });
                if (kind === "unit") await api.builderUpdateUnit(id, { title, description });
                if (kind === "learning_path") await api.builderUpdatePath(id, { title, description });
                if (kind === "module") await api.builderUpdateModule(id, { title, description });
                if (selectedSubjectId) await loadTree(selectedSubjectId, true);
                showToast("Propriedades atualizadas.");
              }}
              onClose={() => setRightPanelOpen(false)}
            />
          </aside>
        )}
      </div>

      {/* MOBILE TREE DRAWER */}
      <Dialog.Root open={mobileTreeOpen} onOpenChange={setMobileTreeOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden" />
          <Dialog.Content className="fixed inset-y-0 left-0 z-50 flex w-80 max-w-[85vw] flex-col bg-white shadow-xl lg:hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <span className="text-sm font-bold text-slate-900">Estrutura do curso</span>
              <Dialog.Close className="rounded-lg p-1 text-slate-500 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </Dialog.Close>
            </div>
            <div className="min-h-0 flex-1">
              {tree && (
                <ContentTree
                  tree={tree}
                  selected={selectedNode}
                  onAction={(a) => void handleTreeAction(a)}
                />
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* MOBILE / TABLET PROPERTIES DRAWER */}
      <Dialog.Root open={mobilePropsOpen} onOpenChange={setMobilePropsOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-900/40 min-[1200px]:hidden" />
          <Dialog.Content className="fixed inset-y-0 right-0 z-50 flex w-80 max-w-[85vw] flex-col bg-white shadow-xl min-[1200px]:hidden">
            <PropertiesPanel
              tree={tree}
              selected={selectedNode}
              lesson={activeLesson}
              draft={draft}
              onDraftChange={handleDraftChange}
              onRenameContainer={async (kind, id, title, description) => {
                if (kind === "subject") await api.builderUpdateSubject(id, { title, description });
                if (kind === "unit") await api.builderUpdateUnit(id, { title, description });
                if (kind === "learning_path") await api.builderUpdatePath(id, { title, description });
                if (kind === "module") await api.builderUpdateModule(id, { title, description });
                if (selectedSubjectId) await loadTree(selectedSubjectId, true);
                showToast("Propriedades atualizadas.");
              }}
              onClose={() => setMobilePropsOpen(false)}
            />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* CATALOG MODAL */}
      {catalogOpen && (
        <CatalogModal
          catalog={catalog}
          activeSubjectId={selectedSubjectId}
          canPublish={canPublish}
          onClose={() => setCatalogOpen(false)}
          onSelectSubject={(id) => {
            setSelectedSubjectId(id);
            setCatalogOpen(false);
          }}
          onRefresh={() => loadCatalog(selectedSubjectId)}
          onNotify={(msg) => showToast(msg)}
        />
      )}

      {/* ACTIVITY MODAL */}
      {activityModal.open && (
        <ActivityFormModal
          competencies={tree?.competencies ?? []}
          initialActivity={activityModal.initial}
          onClose={() => setActivityModal({ open: false, initial: null })}
          onSave={handleSaveActivity}
        />
      )}

      {/* CREATE / RENAME PROMPT DIALOG */}
      <Dialog.Root open={Boolean(promptDialog)} onOpenChange={(o) => !o && setPromptDialog(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/40" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
            <Dialog.Title className="text-base font-bold text-slate-900">
              {promptDialog?.mode === "create" ? "Novo elemento" : "Renomear elemento"}
            </Dialog.Title>
            <form onSubmit={(e) => void handleSubmitPrompt(e)} className="mt-4 space-y-4">
              <input
                type="text"
                autoFocus
                required
                value={promptTitle}
                onChange={(e) => setPromptTitle(e.target.value)}
                placeholder="Digite o título..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#58CC02] focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPromptDialog(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#58CC02] px-4 py-2 text-sm font-bold text-white hover:bg-[#4cb402]"
                >
                  Confirmar
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* MOVE DIALOG */}
      <Dialog.Root open={Boolean(moveDialog)} onOpenChange={(o) => !o && setMoveDialog(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/40" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
            <Dialog.Title className="text-base font-bold text-slate-900">
              Mover "{moveDialog?.title}"
            </Dialog.Title>
            <form onSubmit={(e) => void handleSubmitMove(e)} className="mt-4 space-y-4">
              <select
                value={moveTargetId}
                onChange={(e) => setMoveTargetId(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#58CC02] focus:outline-none"
              >
                <option value="">Selecione o destino...</option>
                {moveTargets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMoveDialog(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#58CC02] px-4 py-2 text-sm font-bold text-white hover:bg-[#4cb402]"
                >
                  Mover
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* DELETE CONFIRMATION */}
      <Dialog.Root open={Boolean(deleteDialog)} onOpenChange={(o) => !o && setDeleteDialog(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/40" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
            <Dialog.Title className="text-base font-bold text-slate-900">
              Confirmar exclusão
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-sm text-slate-600">
              Tem certeza que deseja excluir "{deleteDialog?.title}"? Esta ação não pode ser desfeita.
            </Dialog.Description>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteDialog(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700"
              >
                Excluir
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {toast && (
        <div
          role="status"
          className={`fixed bottom-4 right-4 z-50 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-lg ${
            toast.tone === "error" ? "bg-rose-600" : "bg-slate-900"
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
