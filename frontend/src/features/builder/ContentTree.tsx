import { useState } from 'react';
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
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  AlertCircle,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Copy,
  FileText,
  FolderKanban,
  GripVertical,
  Layers,
  MoreVertical,
  MoveRight,
  Pencil,
  Plus,
  Route,
  Search,
  Trash2,
} from 'lucide-react';
import type { SelectedNode, StudioLessonSummary, StudioSubjectTree } from './studioTypes';

export type TreeAction =
  | { type: 'select'; node: SelectedNode }
  | { type: 'add'; kind: 'unit' | 'learning_path' | 'module' | 'lesson'; parentId: string }
  | { type: 'rename'; kind: 'unit' | 'learning_path' | 'module' | 'lesson'; id: string; title: string }
  | { type: 'duplicate'; kind: 'unit' | 'learning_path' | 'module' | 'lesson'; id: string }
  | { type: 'move'; kind: 'learning_path' | 'module' | 'lesson'; id: string; title: string }
  | { type: 'delete'; kind: 'unit' | 'learning_path' | 'module' | 'lesson'; id: string; title: string }
  | {
      type: 'reorder';
      entityType: 'unit' | 'learning_path' | 'module' | 'lesson';
      parentId: string;
      orderedIds: string[];
    };

interface ContentTreeProps {
  tree: StudioSubjectTree;
  selected: SelectedNode | null;
  onAction: (action: TreeAction) => void;
}

function NodeMenu({
  onRename,
  onDuplicate,
  onMove,
  onDelete,
}: {
  onRename: () => void;
  onDuplicate: () => void;
  onMove?: () => void;
  onDelete: () => void;
}) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          aria-label="Ações do elemento"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 opacity-70 transition hover:bg-slate-200/70 hover:text-slate-700 hover:opacity-100 cursor-pointer"
        >
          <MoreVertical className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className="z-50 min-w-[160px] rounded-2xl border border-slate-200 bg-white p-1.5 text-xs font-bold text-slate-700 shadow-lg"
        >
          <DropdownMenu.Item
            onSelect={onRename}
            className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none hover:bg-slate-100 cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5 text-slate-500" /> Renomear
          </DropdownMenu.Item>
          <DropdownMenu.Item
            onSelect={onDuplicate}
            className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none hover:bg-slate-100 cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5 text-slate-500" /> Duplicar
          </DropdownMenu.Item>
          {onMove && (
            <DropdownMenu.Item
              onSelect={onMove}
              className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none hover:bg-slate-100 cursor-pointer"
            >
              <MoveRight className="h-3.5 w-3.5 text-slate-500" /> Mover para...
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Separator className="my-1 h-px bg-slate-100" />
          <DropdownMenu.Item
            onSelect={onDelete}
            className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-red-600 outline-none hover:bg-red-50 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" /> Excluir
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function SortableRow({
  id,
  children,
}: {
  id: string;
  children: (dragHandleProps: Record<string, unknown>) => React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={isDragging ? 'opacity-60' : undefined}
    >
      {children({ ...attributes, ...listeners })}
    </div>
  );
}

function StatusDot({ lesson }: { lesson: StudioLessonSummary }) {
  const color =
    lesson.status === 'published'
      ? lesson.has_unpublished_changes
        ? 'bg-amber-400'
        : 'bg-[#58CC02]'
      : lesson.status === 'in_review'
        ? 'bg-amber-400'
        : lesson.status === 'approved'
          ? 'bg-sky-500'
          : 'bg-slate-300';
  const title =
    lesson.status === 'published'
      ? lesson.has_unpublished_changes
        ? 'Publicado (alterações não publicadas)'
        : 'Publicado'
      : lesson.status === 'in_review'
        ? 'Em revisão'
        : lesson.status === 'approved'
          ? 'Aprovado'
          : 'Rascunho';
  return <span title={title} className={`h-2 w-2 shrink-0 rounded-full ${color}`} />;
}

export function ContentTree({ tree, selected, onAction }: ContentTreeProps) {
  const [search, setSearch] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const toggle = (id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const q = search.trim().toLowerCase();

  const handleDragEnd =
    (
      entityType: 'unit' | 'learning_path' | 'module' | 'lesson',
      parentId: string,
      ids: string[],
    ) =>
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const oldIdx = ids.indexOf(String(active.id));
      const newIdx = ids.indexOf(String(over.id));
      if (oldIdx === -1 || newIdx === -1) return;
      onAction({
        type: 'reorder',
        entityType,
        parentId,
        orderedIds: arrayMove(ids, oldIdx, newIdx),
      });
    };

  const totalLessons = tree.units.reduce(
    (acc, u) =>
      acc +
      u.learning_paths.reduce(
        (ap, p) => ap + p.modules.reduce((am, m) => am + m.lessons.length, 0),
        0,
      ),
    0,
  );

  return (
    <div className="flex h-full flex-col bg-white">
      {/* Subject header */}
      <div className="border-b border-slate-200 p-3 space-y-2.5">
        <button
          type="button"
          onClick={() => onAction({ type: 'select', node: { kind: 'subject', id: tree.id } })}
          className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition cursor-pointer ${
            selected?.kind === 'subject'
              ? 'bg-[#58CC02]/10 text-[#2E7200]'
              : 'hover:bg-slate-100 text-slate-900'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2">
            <BookOpen className="h-4 w-4 shrink-0 text-[#58CC02]" />
            <div className="min-w-0">
              <p className="truncate text-xs font-black">{tree.title}</p>
              <p className="text-[11px] font-semibold text-slate-500">
                {tree.units.length} unid. • {totalLessons} lições
              </p>
            </div>
          </div>
        </button>

        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar na árvore..."
            className="h-8 w-full rounded-xl border border-slate-200 bg-slate-50 pr-2.5 pl-8 text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:border-[#58CC02] focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {/* Tree body */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {tree.units.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 p-4 text-center">
            <p className="text-xs font-bold text-slate-600">Disciplina sem unidades</p>
            <p className="mt-1 text-[11px] text-slate-400">
              Comece criando a primeira unidade abaixo.
            </p>
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd(
              'unit',
              tree.id,
              tree.units.map((u) => u.id),
            )}
          >
            <SortableContext
              items={tree.units.map((u) => u.id)}
              strategy={verticalListSortingStrategy}
            >
              {tree.units.map((unit) => {
                const unitOpen = !collapsed.has(unit.id);
                return (
                  <SortableRow key={unit.id} id={unit.id}>
                    {(unitDrag) => (
                      <div className="space-y-0.5">
                        <div
                          onClick={() =>
                            onAction({ type: 'select', node: { kind: 'unit', id: unit.id } })
                          }
                          className={`group flex items-center gap-1 rounded-xl px-1.5 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                            selected?.kind === 'unit' && selected.id === unit.id
                              ? 'bg-[#58CC02]/12 text-[#2E7200]'
                              : 'text-slate-800 hover:bg-slate-100'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggle(unit.id);
                            }}
                            aria-label={unitOpen ? 'Recolher unidade' : 'Expandir unidade'}
                            className="flex h-6 w-5 shrink-0 items-center justify-center text-slate-400 hover:text-slate-700"
                          >
                            {unitOpen ? (
                              <ChevronDown className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <span {...unitDrag} className="cursor-grab text-slate-300 hover:text-slate-500">
                            <GripVertical className="h-3.5 w-3.5" />
                          </span>
                          <Layers className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          <span className="min-w-0 flex-1 truncate">{unit.title}</span>
                          <button
                            type="button"
                            title="Nova trilha"
                            onClick={(e) => {
                              e.stopPropagation();
                              onAction({ type: 'add', kind: 'learning_path', parentId: unit.id });
                            }}
                            className="flex h-6 w-6 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                          <NodeMenu
                            onRename={() =>
                              onAction({
                                type: 'rename',
                                kind: 'unit',
                                id: unit.id,
                                title: unit.title,
                              })
                            }
                            onDuplicate={() =>
                              onAction({ type: 'duplicate', kind: 'unit', id: unit.id })
                            }
                            onDelete={() =>
                              onAction({
                                type: 'delete',
                                kind: 'unit',
                                id: unit.id,
                                title: unit.title,
                              })
                            }
                          />
                        </div>

                        {unitOpen && (
                          <div className="ml-4 space-y-0.5 border-l border-slate-200 pl-2">
                            <DndContext
                              sensors={sensors}
                              collisionDetection={closestCenter}
                              onDragEnd={handleDragEnd(
                                'learning_path',
                                unit.id,
                                unit.learning_paths.map((p) => p.id),
                              )}
                            >
                              <SortableContext
                                items={unit.learning_paths.map((p) => p.id)}
                                strategy={verticalListSortingStrategy}
                              >
                                {unit.learning_paths.map((lp) => {
                                  const lpOpen = !collapsed.has(lp.id);
                                  return (
                                    <SortableRow key={lp.id} id={lp.id}>
                                      {(lpDrag) => (
                                        <div className="space-y-0.5">
                                          <div
                                            onClick={() =>
                                              onAction({
                                                type: 'select',
                                                node: { kind: 'learning_path', id: lp.id },
                                              })
                                            }
                                            className={`flex items-center gap-1 rounded-xl px-1.5 py-1 text-xs font-bold transition cursor-pointer ${
                                              selected?.kind === 'learning_path' &&
                                              selected.id === lp.id
                                                ? 'bg-[#58CC02]/12 text-[#2E7200]'
                                                : 'text-slate-700 hover:bg-slate-100'
                                            }`}
                                          >
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                toggle(lp.id);
                                              }}
                                              className="flex h-5 w-4 shrink-0 items-center justify-center text-slate-400"
                                            >
                                              {lpOpen ? (
                                                <ChevronDown className="h-3 w-3" />
                                              ) : (
                                                <ChevronRight className="h-3 w-3" />
                                              )}
                                            </button>
                                            <span
                                              {...lpDrag}
                                              className="cursor-grab text-slate-300 hover:text-slate-500"
                                            >
                                              <GripVertical className="h-3 w-3" />
                                            </span>
                                            <Route className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                                            <span className="min-w-0 flex-1 truncate">
                                              {lp.title}
                                            </span>
                                            <button
                                              type="button"
                                              title="Novo módulo"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                onAction({
                                                  type: 'add',
                                                  kind: 'module',
                                                  parentId: lp.id,
                                                });
                                              }}
                                              className="flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                                            >
                                              <Plus className="h-3 w-3" />
                                            </button>
                                            <NodeMenu
                                              onRename={() =>
                                                onAction({
                                                  type: 'rename',
                                                  kind: 'learning_path',
                                                  id: lp.id,
                                                  title: lp.title,
                                                })
                                              }
                                              onDuplicate={() =>
                                                onAction({
                                                  type: 'duplicate',
                                                  kind: 'learning_path',
                                                  id: lp.id,
                                                })
                                              }
                                              onMove={() =>
                                                onAction({
                                                  type: 'move',
                                                  kind: 'learning_path',
                                                  id: lp.id,
                                                  title: lp.title,
                                                })
                                              }
                                              onDelete={() =>
                                                onAction({
                                                  type: 'delete',
                                                  kind: 'learning_path',
                                                  id: lp.id,
                                                  title: lp.title,
                                                })
                                              }
                                            />
                                          </div>

                                          {lpOpen && (
                                            <div className="ml-3.5 space-y-0.5 border-l border-slate-200 pl-2">
                                              <DndContext
                                                sensors={sensors}
                                                collisionDetection={closestCenter}
                                                onDragEnd={handleDragEnd(
                                                  'module',
                                                  lp.id,
                                                  lp.modules.map((m) => m.id),
                                                )}
                                              >
                                                <SortableContext
                                                  items={lp.modules.map((m) => m.id)}
                                                  strategy={verticalListSortingStrategy}
                                                >
                                                  {lp.modules.map((mod) => {
                                                    const modOpen = !collapsed.has(mod.id);
                                                    const visibleLessons = q
                                                      ? mod.lessons.filter((l) =>
                                                          l.title.toLowerCase().includes(q),
                                                        )
                                                      : mod.lessons;
                                                    return (
                                                      <SortableRow key={mod.id} id={mod.id}>
                                                        {(modDrag) => (
                                                          <div className="space-y-0.5">
                                                            <div
                                                              onClick={() =>
                                                                onAction({
                                                                  type: 'select',
                                                                  node: {
                                                                    kind: 'module',
                                                                    id: mod.id,
                                                                  },
                                                                })
                                                              }
                                                              className={`flex items-center gap-1 rounded-xl px-1.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                                                                selected?.kind === 'module' &&
                                                                selected.id === mod.id
                                                                  ? 'bg-[#58CC02]/12 text-[#2E7200]'
                                                                  : 'text-slate-600 hover:bg-slate-100'
                                                              }`}
                                                            >
                                                              <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                  e.stopPropagation();
                                                                  toggle(mod.id);
                                                                }}
                                                                className="flex h-5 w-4 shrink-0 items-center justify-center text-slate-400"
                                                              >
                                                                {modOpen ? (
                                                                  <ChevronDown className="h-3 w-3" />
                                                                ) : (
                                                                  <ChevronRight className="h-3 w-3" />
                                                                )}
                                                              </button>
                                                              <span
                                                                {...modDrag}
                                                                className="cursor-grab text-slate-300 hover:text-slate-500"
                                                              >
                                                                <GripVertical className="h-3 w-3" />
                                                              </span>
                                                              <FolderKanban className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                                                              <span className="min-w-0 flex-1 truncate">
                                                                {mod.title}
                                                              </span>
                                                              <span className="text-[10px] font-semibold text-slate-400">
                                                                {mod.lessons.length}
                                                              </span>
                                                              <button
                                                                type="button"
                                                                title="Nova lição"
                                                                onClick={(e) => {
                                                                  e.stopPropagation();
                                                                  onAction({
                                                                    type: 'add',
                                                                    kind: 'lesson',
                                                                    parentId: mod.id,
                                                                  });
                                                                }}
                                                                className="flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                                                              >
                                                                <Plus className="h-3 w-3" />
                                                              </button>
                                                              <NodeMenu
                                                                onRename={() =>
                                                                  onAction({
                                                                    type: 'rename',
                                                                    kind: 'module',
                                                                    id: mod.id,
                                                                    title: mod.title,
                                                                  })
                                                                }
                                                                onDuplicate={() =>
                                                                  onAction({
                                                                    type: 'duplicate',
                                                                    kind: 'module',
                                                                    id: mod.id,
                                                                  })
                                                                }
                                                                onMove={() =>
                                                                  onAction({
                                                                    type: 'move',
                                                                    kind: 'module',
                                                                    id: mod.id,
                                                                    title: mod.title,
                                                                  })
                                                                }
                                                                onDelete={() =>
                                                                  onAction({
                                                                    type: 'delete',
                                                                    kind: 'module',
                                                                    id: mod.id,
                                                                    title: mod.title,
                                                                  })
                                                                }
                                                              />
                                                            </div>

                                                            {modOpen && (
                                                              <div className="ml-3.5 space-y-0.5 border-l border-slate-200 pl-2">
                                                                <DndContext
                                                                  sensors={sensors}
                                                                  collisionDetection={closestCenter}
                                                                  onDragEnd={handleDragEnd(
                                                                    'lesson',
                                                                    mod.id,
                                                                    mod.lessons.map((l) => l.id),
                                                                  )}
                                                                >
                                                                  <SortableContext
                                                                    items={mod.lessons.map(
                                                                      (l) => l.id,
                                                                    )}
                                                                    strategy={
                                                                      verticalListSortingStrategy
                                                                    }
                                                                  >
                                                                    {visibleLessons.map((ls) => {
                                                                      const isSel =
                                                                        selected?.kind ===
                                                                          'lesson' &&
                                                                        selected.id === ls.id;
                                                                      const incomplete =
                                                                        ls.activity_count === 0 ||
                                                                        !ls.has_content;
                                                                      return (
                                                                        <SortableRow
                                                                          key={ls.id}
                                                                          id={ls.id}
                                                                        >
                                                                          {(lsDrag) => (
                                                                            <div
                                                                              onClick={() =>
                                                                                onAction({
                                                                                  type: 'select',
                                                                                  node: {
                                                                                    kind: 'lesson',
                                                                                    id: ls.id,
                                                                                  },
                                                                                })
                                                                              }
                                                                              className={`flex items-center gap-1.5 rounded-xl px-1.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                                                                                isSel
                                                                                  ? 'bg-[#58CC02]/15 font-extrabold text-[#2E7200]'
                                                                                  : 'text-slate-700 hover:bg-slate-100'
                                                                              }`}
                                                                            >
                                                                              <span
                                                                                {...lsDrag}
                                                                                className="cursor-grab text-slate-300 hover:text-slate-500"
                                                                              >
                                                                                <GripVertical className="h-3 w-3" />
                                                                              </span>
                                                                              <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                                                              <StatusDot lesson={ls} />
                                                                              <span className="min-w-0 flex-1 truncate">
                                                                                {ls.title}
                                                                              </span>
                                                                              {incomplete && (
                                                                                <span
                                                                                  title="Lição incompleta (adicione conteúdo e ao menos 1 atividade)"
                                                                                  className="text-amber-500"
                                                                                >
                                                                                  <AlertCircle className="h-3.5 w-3.5" />
                                                                                </span>
                                                                              )}
                                                                              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
                                                                                {ls.activity_count}
                                                                              </span>
                                                                              <NodeMenu
                                                                                onRename={() =>
                                                                                  onAction({
                                                                                    type: 'rename',
                                                                                    kind: 'lesson',
                                                                                    id: ls.id,
                                                                                    title: ls.title,
                                                                                  })
                                                                                }
                                                                                onDuplicate={() =>
                                                                                  onAction({
                                                                                    type: 'duplicate',
                                                                                    kind: 'lesson',
                                                                                    id: ls.id,
                                                                                  })
                                                                                }
                                                                                onMove={() =>
                                                                                  onAction({
                                                                                    type: 'move',
                                                                                    kind: 'lesson',
                                                                                    id: ls.id,
                                                                                    title: ls.title,
                                                                                  })
                                                                                }
                                                                                onDelete={() =>
                                                                                  onAction({
                                                                                    type: 'delete',
                                                                                    kind: 'lesson',
                                                                                    id: ls.id,
                                                                                    title: ls.title,
                                                                                  })
                                                                                }
                                                                              />
                                                                            </div>
                                                                          )}
                                                                        </SortableRow>
                                                                      );
                                                                    })}
                                                                  </SortableContext>
                                                                </DndContext>
                                                              </div>
                                                            )}
                                                          </div>
                                                        )}
                                                      </SortableRow>
                                                    );
                                                  })}
                                                </SortableContext>
                                              </DndContext>
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </SortableRow>
                                  );
                                })}
                              </SortableContext>
                            </DndContext>
                          </div>
                        )}
                      </div>
                    )}
                  </SortableRow>
                );
              })}
            </SortableContext>
          </DndContext>
        )}
      </div>

      {/* Footer action */}
      <div className="border-t border-slate-200 p-2.5">
        <button
          type="button"
          onClick={() => onAction({ type: 'add', kind: 'unit', parentId: tree.id })}
          className="flex min-h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-extrabold text-slate-700 transition hover:border-[#58CC02] hover:bg-[#58CC02]/10 hover:text-[#2E7200] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> Nova unidade
        </button>
      </div>
    </div>
  );
}
