import { useMemo, useState } from 'react';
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
import {
  BookOpen,
  Bot,
  ChevronRight,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  GripVertical,
  History,
  ListChecks,
  Monitor,
  Pencil,
  Plus,
  Settings,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
} from 'lucide-react';
import type { AuthorActivity, Competency, DifficultyLevel } from '@/api/types';
import { MathText } from '@/components/MathText';
import { ExerciseShell } from '@/components/learning-ui/ExerciseShell';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { RichTextEditor } from './RichTextEditor';
import type {
  LessonAvailability,
  LessonTab,
  StudioLessonDetail,
  StudioSubjectTree,
} from './studioTypes';

export type EditorWidthMode = 'comfortable' | 'wide' | 'focus';

export interface LessonDraft {
  title: string;
  summary: string;
  objective: string;
  content_html: string;
  estimated_minutes: number;
  difficulty: DifficultyLevel;
  xp_reward: number | null;
  availability: LessonAvailability;
  available_from: string | null;
  learning_objectives: string[];
  prerequisite_ids: string[];
  competency_ids: string[];
}

interface LessonEditorPaneProps {
  tree: StudioSubjectTree;
  lesson: StudioLessonDetail;
  draft: LessonDraft;
  tab: LessonTab;
  editorMode?: EditorWidthMode;
  breadcrumb: string[];
  aiLoading: boolean;
  onTabChange: (tab: LessonTab) => void;
  onDraftChange: (patch: Partial<LessonDraft>) => void;
  onAddActivity: () => void;
  onEditActivity: (act: AuthorActivity & { xp_reward?: number | null }) => void;
  onDuplicateActivity: (id: string) => void;
  onDeleteActivity: (id: string) => void;
  onReorderActivities: (orderedIds: string[]) => void;
  onAISuggest: () => void;
  onCreateCompetency: (payload: { code: string; name: string; bloom_level: string }) => Promise<void>;
  onOpenFullPreview: () => void;
  onOpenVersions?: () => void;
}

const STATUS_LABEL: Record<string, { label: string; tone: 'neutral' | 'gold' | 'sky' | 'brand' | 'coral' }> = {
  draft: { label: 'Rascunho', tone: 'neutral' },
  in_review: { label: 'Em revisão', tone: 'gold' },
  approved: { label: 'Aprovado', tone: 'sky' },
  published: { label: 'Publicado', tone: 'brand' },
  archived: { label: 'Arquivado', tone: 'coral' },
};

function SortableActivityCard({
  activity,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  activity: AuthorActivity & { xp_reward?: number | null };
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: activity.id,
  });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 transition hover:border-slate-300"
    >
      <button
        type="button"
        aria-label="Reordenar atividade"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 cursor-grab"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-4 w-4" />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="sky">{activity.activity_type}</Badge>
          <Badge tone="neutral">{activity.difficulty}</Badge>
          {activity.xp_reward !== null && activity.xp_reward !== undefined && (
            <Badge tone="gold">{activity.xp_reward} XP</Badge>
          )}
          {activity.ai_generated && <Badge tone="purple">Rascunho IA</Badge>}
        </div>
        <p className="mt-1 truncate text-sm font-bold text-slate-800">{activity.prompt}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button variant="ghost" size="sm" onClick={onEdit} title="Editar atividade">
          <Pencil className="h-4 w-4 text-slate-500" />
        </Button>
        <Button variant="ghost" size="sm" onClick={onDuplicate} title="Duplicar atividade">
          <Copy className="h-4 w-4 text-slate-500" />
        </Button>
        <Button variant="ghost" size="sm" onClick={onDelete} title="Excluir atividade">
          <Trash2 className="h-4 w-4 text-slate-400 hover:text-red-500" />
        </Button>
      </div>
    </div>
  );
}

export function LessonEditorPane({
  tree,
  lesson,
  draft,
  tab,
  editorMode = 'comfortable',
  breadcrumb,
  aiLoading,
  onTabChange,
  onDraftChange,
  onAddActivity,
  onEditActivity,
  onDuplicateActivity,
  onDeleteActivity,
  onReorderActivities,
  onAISuggest,
  onCreateCompetency,
  onOpenFullPreview,
  onOpenVersions,
}: LessonEditorPaneProps) {
  const [newObjText, setNewObjText] = useState('');
  const [compCode, setCompCode] = useState('');
  const [compName, setCompName] = useState('');
  const [previewIdx, setPreviewIdx] = useState(0);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const otherLessons = useMemo(() => {
    const list: Array<{ id: string; title: string; unitTitle: string }> = [];
    const seen = new Set<string>();
    const addMod = (m: { lessons: Array<{ id: string; title: string }> }, groupTitle: string) => {
      for (const ls of m.lessons) {
        if (ls.id !== lesson.id && !seen.has(ls.id)) {
          seen.add(ls.id);
          list.push({ id: ls.id, title: ls.title, unitTitle: groupTitle });
        }
      }
    };
    for (const m of tree.modules ?? []) {
      addMod(m, 'Módulos diretos');
    }
    for (const u of tree.units) {
      for (const m of u.modules ?? []) {
        addMod(m, u.title);
      }
      for (const p of u.learning_paths) {
        for (const m of p.modules) {
          addMod(m, u.title);
        }
      }
    }
    return list;
  }, [tree, lesson.id]);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const ids = lesson.activities.map((a) => a.id);
    const oldIdx = ids.indexOf(String(active.id));
    const newIdx = ids.indexOf(String(over.id));
    if (oldIdx !== -1 && newIdx !== -1) {
      onReorderActivities(arrayMove(ids, oldIdx, newIdx));
    }
  };

  const sb = STATUS_LABEL[lesson.status] ?? STATUS_LABEL.draft;

  const tabs: Array<{ id: LessonTab; label: string; icon: typeof FileText; count?: number }> = [
    { id: 'content', label: 'Conteúdo', icon: FileText },
    { id: 'activities', label: 'Atividades', icon: ListChecks, count: lesson.activities.length },
    { id: 'settings', label: 'Configurações', icon: Settings },
    { id: 'competencies', label: 'Competências', icon: Sparkles, count: draft.competency_ids.length },
    { id: 'preview', label: 'Pré-visualização', icon: Eye },
  ];

  const containerWidthClass =
    editorMode === 'wide'
      ? 'w-full max-w-none space-y-5 p-4 sm:p-6'
      : editorMode === 'focus'
        ? 'mx-auto w-full max-w-4xl space-y-4 px-4 py-6 sm:px-8'
        : 'mx-auto w-full max-w-4xl space-y-5 p-4 sm:p-6';

  return (
    <div className={containerWidthClass}>
      {/* Top Lesson Header */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        {editorMode !== 'focus' && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <nav
              aria-label="Breadcrumb"
              className="flex flex-wrap items-center gap-1 text-xs font-semibold text-slate-500"
            >
              {breadcrumb.map((part, idx) => (
                <span key={`${part}-${idx}`} className="inline-flex items-center gap-1">
                  {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-slate-300" />}
                  <span className={idx === breadcrumb.length - 1 ? 'font-extrabold text-slate-800' : ''}>
                    {part}
                  </span>
                </span>
              ))}
            </nav>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={sb.tone}>{sb.label}</Badge>
              <button
                type="button"
                onClick={onOpenVersions}
                disabled={!onOpenVersions}
                className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-black text-slate-700 hover:bg-slate-200 disabled:cursor-default cursor-pointer"
                title="Ver histórico de versões publicadas"
              >
                <History className="h-3 w-3" /> v{lesson.version_number}
              </button>
              {lesson.has_unpublished_changes && (
                <Badge tone="gold">Alterações pendentes</Badge>
              )}
            </div>
          </div>
        )}

        <input
          type="text"
          value={draft.title}
          onChange={(e) => onDraftChange({ title: e.target.value })}
          placeholder="Título da lição"
          aria-label="Título da lição"
          className="w-full border-0 bg-transparent p-0 text-2xl font-black tracking-tight text-slate-900 placeholder:text-slate-300 focus:outline-none"
        />

        <input
          type="text"
          value={draft.summary}
          onChange={(e) => onDraftChange({ summary: e.target.value })}
          placeholder="Adicione uma descrição breve do que o estudante vai aprender..."
          aria-label="Descrição da lição"
          className="w-full border-0 bg-transparent p-0 text-sm font-semibold text-slate-600 placeholder:text-slate-400 focus:outline-none"
        />

        {/* Tabs */}
        <div className="flex gap-1 overflow-x-auto border-t border-slate-100 pt-3">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onTabChange(t.id)}
                className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                  active
                    ? 'bg-[#58CC02]/12 text-[#2E7200]'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
                {t.count !== undefined && (
                  <span className="rounded-md bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-black text-slate-700">
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab 1: Conteúdo */}
      {tab === 'content' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <label className="block space-y-1.5">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                Objetivo pedagógico principal
              </span>
              <Input
                value={draft.objective}
                onChange={(e) => onDraftChange({ objective: e.target.value })}
                placeholder="Ex.: Distinguir hipótese testável de opinião e aplicar em casos reais."
              />
            </label>
          </div>
          <RichTextEditor
            value={draft.content_html}
            onChange={(html) => onDraftChange({ content_html: html })}
          />
        </div>
      )}

      {/* Tab 2: Atividades */}
      {tab === 'activities' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black text-slate-900">
                Atividades da lição ({lesson.activities.length})
              </h2>
              <p className="text-xs font-semibold text-slate-500">
                Arraste para reordenar. Cada atividade é corrigida autoritativamente no servidor.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={aiLoading} onClick={onAISuggest}>
                <Bot className="h-4 w-4 text-sky-600" />
                {aiLoading ? 'Gerando...' : 'Sugerir com IA'}
              </Button>
              <Button variant="brand" size="sm" onClick={onAddActivity}>
                <Plus className="h-4 w-4" /> Nova atividade
              </Button>
            </div>
          </div>

          {lesson.activities.length === 0 ? (
            <Card className="border-dashed py-12 text-center shadow-none">
              <ListChecks className="mx-auto h-10 w-10 text-slate-300" />
              <p className="mt-3 text-sm font-black text-slate-700">Nenhuma atividade ainda</p>
              <p className="mt-1 text-xs font-semibold text-slate-500">
                Adicione questões de múltipla escolha, V/F, associação, ordenação, flashcards ou
                lacunas.
              </p>
              <Button variant="brand" size="sm" className="mt-4" onClick={onAddActivity}>
                <Plus className="h-4 w-4" /> Criar primeira atividade
              </Button>
            </Card>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={lesson.activities.map((a) => a.id)}
                strategy={verticalListSortingStrategy}
              >
                <div className="space-y-2.5">
                  {lesson.activities.map((act) => (
                    <SortableActivityCard
                      key={act.id}
                      activity={act}
                      onEdit={() => onEditActivity(act)}
                      onDuplicate={() => onDuplicateActivity(act.id)}
                      onDelete={() => onDeleteActivity(act.id)}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </div>
      )}

      {/* Tab 3: Configurações */}
      {tab === 'settings' && (
        <Card className="space-y-5 shadow-xs">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <SlidersHorizontal className="h-4 w-4 text-[#58CC02]" />
            <h2 className="text-sm font-black text-slate-900">Configurações da lição</h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">
                Tempo estimado (min)
              </span>
              <Input
                type="number"
                min={1}
                max={180}
                value={draft.estimated_minutes}
                onChange={(e) => onDraftChange({ estimated_minutes: Number(e.target.value) || 5 })}
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">Dificuldade</span>
              <select
                value={draft.difficulty}
                onChange={(e) =>
                  onDraftChange({ difficulty: e.target.value as DifficultyLevel })
                }
                className="min-h-11 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-sm font-bold"
              >
                <option value="easy">Fácil</option>
                <option value="medium">Média</option>
                <option value="hard">Difícil</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">
                XP de conclusão (opcional)
              </span>
              <Input
                type="number"
                min={0}
                max={500}
                placeholder="Padrão (25 XP)"
                value={draft.xp_reward ?? ''}
                onChange={(e) =>
                  onDraftChange({
                    xp_reward: e.target.value.trim() === '' ? null : Number(e.target.value),
                  })
                }
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">
                Disponibilidade
              </span>
              <select
                value={draft.availability}
                onChange={(e) =>
                  onDraftChange({ availability: e.target.value as LessonAvailability })
                }
                className="min-h-11 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-sm font-bold"
              >
                <option value="available">Disponível imediatamente</option>
                <option value="scheduled">Agendada para data futura</option>
                <option value="hidden">Oculta para estudantes</option>
              </select>
            </label>

            {draft.availability === 'scheduled' && (
              <label className="space-y-1">
                <span className="text-xs font-extrabold uppercase text-slate-600">
                  Liberar a partir de
                </span>
                <Input
                  type="datetime-local"
                  value={draft.available_from ? draft.available_from.slice(0, 16) : ''}
                  onChange={(e) =>
                    onDraftChange({
                      available_from: e.target.value
                        ? new Date(e.target.value).toISOString()
                        : null,
                    })
                  }
                />
              </label>
            )}
          </div>

          <div className="space-y-2">
            <span className="text-xs font-extrabold uppercase text-slate-600">
              Pré-requisitos (lições que devem ser concluídas antes)
            </span>
            {otherLessons.length === 0 ? (
              <p className="text-xs font-semibold text-slate-400">
                Cadastre outras lições nesta disciplina para definir pré-requisitos.
              </p>
            ) : (
              <div className="grid max-h-48 grid-cols-1 gap-1.5 overflow-y-auto rounded-2xl border border-slate-200 p-3 sm:grid-cols-2">
                {otherLessons.map((ol) => {
                  const checked = draft.prerequisite_ids.includes(ol.id);
                  return (
                    <label
                      key={ol.id}
                      className="flex items-center gap-2 rounded-xl px-2 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          onDraftChange({
                            prerequisite_ids: checked
                              ? draft.prerequisite_ids.filter((id) => id !== ol.id)
                              : [...draft.prerequisite_ids, ol.id],
                          })
                        }
                        className="accent-[#58CC02]"
                      />
                      <span className="truncate">
                        {ol.title} <span className="text-slate-400">({ol.unitTitle})</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </Card>
      )}

      {/* Tab 4: Competências */}
      {tab === 'competencies' && (
        <div className="space-y-4">
          <Card className="space-y-4 shadow-xs">
            <h2 className="text-sm font-black text-slate-900">
              Competências associadas à lição
            </h2>
            {tree.competencies.length === 0 ? (
              <p className="text-xs font-semibold text-slate-500">
                Nenhuma competência cadastrada nesta disciplina ainda. Crie a primeira abaixo.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {tree.competencies.map((c: Competency) => {
                  const active = draft.competency_ids.includes(c.id);
                  return (
                    <label
                      key={c.id}
                      className={`flex items-start gap-2.5 rounded-2xl border p-3 text-xs transition cursor-pointer ${
                        active
                          ? 'border-[#58CC02] bg-[#58CC02]/8'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() =>
                          onDraftChange({
                            competency_ids: active
                              ? draft.competency_ids.filter((id) => id !== c.id)
                              : [...draft.competency_ids, c.id],
                          })
                        }
                        className="mt-0.5 accent-[#58CC02]"
                      />
                      <div>
                        <p className="font-black text-slate-900">
                          {c.code} — {c.name}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-500">
                          Bloom: {c.bloom_level}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
              <Input
                placeholder="Código (ex.: C-01)"
                className="w-32"
                value={compCode}
                onChange={(e) => setCompCode(e.target.value)}
              />
              <Input
                placeholder="Nova competência..."
                className="flex-1"
                value={compName}
                onChange={(e) => setCompName(e.target.value)}
              />
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  if (!compCode.trim() || !compName.trim()) return;
                  await onCreateCompetency({
                    code: compCode.trim(),
                    name: compName.trim(),
                    bloom_level: 'apply',
                  });
                  setCompCode('');
                  setCompName('');
                }}
              >
                <Plus className="h-4 w-4" /> Criar competência
              </Button>
            </div>
          </Card>

          <Card className="space-y-3 shadow-xs">
            <h2 className="text-sm font-black text-slate-900">Objetivos específicos</h2>
            <div className="space-y-2">
              {draft.learning_objectives.map((obj, idx) => (
                <div
                  key={`${obj}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700"
                >
                  <span>{obj}</span>
                  <button
                    type="button"
                    onClick={() =>
                      onDraftChange({
                        learning_objectives: draft.learning_objectives.filter((_, i) => i !== idx),
                      })
                    }
                    className="text-slate-400 hover:text-red-500 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                placeholder="Adicionar objetivo mensurável..."
                value={newObjText}
                onChange={(e) => setNewObjText(e.target.value)}
              />
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (!newObjText.trim()) return;
                  onDraftChange({
                    learning_objectives: [...draft.learning_objectives, newObjText.trim()],
                  });
                  setNewObjText('');
                }}
              >
                <Plus className="h-4 w-4" /> Adicionar
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Tab 5: Pré-visualização */}
      {tab === 'preview' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3">
            <p className="text-xs font-bold text-slate-600">
              Pré-visualização fiel da experiência do aluno (sem conceder XP ou alterar progresso).
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5"
                role="group"
                aria-label="Dispositivo da pré-visualização"
              >
                {(
                  [
                    { id: 'desktop', label: 'Desktop', icon: Monitor },
                    { id: 'tablet', label: 'Tablet', icon: Tablet },
                    { id: 'mobile', label: 'Celular', icon: Smartphone },
                  ] as const
                ).map((d) => {
                  const Icon = d.icon;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setPreviewDevice(d.id)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                        previewDevice === d.id
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">{d.label}</span>
                    </button>
                  );
                })}
              </div>
              <Button variant="outline" size="sm" onClick={onOpenFullPreview}>
                <ExternalLink className="h-3.5 w-3.5" /> Abrir em tela cheia
              </Button>
            </div>
          </div>

          <div
            className={`mx-auto space-y-4 transition-all ${
              previewDevice === 'mobile'
                ? 'max-w-[390px] rounded-3xl border-4 border-slate-800/80 bg-slate-50 p-3 shadow-lg'
                : previewDevice === 'tablet'
                  ? 'max-w-[768px] rounded-3xl border-2 border-slate-300 bg-slate-50 p-4 shadow-sm'
                  : 'w-full'
            }`}
          >
            <Card className="space-y-4 p-6 shadow-xs">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="sky">
                  <BookOpen className="h-3.5 w-3.5" /> Material da lição
                </Badge>
                <Badge tone="neutral">{draft.estimated_minutes} min</Badge>
                <Badge tone="neutral">{draft.difficulty}</Badge>
              </div>
              <h2 className="text-xl font-black text-slate-900">{draft.title}</h2>
              {draft.objective && (
                <p className="rounded-2xl bg-[#58CC02]/10 px-4 py-3 text-sm font-bold text-[#2E7200]">
                  Objetivo: {draft.objective}
                </p>
              )}
              <MathText
                text={draft.content_html}
                asHtml
                className="prose prose-slate max-w-none text-sm font-medium leading-relaxed text-slate-800"
              />
            </Card>

            {lesson.activities.length > 0 && (
              <Card className="space-y-3 p-4 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <p className="text-xs font-black uppercase text-slate-500">
                    Simulação de atividade ({Math.min(previewIdx + 1, lesson.activities.length)} de{' '}
                    {lesson.activities.length})
                  </p>
                  <div className="flex gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={previewIdx <= 0}
                      onClick={() => setPreviewIdx((i) => Math.max(0, i - 1))}
                    >
                      Anterior
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={previewIdx >= lesson.activities.length - 1}
                      onClick={() =>
                        setPreviewIdx((i) => Math.min(lesson.activities.length - 1, i + 1))
                      }
                    >
                      Próxima
                    </Button>
                  </div>
                </div>
                <ExerciseShell
                  activity={{
                    ...lesson.activities[Math.min(previewIdx, lesson.activities.length - 1)],
                    activity_version_id: null,
                  }}
                  submitting={false}
                  result={null}
                  previewMode
                  onSubmit={() => {}}
                  onNext={() =>
                    setPreviewIdx((i) => Math.min(lesson.activities.length - 1, i + 1))
                  }
                />
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
