import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import * as Dialog from '@radix-ui/react-dialog';
import {
  Archive,
  BookOpen,
  Calendar,
  Check,
  Clock,
  Copy,
  Eye,
  FileText,
  GripVertical,
  Plus,
  Route,
  Save,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '@/api/endpoints';
import type { DifficultyLevel, EditorialStatus } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';
import type {
  CourseContentOptions,
  StudioModule,
  StudioSubjectTree,
  StudioTrailDetail,
  StudioTrailItem,
  StudioTrailSummary,
} from './studioTypes';

interface TrailsManagerViewProps {
  tree?: StudioSubjectTree | null;
  degreeProgramId?: string;
  canPublish: boolean;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

const STATUS_BADGE: Record<string, { label: string; tone: 'brand' | 'neutral' | 'coral' }> = {
  published: { label: 'Publicada', tone: 'brand' },
  draft: { label: 'Rascunho', tone: 'neutral' },
  archived: { label: 'Arquivada', tone: 'coral' },
};

const DIFF_LABELS: Record<DifficultyLevel, string> = {
  easy: 'Iniciante',
  medium: 'Intermediário',
  hard: 'Avançado',
};

function SortableTrailItemRow({
  item,
  index,
  onRemove,
}: {
  item: StudioTrailItem;
  index: number;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };
  const isModule = item.item_type === 'module';

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 shadow-2xs"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label="Reordenar item da trilha"
          className="cursor-grab rounded p-1 text-slate-300 hover:bg-slate-100 hover:text-slate-600 active:cursor-grabbing"
        >
          <GripVertical className="h-4 w-4" />
        </button>

        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-black text-slate-600">
          {index + 1}
        </span>

        <div
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
            isModule ? 'bg-emerald-50 text-emerald-700' : 'bg-sky-50 text-sky-700'
          }`}
        >
          {isModule ? <BookOpen className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-sm font-bold text-slate-900">{item.title}</span>
            <Badge tone={isModule ? 'brand' : 'sky'}>{isModule ? 'Módulo' : 'Lição'}</Badge>
            {item.status !== 'published' && <Badge tone="neutral">Rascunho</Badge>}
          </div>
          <p className="mt-0.5 truncate text-[11px] font-semibold text-slate-400">
            {item.subject_title ? `${item.subject_title} › ` : ''}
            {isModule
              ? `${item.unit_title ? `${item.unit_title} • ` : ''}${item.lesson_count ?? 0} lições (${item.published_lesson_count ?? 0} publicadas) • ${item.estimated_minutes ?? 0} min`
              : `${item.unit_title ? `${item.unit_title} › ` : ''}${item.module_title ?? 'Módulo'} • ${item.estimated_minutes ?? 5} min`}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onRemove}
        title="Remover da trilha (não exclui o conteúdo original)"
        aria-label={`Remover ${item.title} da trilha`}
        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

export function TrailsManagerView({
  tree,
  degreeProgramId,
  canPublish,
  onNotify,
}: TrailsManagerViewProps) {
  const [trails, setTrails] = useState<StudioTrailSummary[]>([]);
  const [courseOptions, setCourseOptions] = useState<CourseContentOptions | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTrail, setActiveTrail] = useState<StudioTrailDetail | null>(null);
  const [saving, setSaving] = useState(false);

  // Editable metadata fields
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [objective, setObjective] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('medium');
  const [status, setStatus] = useState<EditorialStatus>('draft');

  // Create modal + Content Picker modal + Delete confirmation
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newAudience, setNewAudience] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const syncForm = (detail: StudioTrailDetail) => {
    setTitle(detail.title);
    setDescription(detail.description);
    setImageUrl(detail.image_url);
    setObjective(detail.objective);
    setTargetAudience(detail.target_audience);
    setDifficulty(detail.difficulty);
    setStatus(detail.status);
  };

  const loadTrails = useCallback(
    async (selectId?: string) => {
      setLoading(true);
      try {
        const res = await api.builderListTrails(
          tree ? { subjectId: tree.id } : { degreeProgramId },
        );
        setTrails(res.items);
        if (!tree && degreeProgramId) {
          const opts = await api.builderGetCourseContentOptions(degreeProgramId);
          setCourseOptions(opts);
        }
        const targetId = selectId ?? activeTrail?.id ?? res.items[0]?.id;
        if (targetId && res.items.some((t) => t.id === targetId)) {
          const detail = await api.builderGetTrail(targetId);
          setActiveTrail(detail);
          syncForm(detail);
        } else {
          setActiveTrail(null);
        }
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Erro ao carregar trilhas.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [tree, degreeProgramId, activeTrail?.id, onNotify],
  );

  useEffect(() => {
    void loadTrails();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree?.id, degreeProgramId]);

  const handleSelectTrail = async (trailId: string) => {
    try {
      const detail = await api.builderGetTrail(trailId);
      setActiveTrail(detail);
      syncForm(detail);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao abrir trilha.', 'error');
    }
  };

  const handleCreateTrail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setSaving(true);
    try {
      const created = await api.builderCreateTrail({
        ...(tree ? { subject_id: tree.id } : { degree_program_id: degreeProgramId }),
        title: newTitle.trim(),
        description: newDesc.trim(),
        target_audience: newAudience.trim(),
        difficulty: 'medium',
        status: 'draft',
      });
      setCreateOpen(false);
      setNewTitle('');
      setNewDesc('');
      setNewAudience('');
      await loadTrails(created.id);
      onNotify('Trilha de aprendizagem criada!');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao criar trilha.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTrail || !title.trim()) return;
    setSaving(true);
    try {
      const updated = await api.builderUpdateTrail(activeTrail.id, {
        title: title.trim(),
        description: description.trim(),
        image_url: imageUrl.trim(),
        objective: objective.trim(),
        target_audience: targetAudience.trim(),
        difficulty,
        status,
      });
      setActiveTrail(updated);
      setTrails((prev) =>
        prev.map((t) =>
          t.id === updated.id
            ? {
                ...t,
                title: updated.title,
                description: updated.description,
                status: updated.status,
                difficulty: updated.difficulty,
                item_count: updated.item_count,
              }
            : t,
        ),
      );
      onNotify('Trilha salva.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar trilha.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicateTrail = async () => {
    if (!activeTrail) return;
    try {
      const res = await api.builderDuplicate('learning_path', activeTrail.id);
      const newId = typeof res.id === 'string' ? res.id : undefined;
      await loadTrails(newId);
      onNotify('Trilha duplicada (referenciando os mesmos conteúdos sem duplicá-los).');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao duplicar trilha.', 'error');
    }
  };

  const handleDeleteTrail = async () => {
    if (!deleteConfirmId) return;
    try {
      await api.builderDeleteTrail(deleteConfirmId);
      setDeleteConfirmId(null);
      setActiveTrail(null);
      await loadTrails();
      onNotify('Trilha removida. Módulos e lições originais foram preservados.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao excluir trilha.', 'error');
    }
  };

  const handleAddItem = async (itemType: 'module' | 'lesson', targetId: string) => {
    if (!activeTrail) return;
    try {
      const updated = await api.builderAddTrailItem(activeTrail.id, {
        item_type: itemType,
        target_id: targetId,
      });
      setActiveTrail(updated);
      setTrails((prev) =>
        prev.map((t) => (t.id === updated.id ? { ...t, item_count: updated.item_count } : t)),
      );
      onNotify('Conteúdo adicionado à trilha.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao adicionar item.', 'error');
    }
  };

  const handleRemoveItem = async (itemId: string) => {
    if (!activeTrail) return;
    try {
      const updated = await api.builderRemoveTrailItem(activeTrail.id, itemId);
      setActiveTrail(updated);
      setTrails((prev) =>
        prev.map((t) => (t.id === updated.id ? { ...t, item_count: updated.item_count } : t)),
      );
      onNotify('Referência removida da trilha.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao remover item.', 'error');
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    if (!activeTrail) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const ids = activeTrail.items.map((i) => i.id);
    const oldIdx = ids.indexOf(String(active.id));
    const newIdx = ids.indexOf(String(over.id));
    if (oldIdx === -1 || newIdx === -1) return;
    const nextIds = arrayMove(ids, oldIdx, newIdx);
    const reordered = nextIds
      .map((id, idx) => {
        const found = activeTrail.items.find((i) => i.id === id);
        return found ? { ...found, position: idx } : null;
      })
      .filter(Boolean) as StudioTrailItem[];
    setActiveTrail({ ...activeTrail, items: reordered });
    void api.builderReorderTrailItems(activeTrail.id, nextIds).catch((err) => {
      onNotify(err instanceof Error ? err.message : 'Erro ao reordenar.', 'error');
    });
  };

  // All available modules & lessons from current subject OR all subjects in the course
  const catalogEntries = useMemo(() => {
    const groups: Array<{
      groupTitle: string;
      modules: Array<{
        id: string;
        title: string;
        lessons: Array<{ id: string; title: string }>;
      }>;
    }> = [];
    if (tree) {
      if (tree.modules && tree.modules.length > 0) {
        groups.push({ groupTitle: 'Módulos diretos da disciplina', modules: tree.modules });
      }
      for (const u of tree.units) {
        const mods: StudioModule[] =
          u.modules && u.modules.length > 0
            ? u.modules
            : u.learning_paths.flatMap((p) => p.modules);
        if (mods.length > 0) {
          groups.push({ groupTitle: u.title, modules: mods });
        }
      }
      return groups;
    }
    if (courseOptions) {
      for (const subj of courseOptions.subjects) {
        // Respect single-subject trail scope if activeTrail is bound to one subject
        if (activeTrail?.subject_id && subj.subject_id !== activeTrail.subject_id) continue;
        if (subj.modules.length > 0) {
          groups.push({
            groupTitle: subj.subject_code
              ? `${subj.subject_code} · ${subj.subject_title}`
              : subj.subject_title,
            modules: subj.modules,
          });
        }
      }
    }
    return groups;
  }, [tree, courseOptions, activeTrail?.subject_id]);

  const existingTargets = useMemo(() => {
    const set = new Set<string>();
    for (const item of activeTrail?.items ?? []) {
      set.add(`${item.item_type}:${item.target_id}`);
    }
    return set;
  }, [activeTrail]);

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto bg-[#F7F8F5]">
      <div className="w-full space-y-6 px-4 py-6 sm:px-8 lg:px-10">
        {/* Header Banner */}
        <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Route className="h-5 w-5 text-[#58CC02]" />
              <h2 className="text-lg font-black text-slate-900">Trilhas de Aprendizagem</h2>
            </div>
            <p className="mt-0.5 text-xs font-medium text-slate-500">
              Monte percursos independentes (revisão, iniciantes, preparação para provas) combinando
              módulos e lições já existentes — sem duplicar conteúdo.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#58CC02] px-4 text-xs font-extrabold text-white shadow-xs hover:bg-[#4cb402] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Nova trilha
          </button>
        </div>

        {loading ? (
          <div className="h-48 animate-pulse rounded-2xl bg-slate-200" />
        ) : trails.length === 0 ? (
          <Card className="flex flex-col items-center justify-center py-16 text-center">
            <Route className="h-10 w-10 text-slate-300" />
            <h3 className="mt-3 text-base font-black text-slate-900">
              Nenhuma trilha criada para esta disciplina
            </h3>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              Trilhas são opcionais e independentes da estrutura curricular. Crie percursos
              personalizados reutilizando suas lições e módulos.
            </p>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#58CC02] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#4cb402] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Criar primeira trilha
            </button>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
            {/* Trail selector list */}
            <div className="space-y-2.5">
              {trails.map((t) => {
                const active = activeTrail?.id === t.id;
                const st = STATUS_BADGE[t.status] ?? STATUS_BADGE.draft;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => void handleSelectTrail(t.id)}
                    className={`w-full rounded-2xl border p-4 text-left transition cursor-pointer ${
                      active
                        ? 'border-[#58CC02] bg-white ring-2 ring-[#58CC02]/20'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-extrabold text-slate-900">{t.title}</h3>
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </div>
                    {t.description && (
                      <p className="mt-1 line-clamp-2 text-xs text-slate-500">{t.description}</p>
                    )}
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold text-slate-500">
                      <span>{t.subject_count ?? 0} disc.</span>
                      <span>•</span>
                      <span>{t.module_count ?? 0} mód.</span>
                      <span>•</span>
                      <span>{t.lesson_count ?? 0} liç.</span>
                      <span>•</span>
                      <span className="inline-flex items-center gap-0.5">
                        <Clock className="h-3 w-3" /> {t.estimated_minutes ?? 0}m
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[10px] font-semibold text-slate-400">
                      <span>{DIFF_LABELS[t.difficulty] ?? t.difficulty}</span>
                      {t.updated_at && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          {new Date(t.updated_at).toLocaleDateString('pt-BR')}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Trail Editor */}
            {activeTrail && (
              <div className="space-y-4">
                {/* Trail KPI strip + quick actions */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
                  <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-600">
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1">
                      {activeTrail.subject_count ?? 0} disciplina
                      {(activeTrail.subject_count ?? 0) === 1 ? '' : 's'}
                    </span>
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1">
                      {activeTrail.module_count ?? 0} módulo
                      {(activeTrail.module_count ?? 0) === 1 ? '' : 's'}
                    </span>
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1">
                      {activeTrail.lesson_count ?? 0} liç
                      {(activeTrail.lesson_count ?? 0) === 1 ? 'ão' : 'ões'}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1">
                      <Clock className="h-3.5 w-3.5" /> {activeTrail.estimated_minutes ?? 0} min
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewOpen(true)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5" /> Visualizar
                    </button>
                    {canPublish && activeTrail.status !== 'archived' && (
                      <button
                        type="button"
                        onClick={async () => {
                          const updated = await api.builderUpdateTrail(activeTrail.id, {
                            status: 'archived',
                          });
                          setActiveTrail(updated);
                          setStatus('archived');
                          setTrails((prev) =>
                            prev.map((x) => (x.id === updated.id ? { ...x, status: 'archived' } : x)),
                          );
                          onNotify('Trilha arquivada.');
                        }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Archive className="h-3.5 w-3.5" /> Arquivar
                      </button>
                    )}
                    {canPublish && activeTrail.status !== 'published' && (
                      <button
                        type="button"
                        onClick={async () => {
                          const updated = await api.builderUpdateTrail(activeTrail.id, {
                            status: 'published',
                          });
                          setActiveTrail(updated);
                          setStatus('published');
                          setTrails((prev) =>
                            prev.map((x) => (x.id === updated.id ? { ...x, status: 'published' } : x)),
                          );
                          onNotify('Trilha publicada para os alunos!');
                        }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-[#58CC02] px-3 text-xs font-extrabold text-white hover:bg-[#4cb402] cursor-pointer"
                      >
                        <Send className="h-3.5 w-3.5" /> Publicar
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                {/* Metadata form */}
                <Card className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-black text-slate-900">Configurações da trilha</h3>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleDuplicateTrail()}
                        title="Duplicar trilha"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmId(activeTrail.id)}
                        title="Excluir trilha"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <form onSubmit={(e) => void handleSaveMeta(e)} className="space-y-3.5">
                    <Input
                      label="Nome da trilha *"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      required
                    />
                    <Textarea
                      label="Descrição"
                      rows={2}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                    <Textarea
                      label="Objetivo pedagógico"
                      rows={2}
                      value={objective}
                      onChange={(e) => setObjective(e.target.value)}
                      placeholder="O que o aluno alcançará ao concluir este percurso?"
                    />
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Input
                        label="Público-alvo"
                        value={targetAudience}
                        onChange={(e) => setTargetAudience(e.target.value)}
                        placeholder="Ex.: Revisão para P1"
                      />
                      <Input
                        label="Imagem de capa (URL)"
                        value={imageUrl}
                        onChange={(e) => setImageUrl(e.target.value)}
                        placeholder="https://..."
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="block space-y-1">
                        <span className="text-xs font-extrabold uppercase tracking-wide text-slate-600">
                          Dificuldade
                        </span>
                        <select
                          value={difficulty}
                          onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                          className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 focus:border-[#58CC02] focus:outline-none"
                        >
                          <option value="easy">Iniciante</option>
                          <option value="medium">Intermediário</option>
                          <option value="hard">Avançado</option>
                        </select>
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-extrabold uppercase tracking-wide text-slate-600">
                          Status
                        </span>
                        <select
                          value={status}
                          onChange={(e) => setStatus(e.target.value as EditorialStatus)}
                          className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 focus:border-[#58CC02] focus:outline-none"
                        >
                          <option value="draft">Rascunho</option>
                          {canPublish && <option value="published">Publicada</option>}
                          <option value="archived">Arquivada</option>
                        </select>
                      </label>
                    </div>
                    <div className="flex justify-end pt-2">
                      <Button variant="brand" size="sm" type="submit" disabled={saving}>
                        <Save className="h-4 w-4" />
                        {saving ? 'Salvando...' : 'Salvar trilha'}
                      </Button>
                    </div>
                  </form>
                </Card>

                {/* Trail Composition (Ordered References) */}
                <Card className="flex flex-col space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-black text-slate-900">
                        Sequência da trilha ({activeTrail.items.length})
                      </h3>
                      <p className="text-[11px] font-medium text-slate-500">
                        Arraste para reordenar. Alterações nas lições refletem automaticamente aqui.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPickerQuery('');
                        setPickerOpen(true);
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#58CC02] px-3.5 text-xs font-extrabold text-white hover:bg-[#4cb402] cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                      Adicionar conteúdo
                    </button>
                  </div>

                  {activeTrail.items.length === 0 ? (
                    <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 py-12 text-center">
                      <p className="text-xs font-semibold text-slate-500">
                        Esta trilha ainda está vazia.
                      </p>
                      <button
                        type="button"
                        onClick={() => setPickerOpen(true)}
                        className="mt-2 inline-flex items-center gap-1 text-xs font-extrabold text-[#3B8B00] hover:underline cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" /> Selecionar módulos ou lições existentes
                      </button>
                    </div>
                  ) : (
                    <DndContext
                      sensors={sensors}
                      collisionDetection={closestCenter}
                      onDragEnd={handleDragEnd}
                    >
                      <SortableContext
                        items={activeTrail.items.map((i) => i.id)}
                        strategy={verticalListSortingStrategy}
                      >
                        <div className="space-y-2">
                          {activeTrail.items.map((item, idx) => (
                            <SortableTrailItemRow
                              key={item.id}
                              item={item}
                              index={idx}
                              onRemove={() => void handleRemoveItem(item.id)}
                            />
                          ))}
                        </div>
                      </SortableContext>
                    </DndContext>
                  )}
                </Card>
              </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* TRAIL STUDENT PREVIEW MODAL */}
      <Dialog.Root open={previewOpen} onOpenChange={setPreviewOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[85vh] w-[94vw] max-w-xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <Dialog.Title className="text-base font-black text-slate-900">
                  Prévia da Trilha: {activeTrail?.title}
                </Dialog.Title>
                <p className="text-xs text-slate-500">
                  Apenas conteúdos publicados ficam visíveis aos alunos.
                </p>
              </div>
              <Dialog.Close className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </Dialog.Close>
            </div>
            <div className="mt-4 space-y-2.5">
              {(activeTrail?.items ?? []).length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  Nenhum conteúdo adicionado a esta trilha.
                </p>
              ) : (
                (activeTrail?.items ?? []).map((item, idx) => (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between rounded-xl border p-3 ${
                      item.status === 'published'
                        ? 'border-emerald-200 bg-emerald-50/40'
                        : 'border-dashed border-slate-200 bg-slate-50 opacity-70'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-slate-900">
                        {idx + 1}. {item.title}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {item.subject_title ? `${item.subject_title} • ` : ''}
                        {item.item_type === 'module'
                          ? `Módulo (${item.published_lesson_count ?? 0}/${item.lesson_count ?? 0} lições publicadas)`
                          : `Lição • ${item.estimated_minutes ?? 5} min`}
                      </p>
                    </div>
                    <Badge tone={item.status === 'published' ? 'brand' : 'neutral'}>
                      {item.status === 'published' ? 'Visível ao aluno' : 'Oculto (rascunho)'}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* CREATE TRAIL MODAL */}
      <Dialog.Root open={createOpen} onOpenChange={setCreateOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <Dialog.Title className="text-base font-black text-slate-900">
                Nova trilha de aprendizagem
              </Dialog.Title>
              <Dialog.Close className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </Dialog.Close>
            </div>
            <form onSubmit={(e) => void handleCreateTrail(e)} className="mt-4 space-y-3.5">
              <Input
                label="Nome da trilha *"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Ex.: Trilha de Revisão para P1"
                required
              />
              <Textarea
                label="Descrição"
                rows={2}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Resumo do objetivo deste percurso..."
              />
              <Input
                label="Público-alvo"
                value={newAudience}
                onChange={(e) => setNewAudience(e.target.value)}
                placeholder="Ex.: Iniciantes ou revisão intensiva"
              />
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="ghost" size="sm" type="button" onClick={() => setCreateOpen(false)}>
                  Cancelar
                </Button>
                <Button variant="brand" size="sm" type="submit" disabled={saving || !newTitle.trim()}>
                  Criar trilha
                </Button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* CONTENT PICKER MODAL (NON-DUPLICATING REFERENCES) */}
      <Dialog.Root open={pickerOpen} onOpenChange={setPickerOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[85vh] w-[94vw] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <Dialog.Title className="text-base font-black text-slate-900">
                  Selecionar conteúdos existentes
                </Dialog.Title>
                <p className="text-xs text-slate-500">
                  Os itens são adicionados como referência, sem duplicar o conteúdo original.
                </p>
              </div>
              <Dialog.Close className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </Dialog.Close>
            </div>

            <div className="border-b border-slate-100 px-5 py-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="search"
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder="Filtrar módulos ou lições..."
                  className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs font-medium text-slate-800 focus:border-[#58CC02] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
              {catalogEntries.length === 0 ? (
                <p className="py-8 text-center text-xs font-semibold text-slate-500">
                  Cadastre módulos e lições na aba &quot;Estrutura do Conteúdo&quot; primeiro.
                </p>
              ) : (
                catalogEntries.map((group) => {
                  const q = pickerQuery.trim().toLowerCase();
                  return (
                    <div key={group.groupTitle} className="space-y-2">
                      <p className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                        {group.groupTitle}
                      </p>
                      {group.modules.map((mod) => {
                        const modAdded = existingTargets.has(`module:${mod.id}`);
                        const modMatches = !q || mod.title.toLowerCase().includes(q);
                        const matchingLessons = mod.lessons.filter(
                          (ls) => !q || ls.title.toLowerCase().includes(q),
                        );
                        if (!modMatches && matchingLessons.length === 0) return null;
                        return (
                          <div
                            key={mod.id}
                            className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <BookOpen className="h-4 w-4 shrink-0 text-emerald-700" />
                                <span className="truncate text-xs font-extrabold text-slate-900">
                                  {mod.title}
                                </span>
                                <span className="text-[11px] text-slate-400">
                                  ({mod.lessons.length} lições)
                                </span>
                              </div>
                              <button
                                type="button"
                                disabled={modAdded}
                                onClick={() => void handleAddItem('module', mod.id)}
                                className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                                  modAdded
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-white border border-slate-200 text-slate-700 hover:border-[#58CC02] hover:text-[#2E7200]'
                                }`}
                              >
                                {modAdded ? (
                                  <>
                                    <Check className="h-3 w-3" /> Adicionado
                                  </>
                                ) : (
                                  <>
                                    <Plus className="h-3 w-3" /> Módulo inteiro
                                  </>
                                )}
                              </button>
                            </div>

                            {matchingLessons.length > 0 && (
                              <div className="space-y-1 pl-5">
                                {matchingLessons.map((ls) => {
                                  const lsAdded = existingTargets.has(`lesson:${ls.id}`);
                                  return (
                                    <div
                                      key={ls.id}
                                      className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 border border-slate-100"
                                    >
                                      <span className="truncate text-xs font-semibold text-slate-700">
                                        {ls.title}
                                      </span>
                                      <button
                                        type="button"
                                        disabled={lsAdded}
                                        onClick={() => void handleAddItem('lesson', ls.id)}
                                        className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold cursor-pointer ${
                                          lsAdded
                                            ? 'bg-emerald-50 text-emerald-700'
                                            : 'text-[#3B8B00] hover:bg-emerald-50'
                                        }`}
                                      >
                                        {lsAdded ? (
                                          <>
                                            <Check className="h-3 w-3" /> Na trilha
                                          </>
                                        ) : (
                                          <>
                                            <Plus className="h-3 w-3" /> Lição
                                          </>
                                        )}
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex justify-end border-t border-slate-100 px-5 py-3">
              <Button variant="brand" size="sm" onClick={() => setPickerOpen(false)}>
                Concluir seleção
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* DELETE TRAIL CONFIRMATION */}
      <Dialog.Root
        open={Boolean(deleteConfirmId)}
        onOpenChange={(o) => !o && setDeleteConfirmId(null)}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <Dialog.Title className="text-base font-black text-slate-900">
              Excluir trilha de aprendizagem?
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-sm text-slate-600">
              A trilha será removida, mas todos os módulos e lições originais continuarão intactos
              na disciplina.
            </Dialog.Description>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setDeleteConfirmId(null)}>
                Cancelar
              </Button>
              <button
                type="button"
                onClick={() => void handleDeleteTrail()}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-rose-700 cursor-pointer"
              >
                Excluir trilha
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
