import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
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
  Bot,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  GripVertical,
  Layers,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '@/api/endpoints';
import type { AuthorActivity, AuthorLesson, EditorialStatus } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { isAdminPublisher, useAuthStore } from '@/stores/authStore';
import { ActivityFormModal } from './ActivityFormModal';
import { RichTextEditor } from './RichTextEditor';

const STATUS_BADGE: Record<
  EditorialStatus,
  { label: string; tone: 'neutral' | 'gold' | 'sky' | 'brand' | 'coral' }
> = {
  draft: { label: 'Rascunho', tone: 'neutral' },
  in_review: { label: 'Em revisão', tone: 'gold' },
  approved: { label: 'Aprovado', tone: 'sky' },
  published: { label: 'Publicado', tone: 'brand' },
  archived: { label: 'Arquivado', tone: 'coral' },
};

function SortableActivityRow({
  activity,
  onDelete,
}: {
  activity: AuthorActivity;
  onDelete: (id: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: activity.id,
  });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className="flex items-center gap-2.5 rounded-2xl border-2 border-slate-200 bg-white p-3"
    >
      <button
        type="button"
        aria-label="Reordenar atividade"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 cursor-grab"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-4 w-4" aria-hidden="true" />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="sky">{activity.activity_type}</Badge>
          <Badge tone="neutral">{activity.difficulty}</Badge>
          {activity.ai_generated && <Badge tone="purple">Rascunho IA</Badge>}
        </div>
        <p className="mt-1 truncate text-sm font-bold text-slate-800">{activity.prompt}</p>
      </div>
      <Button variant="ghost" size="sm" onClick={() => onDelete(activity.id)}>
        <Trash2 className="h-4 w-4 text-slate-400 hover:text-red-500" aria-hidden="true" />
      </Button>
    </div>
  );
}

export function ContentBuilderPage() {
  const user = useAuthStore((s) => s.user);
  const canPublish = isAdminPublisher(user);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');
  const [selectedLessonId, setSelectedLessonId] = useState<string>('');
  const [newSubjectTitle, setNewSubjectTitle] = useState('');
  const [newSubjectCode, setNewSubjectCode] = useState('');
  const [newCompCode, setNewCompCode] = useState('');
  const [newCompName, setNewCompName] = useState('');
  const [showActivityModal, setShowActivityModal] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Lesson draft fields
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonObjective, setLessonObjective] = useState('');
  const [lessonHtml, setLessonHtml] = useState('');
  const [lessonMinutes, setLessonMinutes] = useState(5);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const { data: subjectsData } = useQuery({
    queryKey: ['builder', 'subjects'],
    queryFn: () => api.builderListSubjects(),
  });
  const subjects = subjectsData?.items ?? [];
  const activeSubjectId = selectedSubjectId || subjects[0]?.id || '';

  const { data: tree } = useQuery({
    queryKey: ['builder', 'tree', activeSubjectId],
    queryFn: () => api.builderGetSubjectTree(activeSubjectId),
    enabled: Boolean(activeSubjectId),
  });

  const allLessons = useMemo(() => {
    const map = new Map<string, AuthorLesson>();
    for (const u of tree?.units ?? []) {
      for (const p of u.learning_paths) {
        for (const m of p.modules) {
          for (const ls of m.lessons) {
            map.set(ls.id, ls);
          }
        }
      }
    }
    return map;
  }, [tree]);

  const activeLesson = selectedLessonId ? allLessons.get(selectedLessonId) ?? null : null;

  const notify = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 3500);
  };

  const refreshAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ['builder'] });
    await queryClient.invalidateQueries({ queryKey: ['subjects'] });
  };

  const selectLesson = (ls: AuthorLesson) => {
    setSelectedLessonId(ls.id);
    setLessonTitle(ls.title);
    setLessonObjective(ls.objective);
    setLessonHtml(ls.content_html);
    setLessonMinutes(ls.estimated_minutes);
  };

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubjectTitle.trim()) return;
    const created = await api.builderCreateSubject({
      title: newSubjectTitle.trim(),
      code: newSubjectCode.trim(),
    });
    setNewSubjectTitle('');
    setNewSubjectCode('');
    setSelectedSubjectId(created.id);
    setSelectedLessonId('');
    await refreshAll();
    notify('Disciplina criada! Adicione unidades, trilhas, módulos e lições abaixo.');
  };

  const handleCreateCompetency = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSubjectId || !newCompCode.trim() || !newCompName.trim()) return;
    await api.builderCreateCompetency({
      subject_id: activeSubjectId,
      code: newCompCode.trim(),
      name: newCompName.trim(),
      bloom_level: 'apply',
    });
    setNewCompCode('');
    setNewCompName('');
    await refreshAll();
    notify('Competência cadastrada!');
  };

  const handleQuickAddUnit = async () => {
    if (!activeSubjectId) return;
    const title = window.prompt('Título da Unidade:', `Unidade ${(tree?.units.length ?? 0) + 1}`);
    if (!title?.trim()) return;
    await api.builderCreateUnit(activeSubjectId, { title: title.trim() });
    await refreshAll();
  };

  const handleQuickAddPath = async (unitId: string) => {
    const title = window.prompt('Título da Trilha:', 'Trilha Principal');
    if (!title?.trim()) return;
    await api.builderCreatePath(unitId, { title: title.trim() });
    await refreshAll();
  };

  const handleQuickAddModule = async (pathId: string) => {
    const title = window.prompt('Título do Módulo:', 'Módulo 1');
    if (!title?.trim()) return;
    await api.builderCreateModule(pathId, { title: title.trim() });
    await refreshAll();
  };

  const handleQuickAddLesson = async (moduleId: string) => {
    const title = window.prompt('Título da Lição:', 'Nova Lição');
    if (!title?.trim()) return;
    const created = await api.builderCreateLesson(moduleId, {
      title: title.trim(),
      objective: 'Compreender e aplicar o conceito central desta lição.',
      content_html: '<p>Escreva aqui o material conceitual da lição.</p>',
    });
    await refreshAll();
    selectLesson(created);
    notify('Lição criada em rascunho!');
  };

  const handleSaveLesson = async () => {
    if (!activeLesson) return;
    await api.builderUpdateLesson(activeLesson.id, {
      title: lessonTitle.trim(),
      objective: lessonObjective.trim(),
      content_html: lessonHtml,
      estimated_minutes: Number(lessonMinutes),
    });
    await refreshAll();
    notify('Rascunho da lição salvo!');
  };

  const handleEditorial = async (
    entityType: 'subject' | 'lesson',
    id: string,
    action: 'submit-review' | 'approve' | 'reject' | 'publish' | 'archive',
  ) => {
    try {
      await api.editorialAction(entityType, id, action);
      await refreshAll();
      notify(`Ação editorial '${action}' concluída!`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro na ação editorial.');
    }
  };

  const handleReorderActivities = async (event: DragEndEvent) => {
    if (!activeLesson) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const ids = activeLesson.activities.map((a) => a.id);
    const oldIdx = ids.indexOf(String(active.id));
    const newIdx = ids.indexOf(String(over.id));
    if (oldIdx === -1 || newIdx === -1) return;
    const nextIds = arrayMove(ids, oldIdx, newIdx);
    await api.builderReorder({
      entity_type: 'activity',
      parent_id: activeLesson.id,
      ordered_ids: nextIds,
    });
    await refreshAll();
    notify('Ordem das atividades salva!');
  };

  const handleAISuggest = async () => {
    if (!activeLesson) return;
    setAiLoading(true);
    try {
      await api.suggestActivitiesWithAI({
        lesson_id: activeLesson.id,
        topic: lessonTitle || activeLesson.title,
        activity_type: 'multiple_choice',
        count: 1,
        save_as_drafts: true,
      });
      await refreshAll();
      notify('Rascunho gerado por IA adicionado! Revise e aprove antes de publicar.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleExport = async () => {
    if (!activeSubjectId) return;
    const bundle = await api.builderExportSubject(activeSubjectId);
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `disciplina-${tree?.slug || 'export'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const imported = await api.builderImportSubject(parsed);
      setSelectedSubjectId(imported.id);
      await refreshAll();
      notify(`Disciplina '${imported.title}' importada como rascunho!`);
    } catch {
      notify('JSON inválido para importação.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-black text-slate-900">
            <Layers className="h-6 w-6 text-[#58CC02]" aria-hidden="true" /> Content Builder
          </h1>
          <p className="text-sm font-semibold text-slate-500">
            Cadastre cursos, disciplinas, trilhas, lições e atividades visualmente, com preview e
            fluxo editorial.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportFile}
            className="hidden"
          />
          <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
            <Upload className="h-4 w-4" aria-hidden="true" /> Importar JSON
          </Button>
          {activeSubjectId && (
            <>
              <Button variant="outline" size="sm" onClick={handleExport}>
                <Download className="h-4 w-4" aria-hidden="true" /> Exportar JSON
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  await api.builderDuplicate('subject', activeSubjectId);
                  await refreshAll();
                  notify('Disciplina duplicada como rascunho!');
                }}
              >
                <Copy className="h-4 w-4" aria-hidden="true" /> Duplicar
              </Button>
            </>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-2xl border-2 border-[#1CB0F6] bg-[#1CB0F6]/15 px-4 py-3 text-sm font-extrabold text-[#0C6E9E]"
        >
          {feedback}
        </div>
      )}

      {/* Create New Subject Bar */}
      <Card>
        <form
          onSubmit={handleCreateSubject}
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          <label className="flex-1 space-y-1">
            <span className="text-xs font-extrabold uppercase text-slate-600">
              Nova disciplina (plataforma 100% genérica)
            </span>
            <Input
              placeholder="Ex.: Cálculo I, Direito Constitucional, Anatomia..."
              value={newSubjectTitle}
              onChange={(e) => setNewSubjectTitle(e.target.value)}
            />
          </label>
          <label className="w-full space-y-1 sm:w-36">
            <span className="text-xs font-extrabold uppercase text-slate-600">Código</span>
            <Input
              placeholder="MAT101"
              value={newSubjectCode}
              onChange={(e) => setNewSubjectCode(e.target.value)}
            />
          </label>
          <Button type="submit" variant="brand">
            <Plus className="h-4 w-4" aria-hidden="true" /> Criar disciplina
          </Button>
        </form>
      </Card>

      {subjects.length > 0 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Hierarchy Navigator */}
          <div className="space-y-4 lg:col-span-5">
            <Card className="space-y-4">
              <div className="space-y-2">
                <label className="block space-y-1">
                  <span className="text-xs font-extrabold uppercase text-slate-600">
                    Disciplina selecionada
                  </span>
                  <select
                    value={activeSubjectId}
                    onChange={(e) => {
                      setSelectedSubjectId(e.target.value);
                      setSelectedLessonId('');
                    }}
                    className="min-h-11 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-sm font-extrabold"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title} [{s.status}]
                      </option>
                    ))}
                  </select>
                </label>

                {tree && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Badge tone={STATUS_BADGE[tree.status].tone}>
                      {STATUS_BADGE[tree.status].label}
                    </Badge>
                    <div className="flex gap-1.5">
                      {canPublish && tree.status !== 'published' && (
                        <Button
                          variant="brand"
                          size="sm"
                          onClick={() => handleEditorial('subject', tree.id, 'publish')}
                        >
                          Publicar disciplina
                        </Button>
                      )}
                      <Button variant="sky" size="sm" onClick={handleQuickAddUnit}>
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Unidade
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* Tree */}
              {tree && (
                <div className="space-y-3 border-t border-slate-100 pt-3">
                  {tree.units.length === 0 && (
                    <p className="text-xs font-semibold text-slate-500">
                      Clique em "+ Unidade" para estruturar trilhas, módulos e lições.
                    </p>
                  )}
                  {tree.units.map((unit) => (
                    <div key={unit.id} className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-black text-slate-900">{unit.title}</p>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleQuickAddPath(unit.id)}
                        >
                          + Trilha
                        </Button>
                      </div>

                      {unit.learning_paths.map((lp) => (
                        <div key={lp.id} className="ml-2 space-y-2 border-l-2 border-slate-300 pl-3">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-extrabold text-slate-700">{lp.title}</p>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleQuickAddModule(lp.id)}
                            >
                              + Módulo
                            </Button>
                          </div>

                          {lp.modules.map((mod) => (
                            <div key={mod.id} className="ml-2 space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-[11px] font-bold uppercase text-slate-500">
                                  {mod.title}
                                </p>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleQuickAddLesson(mod.id)}
                                >
                                  + Lição
                                </Button>
                              </div>

                              {mod.lessons.map((ls) => {
                                const isSelected = ls.id === selectedLessonId;
                                const sb = STATUS_BADGE[ls.status];
                                return (
                                  <button
                                    key={ls.id}
                                    type="button"
                                    onClick={() => selectLesson(ls)}
                                    className={`flex w-full items-center justify-between gap-2 rounded-xl border-2 px-3 py-2 text-left text-xs font-bold transition cursor-pointer ${
                                      isSelected
                                        ? 'border-[#1CB0F6] bg-[#1CB0F6]/12 text-[#0C6E9E]'
                                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                                    }`}
                                  >
                                    <span className="truncate">{ls.title}</span>
                                    <Badge tone={sb.tone}>{sb.label}</Badge>
                                  </button>
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </Card>

            {/* Competencies Mini Manager */}
            {tree && (
              <Card className="space-y-3">
                <h2 className="text-sm font-black text-slate-900">Competências da disciplina</h2>
                <div className="flex flex-wrap gap-1.5">
                  {tree.competencies.map((c) => (
                    <Badge key={c.id} tone="purple">
                      {c.code}: {c.name}
                    </Badge>
                  ))}
                </div>
                <form onSubmit={handleCreateCompetency} className="flex gap-2">
                  <Input
                    placeholder="Código"
                    className="w-28"
                    value={newCompCode}
                    onChange={(e) => setNewCompCode(e.target.value)}
                  />
                  <Input
                    placeholder="Nome da competência"
                    value={newCompName}
                    onChange={(e) => setNewCompName(e.target.value)}
                  />
                  <Button type="submit" variant="outline" size="sm">
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </form>
              </Card>
            )}
          </div>

          {/* Right Lesson & Activity Editor */}
          <div className="lg:col-span-7">
            {!activeLesson ? (
              <Card className="py-16 text-center">
                <p className="text-base font-black text-slate-800">
                  Selecione ou crie uma lição na árvore ao lado
                </p>
                <p className="mt-1 text-xs font-semibold text-slate-500">
                  Você poderá editar o texto rico, arrastar atividades, pré-visualizar como aluno e
                  publicar versões imutáveis.
                </p>
              </Card>
            ) : (
              <Card className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={STATUS_BADGE[activeLesson.status].tone}>
                      {STATUS_BADGE[activeLesson.status].label}
                    </Badge>
                    <Badge tone="neutral">v{activeLesson.version_number}</Badge>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => navigate(`/lesson/${activeLesson.id}?preview=true`)}
                    >
                      <Eye className="h-4 w-4" aria-hidden="true" /> Preview Aluno
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={async () => {
                        await api.builderDuplicate('lesson', activeLesson.id);
                        await refreshAll();
                        notify('Lição duplicada como rascunho!');
                      }}
                    >
                      <Copy className="h-4 w-4" aria-hidden="true" /> Duplicar
                    </Button>
                    <Button
                      variant="sky"
                      size="sm"
                      onClick={() => handleEditorial('lesson', activeLesson.id, 'submit-review')}
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" /> Enviar revisão
                    </Button>
                    {canPublish && (
                      <>
                        {activeLesson.status === 'in_review' && (
                          <Button
                            variant="gold"
                            size="sm"
                            onClick={() => handleEditorial('lesson', activeLesson.id, 'approve')}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Aprovar
                          </Button>
                        )}
                        <Button
                          variant="brand"
                          size="sm"
                          onClick={() => handleEditorial('lesson', activeLesson.id, 'publish')}
                        >
                          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> Publicar
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <label className="space-y-1 sm:col-span-3">
                    <span className="text-xs font-extrabold uppercase text-slate-600">
                      Título da lição
                    </span>
                    <Input value={lessonTitle} onChange={(e) => setLessonTitle(e.target.value)} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-extrabold uppercase text-slate-600">Minutos</span>
                    <Input
                      type="number"
                      min={1}
                      max={180}
                      value={lessonMinutes}
                      onChange={(e) => setLessonMinutes(Number(e.target.value))}
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-extrabold uppercase text-slate-600">
                    Objetivo pedagógico
                  </span>
                  <Input
                    value={lessonObjective}
                    onChange={(e) => setLessonObjective(e.target.value)}
                  />
                </label>

                <div className="space-y-1.5">
                  <span className="text-xs font-extrabold uppercase text-slate-600">
                    Material conceitual (Editor Rico TipTap + KaTeX)
                  </span>
                  <RichTextEditor value={lessonHtml} onChange={setLessonHtml} />
                </div>

                <div className="flex justify-end">
                  <Button variant="brand" size="sm" onClick={handleSaveLesson}>
                    Salvar rascunho da lição
                  </Button>
                </div>

                {/* Activities Drag-and-Drop List */}
                <div className="space-y-3 border-t border-slate-100 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-slate-900">
                      Atividades ({activeLesson.activities.length}) — arraste para reordenar
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={aiLoading}
                        onClick={handleAISuggest}
                      >
                        <Bot className="h-4 w-4 text-[#1CB0F6]" aria-hidden="true" />
                        {aiLoading ? 'Gerando...' : 'Sugerir rascunho IA'}
                      </Button>
                      <Button variant="brand" size="sm" onClick={() => setShowActivityModal(true)}>
                        <Plus className="h-4 w-4" aria-hidden="true" /> Nova atividade
                      </Button>
                    </div>
                  </div>

                  {activeLesson.activities.length === 0 ? (
                    <p className="rounded-2xl border-2 border-dashed border-slate-200 p-6 text-center text-xs font-bold text-slate-500">
                      Adicione atividades (Múltipla Escolha, V/F, Associação, Ordenação, Flashcard
                      ou Lacunas).
                    </p>
                  ) : (
                    <DndContext
                      sensors={sensors}
                      collisionDetection={closestCenter}
                      onDragEnd={handleReorderActivities}
                    >
                      <SortableContext
                        items={activeLesson.activities.map((a) => a.id)}
                        strategy={verticalListSortingStrategy}
                      >
                        <div className="space-y-2">
                          {activeLesson.activities.map((act) => (
                            <SortableActivityRow
                              key={act.id}
                              activity={act}
                              onDelete={async (id) => {
                                await api.builderDeleteActivity(id);
                                await refreshAll();
                                notify('Atividade removida.');
                              }}
                            />
                          ))}
                        </div>
                      </SortableContext>
                    </DndContext>
                  )}
                </div>
              </Card>
            )}
          </div>
        </div>
      )}

      {showActivityModal && activeLesson && tree && (
        <ActivityFormModal
          competencies={tree.competencies}
          onClose={() => setShowActivityModal(false)}
          onSave={async (payload) => {
            await api.builderCreateActivity(activeLesson.id, payload);
            await refreshAll();
            notify('Atividade adicionada à lição!');
          }}
        />
      )}
    </div>
  );
}
