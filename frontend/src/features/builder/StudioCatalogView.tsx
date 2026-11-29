import { useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  Archive,
  BookOpen,
  Calendar,
  Copy,
  Download,
  FolderKanban,
  GraduationCap,
  Layers,
  MoreVertical,
  Pencil,
  Plus,
  RotateCcw,
  Route,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { api } from '@/api/endpoints';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';
import type {
  CatalogSubject,
  DegreeProgram,
  StudioCatalog,
  TeacherCandidate,
} from './studioTypes';

type StatusFilter = 'all' | 'published' | 'draft' | 'archived';

interface StudioCatalogViewProps {
  catalog: StudioCatalog;
  canPublish: boolean;
  onOpenSubject: (subjectId: string, view?: 'manager' | 'trails') => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

const STATUS_META: Record<string, { label: string; tone: 'brand' | 'neutral' | 'gold' | 'coral' }> = {
  published: { label: 'Publicado', tone: 'brand' },
  in_review: { label: 'Em revisão', tone: 'gold' },
  approved: { label: 'Aprovado', tone: 'brand' },
  draft: { label: 'Rascunho', tone: 'neutral' },
  archived: { label: 'Arquivado', tone: 'coral' },
};

const COLOR_PRESETS = ['#58CC02', '#1CB0F6', '#7C3AED', '#F59E0B', '#EC4899', '#0D9488'];

function formatDate(iso?: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function StudioCatalogView({
  catalog,
  canPublish,
  onOpenSubject,
  onRefresh,
  onNotify,
}: StudioCatalogViewProps) {
  const [section, setSection] = useState<'subjects' | 'courses'>('subjects');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [courseFilter, setCourseFilter] = useState<string>('');
  const [query, setQuery] = useState('');

  // Modals
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<CatalogSubject | null>(null);
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<DegreeProgram | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'subject' | 'course';
    id: string;
    title: string;
  } | null>(null);

  // Subject form state
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [degreeId, setDegreeId] = useState('');
  const [accentColor, setAccentColor] = useState('#58CC02');
  const [imageUrl, setImageUrl] = useState('');
  const [teachers, setTeachers] = useState<TeacherCandidate[]>([]);
  const [assignedTeacherIds, setAssignedTeacherIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // Course form state
  const [courseTitle, setCourseTitle] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [courseDesc, setCourseDesc] = useState('');

  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void api
      .builderListTeachers()
      .then((res) => setTeachers(res.items))
      .catch(() => setTeachers([]));
  }, []);

  const degreeMap = useMemo(() => {
    const map = new Map<string, DegreeProgram>();
    for (const d of catalog.degree_programs) map.set(d.id, d);
    return map;
  }, [catalog.degree_programs]);

  const filteredSubjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.subjects.filter((s) => {
      if (statusFilter === 'published' && s.status !== 'published') return false;
      if (statusFilter === 'draft' && !['draft', 'in_review', 'approved'].includes(s.status))
        return false;
      if (statusFilter === 'archived' && s.status !== 'archived') return false;
      if (statusFilter === 'all' && s.status === 'archived') return false;
      if (courseFilter && s.degree_program_id !== courseFilter) return false;
      if (q && !`${s.title} ${s.code} ${s.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [catalog.subjects, statusFilter, courseFilter, query]);

  const filteredCourses = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.degree_programs.filter((c) => {
      if (statusFilter === 'published' && c.status !== 'published') return false;
      if (statusFilter === 'draft' && c.status !== 'draft') return false;
      if (statusFilter === 'archived' && c.status !== 'archived') return false;
      if (q && !`${c.title} ${c.code} ${c.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [catalog.degree_programs, statusFilter, query]);

  const openCreateSubject = () => {
    setEditingSubject(null);
    setTitle('');
    setCode('');
    setDescription('');
    setDegreeId(courseFilter || catalog.degree_programs[0]?.id || '');
    setAccentColor('#58CC02');
    setImageUrl('');
    setAssignedTeacherIds([]);
    setSubjectModalOpen(true);
  };

  const openEditSubject = (subj: CatalogSubject) => {
    setEditingSubject(subj);
    setTitle(subj.title);
    setCode(subj.code);
    setDescription(subj.description);
    setDegreeId(subj.degree_program_id ?? '');
    setAccentColor(subj.accent_color || '#58CC02');
    setImageUrl(subj.image_url ?? '');
    setAssignedTeacherIds([]);
    void api
      .builderGetSubjectTeachers(subj.id)
      .then((res) => setAssignedTeacherIds(res.items.map((u) => u.id)))
      .catch(() => setAssignedTeacherIds([]));
    setSubjectModalOpen(true);
  };

  const openCreateCourse = () => {
    setEditingCourse(null);
    setCourseTitle('');
    setCourseCode('');
    setCourseDesc('');
    setCourseModalOpen(true);
  };

  const openEditCourse = (dp: DegreeProgram) => {
    setEditingCourse(dp);
    setCourseTitle(dp.title);
    setCourseCode(dp.code);
    setCourseDesc(dp.description);
    setCourseModalOpen(true);
  };

  const handleSaveSubject = async (openAfter: boolean) => {
    if (!title.trim()) return;
    setBusy(true);
    try {
      let subjectId = editingSubject?.id;
      if (editingSubject) {
        await api.builderUpdateSubject(editingSubject.id, {
          title: title.trim(),
          code: code.trim(),
          description: description.trim(),
          degree_program_id: degreeId || null,
          accent_color: accentColor,
          image_url: imageUrl.trim(),
        });
        if (canPublish) {
          await api.builderSetSubjectTeachers(editingSubject.id, assignedTeacherIds);
        }
        onNotify('Disciplina atualizada.');
      } else {
        const created = await api.builderCreateSubject({
          title: title.trim(),
          code: code.trim(),
          description: description.trim(),
          degree_program_id: degreeId || undefined,
          accent_color: accentColor,
          image_url: imageUrl.trim(),
        });
        subjectId = created.id;
        if (canPublish && assignedTeacherIds.length > 0) {
          await api.builderSetSubjectTeachers(created.id, assignedTeacherIds);
        }
        onNotify('Disciplina criada!');
      }
      await onRefresh();
      setSubjectModalOpen(false);
      if (openAfter && subjectId) {
        onOpenSubject(subjectId, 'manager');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar disciplina.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseTitle.trim()) return;
    setBusy(true);
    try {
      if (editingCourse) {
        await api.builderUpdateDegreeProgram(editingCourse.id, {
          title: courseTitle.trim(),
          code: courseCode.trim(),
          description: courseDesc.trim(),
        });
        onNotify('Curso atualizado.');
      } else {
        await api.builderCreateDegreeProgram({
          title: courseTitle.trim(),
          code: courseCode.trim(),
          description: courseDesc.trim(),
        });
        onNotify('Curso criado!');
      }
      await onRefresh();
      setCourseModalOpen(false);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar curso.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicateSubject = async (subj: CatalogSubject) => {
    try {
      await api.builderDuplicate('subject', subj.id);
      await onRefresh();
      onNotify(`Disciplina "${subj.title}" duplicada.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao duplicar.', 'error');
    }
  };

  const handleArchiveToggle = async (subj: CatalogSubject) => {
    try {
      if (subj.status === 'archived') {
        await api.builderRestoreSubject(subj.id);
        onNotify('Disciplina restaurada para rascunho.');
      } else {
        await api.editorialAction('subject', subj.id, 'archive');
        onNotify('Disciplina arquivada.');
      }
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao alterar status.', 'error');
    }
  };

  const handleExportSubject = async (subj: CatalogSubject) => {
    try {
      const data = await api.builderExportSubject(subj.id);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(subj.code || subj.slug).toLowerCase()}-studio.json`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('Disciplina exportada em JSON.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao exportar.', 'error');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text) as Record<string, unknown>;
      const res = await api.builderImportSubject(json);
      await onRefresh();
      onNotify('Disciplina importada com sucesso!');
      onOpenSubject(res.id, 'manager');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Arquivo JSON inválido.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      if (deleteTarget.kind === 'subject') {
        await api.builderDeleteSubject(deleteTarget.id);
        onNotify('Disciplina excluída.');
      } else {
        await api.builderDeleteDegreeProgram(deleteTarget.id);
        onNotify('Curso removido (disciplinas preservadas).');
      }
      await onRefresh();
      setDeleteTarget(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao excluir.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const counts = useMemo(() => {
    const subs = catalog.subjects;
    return {
      all: subs.filter((s) => s.status !== 'archived').length,
      published: subs.filter((s) => s.status === 'published').length,
      draft: subs.filter((s) => ['draft', 'in_review', 'approved'].includes(s.status)).length,
      archived: subs.filter((s) => s.status === 'archived').length,
    };
  }, [catalog.subjects]);

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto bg-[#F7F8F5]">
      <div className="w-full space-y-6 px-4 py-6 sm:px-8 lg:px-10">
        {/* Header */}
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#58CC02] text-white shadow-xs">
                <Layers className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-2xl font-black tracking-tight text-slate-900">Meu Studio</h1>
                <p className="text-sm font-medium text-slate-500">
                  Gerencie seus cursos, disciplinas e trilhas de aprendizagem.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Upload className="h-4 w-4 text-slate-500" />
              Importar JSON
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json"
              onChange={(e) => void handleImportFile(e)}
              className="hidden"
            />

            <button
              type="button"
              onClick={openCreateCourse}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <GraduationCap className="h-4 w-4 text-slate-500" />
              Criar curso
            </button>

            <button
              type="button"
              onClick={openCreateSubject}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#58CC02] px-4 text-xs font-extrabold text-white shadow-xs hover:bg-[#4cb402] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Criar disciplina
            </button>
          </div>
        </header>

        {/* Section switcher + Filters + Search */}
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setSection('subjects')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  section === 'subjects'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                Disciplinas ({catalog.subjects.length})
              </button>
              <button
                type="button"
                onClick={() => setSection('courses')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  section === 'courses'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <GraduationCap className="h-3.5 w-3.5" />
                Cursos ({catalog.degree_programs.length})
              </button>
            </div>

            <div className="h-5 w-px bg-slate-200 hidden sm:block" />

            {(
              [
                { id: 'all', label: `Todos (${counts.all})` },
                { id: 'published', label: `Publicados (${counts.published})` },
                { id: 'draft', label: `Rascunhos (${counts.draft})` },
                { id: 'archived', label: `Arquivados (${counts.archived})` },
              ] as Array<{ id: StatusFilter; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  statusFilter === f.id
                    ? 'bg-[#58CC02]/15 text-[#2E7200]'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {section === 'subjects' && catalog.degree_programs.length > 0 && (
              <select
                value={courseFilter}
                onChange={(e) => setCourseFilter(e.target.value)}
                aria-label="Filtrar por curso"
                className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 focus:border-[#58CC02] focus:outline-none"
              >
                <option value="">Todos os cursos</option>
                {catalog.degree_programs.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            )}

            <div className="relative min-w-[220px] flex-1 sm:flex-initial">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Pesquisar por nome ou código..."
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:border-[#58CC02] focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* SUBJECTS GRID */}
        {section === 'subjects' ? (
          filteredSubjects.length === 0 ? (
            <Card className="flex flex-col items-center justify-center py-16 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <FolderKanban className="h-7 w-7" />
              </div>
              <h2 className="mt-4 text-lg font-extrabold text-slate-900">
                {query || statusFilter !== 'all'
                  ? 'Nenhuma disciplina encontrada com este filtro'
                  : 'Comece criando sua primeira disciplina'}
              </h2>
              <p className="mt-1 max-w-md text-sm text-slate-500">
                Crie uma disciplina em segundos e comece a adicionar módulos e lições diretamente,
                sem hierarquia obrigatória.
              </p>
              <button
                type="button"
                onClick={openCreateSubject}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#58CC02] px-5 py-2.5 text-sm font-extrabold text-white shadow-xs hover:bg-[#4cb402] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Criar disciplina
              </button>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {filteredSubjects.map((subj) => {
                const st = STATUS_META[subj.status] ?? STATUS_META.draft;
                const course = subj.degree_program_id
                  ? degreeMap.get(subj.degree_program_id)
                  : null;
                return (
                  <article
                    key={subj.id}
                    className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition hover:border-slate-300 hover:shadow-md"
                  >
                    {/* Cover strip or image */}
                    {subj.image_url ? (
                      <div className="relative h-28 w-full overflow-hidden bg-slate-100">
                        <img
                          src={subj.image_url}
                          alt={subj.title}
                          className="h-full w-full object-cover"
                        />
                        <div className="absolute right-2.5 top-2.5">
                          <Badge tone={st.tone}>{st.label}</Badge>
                        </div>
                      </div>
                    ) : (
                      <div
                        className="h-2.5 w-full"
                        style={{ backgroundColor: subj.accent_color || '#58CC02' }}
                      />
                    )}

                    <div className="flex flex-1 flex-col p-5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {subj.code && (
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                                {subj.code}
                              </span>
                            )}
                            {!subj.image_url && <Badge tone={st.tone}>{st.label}</Badge>}
                          </div>
                          <h2 className="mt-2 truncate text-base font-extrabold text-slate-900">
                            {subj.title}
                          </h2>
                          {course && (
                            <p className="mt-0.5 truncate text-xs font-semibold text-slate-400">
                              {course.title}
                            </p>
                          )}
                        </div>

                        <DropdownMenu.Root>
                          <DropdownMenu.Trigger asChild>
                            <button
                              type="button"
                              aria-label={`Ações de ${subj.title}`}
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                            >
                              <MoreVertical className="h-4 w-4" />
                            </button>
                          </DropdownMenu.Trigger>
                          <DropdownMenu.Portal>
                            <DropdownMenu.Content
                              align="end"
                              sideOffset={4}
                              className="z-50 min-w-[170px] rounded-2xl border border-slate-200 bg-white p-1.5 text-xs font-bold text-slate-700 shadow-lg"
                            >
                              <DropdownMenu.Item
                                onSelect={() => openEditSubject(subj)}
                                className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none hover:bg-slate-100 cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" /> Editar detalhes
                              </DropdownMenu.Item>
                              <DropdownMenu.Item
                                onSelect={() => void handleDuplicateSubject(subj)}
                                className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none hover:bg-slate-100 cursor-pointer"
                              >
                                <Copy className="h-3.5 w-3.5" /> Duplicar
                              </DropdownMenu.Item>
                              <DropdownMenu.Item
                                onSelect={() => void handleExportSubject(subj)}
                                className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none hover:bg-slate-100 cursor-pointer"
                              >
                                <Download className="h-3.5 w-3.5" /> Exportar JSON
                              </DropdownMenu.Item>
                              {canPublish && (
                                <DropdownMenu.Item
                                  onSelect={() => void handleArchiveToggle(subj)}
                                  className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none hover:bg-slate-100 cursor-pointer"
                                >
                                  {subj.status === 'archived' ? (
                                    <>
                                      <RotateCcw className="h-3.5 w-3.5" /> Restaurar
                                    </>
                                  ) : (
                                    <>
                                      <Archive className="h-3.5 w-3.5" /> Arquivar
                                    </>
                                  )}
                                </DropdownMenu.Item>
                              )}
                              {canPublish && (
                                <>
                                  <DropdownMenu.Separator className="my-1 h-px bg-slate-100" />
                                  <DropdownMenu.Item
                                    onSelect={() =>
                                      setDeleteTarget({
                                        kind: 'subject',
                                        id: subj.id,
                                        title: subj.title,
                                      })
                                    }
                                    className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-rose-600 outline-none hover:bg-rose-50 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" /> Excluir
                                  </DropdownMenu.Item>
                                </>
                              )}
                            </DropdownMenu.Content>
                          </DropdownMenu.Portal>
                        </DropdownMenu.Root>
                      </div>

                      <p className="mt-2 line-clamp-2 min-h-[36px] text-xs leading-relaxed text-slate-500">
                        {subj.description || 'Sem descrição resumida.'}
                      </p>

                      {/* Counters */}
                      <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center">
                        <div>
                          <p className="text-sm font-black text-slate-900">
                            {subj.module_count ?? 0}
                          </p>
                          <p className="text-[11px] font-semibold text-slate-500">Módulos</p>
                        </div>
                        <div>
                          <p className="text-sm font-black text-slate-900">{subj.lesson_count}</p>
                          <p className="text-[11px] font-semibold text-slate-500">Lições</p>
                        </div>
                        <div>
                          <p className="text-sm font-black text-slate-900">
                            {subj.student_count ?? 0}
                          </p>
                          <p className="text-[11px] font-semibold text-slate-500">Alunos</p>
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between text-[11px] font-semibold text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          Atualizado {formatDate(subj.updated_at)}
                        </span>
                        {(subj.trail_count ?? 0) > 0 && (
                          <span className="inline-flex items-center gap-1 text-slate-500">
                            <Route className="h-3 w-3" /> {subj.trail_count} trilha
                            {(subj.trail_count ?? 0) > 1 ? 's' : ''}
                          </span>
                        )}
                      </div>

                      {/* Card footer actions */}
                      <div className="mt-4 flex items-center gap-2 pt-3 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => onOpenSubject(subj.id, 'manager')}
                          className="flex-1 rounded-xl bg-[#58CC02] px-3 py-2 text-xs font-extrabold text-white transition hover:bg-[#4cb402] cursor-pointer"
                        >
                          Abrir Studio
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenSubject(subj.id, 'trails')}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          title="Gerenciar trilhas de aprendizagem"
                        >
                          <Route className="h-3.5 w-3.5" />
                          Trilhas
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )
        ) : /* COURSES GRID */ filteredCourses.length === 0 ? (
          <Card className="flex flex-col items-center justify-center py-16 text-center">
            <GraduationCap className="h-10 w-10 text-slate-300" />
            <h2 className="mt-3 text-lg font-extrabold text-slate-900">
              Nenhum curso cadastrado
            </h2>
            <p className="mt-1 max-w-md text-sm text-slate-500">
              Agrupe suas disciplinas em cursos de graduação ou programas de formação.
            </p>
            <button
              type="button"
              onClick={openCreateCourse}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#58CC02] px-5 py-2.5 text-sm font-extrabold text-white hover:bg-[#4cb402] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Criar curso
            </button>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredCourses.map((dp) => {
              const st = STATUS_META[dp.status] ?? STATUS_META.draft;
              return (
                <article
                  key={dp.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          {dp.code && (
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase text-slate-600">
                              {dp.code}
                            </span>
                          )}
                          <Badge tone={st.tone}>{st.label}</Badge>
                        </div>
                        <h2 className="mt-2 text-base font-extrabold text-slate-900">{dp.title}</h2>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditCourse(dp)}
                          aria-label={`Editar curso ${dp.title}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        {canPublish && (
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({ kind: 'course', id: dp.id, title: dp.title })
                            }
                            aria-label={`Excluir curso ${dp.title}`}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">
                      {dp.description || 'Sem descrição cadastrada.'}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                    <span className="text-xs font-bold text-slate-600">
                      {dp.subject_count ?? 0} disciplina{(dp.subject_count ?? 0) === 1 ? '' : 's'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setCourseFilter(dp.id);
                        setSection('subjects');
                      }}
                      className="text-xs font-extrabold text-[#3B8B00] hover:underline cursor-pointer"
                    >
                      Ver disciplinas →
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* CREATE / EDIT SUBJECT MODAL */}
      <Dialog.Root open={subjectModalOpen} onOpenChange={setSubjectModalOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[94vw] max-w-xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <Dialog.Title className="text-lg font-black text-slate-900">
                {editingSubject ? 'Editar disciplina' : 'Nova disciplina'}
              </Dialog.Title>
              <Dialog.Close className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </Dialog.Close>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Preencha o essencial. Você poderá organizar módulos, lições e trilhas logo em seguida.
            </p>

            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <Input
                    label="Nome da disciplina *"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ex.: Metodologia Científica"
                    required
                  />
                </div>
                <Input
                  label="Código"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Ex.: MET101"
                />
              </div>

              <Textarea
                label="Descrição resumida"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="O que o aluno vai aprender nesta disciplina?"
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs font-extrabold uppercase tracking-wide text-slate-600">
                    Curso associado
                  </span>
                  <select
                    value={degreeId}
                    onChange={(e) => setDegreeId(e.target.value)}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 focus:border-[#58CC02] focus:outline-none"
                  >
                    <option value="">Sem curso vinculado</option>
                    {catalog.degree_programs.map((dp) => (
                      <option key={dp.id} value={dp.id}>
                        {dp.title}
                      </option>
                    ))}
                  </select>
                </label>

                <Input
                  label="Imagem de capa (URL opcional)"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://..."
                />
              </div>

              <div>
                <span className="text-xs font-extrabold uppercase tracking-wide text-slate-600">
                  Cor de identificação
                </span>
                <div className="mt-1.5 flex items-center gap-2">
                  {COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAccentColor(c)}
                      aria-label={`Cor ${c}`}
                      className={`h-7 w-7 rounded-full border-2 transition cursor-pointer ${
                        accentColor === c ? 'scale-110 border-slate-900' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              {canPublish && teachers.length > 0 && (
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-600">
                    <Users className="h-3.5 w-3.5" /> Professores responsáveis
                  </span>
                  <div className="mt-1.5 grid max-h-32 grid-cols-1 gap-1.5 overflow-y-auto rounded-xl border border-slate-200 p-2 sm:grid-cols-2">
                    {teachers.map((t) => {
                      const checked = assignedTeacherIds.includes(t.id);
                      return (
                        <label
                          key={t.id}
                          className="flex items-center gap-2 rounded-lg px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setAssignedTeacherIds((prev) =>
                                checked ? prev.filter((id) => id !== t.id) : [...prev, t.id],
                              )
                            }
                            className="accent-[#58CC02]"
                          />
                          <span className="truncate">{t.full_name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
                <Button variant="ghost" size="sm" onClick={() => setSubjectModalOpen(false)}>
                  Cancelar
                </Button>
                {!editingSubject && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy || !title.trim()}
                    onClick={() => void handleSaveSubject(false)}
                  >
                    Criar e ficar no catálogo
                  </Button>
                )}
                <Button
                  variant="brand"
                  size="sm"
                  disabled={busy || !title.trim()}
                  onClick={() => void handleSaveSubject(!editingSubject)}
                >
                  {editingSubject ? 'Salvar alterações' : 'Criar e abrir Studio'}
                </Button>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* CREATE / EDIT COURSE MODAL */}
      <Dialog.Root open={courseModalOpen} onOpenChange={setCourseModalOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <Dialog.Title className="text-lg font-black text-slate-900">
                {editingCourse ? 'Editar curso' : 'Novo curso'}
              </Dialog.Title>
              <Dialog.Close className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </Dialog.Close>
            </div>
            <form onSubmit={(e) => void handleSaveCourse(e)} className="mt-4 space-y-3.5">
              <Input
                label="Nome do curso *"
                value={courseTitle}
                onChange={(e) => setCourseTitle(e.target.value)}
                placeholder="Ex.: Engenharia de Software"
                required
              />
              <Input
                label="Código"
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                placeholder="Ex.: ENG-SW"
              />
              <Textarea
                label="Descrição"
                rows={3}
                value={courseDesc}
                onChange={(e) => setCourseDesc(e.target.value)}
                placeholder="Resumo do curso ou matriz curricular..."
              />
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="ghost" size="sm" type="button" onClick={() => setCourseModalOpen(false)}>
                  Cancelar
                </Button>
                <Button variant="brand" size="sm" type="submit" disabled={busy || !courseTitle.trim()}>
                  {editingCourse ? 'Salvar' : 'Criar curso'}
                </Button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* DELETE CONFIRMATION */}
      <Dialog.Root open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <Dialog.Title className="text-base font-black text-slate-900">
              Excluir {deleteTarget?.kind === 'course' ? 'curso' : 'disciplina'}?
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-sm text-slate-600">
              {deleteTarget?.kind === 'course'
                ? `O curso "${deleteTarget.title}" será removido, mas todas as disciplinas associadas serão preservadas.`
                : `Tem certeza que deseja excluir "${deleteTarget?.title}" e todo o seu conteúdo? Esta ação não pode ser desfeita.`}
            </Dialog.Description>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(null)}>
                Cancelar
              </Button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmDelete()}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                Confirmar exclusão
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
