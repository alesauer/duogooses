import { useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  Archive,
  ArrowLeft,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Copy,
  Download,
  FileEdit,
  FileText,
  GraduationCap,
  LayoutGrid,
  Layers,
  List as ListIcon,
  MoreVertical,
  Pencil,
  Plus,
  RotateCcw,
  Route,
  Save,
  Search,
  Settings,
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
  TeacherCandidate,
} from './studioTypes';
import { TrailsManagerView } from './TrailsManagerView';

export type CourseTab = 'overview' | 'disciplines' | 'trails' | 'professors' | 'settings';
type SubjectStatusFilter = 'all' | 'published' | 'draft' | 'archived';

interface CourseDetailViewProps {
  course: DegreeProgram;
  subjects: CatalogSubject[];
  activeTab: CourseTab;
  canPublish: boolean;
  onTabChange: (tab: CourseTab) => void;
  onBackToStudio: () => void;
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

export function CourseDetailView({
  course,
  subjects,
  activeTab,
  canPublish,
  onTabChange,
  onBackToStudio,
  onOpenSubject,
  onRefresh,
  onNotify,
}: CourseDetailViewProps) {
  // Disciplines tab state
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [statusFilter, setStatusFilter] = useState<SubjectStatusFilter>('all');
  const [search, setSearch] = useState('');

  // Create/Edit Discipline Modal
  const [subjModalOpen, setSubjModalOpen] = useState(false);
  const [editingSubj, setEditingSubj] = useState<CatalogSubject | null>(null);
  const [subjTitle, setSubjTitle] = useState('');
  const [subjCode, setSubjCode] = useState('');
  const [subjDesc, setSubjDesc] = useState('');
  const [subjColor, setSubjColor] = useState('#58CC02');
  const [subjImage, setSubjImage] = useState('');
  const [subjTeacherIds, setSubjTeacherIds] = useState<string[]>([]);
  const [deleteSubjTarget, setDeleteSubjTarget] = useState<CatalogSubject | null>(null);

  // Course settings form state
  const [courseTitle, setCourseTitle] = useState(course.title);
  const [courseCode, setCourseCode] = useState(course.code);
  const [courseDesc, setCourseDesc] = useState(course.description);
  const [courseImage, setCourseImage] = useState(course.image_url ?? '');
  const [courseOrgId, setCourseOrgId] = useState(course.organization_id ?? '');
  const [courseStatus, setCourseStatus] = useState<'draft' | 'published' | 'archived'>(
    (course.status as 'draft' | 'published' | 'archived') || 'draft',
  );
  const [deleteCourseOpen, setDeleteCourseOpen] = useState(false);
  const [confirmCascadeCourseDelete, setConfirmCascadeCourseDelete] = useState(false);

  // Teachers & Organizations
  const [orgs, setOrgs] = useState<Array<{ id: string; name: string }>>([]);
  const [teachers, setTeachers] = useState<TeacherCandidate[]>([]);
  const [courseTeacherIds, setCourseTeacherIds] = useState<string[]>(
    (course.teachers ?? []).map((t) => t.id),
  );
  const [busy, setBusy] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setCourseTitle(course.title);
    setCourseCode(course.code);
    setCourseDesc(course.description);
    setCourseImage(course.image_url ?? '');
    setCourseOrgId(course.organization_id ?? '');
    setCourseStatus((course.status as 'draft' | 'published' | 'archived') || 'draft');
    setCourseTeacherIds((course.teachers ?? []).map((t) => t.id));
  }, [course]);

  useEffect(() => {
    void api
      .builderListTeachers()
      .then((res) => setTeachers(res.items))
      .catch(() => setTeachers([]));
    void api
      .listOrganizations()
      .then((res) => setOrgs(res.items))
      .catch(() => setOrgs([]));
  }, []);

  const subjectCounts = useMemo(() => {
    let published = 0;
    let draft = 0;
    let archived = 0;
    for (const s of subjects) {
      if (s.status === 'published') published += 1;
      else if (s.status === 'archived') archived += 1;
      else draft += 1;
    }
    return { all: subjects.length, published, draft, archived };
  }, [subjects]);

  const filteredSubjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subjects.filter((s) => {
      if (statusFilter === 'published' && s.status !== 'published') return false;
      if (statusFilter === 'draft' && (s.status === 'published' || s.status === 'archived'))
        return false;
      if (statusFilter === 'archived' && s.status !== 'archived') return false;
      if (q && !`${s.title} ${s.code} ${s.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [subjects, statusFilter, search]);

  const metrics = useMemo(() => {
    const nonArchived = subjects.filter((s) => s.status !== 'archived');
    return {
      totalSubjects: nonArchived.length,
      totalModules: nonArchived.reduce((acc, s) => acc + (s.module_count ?? 0), 0),
      totalLessons: nonArchived.reduce((acc, s) => acc + s.lesson_count, 0),
      totalStudents: nonArchived.reduce((acc, s) => acc + (s.student_count ?? 0), 0),
      publishedCount: nonArchived.reduce((acc, s) => acc + s.published_lesson_count, 0),
      draftCount: nonArchived.reduce(
        (acc, s) => acc + Math.max(0, s.lesson_count - s.published_lesson_count),
        0,
      ),
    };
  }, [subjects]);

  const openCreateSubject = () => {
    setEditingSubj(null);
    setSubjTitle('');
    setSubjCode('');
    setSubjDesc('');
    setSubjColor('#58CC02');
    setSubjImage('');
    setSubjTeacherIds([]);
    setSubjModalOpen(true);
  };

  const openEditSubject = (subj: CatalogSubject) => {
    setEditingSubj(subj);
    setSubjTitle(subj.title);
    setSubjCode(subj.code);
    setSubjDesc(subj.description);
    setSubjColor(subj.accent_color || '#58CC02');
    setSubjImage(subj.image_url ?? '');
    setSubjTeacherIds((subj.teachers ?? []).map((t) => t.id));
    setSubjModalOpen(true);
  };

  const handleSaveSubject = async (openAfter: boolean) => {
    if (!subjTitle.trim()) return;
    setBusy(true);
    try {
      let subjectId = editingSubj?.id;
      if (editingSubj) {
        await api.builderUpdateSubject(editingSubj.id, {
          title: subjTitle.trim(),
          code: subjCode.trim(),
          description: subjDesc.trim(),
          accent_color: subjColor,
          image_url: subjImage.trim(),
        });
        if (canPublish) {
          await api.builderSetSubjectTeachers(editingSubj.id, subjTeacherIds);
        }
        onNotify('Disciplina atualizada.');
      } else {
        const created = await api.builderCreateSubject({
          title: subjTitle.trim(),
          code: subjCode.trim(),
          description: subjDesc.trim(),
          degree_program_id: course.id,
          organization_id: course.organization_id,
          accent_color: subjColor,
          image_url: subjImage.trim(),
        });
        subjectId = created.id;
        if (canPublish && subjTeacherIds.length > 0) {
          await api.builderSetSubjectTeachers(created.id, subjTeacherIds);
        }
        onNotify('Disciplina criada neste curso!');
      }
      await onRefresh();
      setSubjModalOpen(false);
      if (openAfter && subjectId) {
        onOpenSubject(subjectId, 'manager');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar disciplina.', 'error');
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
      onNotify(err instanceof Error ? err.message : 'Erro ao duplicar disciplina.', 'error');
    }
  };

  const handleArchiveToggleSubject = async (subj: CatalogSubject) => {
    try {
      if (subj.status === 'archived') {
        await api.builderRestoreSubject(subj.id);
        onNotify('Disciplina restaurada.');
      } else {
        await api.editorialAction('subject', subj.id, 'archive');
        onNotify('Disciplina arquivada.');
      }
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao alterar status.', 'error');
    }
  };

  const handleDeleteSubject = async () => {
    if (!deleteSubjTarget) return;
    setBusy(true);
    try {
      await api.builderDeleteSubject(deleteSubjTarget.id);
      await onRefresh();
      setDeleteSubjTarget(null);
      onNotify('Disciplina excluída.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao excluir disciplina.', 'error');
    } finally {
      setBusy(false);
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
      onNotify('Disciplina exportada.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao exportar.', 'error');
    }
  };

  const handleImportSubject = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text) as Record<string, unknown>;
      const res = await api.builderImportSubject(json);
      await api.builderUpdateSubject(res.id, { degree_program_id: course.id });
      await onRefresh();
      onNotify('Disciplina importada para este curso!');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Arquivo JSON inválido.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveCourseSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseTitle.trim()) return;
    setBusy(true);
    try {
      await api.builderUpdateDegreeProgram(course.id, {
        title: courseTitle.trim(),
        code: courseCode.trim(),
        description: courseDesc.trim(),
        image_url: courseImage.trim(),
        organization_id: courseOrgId || null,
        ...(canPublish ? { status: courseStatus } : {}),
      });
      await onRefresh();
      onNotify('Configurações do curso salvas.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar curso.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCourseTeachers = async () => {
    setBusy(true);
    try {
      await api.builderSetCourseTeachers(course.id, courseTeacherIds);
      await onRefresh();
      onNotify('Professores do curso atualizados.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar professores.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSubjectTeacher = async (subj: CatalogSubject, teacherId: string) => {
    const current = (subj.teachers ?? []).map((t) => t.id);
    const next = current.includes(teacherId)
      ? current.filter((id) => id !== teacherId)
      : [...current, teacherId];
    try {
      await api.builderSetSubjectTeachers(subj.id, next);
      await onRefresh();
      onNotify(`Professores de "${subj.title}" atualizados.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao atualizar professor.', 'error');
    }
  };

  const handleDeleteCourse = async () => {
    setBusy(true);
    try {
      await api.builderDeleteDegreeProgram(course.id, { force: subjects.length > 0 });
      await onRefresh();
      setDeleteCourseOpen(false);
      setConfirmCascadeCourseDelete(false);
      onNotify('Curso excluído permanentemente.');
      onBackToStudio();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Não foi possível excluir o curso.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const courseSt = STATUS_META[course.status] ?? STATUS_META.draft;

  const tabs: Array<{ id: CourseTab; label: string; icon: typeof Layers; count?: number }> = [
    { id: 'overview', label: 'Visão Geral', icon: LayoutGrid },
    { id: 'disciplines', label: 'Disciplinas', icon: BookOpen, count: subjects.length },
    { id: 'trails', label: 'Trilhas de Aprendizagem', icon: Route, count: course.trail_count },
    { id: 'professors', label: 'Professores', icon: Users, count: courseTeacherIds.length },
    { id: 'settings', label: 'Configurações', icon: Settings },
  ];

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden bg-[#F7F8F5]">
      {/* COURSE HEADER */}
      <header className="w-full shrink-0 border-b border-slate-200 bg-white px-4 pt-4 sm:px-8">
        <div className="flex flex-col gap-4 pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-start gap-3.5">
            <button
              type="button"
              onClick={onBackToStudio}
              aria-label="Voltar para Meu Studio"
              className="mt-0.5 inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Meu Studio</span>
            </button>

            {course.image_url ? (
              <img
                src={course.image_url}
                alt={course.title}
                className="hidden h-12 w-12 shrink-0 rounded-2xl border border-slate-200 object-cover sm:block"
              />
            ) : (
              <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#58CC02]/15 text-[#2E7200] sm:flex">
                <GraduationCap className="h-6 w-6" />
              </div>
            )}

            <div className="min-w-0 flex-1">
              <nav
                aria-label="Breadcrumb"
                className="flex items-center gap-1 text-xs font-semibold text-slate-400"
              >
                <button
                  type="button"
                  onClick={onBackToStudio}
                  className="hover:text-slate-700 cursor-pointer"
                >
                  Meu Studio
                </button>
                <ChevronRight className="h-3.5 w-3.5" />
                <span className="truncate font-bold text-slate-600">{course.title}</span>
              </nav>
              <div className="mt-0.5 flex flex-wrap items-center gap-2">
                <h1 className="truncate text-xl font-black text-slate-900">{course.title}</h1>
                {course.code && (
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase text-slate-600">
                    {course.code}
                  </span>
                )}
                <Badge tone={courseSt.tone}>{courseSt.label}</Badge>
              </div>
              {course.description && (
                <p className="mt-0.5 line-clamp-1 text-xs font-medium text-slate-500">
                  {course.description}
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onTabChange('settings')}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" />
              Editar curso
            </button>
            <button
              type="button"
              onClick={openCreateSubject}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#58CC02] px-4 text-xs font-extrabold text-white shadow-xs hover:bg-[#4cb402] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Nova disciplina
            </button>
          </div>
        </div>

        {/* 5 Tabs Navigation */}
        <nav
          aria-label="Seções do curso"
          className="-mb-px flex gap-1 overflow-x-auto"
        >
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onTabChange(t.id)}
                className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-extrabold transition cursor-pointer ${
                  active
                    ? 'border-[#58CC02] text-[#2E7200]'
                    : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{t.label}</span>
                {typeof t.count === 'number' && t.count > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                      active ? 'bg-[#58CC02]/15 text-[#2E7200]' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {/* TAB CONTENT */}
      {activeTab === 'trails' ? (
        <TrailsManagerView
          degreeProgramId={course.id}
          canPublish={canPublish}
          onNotify={onNotify}
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8 lg:px-10">
          {/* TAB 1: VISÃO GERAL */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
                {[
                  { label: 'Disciplinas', value: metrics.totalSubjects, icon: BookOpen, color: 'text-emerald-700 bg-emerald-50' },
                  { label: 'Módulos', value: metrics.totalModules, icon: Layers, color: 'text-sky-700 bg-sky-50' },
                  { label: 'Lições', value: metrics.totalLessons, icon: FileText, color: 'text-indigo-700 bg-indigo-50' },
                  { label: 'Alunos ativos', value: metrics.totalStudents, icon: Users, color: 'text-violet-700 bg-violet-50' },
                  { label: 'Publicadas', value: metrics.publishedCount, icon: CheckCircle2, color: 'text-[#2E7200] bg-[#58CC02]/15' },
                  { label: 'Em rascunho', value: metrics.draftCount, icon: FileEdit, color: 'text-amber-700 bg-amber-50' },
                ].map((kpi) => {
                  const Icon = kpi.icon;
                  return (
                    <Card key={kpi.label} className="p-4">
                      <div className={`inline-flex h-9 w-9 items-center justify-center rounded-xl ${kpi.color}`}>
                        <Icon className="h-4 w-4" />
                      </div>
                      <p className="mt-3 text-2xl font-black text-slate-900">{kpi.value}</p>
                      <p className="text-xs font-semibold text-slate-500">{kpi.label}</p>
                    </Card>
                  );
                })}
              </div>

              <Card className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-black text-slate-900">
                    Disciplinas atualizadas recentemente
                  </h2>
                  <button
                    type="button"
                    onClick={() => onTabChange('disciplines')}
                    className="text-xs font-extrabold text-[#3B8B00] hover:underline cursor-pointer"
                  >
                    Ver todas ({subjects.length}) →
                  </button>
                </div>

                {subjects.length === 0 ? (
                  <div className="py-8 text-center">
                    <p className="text-sm font-semibold text-slate-500">
                      Este curso ainda não possui disciplinas cadastradas.
                    </p>
                    <button
                      type="button"
                      onClick={openCreateSubject}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#58CC02] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#4cb402] cursor-pointer"
                    >
                      <Plus className="h-4 w-4" /> Criar primeira disciplina
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {subjects.slice(0, 6).map((s) => {
                      const st = STATUS_META[s.status] ?? STATUS_META.draft;
                      return (
                        <div
                          key={s.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: s.accent_color || '#58CC02' }}
                              />
                              <p className="truncate text-sm font-extrabold text-slate-900">
                                {s.title}
                              </p>
                              <Badge tone={st.tone}>{st.label}</Badge>
                            </div>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {s.module_count ?? 0} módulos • {s.lesson_count} lições • Atualizada em{' '}
                              {formatDate(s.updated_at)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenSubject(s.id, 'manager')}
                            className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:border-[#58CC02] hover:text-[#2E7200] cursor-pointer"
                          >
                            Abrir Studio
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* TAB 2: DISCIPLINAS */}
          {activeTab === 'disciplines' && (
            <div className="space-y-5">
              {/* Toolbar */}
              <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: `Todas (${subjectCounts.all})` },
                      { id: 'published', label: `Publicadas (${subjectCounts.published})` },
                      { id: 'draft', label: `Rascunhos (${subjectCounts.draft})` },
                      { id: 'archived', label: `Arquivadas (${subjectCounts.archived})` },
                    ] as Array<{ id: SubjectStatusFilter; label: string }>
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
                  <div className="relative min-w-[220px] flex-1 sm:flex-initial">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Pesquisar disciplinas..."
                      className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs font-medium text-slate-800 focus:border-[#58CC02] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
                    <button
                      type="button"
                      onClick={() => setViewMode('cards')}
                      aria-label="Visualizar em cards"
                      className={`rounded-lg p-1.5 cursor-pointer ${
                        viewMode === 'cards' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-400'
                      }`}
                    >
                      <LayoutGrid className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('table')}
                      aria-label="Visualizar em tabela"
                      className={`rounded-lg p-1.5 cursor-pointer ${
                        viewMode === 'table' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-400'
                      }`}
                    >
                      <ListIcon className="h-4 w-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Importar
                  </button>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept="application/json"
                    onChange={(e) => void handleImportSubject(e)}
                    className="hidden"
                  />
                </div>
              </div>

              {filteredSubjects.length === 0 ? (
                <Card className="flex flex-col items-center justify-center py-16 text-center">
                  <BookOpen className="h-10 w-10 text-slate-300" />
                  <h2 className="mt-3 text-base font-black text-slate-900">
                    {subjects.length === 0
                      ? 'Nenhuma disciplina neste curso ainda'
                      : 'Nenhuma disciplina encontrada para o filtro'}
                  </h2>
                  <p className="mt-1 max-w-md text-xs text-slate-500">
                    Crie uma disciplina para começar a organizar módulos, lições e atividades.
                  </p>
                  <button
                    type="button"
                    onClick={openCreateSubject}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#58CC02] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#4cb402] cursor-pointer"
                  >
                    <Plus className="h-4 w-4" /> Nova disciplina
                  </button>
                </Card>
              ) : viewMode === 'cards' ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                  {filteredSubjects.map((subj) => {
                    const st = STATUS_META[subj.status] ?? STATUS_META.draft;
                    const teacherNames = (subj.teachers ?? []).map((t) => t.full_name).join(', ');
                    return (
                      <article
                        key={subj.id}
                        className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition hover:border-slate-300 hover:shadow-md"
                      >
                        <div
                          className="h-2 w-full"
                          style={{ backgroundColor: subj.accent_color || '#58CC02' }}
                        />
                        <div className="flex flex-1 flex-col p-5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {subj.code && (
                                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase text-slate-600">
                                    {subj.code}
                                  </span>
                                )}
                                <Badge tone={st.tone}>{st.label}</Badge>
                              </div>
                              <h3 className="mt-2 truncate text-base font-extrabold text-slate-900">
                                {subj.title}
                              </h3>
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
                                  className="z-50 min-w-[175px] rounded-2xl border border-slate-200 bg-white p-1.5 text-xs font-bold text-slate-700 shadow-lg"
                                >
                                  <DropdownMenu.Item
                                    onSelect={() => openEditSubject(subj)}
                                    className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none hover:bg-slate-100 cursor-pointer"
                                  >
                                    <Pencil className="h-3.5 w-3.5" /> Editar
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
                                      onSelect={() => void handleArchiveToggleSubject(subj)}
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
                                        onSelect={() => setDeleteSubjTarget(subj)}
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

                          <p className="mt-1.5 line-clamp-2 min-h-[34px] text-xs text-slate-500">
                            {subj.description || 'Sem descrição.'}
                          </p>

                          <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center">
                            <div>
                              <p className="text-sm font-black text-slate-900">
                                {subj.unit_count ?? 0}
                              </p>
                              <p className="text-[11px] font-semibold text-slate-500">Unidades</p>
                            </div>
                            <div>
                              <p className="text-sm font-black text-slate-900">
                                {subj.module_count ?? 0}
                              </p>
                              <p className="text-[11px] font-semibold text-slate-500">Módulos</p>
                            </div>
                            <div>
                              <p className="text-sm font-black text-slate-900">
                                {subj.lesson_count}
                              </p>
                              <p className="text-[11px] font-semibold text-slate-500">Lições</p>
                            </div>
                          </div>

                          <div className="mt-3 space-y-1 text-[11px] font-semibold text-slate-400">
                            {teacherNames && (
                              <p className="truncate text-slate-600">Prof.: {teacherNames}</p>
                            )}
                            <p className="inline-flex items-center gap-1">
                              <Calendar className="h-3 w-3" /> Atualizada {formatDate(subj.updated_at)}
                            </p>
                          </div>

                          <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3">
                            <button
                              type="button"
                              onClick={() => onOpenSubject(subj.id, 'manager')}
                              className="flex-1 rounded-xl bg-[#58CC02] px-3 py-2 text-xs font-extrabold text-white hover:bg-[#4cb402] cursor-pointer"
                            >
                              Abrir Studio
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenSubject(subj.id, 'trails')}
                              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              <Route className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
                  <table className="w-full min-w-[780px] text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-black uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Disciplina</th>
                        <th className="px-4 py-3">Estrutura</th>
                        <th className="px-4 py-3">Professor</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Atualização</th>
                        <th className="px-4 py-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredSubjects.map((subj) => {
                        const st = STATUS_META[subj.status] ?? STATUS_META.draft;
                        return (
                          <tr key={subj.id} className="hover:bg-slate-50/60">
                            <td className="px-4 py-3">
                              <div className="font-extrabold text-slate-900">{subj.title}</div>
                              <div className="text-[11px] text-slate-400">{subj.code || '—'}</div>
                            </td>
                            <td className="px-4 py-3 font-semibold text-slate-600">
                              {subj.unit_count ?? 0} unid. • {subj.module_count ?? 0} mód. •{' '}
                              {subj.lesson_count} liç.
                            </td>
                            <td className="px-4 py-3 text-slate-600">
                              {(subj.teachers ?? []).map((t) => t.full_name).join(', ') || '—'}
                            </td>
                            <td className="px-4 py-3">
                              <Badge tone={st.tone}>{st.label}</Badge>
                            </td>
                            <td className="px-4 py-3 text-slate-500">
                              {formatDate(subj.updated_at)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onOpenSubject(subj.id, 'manager')}
                                  className="rounded-lg bg-[#58CC02] px-3 py-1.5 text-xs font-extrabold text-white hover:bg-[#4cb402] cursor-pointer"
                                >
                                  Abrir Studio
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditSubject(subj)}
                                  className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
                                  title="Editar"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                {canPublish && (
                                  <button
                                    type="button"
                                    onClick={() => setDeleteSubjTarget(subj)}
                                    className="rounded-lg border border-slate-200 p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                    title="Excluir"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: PROFESSORES */}
          {activeTab === 'professors' && (
            <div className="space-y-6">
              <Card className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-black text-slate-900">
                      Professores associados ao curso
                    </h2>
                    <p className="text-xs text-slate-500">
                      Defina os professores responsáveis pela coordenação e docência em {course.title}.
                    </p>
                  </div>
                  {canPublish && (
                    <Button
                      variant="brand"
                      size="sm"
                      disabled={busy}
                      onClick={() => void handleSaveCourseTeachers()}
                    >
                      <Save className="h-4 w-4" /> Salvar professores do curso
                    </Button>
                  )}
                </div>

                {teachers.length === 0 ? (
                  <p className="text-xs font-semibold text-slate-500">
                    Nenhum professor elegível encontrado neste escopo.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {teachers.map((t) => {
                      const checked = courseTeacherIds.includes(t.id);
                      return (
                        <label
                          key={t.id}
                          className={`flex items-center gap-3 rounded-xl border p-3 text-xs transition ${
                            checked
                              ? 'border-[#58CC02] bg-[#58CC02]/8'
                              : 'border-slate-200 bg-white'
                          } ${canPublish ? 'cursor-pointer' : 'opacity-75'}`}
                        >
                          <input
                            type="checkbox"
                            disabled={!canPublish}
                            checked={checked}
                            onChange={() =>
                              setCourseTeacherIds((prev) =>
                                checked ? prev.filter((id) => id !== t.id) : [...prev, t.id],
                              )
                            }
                            className="accent-[#58CC02]"
                          />
                          <div className="min-w-0">
                            <p className="truncate font-extrabold text-slate-900">{t.full_name}</p>
                            <p className="truncate text-[11px] text-slate-500">{t.email}</p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </Card>

              <Card className="space-y-4">
                <div>
                  <h2 className="text-base font-black text-slate-900">
                    Professores por disciplina
                  </h2>
                  <p className="text-xs text-slate-500">
                    Associe responsáveis específicos para cada disciplina deste curso.
                  </p>
                </div>

                {subjects.length === 0 ? (
                  <p className="text-xs text-slate-500">Nenhuma disciplina cadastrada ainda.</p>
                ) : (
                  <div className="space-y-3">
                    {subjects.map((subj) => {
                      const assignedIds = new Set((subj.teachers ?? []).map((t) => t.id));
                      return (
                        <div
                          key={subj.id}
                          className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5"
                        >
                          <p className="text-xs font-extrabold text-slate-900">
                            {subj.code ? `${subj.code} · ` : ''}
                            {subj.title}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {teachers.map((t) => {
                              const active = assignedIds.has(t.id);
                              return (
                                <button
                                  key={t.id}
                                  type="button"
                                  disabled={!canPublish}
                                  onClick={() => void handleToggleSubjectTeacher(subj, t.id)}
                                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                                    active
                                      ? 'border-[#58CC02] bg-[#58CC02]/15 text-[#2E7200]'
                                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                                  } ${canPublish ? 'cursor-pointer' : 'opacity-60'}`}
                                >
                                  {t.full_name}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* TAB 5: CONFIGURAÇÕES */}
          {activeTab === 'settings' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <h2 className="text-base font-black text-slate-900">Dados do curso</h2>
                <form onSubmit={(e) => void handleSaveCourseSettings(e)} className="mt-4 space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <Input
                        label="Nome do curso *"
                        value={courseTitle}
                        onChange={(e) => setCourseTitle(e.target.value)}
                        required
                      />
                    </div>
                    <Input
                      label="Código"
                      value={courseCode}
                      onChange={(e) => setCourseCode(e.target.value)}
                    />
                  </div>
                  <Textarea
                    label="Descrição"
                    rows={3}
                    value={courseDesc}
                    onChange={(e) => setCourseDesc(e.target.value)}
                  />
                  <Input
                    label="Imagem de identificação (URL)"
                    value={courseImage}
                    onChange={(e) => setCourseImage(e.target.value)}
                    placeholder="https://..."
                  />
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block space-y-1">
                      <span className="text-xs font-extrabold uppercase tracking-wide text-slate-600">
                        Instituição associada (opcional)
                      </span>
                      <select
                        value={courseOrgId}
                        onChange={(e) => setCourseOrgId(e.target.value)}
                        className="h-11 w-full rounded-2xl border-2 border-slate-200 bg-slate-50/70 px-3 text-sm font-semibold text-slate-800 focus:border-[#58CC02] focus:bg-white focus:outline-none"
                      >
                        <option value="">Independente (sem instituição)</option>
                        {orgs.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-extrabold uppercase tracking-wide text-slate-600">
                        Status
                      </span>
                      <select
                        value={courseStatus}
                        disabled={!canPublish}
                        onChange={(e) =>
                          setCourseStatus(e.target.value as 'draft' | 'published' | 'archived')
                        }
                        className="h-11 w-full rounded-2xl border-2 border-slate-200 bg-slate-50/70 px-3 text-sm font-semibold text-slate-800 focus:border-[#58CC02] focus:bg-white focus:outline-none disabled:opacity-60"
                      >
                        <option value="draft">Rascunho</option>
                        {canPublish && <option value="published">Publicado</option>}
                        {canPublish && <option value="archived">Arquivado</option>}
                      </select>
                    </label>
                  </div>
                  <div className="flex justify-end pt-2">
                    <Button variant="brand" size="sm" type="submit" disabled={busy}>
                      <Save className="h-4 w-4" /> Salvar alterações
                    </Button>
                  </div>
                </form>
              </Card>

              {canPublish && (
                <Card className="space-y-4 border-rose-200/80">
                  <h3 className="text-sm font-black text-rose-700">Zona administrativa</h3>
                  <p className="text-xs text-slate-600">
                    Para excluir um curso, todas as disciplinas vinculadas devem ser removidas antes.
                    Se desejar apenas ocultar o curso preservando os dados, arquive-o.
                  </p>
                  <button
                    type="button"
                    onClick={() => setDeleteCourseOpen(true)}
                    className="w-full rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-extrabold text-rose-700 hover:bg-rose-100 cursor-pointer"
                  >
                    Excluir este curso
                  </button>
                </Card>
              )}
            </div>
          )}
        </div>
      )}

      {/* CREATE / EDIT DISCIPLINE MODAL */}
      <Dialog.Root open={subjModalOpen} onOpenChange={setSubjModalOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[94vw] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <Dialog.Title className="text-lg font-black text-slate-900">
                {editingSubj ? 'Editar disciplina' : `Nova disciplina em ${course.title}`}
              </Dialog.Title>
              <Dialog.Close className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </Dialog.Close>
            </div>
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <Input
                    label="Nome da disciplina *"
                    value={subjTitle}
                    onChange={(e) => setSubjTitle(e.target.value)}
                    placeholder="Ex.: Engenharia de Software"
                    required
                  />
                </div>
                <Input
                  label="Código"
                  value={subjCode}
                  onChange={(e) => setSubjCode(e.target.value)}
                  placeholder="Ex.: ESW101"
                />
              </div>
              <Textarea
                label="Descrição"
                rows={3}
                value={subjDesc}
                onChange={(e) => setSubjDesc(e.target.value)}
              />
              <Input
                label="Imagem (URL opcional)"
                value={subjImage}
                onChange={(e) => setSubjImage(e.target.value)}
                placeholder="https://..."
              />
              <div>
                <span className="text-xs font-extrabold uppercase tracking-wide text-slate-600">
                  Cor de identificação
                </span>
                <div className="mt-1.5 flex items-center gap-2">
                  {COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setSubjColor(c)}
                      className={`h-7 w-7 rounded-full border-2 cursor-pointer ${
                        subjColor === c ? 'scale-110 border-slate-900' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
              {canPublish && teachers.length > 0 && (
                <div>
                  <span className="text-xs font-extrabold uppercase tracking-wide text-slate-600">
                    Professores responsáveis
                  </span>
                  <div className="mt-1.5 grid max-h-28 grid-cols-1 gap-1 overflow-y-auto rounded-xl border border-slate-200 p-2 sm:grid-cols-2">
                    {teachers.map((t) => {
                      const checked = subjTeacherIds.includes(t.id);
                      return (
                        <label
                          key={t.id}
                          className="flex items-center gap-2 rounded-lg px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSubjTeacherIds((prev) =>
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
                <Button variant="ghost" size="sm" onClick={() => setSubjModalOpen(false)}>
                  Cancelar
                </Button>
                {!editingSubj && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy || !subjTitle.trim()}
                    onClick={() => void handleSaveSubject(false)}
                  >
                    Salvar
                  </Button>
                )}
                <Button
                  variant="brand"
                  size="sm"
                  disabled={busy || !subjTitle.trim()}
                  onClick={() => void handleSaveSubject(!editingSubj)}
                >
                  {editingSubj ? 'Salvar alterações' : 'Criar e abrir Studio'}
                </Button>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* DELETE DISCIPLINE CONFIRMATION */}
      <Dialog.Root
        open={Boolean(deleteSubjTarget)}
        onOpenChange={(o) => !o && setDeleteSubjTarget(null)}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <Dialog.Title className="text-base font-black text-slate-900">
              Excluir disciplina?
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-sm text-slate-600">
              Tem certeza que deseja excluir &quot;{deleteSubjTarget?.title}&quot; e todo o seu
              conteúdo? Esta ação não pode ser desfeita.
            </Dialog.Description>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setDeleteSubjTarget(null)}>
                Cancelar
              </Button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDeleteSubject()}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                Excluir disciplina
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* DELETE COURSE CONFIRMATION */}
      <Dialog.Root
        open={deleteCourseOpen}
        onOpenChange={(o) => {
          setDeleteCourseOpen(o);
          if (!o) setConfirmCascadeCourseDelete(false);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <Dialog.Title className="text-base font-black text-slate-900">
              Excluir curso &quot;{course.title}&quot;?
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-sm text-slate-600">
              {subjects.length > 0
                ? `Este curso possui ${subjects.length} disciplina(s) vinculada(s). Confirme abaixo se deseja excluir o curso e todo o conteúdo vinculado permanentemente.`
                : 'Esta ação removerá o curso permanentemente.'}
            </Dialog.Description>
            {subjects.length > 0 && (
              <label className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs font-semibold text-rose-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmCascadeCourseDelete}
                  onChange={(e) => setConfirmCascadeCourseDelete(e.target.checked)}
                  className="mt-0.5 accent-rose-600"
                />
                <span>
                  Confirmo que desejo excluir permanentemente o curso, suas {subjects.length}{' '}
                  disciplina(s), módulos, lições e trilhas vinculadas.
                </span>
              </label>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setDeleteCourseOpen(false);
                  setConfirmCascadeCourseDelete(false);
                }}
              >
                Cancelar
              </Button>
              <button
                type="button"
                disabled={busy || (subjects.length > 0 && !confirmCascadeCourseDelete)}
                onClick={() => void handleDeleteCourse()}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-rose-700 disabled:opacity-45 cursor-pointer"
              >
                {subjects.length > 0 ? 'Excluir definitivamente' : 'Confirmar exclusão'}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
