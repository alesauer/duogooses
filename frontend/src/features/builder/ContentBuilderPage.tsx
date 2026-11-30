import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import * as Dialog from '@radix-ui/react-dialog';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  Download,
  Eye,
  History,
  Layers,
  List,
  Loader2,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  RefreshCw,
  Route,
  Save,
  Send,
  Settings,
  SlidersHorizontal,
  WifiOff,
  X,
} from 'lucide-react';

import { api } from '@/api/endpoints';
import type { AuthorActivity } from '@/api/types';
import { Badge } from '@/components/ui/Card';
import { isAdminPublisher, useAuthStore } from '@/stores/authStore';
import { ActivityFormModal } from './ActivityFormModal';
import { CatalogModal } from './CatalogModal';
import { CourseDetailView, type CourseTab } from './CourseDetailView';
import { CoursesCatalogView } from './CoursesCatalogView';
import {
  clearLocalLessonDraft,
  loadLocalLessonDraft,
  saveLocalLessonDraft,
  type LocalLessonDraftRecord,
} from './draftRecoveryStore';
import { LessonEditorPane, type EditorWidthMode, type LessonDraft } from './LessonEditorPane';
import { PropertiesPanel } from './PropertiesPanel';
import { SubjectManagerView } from './SubjectManagerView';
import { SubjectTrailsInfoView } from './SubjectTrailsInfoView';
import type {
  LessonTab,
  StudioCatalog,
  StudioLessonDetail,
  StudioModule,
  StudioSubjectTree,
} from './studioTypes';
import { useAutosave } from './useAutosave';

type StudioViewMode = 'manager' | 'trails' | 'lesson';

type RenameDialogState = {
  kind: 'unit' | 'module' | 'lesson';
  id: string;
  currentTitle: string;
} | null;

type DeleteDialogState = {
  kind: 'unit' | 'module' | 'lesson' | 'activity';
  id: string;
  title: string;
  trailRefs?: Array<{ id: string; title: string; status: string }>;
} | null;

type MoveDialogState = {
  kind: 'module' | 'lesson';
  id: string;
  title: string;
} | null;

const STATUS_BADGE: Record<string, { label: string; tone: 'brand' | 'gold' | 'neutral' | 'coral' }> = {
  published: { label: 'Publicado', tone: 'brand' },
  in_review: { label: 'Em revisão', tone: 'gold' },
  approved: { label: 'Aprovado', tone: 'brand' },
  draft: { label: 'Rascunho', tone: 'neutral' },
  archived: { label: 'Arquivado', tone: 'coral' },
};

function toDraft(lesson: StudioLessonDetail): LessonDraft {
  return {
    title: lesson.title,
    summary: lesson.summary ?? '',
    objective: lesson.objective ?? '',
    content_html: lesson.content_html ?? '',
    estimated_minutes: lesson.estimated_minutes ?? 8,
    difficulty: lesson.difficulty ?? 'medium',
    xp_reward: lesson.xp_reward ?? null,
    availability: lesson.availability ?? 'available',
    available_from: lesson.available_from ?? null,
    learning_objectives: lesson.learning_objectives ?? [],
    prerequisite_ids: lesson.prerequisite_ids ?? [],
    competency_ids: lesson.competency_ids ?? [],
  };
}

function getAllModules(tree: StudioSubjectTree | null): Array<{
  module: StudioModule;
  unitTitle: string | null;
}> {
  if (!tree) return [];
  const out: Array<{ module: StudioModule; unitTitle: string | null }> = [];
  const seen = new Set<string>();
  for (const u of tree.units) {
    const mods =
      u.modules && u.modules.length > 0 ? u.modules : u.learning_paths.flatMap((p) => p.modules);
    for (const m of mods) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        out.push({ module: m, unitTitle: u.title });
      }
    }
  }
  for (const m of tree.modules ?? []) {
    if (!seen.has(m.id)) {
      seen.add(m.id);
      out.push({ module: m, unitTitle: null });
    }
  }
  return out;
}

function findLessonBreadcrumb(tree: StudioSubjectTree | null, lessonId: string): string[] {
  if (!tree) return [];
  for (const { module, unitTitle } of getAllModules(tree)) {
    if (module.lessons.some((l) => l.id === lessonId)) {
      return unitTitle ? [tree.title, unitTitle, module.title] : [tree.title, module.title];
    }
  }
  return [tree.title];
}

export function ContentBuilderPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const canPublish = isAdminPublisher(user);

  const selectedCourseId = searchParams.get('course') || '';
  const courseTab = (searchParams.get('tab') as CourseTab | null) || 'disciplines';
  const selectedSubjectId = searchParams.get('subject') || '';
  const viewParam = (searchParams.get('view') as StudioViewMode | null) || 'manager';
  const selectedLessonId = searchParams.get('lesson') || '';

  // Catalog & active subject tree
  const [catalog, setCatalog] = useState<StudioCatalog>({ degree_programs: [], subjects: [] });
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [tree, setTree] = useState<StudioSubjectTree | null>(null);
  const [treeLoading, setTreeLoading] = useState(false);

  // Active lesson editor state
  const [activeLesson, setActiveLesson] = useState<StudioLessonDetail | null>(null);
  const [draft, setDraft] = useState<LessonDraft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [activeTab, setActiveTab] = useState<LessonTab>('content');
  const [editorMode, setEditorMode] = useState<EditorWidthMode>('comfortable');
  const [recoveredDraft, setRecoveredDraft] = useState<LocalLessonDraftRecord | null>(null);
  const [lessonLoading, setLessonLoading] = useState(false);

  // Drawers & Modals (side panels closed by default for focused workspace!)
  const [lessonNavDrawerOpen, setLessonNavDrawerOpen] = useState(false);
  const [propsDrawerOpen, setPropsDrawerOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [renameDialog, setRenameDialog] = useState<RenameDialogState>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [deleteDialog, setDeleteDialog] = useState<DeleteDialogState>(null);
  const [moveDialog, setMoveDialog] = useState<MoveDialogState>(null);
  const [moveTargetValue, setMoveTargetValue] = useState('');
  const [activityModal, setActivityModal] = useState<{
    open: boolean;
    initial: (AuthorActivity & { xp_reward?: number | null }) | null;
  }>({ open: false, initial: null });

  const [aiLoading, setAiLoading] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);
  const [leavePendingAction, setLeavePendingAction] = useState<(() => void) | null>(null);
  const [publishValidationDialog, setPublishValidationDialog] = useState<{
    issues: string[];
    warnings: string[];
    canOverride: boolean;
  } | null>(null);
  const [versionsDialog, setVersionsDialog] = useState<{
    loading: boolean;
    currentVersion: number;
    hasUnpublishedChanges: boolean;
    versions: Array<{
      id: string;
      version_number: number;
      title: string;
      summary: string;
      estimated_minutes: number;
      activity_count: number;
      published_at: string;
      published_by_name: string;
      is_current: boolean;
    }>;
  } | null>(null);
  const [publishModuleDialog, setPublishModuleDialog] = useState<StudioModule | null>(null);
  const [publishingModule, setPublishingModule] = useState(false);

  const showToast = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    setToast({ message, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3500);
  }, []);

  // Navigation helpers via URL search params (Courses -> Course -> Subject -> Lesson)
  const goToCatalog = useCallback(() => {
    setSearchParams({});
  }, [setSearchParams]);

  const goToCourse = useCallback(
    (courseId: string, tab: CourseTab = 'disciplines') => {
      setSearchParams({ course: courseId, tab });
    },
    [setSearchParams],
  );

  const goToSubject = useCallback(
    (subjectId: string, view: 'manager' | 'trails' = 'manager', courseId?: string) => {
      const cid = courseId ?? selectedCourseId ?? tree?.degree_program_id ?? '';
      const params: Record<string, string> = { subject: subjectId, view };
      if (cid) params.course = cid;
      setSearchParams(params);
    },
    [setSearchParams, selectedCourseId, tree?.degree_program_id],
  );

  const goToLesson = useCallback(
    (subjectId: string, lessonId: string, courseId?: string) => {
      setActiveTab('content');
      const cid = courseId ?? selectedCourseId ?? tree?.degree_program_id ?? '';
      const params: Record<string, string> = {
        subject: subjectId,
        view: 'lesson',
        lesson: lessonId,
      };
      if (cid) params.course = cid;
      setSearchParams(params);
    },
    [setSearchParams, selectedCourseId, tree?.degree_program_id],
  );

  // Load Catalog
  const loadCatalog = useCallback(async () => {
    try {
      const cat = await api.builderGetCatalog();
      setCatalog(cat);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao carregar catálogo.', 'error');
    } finally {
      setLoadingCatalog(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  // Load light subject tree when a subject is opened
  const loadTree = useCallback(
    async (subjectId: string) => {
      if (!subjectId) {
        setTree(null);
        return;
      }
      setTreeLoading(true);
      try {
        const data = await api.builderGetLightTree(subjectId);
        setTree(data);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Erro ao carregar disciplina.', 'error');
      } finally {
        setTreeLoading(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    if (selectedSubjectId) {
      void loadTree(selectedSubjectId);
    } else {
      setTree(null);
    }
  }, [selectedSubjectId, loadTree]);

  // Load full lesson detail when in lesson view + check IndexedDB for unsynced recovery draft
  const loadLesson = useCallback(
    async (lessonId: string) => {
      setLessonLoading(true);
      setRecoveredDraft(null);
      try {
        const detail = await api.builderGetLesson(lessonId);
        setActiveLesson(detail);
        setDraft(toDraft(detail));
        setDirty(false);
        const local = await loadLocalLessonDraft(lessonId);
        if (local) {
          setRecoveredDraft(local);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Erro ao carregar lição.', 'error');
      } finally {
        setLessonLoading(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    if (viewParam === 'lesson' && selectedLessonId) {
      void loadLesson(selectedLessonId);
    } else {
      setActiveLesson(null);
      setDraft(null);
      setRecoveredDraft(null);
      setDirty(false);
    }
  }, [viewParam, selectedLessonId, loadLesson]);

  // Autosave with optimistic concurrency (expected_updated_at) + IndexedDB cleanup on server ACK
  const handlePersistLesson = useCallback(
    async (currentDraft: LessonDraft | null, options?: { force?: boolean }) => {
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
        ...(options?.force ? {} : { expected_updated_at: activeLesson.updated_at }),
      });
      await clearLocalLessonDraft(activeLesson.id);
      setRecoveredDraft(null);
      setDirty(false);
      setActiveLesson((prev) => (prev ? { ...prev, ...updated } : prev));
      if (selectedSubjectId) {
        void loadTree(selectedSubjectId);
      }
    },
    [activeLesson, selectedSubjectId, loadTree],
  );

  const {
    status: saveStatus,
    lastSavedAt,
    errorMsg: saveErrorMsg,
    flush: flushSave,
    setStatus: setSaveStatus,
  } = useAutosave<LessonDraft | null>({
    value: draft,
    dirty,
    delayMs: 1200,
    onSave: handlePersistLesson,
  });

  const handleDraftChange = useCallback(
    (patch: Partial<LessonDraft>) => {
      setDraft((prev) => {
        if (!prev) return prev;
        const next = { ...prev, ...patch };
        if (activeLesson) {
          void saveLocalLessonDraft(activeLesson.id, next, activeLesson.updated_at);
        }
        return next;
      });
      setDirty(true);
    },
    [activeLesson],
  );

  const safeLeaveLesson = useCallback(
    async (next: () => void) => {
      if (!dirty) {
        next();
        return;
      }
      const ok = await flushSave();
      if (ok) {
        next();
        return;
      }
      setLeavePendingAction(() => next);
    },
    [dirty, flushSave],
  );

  // Ctrl/Cmd + S shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void flushSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [flushSave]);

  const effectiveCourseId = selectedCourseId || tree?.degree_program_id || '';
  const activeCourse = useMemo(
    () => catalog.degree_programs.find((d) => d.id === effectiveCourseId) ?? null,
    [catalog.degree_programs, effectiveCourseId],
  );
  const courseName = activeCourse?.title ?? null;

  const courseSubjects = useMemo(
    () => catalog.subjects.filter((s) => s.degree_program_id === effectiveCourseId),
    [catalog.subjects, effectiveCourseId],
  );

  const allModules = useMemo(() => getAllModules(tree), [tree]);

  const lessonBreadcrumb = useMemo(
    () => (activeLesson ? findLessonBreadcrumb(tree, activeLesson.id) : []),
    [tree, activeLesson],
  );

  // Manager CRUD handlers
  const handleCreateUnit = async (title: string) => {
    if (!tree) return;
    await api.builderCreateUnit(tree.id, { title });
    await loadTree(tree.id);
    showToast('Unidade criada.');
  };

  const handleCreateModule = async (title: string, unitId?: string | null) => {
    if (!tree) return;
    if (unitId) {
      await api.builderCreateUnitModule(unitId, { title });
    } else {
      await api.builderCreateSubjectModule(tree.id, { title });
    }
    await loadTree(tree.id);
    showToast('Módulo criado.');
  };

  const handleCreateLesson = async (moduleId: string, title: string) => {
    if (!tree) return;
    await api.builderCreateLesson(moduleId, {
      title,
      summary: '',
      content_html: '',
      estimated_minutes: 8,
    });
    await loadTree(tree.id);
    showToast('Lição criada.');
  };

  const handleSubmitRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameDialog || !renameTitle.trim() || !tree) return;
    const title = renameTitle.trim();
    try {
      if (renameDialog.kind === 'unit') await api.builderUpdateUnit(renameDialog.id, { title });
      if (renameDialog.kind === 'module') await api.builderUpdateModule(renameDialog.id, { title });
      if (renameDialog.kind === 'lesson') {
        await api.builderUpdateLesson(renameDialog.id, { title });
        if (activeLesson?.id === renameDialog.id) {
          setDraft((prev) => (prev ? { ...prev, title } : prev));
        }
      }
      setRenameDialog(null);
      await loadTree(tree.id);
      showToast('Nome atualizado.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao renomear.', 'error');
    }
  };

  const handleDuplicate = async (
    kind: 'unit' | 'module' | 'lesson',
    id: string,
    options?: { includeContent?: boolean },
  ) => {
    if (!tree) return;
    try {
      await api.builderDuplicate(
        kind,
        id,
        options?.includeContent !== undefined
          ? { include_content: options.includeContent }
          : undefined,
      );
      await loadTree(tree.id);
      showToast(
        kind === 'module' && options?.includeContent === false
          ? 'Estrutura do módulo duplicada.'
          : 'Elemento duplicado.',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao duplicar.', 'error');
    }
  };

  const handleRequestDelete = async (
    kind: 'unit' | 'module' | 'lesson' | 'activity',
    id: string,
    title: string,
  ) => {
    let trailRefs: Array<{ id: string; title: string; status: string }> | undefined;
    if (kind === 'lesson') {
      try {
        const res = await api.builderGetLessonReferences(id);
        trailRefs = res.trails;
      } catch {
        trailRefs = undefined;
      }
    }
    setDeleteDialog({ kind, id, title, trailRefs });
  };

  const handleConfirmDelete = async () => {
    if (!deleteDialog || !tree) return;
    try {
      if (deleteDialog.kind === 'unit') await api.builderDeleteUnit(deleteDialog.id);
      if (deleteDialog.kind === 'module') await api.builderDeleteModule(deleteDialog.id);
      if (deleteDialog.kind === 'lesson') await api.builderDeleteLesson(deleteDialog.id);
      if (deleteDialog.kind === 'activity') await api.builderDeleteActivity(deleteDialog.id);

      if (deleteDialog.kind === 'activity' && activeLesson) {
        await loadLesson(activeLesson.id);
      } else if (deleteDialog.kind === 'lesson' && selectedLessonId === deleteDialog.id) {
        goToSubject(tree.id, 'manager');
      }
      await loadTree(tree.id);
      setDeleteDialog(null);
      showToast('Elemento excluído.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao excluir.', 'error');
    }
  };

  const handleReorder = async (
    entityType: 'unit' | 'module' | 'lesson',
    parentId: string,
    orderedIds: string[],
  ) => {
    if (!tree) return;
    try {
      await api.builderReorder({ entity_type: entityType, parent_id: parentId, ordered_ids: orderedIds });
      await loadTree(tree.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao reordenar.', 'error');
    }
  };

  const handleSubmitMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveDialog || !moveTargetValue || !tree) {
      setMoveDialog(null);
      return;
    }
    try {
      if (moveDialog.kind === 'module') {
        if (moveTargetValue === '__ROOT__') {
          await api.builderMove({
            entity_type: 'module',
            id: moveDialog.id,
            new_parent_id: tree.id,
            target_type: 'subject',
          });
        } else {
          await api.builderMove({
            entity_type: 'module',
            id: moveDialog.id,
            new_parent_id: moveTargetValue,
            target_type: 'unit',
          });
        }
      } else {
        await api.builderMove({
          entity_type: 'lesson',
          id: moveDialog.id,
          new_parent_id: moveTargetValue,
          target_type: 'module',
        });
      }
      await loadTree(tree.id);
      setMoveDialog(null);
      showToast('Elemento movido.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao mover.', 'error');
    }
  };

  // Activity handlers
  const handleSaveActivity = async (payload: Record<string, unknown>, activityId?: string) => {
    if (!activeLesson || !tree) return;
    if (activityId) {
      await api.builderUpdateActivity(activityId, payload);
      showToast('Atividade atualizada.');
    } else {
      await api.builderCreateActivity(activeLesson.id, payload);
      showToast('Atividade criada.');
    }
    await loadLesson(activeLesson.id);
    await loadTree(tree.id);
  };

  const handleAISuggest = async () => {
    if (!activeLesson || !draft || !tree) return;
    setAiLoading(true);
    try {
      const res = await api.suggestActivitiesWithAI({
        lesson_id: activeLesson.id,
        topic: draft.title,
        activity_type: 'multiple_choice',
        count: 2,
        save_as_drafts: true,
      });
      await loadLesson(activeLesson.id);
      await loadTree(tree.id);
      showToast(`${res.suggestions.length} atividades sugeridas adicionadas.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'IA indisponível no momento.', 'error');
    } finally {
      setAiLoading(false);
    }
  };

  // Editorial publish / submit with structured pre-publish validation
  const executePublish = async (target: 'subject' | 'lesson') => {
    if (!tree) return;
    const targetId = target === 'lesson' && activeLesson ? activeLesson.id : tree.id;
    const action = canPublish ? 'publish' : 'submit-review';
    try {
      await api.editorialAction(target, targetId, action);
      if (target === 'lesson' && activeLesson) await loadLesson(activeLesson.id);
      await loadTree(tree.id);
      await loadCatalog();
      setPublishValidationDialog(null);
      showToast(canPublish ? 'Conteúdo publicado!' : 'Enviado para revisão.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao publicar.', 'error');
    }
  };

  const handlePublish = async (target: 'subject' | 'lesson') => {
    if (!tree) return;
    if (target === 'lesson' && activeLesson) {
      await flushSave();
      try {
        const validation = await api.builderValidateLesson(activeLesson.id);
        if (!validation.valid || validation.warnings.length > 0) {
          setPublishValidationDialog({
            issues: validation.issues,
            warnings: validation.warnings,
            canOverride: validation.valid,
          });
          return;
        }
      } catch {
        // Fallback to server publish validation if pre-check fails transiently
      }
    }
    await executePublish(target);
  };

  const handleOpenVersions = async () => {
    if (!activeLesson) return;
    setVersionsDialog({
      loading: true,
      currentVersion: activeLesson.version_number,
      hasUnpublishedChanges: activeLesson.has_unpublished_changes,
      versions: [],
    });
    try {
      const res = await api.builderListLessonVersions(activeLesson.id);
      setVersionsDialog({
        loading: false,
        currentVersion: res.current_version,
        hasUnpublishedChanges: res.has_unpublished_changes,
        versions: res.versions,
      });
    } catch (err) {
      setVersionsDialog(null);
      showToast(err instanceof Error ? err.message : 'Erro ao carregar histórico de versões.', 'error');
    }
  };

  const handleConfirmPublishModule = async () => {
    if (!publishModuleDialog || !tree) return;
    setPublishingModule(true);
    try {
      const res = await api.builderPublishModule(publishModuleDialog.id);
      await loadTree(tree.id);
      await loadCatalog();
      setPublishModuleDialog(null);
      if (res.skipped_count > 0) {
        showToast(
          `${res.published_count} lição(ões) publicada(s); ${res.skipped_count} ignorada(s) por pendências.`,
        );
      } else {
        showToast(`${res.published_count} lição(ões) do módulo publicada(s) com sucesso!`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao publicar módulo.', 'error');
    } finally {
      setPublishingModule(false);
    }
  };

  const handleExport = async () => {
    if (!tree) return;
    try {
      const data = await api.builderExportSubject(tree.id);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(tree.code || tree.slug).toLowerCase()}-studio.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Disciplina exportada em JSON.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao exportar.', 'error');
    }
  };

  if (loadingCatalog) {
    return (
      <div className="w-full space-y-4 p-6">
        <div className="h-14 animate-pulse rounded-2xl bg-slate-200" />
        <div className="h-80 animate-pulse rounded-2xl bg-slate-200" />
      </div>
    );
  }

  // =========================================================================
  // NÍVEL 1: MEU STUDIO — CATÁLOGO EXCLUSIVO DE CURSOS
  // =========================================================================
  if (!selectedCourseId && !selectedSubjectId) {
    return (
      <div className="box-border flex h-[calc(100dvh-57px)] w-full max-w-none min-w-0 flex-1 flex-col overflow-hidden bg-[#F7F8F5]">
        <CoursesCatalogView
          catalog={catalog}
          canPublish={canPublish}
          onOpenCourse={(courseId) => goToCourse(courseId, 'disciplines')}
          onRefresh={loadCatalog}
          onNotify={showToast}
        />
        {toast && (
          <div
            role="status"
            className={`fixed bottom-4 right-4 z-50 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-lg ${
              toast.tone === 'error' ? 'bg-rose-600' : 'bg-slate-900'
            }`}
          >
            {toast.message}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // NÍVEL 2: GERENCIAMENTO DO CURSO (5 ABAS)
  // =========================================================================
  if (selectedCourseId && !selectedSubjectId) {
    if (!activeCourse) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
          <p className="text-sm font-bold text-slate-600">Curso não encontrado.</p>
          <button
            type="button"
            onClick={goToCatalog}
            className="mt-3 rounded-xl bg-[#58CC02] px-4 py-2 text-xs font-extrabold text-white cursor-pointer"
          >
            Voltar ao Meu Studio
          </button>
        </div>
      );
    }
    return (
      <div className="box-border flex h-[calc(100dvh-57px)] w-full max-w-none min-w-0 flex-1 flex-col overflow-hidden bg-[#F7F8F5]">
        <CourseDetailView
          course={activeCourse}
          subjects={courseSubjects}
          activeTab={courseTab}
          canPublish={canPublish}
          onTabChange={(nextTab) => goToCourse(activeCourse.id, nextTab)}
          onBackToStudio={goToCatalog}
          onOpenSubject={(sid, view = 'manager') => goToSubject(sid, view, activeCourse.id)}
          onRefresh={loadCatalog}
          onNotify={showToast}
        />
        {toast && (
          <div
            role="status"
            className={`fixed bottom-4 right-4 z-50 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-lg ${
              toast.tone === 'error' ? 'bg-rose-600' : 'bg-slate-900'
            }`}
          >
            {toast.message}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // AMBIENTE 3: EDITOR DE LIÇÕES (Focused Full-Width Workspace)
  // =========================================================================
  if (viewParam === 'lesson' && selectedLessonId) {
    const lessonStatus = STATUS_BADGE[activeLesson?.status ?? 'draft'] ?? STATUS_BADGE.draft;
    return (
      <div className="box-border flex h-[calc(100dvh-57px)] w-full max-w-none min-w-0 flex-1 flex-col overflow-hidden bg-[#F7F8F5]">
        {/* Editor Header (compact in focus mode) */}
        <header className="flex w-full shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            {editorMode === 'focus' ? (
              <button
                type="button"
                onClick={() => setEditorMode('comfortable')}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[#58CC02] bg-[#58CC02]/10 px-3 text-xs font-extrabold text-[#2E7200] hover:bg-[#58CC02]/20 cursor-pointer"
              >
                <Minimize2 className="h-3.5 w-3.5" />
                Sair do modo foco
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void safeLeaveLesson(() => goToSubject(selectedSubjectId, 'manager'))}
                  className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Estrutura</span>
                </button>

                <button
                  type="button"
                  onClick={() => setLessonNavDrawerOpen(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  title="Trocar de lição"
                >
                  <List className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Lições</span>
                </button>

                <div className="hidden h-5 w-px bg-slate-200 sm:block" />
              </>
            )}

            <div className="min-w-0">
              {editorMode !== 'focus' && (
                <nav
                  aria-label="Breadcrumb"
                  className="hidden items-center gap-1 text-[11px] font-semibold text-slate-400 md:flex"
                >
                  <button
                    type="button"
                    onClick={() => void safeLeaveLesson(goToCatalog)}
                    className="hover:text-slate-700 cursor-pointer"
                  >
                    Meu Studio
                  </button>
                  {activeCourse && (
                    <>
                      <ChevronRight className="h-3 w-3" />
                      <button
                        type="button"
                        onClick={() =>
                          void safeLeaveLesson(() => goToCourse(activeCourse.id, 'disciplines'))
                        }
                        className="max-w-[140px] truncate hover:text-slate-700 cursor-pointer"
                      >
                        {activeCourse.title}
                      </button>
                    </>
                  )}
                  {lessonBreadcrumb.map((part, idx) => (
                    <span key={`${part}-${idx}`} className="inline-flex items-center gap-1">
                      <ChevronRight className="h-3 w-3" />
                      {idx === 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            void safeLeaveLesson(() => goToSubject(selectedSubjectId, 'manager'))
                          }
                          className="max-w-[140px] truncate hover:text-slate-700 cursor-pointer"
                        >
                          {part}
                        </button>
                      ) : (
                        <span className="max-w-[140px] truncate">{part}</span>
                      )}
                    </span>
                  ))}
                </nav>
              )}
              <h1 className="max-w-[200px] truncate text-sm font-black text-slate-900 sm:max-w-[340px]">
                {draft?.title || activeLesson?.title || 'Carregando lição...'}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {/* Editor width modes: Confortável / Ampla / Foco */}
            <div
              className="hidden items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5 xl:inline-flex"
              role="group"
              aria-label="Largura do editor"
            >
              {(
                [
                  { id: 'comfortable', label: 'Confortável' },
                  { id: 'wide', label: 'Ampla' },
                  { id: 'focus', label: 'Foco' },
                ] as Array<{ id: EditorWidthMode; label: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setEditorMode(m.id);
                    if (m.id === 'focus') setPropsDrawerOpen(false);
                  }}
                  className={`rounded-lg px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
                    editorMode === m.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            {editorMode !== 'focus' && (
              <button
                type="button"
                onClick={() => {
                  setEditorMode('focus');
                  setPropsDrawerOpen(false);
                }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 xl:hidden cursor-pointer"
                title="Modo foco"
                aria-label="Ativar modo foco"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            )}

            <Badge tone={lessonStatus.tone}>{lessonStatus.label}</Badge>

            {/* Permanent live autosave indicator */}
            <span
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500"
              aria-live="polite"
            >
              {saveStatus === 'saving' && (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-500" />
                  <span className="hidden sm:inline">Salvando...</span>
                </>
              )}
              {saveStatus === 'saved' && !dirty && lastSavedAt && (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="hidden md:inline">
                    Salvo às{' '}
                    {lastSavedAt.toLocaleTimeString('pt-BR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </>
              )}
              {saveStatus === 'reconnecting' && (
                <span className="inline-flex items-center gap-1 text-amber-700">
                  <WifiOff className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Reconectando...</span>
                </span>
              )}
              {saveStatus === 'conflict' && (
                <span className="inline-flex items-center gap-1 text-rose-600">
                  <AlertCircle className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Conflito de versão</span>
                </span>
              )}
              {dirty && !['saving', 'reconnecting', 'conflict', 'error'].includes(saveStatus) && (
                <span className="hidden text-amber-600 md:inline">Alterações não salvas</span>
              )}
              {saveStatus === 'error' && (
                <button
                  type="button"
                  onClick={() => void flushSave()}
                  className="inline-flex items-center gap-1 text-rose-600 hover:underline cursor-pointer"
                >
                  <AlertCircle className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Erro ao salvar (tentar)</span>
                </button>
              )}
            </span>

            {activeLesson && editorMode !== 'focus' && (
              <button
                type="button"
                onClick={async () => {
                  await flushSave();
                  navigate(`/lesson/${activeLesson.id}?preview=1`);
                }}
                className="hidden h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 sm:inline-flex cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Pré-visualizar</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void flushSave()}
              disabled={saveStatus === 'saving'}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              title="Salvar (Ctrl+S)"
            >
              <Save className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Salvar</span>
            </button>

            {editorMode !== 'focus' && (
              <>
                <button
                  type="button"
                  onClick={() => void handlePublish('lesson')}
                  className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-[#58CC02] px-3.5 text-xs font-extrabold text-white shadow-xs hover:bg-[#4cb402] cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{canPublish ? 'Publicar' : 'Enviar'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPropsDrawerOpen((v) => !v)}
                  aria-label="Propriedades da lição"
                  title="Propriedades da lição"
                  className={`rounded-xl border p-2 cursor-pointer ${
                    propsDrawerOpen
                      ? 'border-[#58CC02] bg-[#58CC02]/10 text-[#2E7200]'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <SlidersHorizontal className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
        </header>

        {/* Conflict & Recovery Banners */}
        {saveStatus === 'conflict' && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-800 sm:px-6"
          >
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {saveErrorMsg ||
                'Conflito de versão: outra alteração mais recente foi detectada no servidor.'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSaveStatus('idle');
                  if (activeLesson) void loadLesson(activeLesson.id);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-3 py-1 text-xs font-extrabold text-rose-700 hover:bg-rose-100 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Recarregar versão do servidor
              </button>
              <button
                type="button"
                onClick={() => void flushSave({ force: true })}
                className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-extrabold text-white hover:bg-rose-700 cursor-pointer"
              >
                Sobrescrever com minha versão
              </button>
            </div>
          </div>
        )}

        {recoveredDraft && saveStatus !== 'conflict' && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900 sm:px-6"
          >
            <span>
              Encontramos alterações locais não sincronizadas de{' '}
              {new Date(recoveredDraft.savedLocallyAt).toLocaleTimeString('pt-BR', {
                hour: '2-digit',
                minute: '2-digit',
              })}
              .
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraft(recoveredDraft.draft);
                  setDirty(true);
                  setRecoveredDraft(null);
                  showToast('Rascunho local restaurado. Sincronizando...');
                }}
                className="rounded-lg bg-amber-600 px-3 py-1 text-xs font-extrabold text-white hover:bg-amber-700 cursor-pointer"
              >
                Restaurar rascunho
              </button>
              <button
                type="button"
                onClick={() => {
                  if (activeLesson) void clearLocalLessonDraft(activeLesson.id);
                  setRecoveredDraft(null);
                }}
                className="rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-bold text-amber-800 hover:bg-amber-100 cursor-pointer"
              >
                Descartar
              </button>
            </div>
          </div>
        )}

        {/* Focused Editor Canvas */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
            {lessonLoading || !activeLesson || !draft || !tree ? (
              <div className="mx-auto max-w-5xl space-y-4 p-6">
                <div className="h-12 animate-pulse rounded-2xl bg-slate-200" />
                <div className="h-96 animate-pulse rounded-2xl bg-slate-200" />
              </div>
            ) : (
              <LessonEditorPane
                tree={tree}
                lesson={activeLesson}
                draft={draft}
                tab={activeTab}
                editorMode={editorMode}
                breadcrumb={lessonBreadcrumb}
                aiLoading={aiLoading}
                onTabChange={setActiveTab}
                onDraftChange={handleDraftChange}
                onAddActivity={() => setActivityModal({ open: true, initial: null })}
                onEditActivity={(act) => setActivityModal({ open: true, initial: act })}
                onDuplicateActivity={(actId) =>
                  void api.builderDuplicate('activity', actId).then(() => loadLesson(activeLesson.id))
                }
                onDeleteActivity={(actId) =>
                  void handleRequestDelete('activity', actId, 'Atividade')
                }
                onReorderActivities={(ids) =>
                  void api
                    .builderReorder({
                      entity_type: 'activity',
                      parent_id: activeLesson.id,
                      ordered_ids: ids,
                    })
                    .then(() => loadLesson(activeLesson.id))
                }
                onAISuggest={() => void handleAISuggest()}
                onCreateCompetency={async (payload) => {
                  await api.builderCreateCompetency({ subject_id: tree.id, ...payload });
                  await loadTree(tree.id);
                  showToast('Competência adicionada.');
                }}
                onOpenFullPreview={() => {
                  void flushSave().then(() => navigate(`/lesson/${activeLesson.id}?preview=1`));
                }}
                onOpenVersions={() => void handleOpenVersions()}
              />
            )}
          </div>

          {/* Collapsible Properties Drawer on Desktop */}
          {propsDrawerOpen && tree && (
            <aside className="hidden w-80 shrink-0 border-l border-slate-200 bg-white lg:flex lg:flex-col">
              <PropertiesPanel
                tree={tree}
                selected={activeLesson ? { kind: 'lesson', id: activeLesson.id } : null}
                lesson={activeLesson}
                draft={draft}
                onDraftChange={handleDraftChange}
                onRenameContainer={async () => {}}
                onClose={() => setPropsDrawerOpen(false)}
              />
            </aside>
          )}
        </div>

        {/* Mobile/Tablet Properties Drawer */}
        <Dialog.Root
          open={propsDrawerOpen && typeof window !== 'undefined' && window.innerWidth < 1024}
          onOpenChange={setPropsDrawerOpen}
        >
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden" />
            <Dialog.Content className="fixed inset-y-0 right-0 z-50 flex w-80 max-w-[88vw] flex-col bg-white shadow-xl lg:hidden">
              {tree && (
                <PropertiesPanel
                  tree={tree}
                  selected={activeLesson ? { kind: 'lesson', id: activeLesson.id } : null}
                  lesson={activeLesson}
                  draft={draft}
                  onDraftChange={handleDraftChange}
                  onRenameContainer={async () => {}}
                  onClose={() => setPropsDrawerOpen(false)}
                />
              )}
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>

        {/* Quick Lesson Switcher Drawer */}
        <Dialog.Root open={lessonNavDrawerOpen} onOpenChange={setLessonNavDrawerOpen}>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-900/40" />
            <Dialog.Content className="fixed inset-y-0 left-0 z-50 flex w-80 max-w-[88vw] flex-col bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5">
                <Dialog.Title className="text-sm font-black text-slate-900">
                  Lições de {tree?.title}
                </Dialog.Title>
                <Dialog.Close className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                  <X className="h-4 w-4" />
                </Dialog.Close>
              </div>
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
                {allModules.map(({ module, unitTitle }) => (
                  <div key={module.id} className="space-y-1">
                    <p className="text-[11px] font-black uppercase tracking-wide text-slate-400">
                      {unitTitle ? `${unitTitle} › ` : ''}
                      {module.title}
                    </p>
                    {module.lessons.map((ls) => {
                      const active = ls.id === selectedLessonId;
                      return (
                        <button
                          key={ls.id}
                          type="button"
                          onClick={async () => {
                            await flushSave();
                            setLessonNavDrawerOpen(false);
                            goToLesson(selectedSubjectId, ls.id);
                          }}
                          className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-bold transition cursor-pointer ${
                            active
                              ? 'bg-[#58CC02]/15 text-[#2E7200]'
                              : 'text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <span className="truncate">{ls.title}</span>
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              ls.status === 'published' ? 'bg-emerald-500' : 'bg-slate-300'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>

        {/* Activity Modal */}
        {activityModal.open && (
          <ActivityFormModal
            competencies={tree?.competencies ?? []}
            initialActivity={activityModal.initial}
            onClose={() => setActivityModal({ open: false, initial: null })}
            onSave={handleSaveActivity}
          />
        )}

        {/* Delete Activity Confirmation */}
        <Dialog.Root open={Boolean(deleteDialog)} onOpenChange={(o) => !o && setDeleteDialog(null)}>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45" />
            <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
              <Dialog.Title className="text-base font-black text-slate-900">
                Confirmar exclusão
              </Dialog.Title>
              <Dialog.Description className="mt-2 text-sm text-slate-600">
                Deseja realmente excluir &quot;{deleteDialog?.title}&quot;?
              </Dialog.Description>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteDialog(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmDelete()}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-rose-700 cursor-pointer"
                >
                  Excluir
                </button>
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>

        {/* Pre-publish Validation Modal */}
        <Dialog.Root
          open={Boolean(publishValidationDialog)}
          onOpenChange={(o) => !o && setPublishValidationDialog(null)}
        >
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs" />
            <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[94vw] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-2">
                <Dialog.Title className="text-base font-black text-slate-900">
                  {publishValidationDialog?.canOverride
                    ? 'Revisão antes de publicar'
                    : 'Pendências obrigatórias para publicação'}
                </Dialog.Title>
                <button
                  type="button"
                  onClick={() => setPublishValidationDialog(null)}
                  aria-label="Fechar"
                  className="rounded-xl p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <Dialog.Description className="mt-1 text-xs font-semibold text-slate-500">
                {publishValidationDialog?.canOverride
                  ? 'A lição atende aos requisitos mínimos, mas identificamos pontos recomendados:'
                  : 'Corrija os itens abaixo antes de disponibilizar esta lição aos estudantes:'}
              </Dialog.Description>

              <div className="mt-4 space-y-3">
                {(publishValidationDialog?.issues.length ?? 0) > 0 && (
                  <ul className="space-y-2 rounded-2xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs font-bold text-rose-800">
                    {publishValidationDialog?.issues.map((issue, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                        <span>{issue}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {(publishValidationDialog?.warnings.length ?? 0) > 0 && (
                  <ul className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs font-bold text-amber-900">
                    {publishValidationDialog?.warnings.map((w, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                        <span>{w}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="mt-5 flex flex-wrap justify-end gap-2">
                {!publishValidationDialog?.canOverride && (
                  <button
                    type="button"
                    onClick={() => {
                      setPublishValidationDialog(null);
                      setActiveTab('activities');
                    }}
                    className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Ir para Atividades
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPublishValidationDialog(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Revisar conteúdo
                </button>
                {publishValidationDialog?.canOverride && (
                  <button
                    type="button"
                    onClick={() => void executePublish('lesson')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#58CC02] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#4cb402] cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {canPublish ? 'Publicar mesmo assim' : 'Enviar para revisão'}
                  </button>
                )}
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>

        {/* Lesson Version History Modal */}
        <Dialog.Root
          open={Boolean(versionsDialog)}
          onOpenChange={(o) => !o && setVersionsDialog(null)}
        >
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs" />
            <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[85vh] w-[94vw] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <History className="h-5 w-5 text-slate-700" />
                  <Dialog.Title className="text-base font-black text-slate-900">
                    Histórico de versões publicadas
                  </Dialog.Title>
                </div>
                <button
                  type="button"
                  onClick={() => setVersionsDialog(null)}
                  aria-label="Fechar"
                  className="rounded-xl p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <Dialog.Description className="mt-1 text-xs font-semibold text-slate-500">
                Cada publicação gera uma versão imutável preservando o histórico de tentativas dos
                estudantes.
              </Dialog.Description>

              {versionsDialog?.hasUnpublishedChanges && (
                <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-900">
                  Há alterações em rascunho ainda não publicadas. Os estudantes continuam acessando
                  a versão publicada atual até que você clique em Publicar novamente.
                </div>
              )}

              <div className="mt-4 space-y-2.5">
                {versionsDialog?.loading ? (
                  <div className="space-y-2">
                    <div className="h-16 animate-pulse rounded-2xl bg-slate-100" />
                    <div className="h-16 animate-pulse rounded-2xl bg-slate-100" />
                  </div>
                ) : (versionsDialog?.versions.length ?? 0) === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 py-8 text-center text-xs font-semibold text-slate-500">
                    Esta lição ainda não possui nenhuma versão publicada.
                  </div>
                ) : (
                  versionsDialog?.versions.map((v) => (
                    <div
                      key={v.id}
                      className={`rounded-2xl border p-3.5 ${
                        v.is_current
                          ? 'border-[#58CC02] bg-[#58CC02]/5'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="rounded-lg bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-black text-white">
                            v{v.version_number}
                          </span>
                          <span className="text-sm font-black text-slate-900">{v.title}</span>
                        </div>
                        {v.is_current && <Badge tone="brand">Ativa para alunos</Badge>}
                      </div>
                      <p className="mt-1.5 text-[11px] font-semibold text-slate-500">
                        Publicada em{' '}
                        {new Date(v.published_at).toLocaleString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}{' '}
                        por {v.published_by_name} • {v.activity_count} atividade
                        {v.activity_count === 1 ? '' : 's'} • {v.estimated_minutes} min
                      </p>
                    </div>
                  ))
                )}
              </div>

              <div className="mt-5 flex justify-end">
                <button
                  type="button"
                  onClick={() => setVersionsDialog(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>

        {/* Safe Leave Unsaved Changes Modal (replaces window.confirm) */}
        <Dialog.Root
          open={Boolean(leavePendingAction)}
          onOpenChange={(o) => !o && setLeavePendingAction(null)}
        >
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs" />
            <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
              <Dialog.Title className="text-base font-black text-slate-900">
                Alterações ainda não sincronizadas
              </Dialog.Title>
              <Dialog.Description className="mt-2 text-xs font-semibold text-slate-600">
                Não foi possível sincronizar suas últimas alterações com o servidor agora. Elas
                continuam protegidas localmente neste navegador para recuperação automática.
              </Dialog.Description>
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLeavePendingAction(null)}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Continuar editando
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const action = leavePendingAction;
                    const ok = await flushSave();
                    if (ok && action) {
                      setLeavePendingAction(null);
                      action();
                    }
                  }}
                  className="rounded-xl bg-[#58CC02] px-3.5 py-2 text-xs font-extrabold text-white hover:bg-[#4cb402] cursor-pointer"
                >
                  Tentar salvar e sair
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const action = leavePendingAction;
                    setLeavePendingAction(null);
                    action?.();
                  }}
                  className="rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-amber-700 cursor-pointer"
                >
                  Sair mesmo assim
                </button>
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>

        {toast && (
          <div
            role="status"
            className={`fixed bottom-4 right-4 z-50 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-lg ${
              toast.tone === 'error' ? 'bg-rose-600' : 'bg-slate-900'
            }`}
          >
            {toast.message}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // AMBIENTE 2 (GERENCIADOR DE CONTEÚDO) & AMBIENTE 4 (TRILHAS INDEPENDENTES)
  // =========================================================================
  const subjStatus = STATUS_BADGE[tree?.status ?? 'draft'] ?? STATUS_BADGE.draft;

  return (
    <div className="box-border flex h-[calc(100dvh-57px)] w-full max-w-none min-w-0 flex-1 flex-col overflow-hidden bg-[#F7F8F5]">
      {/* Subject Studio Header */}
      <header className="flex w-full shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() =>
              activeCourse ? goToCourse(activeCourse.id, 'disciplines') : goToCatalog()
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">{activeCourse ? 'Curso' : 'Meu Studio'}</span>
          </button>

          <div className="min-w-0">
            <nav
              aria-label="Breadcrumb"
              className="flex flex-wrap items-center gap-1 text-[11px] font-semibold text-slate-400"
            >
              <button
                type="button"
                onClick={goToCatalog}
                className="hover:text-slate-700 cursor-pointer"
              >
                Meu Studio
              </button>
              {activeCourse && (
                <>
                  <ChevronRight className="h-3 w-3" />
                  <button
                    type="button"
                    onClick={() => goToCourse(activeCourse.id, 'disciplines')}
                    className="max-w-[160px] truncate hover:text-slate-700 cursor-pointer"
                  >
                    {courseName}
                  </button>
                </>
              )}
              <ChevronRight className="h-3 w-3" />
              <span className="truncate font-bold text-slate-600">{tree?.title ?? 'Disciplina'}</span>
            </nav>
            <div className="flex items-center gap-2">
              <h1 className="max-w-[220px] truncate text-base font-black text-slate-900 sm:max-w-md">
                {tree?.title ?? 'Carregando...'}
              </h1>
              {tree && <Badge tone={subjStatus.tone}>{subjStatus.label}</Badge>}
            </div>
          </div>
        </div>

        {/* Mode tabs: Conteúdo vs Trilhas */}
        <div className="order-3 flex w-full items-center justify-between gap-2 sm:order-2 sm:w-auto">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => goToSubject(selectedSubjectId, 'manager')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                viewParam !== 'trails'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Conteúdo
            </button>
            <button
              type="button"
              onClick={() => goToSubject(selectedSubjectId, 'trails')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                viewParam === 'trails'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Route className="h-3.5 w-3.5" />
              Trilhas de Aprendizagem
              {(tree?.trails?.length ?? 0) > 0 && (
                <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-black text-slate-700">
                  {tree?.trails?.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Right Actions */}
        <div className="order-2 flex items-center gap-2 sm:order-3">
          {tree && (
            <button
              type="button"
              onClick={() => navigate(`/learn?subject=${tree.id}`)}
              className="hidden h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 md:inline-flex cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" />
              Visualizar como aluno
            </button>
          )}

          <button
            type="button"
            onClick={() => void handlePublish('subject')}
            disabled={!tree}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#58CC02] px-4 text-xs font-extrabold text-white shadow-xs hover:bg-[#4cb402] disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{canPublish ? 'Publicar' : 'Enviar revisão'}</span>
          </button>

          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                aria-label="Configurações da disciplina"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={6}
                className="z-50 min-w-[200px] rounded-2xl border border-slate-200 bg-white p-1.5 text-xs font-bold text-slate-700 shadow-lg"
              >
                <DropdownMenu.Item
                  onSelect={() => setSettingsModalOpen(true)}
                  className="flex items-center gap-2 rounded-xl px-3 py-2 outline-none hover:bg-slate-100 cursor-pointer"
                >
                  <Settings className="h-3.5 w-3.5" /> Configurações & professores
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={() => void handleExport()}
                  className="flex items-center gap-2 rounded-xl px-3 py-2 outline-none hover:bg-slate-100 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" /> Exportar JSON
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </header>

      {/* Main Content Area */}
      {treeLoading || !tree ? (
        <div className="space-y-4 p-8">
          <div className="h-16 animate-pulse rounded-2xl bg-slate-200" />
          <div className="h-64 animate-pulse rounded-2xl bg-slate-200" />
        </div>
      ) : viewParam === 'trails' ? (
        <SubjectTrailsInfoView
          subjectId={tree.id}
          subjectTitle={tree.title}
          courseName={courseName}
          onGoToCourseTrails={
            activeCourse ? () => goToCourse(activeCourse.id, 'trails') : undefined
          }
        />
      ) : (
        <SubjectManagerView
          tree={tree}
          onOpenLesson={(lessonId) => goToLesson(tree.id, lessonId)}
          onPreviewLesson={(lessonId) => navigate(`/lesson/${lessonId}?preview=1`)}
          onCreateUnit={handleCreateUnit}
          onCreateModule={handleCreateModule}
          onCreateLesson={handleCreateLesson}
          onRename={(kind, id, currentTitle) => {
            setRenameTitle(currentTitle);
            setRenameDialog({ kind, id, currentTitle });
          }}
          onDuplicate={handleDuplicate}
          onMove={(kind, id, title) => {
            setMoveTargetValue('');
            setMoveDialog({ kind, id, title });
          }}
          onDelete={(kind, id, title) => void handleRequestDelete(kind, id, title)}
          onReorder={handleReorder}
          onPublishModule={canPublish ? (mod) => setPublishModuleDialog(mod) : undefined}
          onUpdateModuleVisual={async (moduleId, visual) => {
            await api.builderUpdateModule(moduleId, visual);
            await loadTree(tree.id);
            showToast('Visual do módulo atualizado!');
          }}
        />
      )}

      {/* Discipline Settings Modal (reusing CatalogModal) */}
      {settingsModalOpen && (
        <CatalogModal
          catalog={catalog}
          activeSubjectId={selectedSubjectId}
          canPublish={canPublish}
          onClose={() => setSettingsModalOpen(false)}
          onSelectSubject={(id) => {
            setSettingsModalOpen(false);
            goToSubject(id, 'manager');
          }}
          onRefresh={async () => {
            await loadCatalog();
            if (selectedSubjectId) await loadTree(selectedSubjectId);
          }}
          onNotify={(msg) => showToast(msg)}
        />
      )}

      {/* Module Publish Summary Modal */}
      <Dialog.Root
        open={Boolean(publishModuleDialog)}
        onOpenChange={(o) => !o && !publishingModule && setPublishModuleDialog(null)}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[85vh] w-[94vw] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <Dialog.Title className="text-base font-black text-slate-900">
                Publicar módulo: {publishModuleDialog?.title}
              </Dialog.Title>
              <button
                type="button"
                disabled={publishingModule}
                onClick={() => setPublishModuleDialog(null)}
                aria-label="Fechar"
                className="rounded-xl p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <Dialog.Description className="mt-1 text-xs font-semibold text-slate-500">
              Confira o resumo antes de publicar. Lições sem atividades serão mantidas em rascunho e
              não serão publicadas silenciosamente.
            </Dialog.Description>

            {publishModuleDialog && (
              <div className="mt-4 space-y-2">
                {publishModuleDialog.lessons.map((ls, idx) => {
                  const ready = ls.activity_count > 0;
                  return (
                    <div
                      key={ls.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 px-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-bold text-slate-900">
                          <span className="mr-1.5 font-mono text-[11px] text-slate-400">
                            {String(idx + 1).padStart(3, '0')}
                          </span>
                          {ls.title}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-500">
                          {ls.activity_count} atividade{ls.activity_count === 1 ? '' : 's'} •{' '}
                          {ls.has_content ? 'com conteúdo' : 'sem texto teórico'}
                        </p>
                      </div>
                      {ready ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Pronta
                        </span>
                      ) : (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
                          <AlertCircle className="h-3.5 w-3.5" /> Sem atividades
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={publishingModule}
                onClick={() => setPublishModuleDialog(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  publishingModule ||
                  !publishModuleDialog?.lessons.some((l) => l.activity_count > 0)
                }
                onClick={() => void handleConfirmPublishModule()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#58CC02] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#4cb402] disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                {publishingModule ? 'Publicando...' : 'Confirmar publicação'}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Rename Modal */}
      <Dialog.Root open={Boolean(renameDialog)} onOpenChange={(o) => !o && setRenameDialog(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <Dialog.Title className="text-base font-black text-slate-900">
              Renomear elemento
            </Dialog.Title>
            <form onSubmit={(e) => void handleSubmitRename(e)} className="mt-4 space-y-4">
              <input
                type="text"
                autoFocus
                required
                value={renameTitle}
                onChange={(e) => setRenameTitle(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-medium focus:border-[#58CC02] focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRenameDialog(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#58CC02] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#4cb402] cursor-pointer"
                >
                  Salvar
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Move Modal (Module -> Unit or Subject Root; Lesson -> Module) */}
      <Dialog.Root open={Boolean(moveDialog)} onOpenChange={(o) => !o && setMoveDialog(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <Dialog.Title className="text-base font-black text-slate-900">
              Mover &quot;{moveDialog?.title}&quot;
            </Dialog.Title>
            <form onSubmit={(e) => void handleSubmitMove(e)} className="mt-4 space-y-4">
              <select
                value={moveTargetValue}
                onChange={(e) => setMoveTargetValue(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium focus:border-[#58CC02] focus:outline-none"
              >
                <option value="">Selecione o destino...</option>
                {moveDialog?.kind === 'module' ? (
                  <>
                    <option value="__ROOT__">Diretamente na disciplina (sem unidade)</option>
                    {tree?.units.map((u) => (
                      <option key={u.id} value={u.id}>
                        Unidade: {u.title}
                      </option>
                    ))}
                  </>
                ) : (
                  allModules.map(({ module, unitTitle }) => (
                    <option key={module.id} value={module.id}>
                      {unitTitle ? `${unitTitle} › ` : ''}
                      {module.title}
                    </option>
                  ))
                )}
              </select>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMoveDialog(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#58CC02] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#4cb402] cursor-pointer"
                >
                  Mover
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Safe Delete Confirmation with Trail References Warning */}
      <Dialog.Root open={Boolean(deleteDialog)} onOpenChange={(o) => !o && setDeleteDialog(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <Dialog.Title className="text-base font-black text-slate-900">
              Confirmar exclusão
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-sm text-slate-600">
              {deleteDialog?.kind === 'unit'
                ? `A unidade "${deleteDialog.title}" será removida e seus módulos passarão a ficar diretamente na disciplina (nenhum módulo ou lição será perdido).`
                : deleteDialog?.kind === 'module'
                  ? `Tem certeza que deseja excluir o módulo "${deleteDialog.title}" e todas as suas lições e atividades? Para preservar o histórico dos estudantes sem remover o conteúdo, considere arquivar as lições ou a disciplina.`
                  : `Tem certeza que deseja excluir "${deleteDialog?.title}"? Esta ação não pode ser desfeita.`}
            </Dialog.Description>
            {deleteDialog?.trailRefs && deleteDialog.trailRefs.length > 0 && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-800">
                <p className="font-extrabold">
                  Atenção: esta lição está referenciada em {deleteDialog.trailRefs.length} trilha
                  {deleteDialog.trailRefs.length > 1 ? 's' : ''}:
                </p>
                <ul className="mt-1 list-disc pl-4">
                  {deleteDialog.trailRefs.map((t) => (
                    <li key={t.id}>{t.title}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteDialog(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-rose-700 cursor-pointer"
              >
                Confirmar exclusão
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {toast && (
        <div
          role="status"
          className={`fixed bottom-4 right-4 z-50 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-lg ${
            toast.tone === 'error' ? 'bg-rose-600' : 'bg-slate-900'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
