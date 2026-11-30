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
import * as Dialog from '@radix-ui/react-dialog';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  FileText,
  FolderOpen,
  GripVertical,
  Layers,
  ListChecks,
  MoreVertical,
  MoveRight,
  Pencil,
  Plus,
  Route,
  Search,
  Send,
  SmilePlus,
  Trash2,
  X,
} from 'lucide-react';
import { ModuleVisual, hasModuleVisual } from '@/components/learning-ui/ModuleVisual';
import { Badge, Card } from '@/components/ui/Card';
import { ModuleVisualModal, type ModuleVisualValue } from './ModuleVisualModal';
import type {
  StudioLessonSummary,
  StudioModule,
  StudioSubjectTree,
  StudioUnit,
} from './studioTypes';

type LessonFilter = 'all' | 'published' | 'draft' | 'incomplete';

export interface SubjectManagerViewProps {
  tree: StudioSubjectTree;
  onOpenLesson: (lessonId: string) => void;
  onPreviewLesson: (lessonId: string) => void;
  onCreateUnit: (title: string) => Promise<void>;
  onCreateModule: (title: string, unitId?: string | null) => Promise<void>;
  onCreateLesson: (moduleId: string, title: string) => Promise<void>;
  onRename: (kind: 'unit' | 'module' | 'lesson', id: string, currentTitle: string) => void;
  onDuplicate: (
    kind: 'unit' | 'module' | 'lesson',
    id: string,
    options?: { includeContent?: boolean },
  ) => Promise<void>;
  onMove: (kind: 'module' | 'lesson', id: string, title: string) => void;
  onDelete: (kind: 'unit' | 'module' | 'lesson', id: string, title: string) => void;
  onReorder: (
    entityType: 'unit' | 'module' | 'lesson',
    parentId: string,
    orderedIds: string[],
  ) => Promise<void>;
  onPublishModule?: (module: StudioModule) => void;
  onUpdateModuleVisual?: (moduleId: string, visual: ModuleVisualValue) => Promise<void>;
}

const LESSON_STATUS: Record<string, { label: string; tone: 'brand' | 'gold' | 'neutral' | 'coral' }> = {
  published: { label: 'Publicado', tone: 'brand' },
  in_review: { label: 'Em revisão', tone: 'gold' },
  approved: { label: 'Aprovado', tone: 'brand' },
  draft: { label: 'Rascunho', tone: 'neutral' },
  archived: { label: 'Arquivado', tone: 'coral' },
};

function getUnitModules(unit: StudioUnit): StudioModule[] {
  if (unit.modules && unit.modules.length > 0) return unit.modules;
  const seen = new Set<string>();
  const out: StudioModule[] = [];
  for (const lp of unit.learning_paths ?? []) {
    for (const m of lp.modules ?? []) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        out.push(m);
      }
    }
  }
  return out;
}

function isIncomplete(lesson: StudioLessonSummary): boolean {
  return !lesson.has_content || lesson.activity_count === 0;
}

function SortableLessonRow({
  lesson,
  index,
  onOpen,
  onPreview,
  onRename,
  onDuplicate,
  onMove,
  onDelete,
}: {
  lesson: StudioLessonSummary;
  index: number;
  onOpen: () => void;
  onPreview: () => void;
  onRename: () => void;
  onDuplicate: () => void;
  onMove: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: lesson.id,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };
  const st = LESSON_STATUS[lesson.status] ?? LESSON_STATUS.draft;
  const incomplete = isIncomplete(lesson);

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="group flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3 py-2.5 transition hover:border-[#58CC02]/60 hover:bg-[#F9FBF7] sm:flex-nowrap"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label="Arrastar para reordenar lição"
          className="cursor-grab rounded p-1 text-slate-300 hover:bg-slate-100 hover:text-slate-600 active:cursor-grabbing"
        >
          <GripVertical className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onOpen}
          className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
        >
          <span
            aria-label={`Lição ${String(index + 1).padStart(3, '0')}`}
            className="flex h-7 min-w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 px-1.5 font-mono text-[11px] font-black text-slate-600 group-hover:bg-[#58CC02]/15 group-hover:text-[#2E7200]"
          >
            {String(index + 1).padStart(3, '0')}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate text-sm font-bold text-slate-900 group-hover:text-[#2E7200]">
                {lesson.title}
              </span>
              {incomplete && (
                <span
                  title="Lição incompleta (adicione conteúdo e ao menos 1 atividade)"
                  className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700"
                >
                  <AlertCircle className="h-3 w-3" /> Incompleta
                </span>
              )}
              {(lesson.trail_count ?? 0) > 0 && (
                <span
                  title="Referenciada em trilhas de aprendizagem"
                  className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700"
                >
                  <Route className="h-3 w-3" /> {lesson.trail_count} trilha
                  {(lesson.trail_count ?? 0) > 1 ? 's' : ''}
                </span>
              )}
            </div>
            {lesson.summary && (
              <p className="mt-0.5 truncate text-xs text-slate-500">{lesson.summary}</p>
            )}
          </div>
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-2 pl-9 sm:pl-0">
        <span className="hidden items-center gap-1 text-xs font-semibold text-slate-400 md:inline-flex">
          <Clock className="h-3.5 w-3.5" /> {lesson.estimated_minutes}m
        </span>
        <span className="hidden items-center gap-1 text-xs font-semibold text-slate-400 sm:inline-flex">
          <ListChecks className="h-3.5 w-3.5" /> {lesson.activity_count}
        </span>
        <Badge tone={st.tone}>{st.label}</Badge>

        <button
          type="button"
          onClick={onOpen}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:border-[#58CC02] hover:text-[#2E7200] cursor-pointer"
        >
          Editar
        </button>

        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              aria-label={`Ações da lição ${lesson.title}`}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            >
              <MoreVertical className="h-4 w-4" />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={4}
              className="z-50 min-w-[165px] rounded-2xl border border-slate-200 bg-white p-1.5 text-xs font-bold text-slate-700 shadow-lg"
            >
              <DropdownMenu.Item
                onSelect={onOpen}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none hover:bg-slate-100 cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5" /> Abrir editor
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={onPreview}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none hover:bg-slate-100 cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" /> Visualizar como aluno
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={onRename}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none hover:bg-slate-100 cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" /> Renomear
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={onMove}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none hover:bg-slate-100 cursor-pointer"
              >
                <MoveRight className="h-3.5 w-3.5" /> Mover para módulo
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={onDuplicate}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none hover:bg-slate-100 cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" /> Duplicar
              </DropdownMenu.Item>
              <DropdownMenu.Separator className="my-1 h-px bg-slate-100" />
              <DropdownMenu.Item
                onSelect={onDelete}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-rose-600 outline-none hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" /> Excluir
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </div>
  );
}

function SortableModuleCard({
  module,
  moduleIndex,
  expanded,
  onToggleExpand,
  filteredLessons,
  sensors,
  onOpenLesson,
  onPreviewLesson,
  onCreateLesson,
  onRename,
  onDuplicateLesson,
  onRequestDuplicateModule,
  onPublishModule,
  onRequestEditVisual,
  onMove,
  onDelete,
  onReorderLessons,
}: {
  module: StudioModule;
  moduleIndex: number;
  expanded: boolean;
  onToggleExpand: () => void;
  filteredLessons: StudioLessonSummary[];
  sensors: ReturnType<typeof useSensors>;
  onOpenLesson: (id: string) => void;
  onPreviewLesson: (id: string) => void;
  onCreateLesson: (moduleId: string, title: string) => Promise<void>;
  onRename: (kind: 'module' | 'lesson', id: string, title: string) => void;
  onDuplicateLesson: (id: string) => Promise<void>;
  onRequestDuplicateModule: (module: StudioModule) => void;
  onPublishModule?: (module: StudioModule) => void;
  onRequestEditVisual?: (module: StudioModule) => void;
  onMove: (kind: 'module' | 'lesson', id: string, title: string) => void;
  onDelete: (kind: 'module' | 'lesson', id: string, title: string) => void;
  onReorderLessons: (orderedIds: string[]) => Promise<void>;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: module.id,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : 1,
  };

  const [addingLesson, setAddingLesson] = useState(false);
  const [newLessonTitle, setNewLessonTitle] = useState('');
  const [creating, setCreating] = useState(false);

  const handleLessonDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const ids = module.lessons.map((l) => l.id);
    const oldIdx = ids.indexOf(String(active.id));
    const newIdx = ids.indexOf(String(over.id));
    if (oldIdx !== -1 && newIdx !== -1) {
      void onReorderLessons(arrayMove(ids, oldIdx, newIdx));
    }
  };

  const handleQuickAddLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLessonTitle.trim()) return;
    setCreating(true);
    try {
      await onCreateLesson(module.id, newLessonTitle.trim());
      setNewLessonTitle('');
      setAddingLesson(false);
    } finally {
      setCreating(false);
    }
  };

  const publishedCount = module.lessons.filter((l) => l.status === 'published').length;
  const draftCount = module.lessons.length - publishedCount;
  const totalMinutes = module.lessons.reduce((acc, l) => acc + (l.estimated_minutes || 0), 0);
  const completeLessons = module.lessons.filter((l) => !isIncomplete(l)).length;
  const completionPct =
    module.lessons.length > 0 ? Math.round((completeLessons / module.lessons.length) * 100) : 0;
  const canonicalLessonIdx = useMemo(() => {
    const map = new Map<string, number>();
    module.lessons.forEach((l, i) => map.set(l.id, i));
    return map;
  }, [module.lessons]);

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
    >
      {/* Module Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 px-4 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <button
            type="button"
            {...attributes}
            {...listeners}
            aria-label="Arrastar para reordenar módulo"
            className="cursor-grab rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 active:cursor-grabbing"
          >
            <GripVertical className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleExpand}
            aria-label={expanded ? 'Recolher módulo' : 'Expandir módulo'}
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
          >
            {expanded ? (
              <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
            ) : (
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
            )}
            {hasModuleVisual(module) ? (
              <ModuleVisual
                emoji={module.emoji}
                illustrationKey={module.illustration_key}
                imageUrl={module.image_url}
                title={module.title}
                size="sm"
                className="shrink-0"
              />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <BookOpen className="h-4 w-4" />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10px] font-black uppercase text-slate-600">
                  Módulo {String(moduleIndex + 1).padStart(2, '0')}
                </span>
                <h3 className="truncate text-sm font-extrabold text-slate-900">{module.title}</h3>
                {module.lessons.length > 0 && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${completionPct === 100
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-700'
                      }`}
                  >
                    {completionPct === 100 && <CheckCircle2 className="h-3 w-3" />}
                    {completionPct}% completo
                  </span>
                )}
              </div>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] font-semibold text-slate-500">
                <span>
                  {module.lessons.length} liç{module.lessons.length === 1 ? 'ão' : 'ões'}
                </span>
                <span>•</span>
                <span className="text-emerald-700">
                  {publishedCount} publicada{publishedCount === 1 ? '' : 's'}
                </span>
                {draftCount > 0 && (
                  <>
                    <span>•</span>
                    <span>
                      {draftCount} rascunho{draftCount === 1 ? '' : 's'}
                    </span>
                  </>
                )}
                <span>•</span>
                <span className="inline-flex items-center gap-0.5">
                  <Clock className="h-3 w-3" /> {totalMinutes} min
                </span>
              </p>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {onRequestEditVisual && (
            <button
              type="button"
              onClick={() => onRequestEditVisual(module)}
              title="Adicionar ou alterar emoji, ilustração ou imagem do módulo na trilha"
              aria-label={`Visual do módulo ${module.title}`}
              className={`inline-flex h-8 items-center gap-1 rounded-xl border px-2.5 text-xs font-bold transition cursor-pointer ${
                hasModuleVisual(module)
                  ? 'border-[#58CC02]/50 bg-[#58CC02]/8 text-[#2E7200] hover:bg-[#58CC02]/15'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-[#58CC02] hover:text-[#2E7200]'
              }`}
            >
              <SmilePlus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {hasModuleVisual(module) ? 'Visual' : 'Visual / Emoji'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (!expanded) onToggleExpand();
              setAddingLesson(true);
            }}
            className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-700 hover:border-[#58CC02] hover:text-[#2E7200] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Adicionar lição
          </button>

          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                aria-label={`Ações do módulo ${module.title}`}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
              >
                <MoreVertical className="h-4 w-4" />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={4}
                className="z-50 min-w-[190px] rounded-2xl border border-slate-200 bg-white p-1.5 text-xs font-bold text-slate-700 shadow-lg"
              >
                {onPublishModule && module.lessons.length > 0 && (
                  <DropdownMenu.Item
                    onSelect={() => onPublishModule(module)}
                    className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-[#2E7200] outline-none hover:bg-[#58CC02]/10 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" /> Publicar módulo...
                  </DropdownMenu.Item>
                )}
                {onRequestEditVisual && (
                  <DropdownMenu.Item
                    onSelect={() => onRequestEditVisual(module)}
                    className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none hover:bg-slate-100 cursor-pointer"
                  >
                    <SmilePlus className="h-3.5 w-3.5 text-[#58CC02]" /> Visual / Emoji na trilha
                  </DropdownMenu.Item>
                )}
                <DropdownMenu.Item
                  onSelect={() => onRename('module', module.id, module.title)}
                  className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none hover:bg-slate-100 cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" /> Renomear módulo
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={() => onMove('module', module.id, module.title)}
                  className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none hover:bg-slate-100 cursor-pointer"
                >
                  <MoveRight className="h-3.5 w-3.5" /> Mover módulo
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={() => onRequestDuplicateModule(module)}
                  className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none hover:bg-slate-100 cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" /> Duplicar módulo...
                </DropdownMenu.Item>
                <DropdownMenu.Separator className="my-1 h-px bg-slate-100" />
                <DropdownMenu.Item
                  onSelect={() => onDelete('module', module.id, module.title)}
                  className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-rose-600 outline-none hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Excluir módulo
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </div>

      {/* Lessons list */}
      {expanded && (
        <div className="space-y-2 border-t border-slate-100 bg-slate-50/30 p-3">
          {filteredLessons.length === 0 && !addingLesson ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white py-6 text-center">
              <p className="text-xs font-semibold text-slate-500">
                {module.lessons.length === 0
                  ? 'Nenhuma lição neste módulo ainda.'
                  : 'Nenhuma lição corresponde ao filtro atual.'}
              </p>
              {module.lessons.length === 0 && (
                <button
                  type="button"
                  onClick={() => setAddingLesson(true)}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-extrabold text-[#3B8B00] hover:underline cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Criar primeira lição
                </button>
              )}
            </div>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleLessonDragEnd}
            >
              <SortableContext
                items={filteredLessons.map((l) => l.id)}
                strategy={verticalListSortingStrategy}
              >
                <div className="space-y-1.5">
                  {filteredLessons.map((lesson, idx) => (
                    <SortableLessonRow
                      key={lesson.id}
                      lesson={lesson}
                      index={canonicalLessonIdx.get(lesson.id) ?? idx}
                      onOpen={() => onOpenLesson(lesson.id)}
                      onPreview={() => onPreviewLesson(lesson.id)}
                      onRename={() => onRename('lesson', lesson.id, lesson.title)}
                      onDuplicate={() => void onDuplicateLesson(lesson.id)}
                      onMove={() => onMove('lesson', lesson.id, lesson.title)}
                      onDelete={() => onDelete('lesson', lesson.id, lesson.title)}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}

          {/* Contextual inline add lesson form */}
          {addingLesson && (
            <form
              onSubmit={(e) => void handleQuickAddLesson(e)}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-[#58CC02] bg-white p-2.5 shadow-xs"
            >
              <input
                type="text"
                autoFocus
                required
                value={newLessonTitle}
                onChange={(e) => setNewLessonTitle(e.target.value)}
                placeholder="Título da nova lição (ex.: O que é método científico)"
                className="h-9 min-w-[200px] flex-1 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-900 focus:border-[#58CC02] focus:outline-none"
              />
              <button
                type="submit"
                disabled={creating || !newLessonTitle.trim()}
                className="h-9 rounded-lg bg-[#58CC02] px-3.5 text-xs font-extrabold text-white hover:bg-[#4cb402] disabled:opacity-50 cursor-pointer"
              >
                {creating ? 'Criando...' : 'Adicionar'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddingLesson(false);
                  setNewLessonTitle('');
                }}
                className="h-9 rounded-lg px-2.5 text-xs font-bold text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                Cancelar
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

function SortableUnitSection({
  unit,
  unitIndex,
  expanded,
  onToggleUnit,
  expandedModules,
  onToggleModule,
  filterLesson,
  sensors,
  onOpenLesson,
  onPreviewLesson,
  onCreateModule,
  onCreateLesson,
  onRename,
  onDuplicateUnit,
  onDuplicateLesson,
  onRequestDuplicateModule,
  onPublishModule,
  onRequestEditVisual,
  onMove,
  onDelete,
  onReorder,
}: {
  unit: StudioUnit;
  unitIndex: number;
  expanded: boolean;
  onToggleUnit: () => void;
  expandedModules: Record<string, boolean>;
  onToggleModule: (id: string) => void;
  filterLesson: (l: StudioLessonSummary) => boolean;
  sensors: ReturnType<typeof useSensors>;
  onOpenLesson: (id: string) => void;
  onPreviewLesson: (id: string) => void;
  onCreateModule: (title: string, unitId: string) => Promise<void>;
  onCreateLesson: (moduleId: string, title: string) => Promise<void>;
  onRename: (kind: 'unit' | 'module' | 'lesson', id: string, title: string) => void;
  onDuplicateUnit: (id: string) => Promise<void>;
  onDuplicateLesson: (id: string) => Promise<void>;
  onRequestDuplicateModule: (module: StudioModule) => void;
  onPublishModule?: (module: StudioModule) => void;
  onRequestEditVisual?: (module: StudioModule) => void;
  onMove: (kind: 'module' | 'lesson', id: string, title: string) => void;
  onDelete: (kind: 'unit' | 'module' | 'lesson', id: string, title: string) => void;
  onReorder: (
    entityType: 'unit' | 'module' | 'lesson',
    parentId: string,
    orderedIds: string[],
  ) => Promise<void>;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: unit.id,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : 1,
  };

  const modules = useMemo(() => getUnitModules(unit), [unit]);
  const [addingMod, setAddingMod] = useState(false);
  const [newModTitle, setNewModTitle] = useState('');
  const [creating, setCreating] = useState(false);

  const totalLessons = modules.reduce((acc, m) => acc + m.lessons.length, 0);

  const handleModuleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const ids = modules.map((m) => m.id);
    const oldIdx = ids.indexOf(String(active.id));
    const newIdx = ids.indexOf(String(over.id));
    if (oldIdx !== -1 && newIdx !== -1) {
      void onReorder('module', unit.id, arrayMove(ids, oldIdx, newIdx));
    }
  };

  const handleQuickAddModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newModTitle.trim()) return;
    setCreating(true);
    try {
      await onCreateModule(newModTitle.trim(), unit.id);
      setNewModTitle('');
      setAddingMod(false);
    } finally {
      setCreating(false);
    }
  };

  return (
    <section
      ref={setNodeRef}
      style={style}
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
    >
      {/* Unit Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-900/[0.025] px-4 py-3.5">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <button
            type="button"
            {...attributes}
            {...listeners}
            aria-label="Arrastar para reordenar unidade"
            className="cursor-grab rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 active:cursor-grabbing"
          >
            <GripVertical className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleUnit}
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
          >
            {expanded ? (
              <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
            ) : (
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
            )}
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
              <FolderOpen className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Unidade {unitIndex + 1}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                  {modules.length} mód. • {totalLessons} liç.
                </span>
              </div>
              <h2 className="truncate text-base font-black text-slate-900">{unit.title}</h2>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              if (!expanded) onToggleUnit();
              setAddingMod(true);
            }}
            className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:border-[#58CC02] hover:text-[#2E7200] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Adicionar módulo
          </button>

          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                aria-label={`Ações da unidade ${unit.title}`}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
              >
                <MoreVertical className="h-4 w-4" />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={4}
                className="z-50 min-w-[175px] rounded-2xl border border-slate-200 bg-white p-1.5 text-xs font-bold text-slate-700 shadow-lg"
              >
                <DropdownMenu.Item
                  onSelect={() => onRename('unit', unit.id, unit.title)}
                  className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none hover:bg-slate-100 cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" /> Renomear unidade
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={() => void onDuplicateUnit(unit.id)}
                  className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none hover:bg-slate-100 cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" /> Duplicar unidade
                </DropdownMenu.Item>
                <DropdownMenu.Separator className="my-1 h-px bg-slate-100" />
                <DropdownMenu.Item
                  onSelect={() => onDelete('unit', unit.id, unit.title)}
                  className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-rose-600 outline-none hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Excluir unidade
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </div>

      {/* Modules inside Unit */}
      {expanded && (
        <div className="space-y-3 p-4">
          {modules.length === 0 && !addingMod ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-7 text-center">
              <p className="text-xs font-semibold text-slate-500">
                Esta unidade ainda não possui módulos.
              </p>
              <button
                type="button"
                onClick={() => setAddingMod(true)}
                className="mt-2 inline-flex items-center gap-1 text-xs font-extrabold text-[#3B8B00] hover:underline cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Adicionar primeiro módulo
              </button>
            </div>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleModuleDragEnd}
            >
              <SortableContext items={modules.map((m) => m.id)} strategy={verticalListSortingStrategy}>
                <div className="space-y-3">
                  {modules.map((mod, mIdx) => (
                    <SortableModuleCard
                      key={mod.id}
                      module={mod}
                      moduleIndex={mIdx}
                      expanded={expandedModules[mod.id] ?? true}
                      onToggleExpand={() => onToggleModule(mod.id)}
                      filteredLessons={mod.lessons.filter(filterLesson)}
                      sensors={sensors}
                      onOpenLesson={onOpenLesson}
                      onPreviewLesson={onPreviewLesson}
                      onCreateLesson={onCreateLesson}
                      onRename={onRename}
                      onDuplicateLesson={onDuplicateLesson}
                      onRequestDuplicateModule={onRequestDuplicateModule}
                      onPublishModule={onPublishModule}
                      onRequestEditVisual={onRequestEditVisual}
                      onMove={onMove}
                      onDelete={onDelete}
                      onReorderLessons={(ids) => onReorder('lesson', mod.id, ids)}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}

          {addingMod && (
            <form
              onSubmit={(e) => void handleQuickAddModule(e)}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-[#58CC02] bg-emerald-50/30 p-3"
            >
              <input
                type="text"
                autoFocus
                required
                value={newModTitle}
                onChange={(e) => setNewModTitle(e.target.value)}
                placeholder="Nome do novo módulo nesta unidade..."
                className="h-9 min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 focus:border-[#58CC02] focus:outline-none"
              />
              <button
                type="submit"
                disabled={creating || !newModTitle.trim()}
                className="h-9 rounded-lg bg-[#58CC02] px-3.5 text-xs font-extrabold text-white hover:bg-[#4cb402] disabled:opacity-50 cursor-pointer"
              >
                {creating ? 'Criando...' : 'Criar módulo'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddingMod(false);
                  setNewModTitle('');
                }}
                className="h-9 rounded-lg px-2.5 text-xs font-bold text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                Cancelar
              </button>
            </form>
          )}
        </div>
      )}
    </section>
  );
}

export function SubjectManagerView({
  tree,
  onOpenLesson,
  onPreviewLesson,
  onCreateUnit,
  onCreateModule,
  onCreateLesson,
  onRename,
  onDuplicate,
  onMove,
  onDelete,
  onReorder,
  onPublishModule,
  onUpdateModuleVisual,
}: SubjectManagerViewProps) {
  const [search, setSearch] = useState('');
  const [lessonFilter, setLessonFilter] = useState<LessonFilter>('all');
  const [expandedUnits, setExpandedUnits] = useState<Record<string, boolean>>({});
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});
  const [dupModuleDialog, setDupModuleDialog] = useState<StudioModule | null>(null);
  const [dupBusy, setDupBusy] = useState(false);
  const [visualDialogMod, setVisualDialogMod] = useState<StudioModule | null>(null);

  // Quick inline creation bars at discipline level
  const [inlineCreate, setInlineCreate] = useState<'unit' | 'module' | null>(null);
  const [inlineTitle, setInlineTitle] = useState('');
  const [creating, setCreating] = useState(false);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const directModules = useMemo(() => tree.modules ?? [], [tree.modules]);

  const filterLesson = (lesson: StudioLessonSummary) => {
    const q = search.trim().toLowerCase();
    if (q && !`${lesson.title} ${lesson.summary}`.toLowerCase().includes(q)) return false;
    if (lessonFilter === 'published' && lesson.status !== 'published') return false;
    if (lessonFilter === 'draft' && lesson.status === 'published') return false;
    if (lessonFilter === 'incomplete' && !isIncomplete(lesson)) return false;
    return true;
  };

  const totalStats = useMemo(() => {
    const allMods = [...directModules, ...tree.units.flatMap(getUnitModules)];
    const allLessons = allMods.flatMap((m) => m.lessons);
    return {
      units: tree.units.length,
      modules: allMods.length,
      lessons: allLessons.length,
      published: allLessons.filter((l) => l.status === 'published').length,
      incomplete: allLessons.filter(isIncomplete).length,
    };
  }, [tree.units, directModules]);

  const setAllExpanded = (val: boolean) => {
    const uMap: Record<string, boolean> = {};
    const mMap: Record<string, boolean> = {};
    for (const u of tree.units) {
      uMap[u.id] = val;
      for (const m of getUnitModules(u)) mMap[m.id] = val;
    }
    for (const m of directModules) mMap[m.id] = val;
    setExpandedUnits(uMap);
    setExpandedModules(mMap);
  };

  const handleRootModuleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const ids = directModules.map((m) => m.id);
    const oldIdx = ids.indexOf(String(active.id));
    const newIdx = ids.indexOf(String(over.id));
    if (oldIdx !== -1 && newIdx !== -1) {
      void onReorder('module', tree.id, arrayMove(ids, oldIdx, newIdx));
    }
  };

  const handleUnitDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const ids = tree.units.map((u) => u.id);
    const oldIdx = ids.indexOf(String(active.id));
    const newIdx = ids.indexOf(String(over.id));
    if (oldIdx !== -1 && newIdx !== -1) {
      void onReorder('unit', tree.id, arrayMove(ids, oldIdx, newIdx));
    }
  };

  const handleInlineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inlineTitle.trim() || !inlineCreate) return;
    setCreating(true);
    try {
      if (inlineCreate === 'unit') {
        await onCreateUnit(inlineTitle.trim());
      } else {
        await onCreateModule(inlineTitle.trim(), null);
      }
      setInlineTitle('');
      setInlineCreate(null);
    } finally {
      setCreating(false);
    }
  };

  const hasContent = tree.units.length > 0 || directModules.length > 0;

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto bg-[#F7F8F5]">
      <div className="w-full space-y-5 px-4 py-6 sm:px-8 lg:px-10">
        {/* Summary + Primary Contextual Actions */}
        <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-600">
            <span className="rounded-xl bg-slate-100 px-3 py-1.5">
              {totalStats.modules} módulo{totalStats.modules === 1 ? '' : 's'}
            </span>
            <span className="rounded-xl bg-slate-100 px-3 py-1.5">
              {totalStats.lessons} liç{totalStats.lessons === 1 ? 'ão' : 'ões'} ({totalStats.published}{' '}
              publicada{totalStats.published === 1 ? '' : 's'})
            </span>
            {totalStats.units > 0 && (
              <span className="rounded-xl bg-slate-100 px-3 py-1.5">
                {totalStats.units} unidade{totalStats.units === 1 ? '' : 's'}
              </span>
            )}
            {totalStats.incomplete > 0 && (
              <span className="inline-flex items-center gap-1 rounded-xl bg-amber-50 px-3 py-1.5 text-amber-700">
                <AlertCircle className="h-3.5 w-3.5" />
                {totalStats.incomplete} incompleta{totalStats.incomplete === 1 ? '' : 's'}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setInlineCreate('unit');
                setInlineTitle('');
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Plus className="h-4 w-4 text-slate-500" />
              Adicionar unidade <span className="text-[10px] font-semibold text-slate-400">(opcional)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setInlineCreate('module');
                setInlineTitle('');
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#58CC02] px-4 text-xs font-extrabold text-white shadow-xs hover:bg-[#4cb402] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Adicionar módulo
            </button>
          </div>
        </div>

        {/* Inline discipline-level creation form */}
        {inlineCreate && (
          <form
            onSubmit={(e) => void handleInlineSubmit(e)}
            className="flex flex-wrap items-center gap-2 rounded-2xl border-2 border-[#58CC02] bg-white p-4 shadow-sm"
          >
            <span className="text-xs font-black uppercase tracking-wide text-[#2E7200]">
              {inlineCreate === 'unit' ? 'Nova unidade (opcional)' : 'Novo módulo direto'}
            </span>
            <input
              type="text"
              autoFocus
              required
              value={inlineTitle}
              onChange={(e) => setInlineTitle(e.target.value)}
              placeholder={
                inlineCreate === 'unit'
                  ? 'Ex.: Unidade 1 — Fundamentos'
                  : 'Ex.: Módulo 1 — Introdução'
              }
              className="h-10 min-w-[240px] flex-1 rounded-xl border border-slate-200 px-3.5 text-sm font-medium text-slate-900 focus:border-[#58CC02] focus:outline-none"
            />
            <button
              type="submit"
              disabled={creating || !inlineTitle.trim()}
              className="h-10 rounded-xl bg-[#58CC02] px-4 text-xs font-extrabold text-white hover:bg-[#4cb402] disabled:opacity-50 cursor-pointer"
            >
              {creating ? 'Criando...' : 'Criar'}
            </button>
            <button
              type="button"
              onClick={() => {
                setInlineCreate(null);
                setInlineTitle('');
              }}
              className="h-10 rounded-xl px-3 text-xs font-bold text-slate-500 hover:bg-slate-100 cursor-pointer"
            >
              Cancelar
            </button>
          </form>
        )}

        {/* Filter & Search Bar */}
        {hasContent && (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'Todas' },
                  { id: 'published', label: 'Publicadas' },
                  { id: 'draft', label: 'Rascunhos' },
                  { id: 'incomplete', label: 'Incompletas' },
                ] as Array<{ id: LessonFilter; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setLessonFilter(f.id)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${lessonFilter === f.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                    }`}
                >
                  {f.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setAllExpanded(true)}
                className="ml-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:bg-white cursor-pointer"
              >
                Expandir tudo
              </button>
              <button
                type="button"
                onClick={() => setAllExpanded(false)}
                className="rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:bg-white cursor-pointer"
              >
                Recolher tudo
              </button>
            </div>

            <div className="relative min-w-[240px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar lições nesta disciplina..."
                className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:border-[#58CC02] focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Empty State */}
        {!hasContent ? (
          <Card className="flex flex-col items-center justify-center py-16 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#58CC02]/15 text-[#2E7200]">
              <Layers className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-lg font-black text-slate-900">
              Estruture sua disciplina do jeito que preferir
            </h2>
            <p className="mt-1 max-w-lg text-sm text-slate-500">
              Comece criando um <strong>módulo diretamente</strong> para cadastrar suas primeiras
              lições rapidamente — ou use <strong>unidades opcionais</strong> se quiser agrupar
              vários módulos por tema.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setInlineCreate('module');
                  setInlineTitle('');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#58CC02] px-5 py-2.5 text-sm font-extrabold text-white shadow-xs hover:bg-[#4cb402] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Criar primeiro módulo
              </button>
              <button
                type="button"
                onClick={() => {
                  setInlineCreate('unit');
                  setInlineTitle('');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Criar unidade opcional
              </button>
            </div>
          </Card>
        ) : (
          <div className="space-y-6">
            {/* OPTIONAL UNITS */}
            {tree.units.length > 0 && (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleUnitDragEnd}
              >
                <SortableContext
                  items={tree.units.map((u) => u.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="space-y-4">
                    {tree.units.map((unit, idx) => (
                      <SortableUnitSection
                        key={unit.id}
                        unit={unit}
                        unitIndex={idx}
                        expanded={expandedUnits[unit.id] ?? true}
                        onToggleUnit={() =>
                          setExpandedUnits((prev) => ({
                            ...prev,
                            [unit.id]: !(prev[unit.id] ?? true),
                          }))
                        }
                        expandedModules={expandedModules}
                        onToggleModule={(mid) =>
                          setExpandedModules((prev) => ({
                            ...prev,
                            [mid]: !(prev[mid] ?? true),
                          }))
                        }
                        filterLesson={filterLesson}
                        sensors={sensors}
                        onOpenLesson={onOpenLesson}
                        onPreviewLesson={onPreviewLesson}
                        onCreateModule={(title, uid) => onCreateModule(title, uid)}
                        onCreateLesson={onCreateLesson}
                        onRename={onRename}
                        onDuplicateUnit={(uid) => onDuplicate('unit', uid)}
                        onDuplicateLesson={(lid) => onDuplicate('lesson', lid)}
                        onRequestDuplicateModule={(mod) => setDupModuleDialog(mod)}
                        onPublishModule={onPublishModule}
                        onRequestEditVisual={
                          onUpdateModuleVisual ? (mod) => setVisualDialogMod(mod) : undefined
                        }
                        onMove={onMove}
                        onDelete={onDelete}
                        onReorder={onReorder}
                      />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            )}

            {/* DIRECT MODULES (NO UNIT REQUIRED) */}
            {directModules.length > 0 && (
              <div className="space-y-3">
                {tree.units.length > 0 && (
                  <div className="flex items-center gap-3 pt-2">
                    <span className="text-xs font-black uppercase tracking-wider text-slate-400">
                      Módulos diretamente na disciplina
                    </span>
                    <div className="h-px flex-1 bg-slate-200" />
                  </div>
                )}

                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleRootModuleDragEnd}
                >
                  <SortableContext
                    items={directModules.map((m) => m.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    <div className="space-y-3">
                      {directModules.map((mod, mIdx) => (
                        <SortableModuleCard
                          key={mod.id}
                          module={mod}
                          moduleIndex={mIdx}
                          expanded={expandedModules[mod.id] ?? true}
                          onToggleExpand={() =>
                            setExpandedModules((prev) => ({
                              ...prev,
                              [mod.id]: !(prev[mod.id] ?? true),
                            }))
                          }
                          filteredLessons={mod.lessons.filter(filterLesson)}
                          sensors={sensors}
                          onOpenLesson={onOpenLesson}
                          onPreviewLesson={onPreviewLesson}
                          onCreateLesson={onCreateLesson}
                          onRename={onRename}
                          onDuplicateLesson={(lid) => onDuplicate('lesson', lid)}
                          onRequestDuplicateModule={(m) => setDupModuleDialog(m)}
                          onPublishModule={onPublishModule}
                          onRequestEditVisual={
                            onUpdateModuleVisual ? (m) => setVisualDialogMod(m) : undefined
                          }
                          onMove={onMove}
                          onDelete={onDelete}
                          onReorderLessons={(ids) => onReorder('lesson', mod.id, ids)}
                        />
                      ))}
                    </div>
                  </SortableContext>
                </DndContext>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Module Duplicate Options Dialog */}
      <Dialog.Root
        open={Boolean(dupModuleDialog)}
        onOpenChange={(o) => !o && !dupBusy && setDupModuleDialog(null)}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <Dialog.Title className="text-base font-black text-slate-900">
                Duplicar módulo
              </Dialog.Title>
              <button
                type="button"
                disabled={dupBusy}
                onClick={() => setDupModuleDialog(null)}
                aria-label="Fechar"
                className="rounded-xl p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <Dialog.Description className="mt-1.5 text-xs font-semibold text-slate-500">
              Escolha como deseja duplicar{' '}
              <strong className="text-slate-800">&quot;{dupModuleDialog?.title}&quot;</strong>. A
              cópia é criada como rascunho com novos identificadores e sem duplicar vínculos em
              trilhas.
            </Dialog.Description>
            <div className="mt-4 space-y-2.5">
              <button
                type="button"
                disabled={dupBusy}
                onClick={async () => {
                  if (!dupModuleDialog) return;
                  setDupBusy(true);
                  try {
                    await onDuplicate('module', dupModuleDialog.id, { includeContent: true });
                    setDupModuleDialog(null);
                  } finally {
                    setDupBusy(false);
                  }
                }}
                className="flex w-full items-start gap-3 rounded-2xl border-2 border-slate-200 p-3.5 text-left transition hover:border-[#58CC02] hover:bg-[#58CC02]/5 disabled:opacity-50 cursor-pointer"
              >
                <Copy className="mt-0.5 h-4 w-4 shrink-0 text-[#2E7200]" />
                <div>
                  <p className="text-sm font-black text-slate-900">
                    Duplicar com conteúdo e atividades
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-slate-500">
                    Copia o módulo, todas as {dupModuleDialog?.lessons.length ?? 0} lições, textos,
                    blocos e atividades configuradas.
                  </p>
                </div>
              </button>

              <button
                type="button"
                disabled={dupBusy}
                onClick={async () => {
                  if (!dupModuleDialog) return;
                  setDupBusy(true);
                  try {
                    await onDuplicate('module', dupModuleDialog.id, { includeContent: false });
                    setDupModuleDialog(null);
                  } finally {
                    setDupBusy(false);
                  }
                }}
                className="flex w-full items-start gap-3 rounded-2xl border-2 border-slate-200 p-3.5 text-left transition hover:border-sky-400 hover:bg-sky-50/50 disabled:opacity-50 cursor-pointer"
              >
                <Layers className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                <div>
                  <p className="text-sm font-black text-slate-900">
                    Duplicar somente estrutura (títulos)
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-slate-500">
                    Cria o módulo e a sequência de títulos das lições em branco para novo
                    preenchimento.
                  </p>
                </div>
              </button>
            </div>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                disabled={dupBusy}
                onClick={() => setDupModuleDialog(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Module Visual / Emoji / Illustration Modal */}
      {onUpdateModuleVisual && (
        <ModuleVisualModal
          open={Boolean(visualDialogMod)}
          moduleTitle={visualDialogMod?.title || ''}
          initial={{
            emoji: visualDialogMod?.emoji || '',
            illustration_key: visualDialogMod?.illustration_key || '',
            image_url: visualDialogMod?.image_url || '',
          }}
          onClose={() => setVisualDialogMod(null)}
          onSave={async (visual) => {
            if (!visualDialogMod) return;
            await onUpdateModuleVisual(visualDialogMod.id, visual);
          }}
        />
      )}
    </div>
  );
}
