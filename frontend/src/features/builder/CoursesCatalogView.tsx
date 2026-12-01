import { useEffect, useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  Archive,
  Calendar,
  Copy,
  GraduationCap,
  MoreVertical,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '@/api/endpoints';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';
import type { DegreeProgram, StudioCatalog } from './studioTypes';

type CourseStatusFilter = 'all' | 'published' | 'draft' | 'archived';

interface CoursesCatalogViewProps {
  catalog: StudioCatalog;
  canPublish: boolean;
  onOpenCourse: (courseId: string) => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

const STATUS_META: Record<string, { label: string; tone: 'brand' | 'neutral' | 'coral' }> = {
  published: { label: 'Publicado', tone: 'brand' },
  draft: { label: 'Rascunho', tone: 'neutral' },
  archived: { label: 'Arquivado', tone: 'coral' },
};

function formatDate(iso?: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function CoursesCatalogView({
  catalog,
  canPublish,
  onOpenCourse,
  onRefresh,
  onNotify,
}: CoursesCatalogViewProps) {
  const [statusFilter, setStatusFilter] = useState<CourseStatusFilter>('all');
  const [query, setQuery] = useState('');
  const [orgs, setOrgs] = useState<Array<{ id: string; name: string }>>([]);

  // Modal states
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DegreeProgram | null>(null);
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [orgId, setOrgId] = useState('');
  const [status, setStatus] = useState<'draft' | 'published' | 'archived'>('draft');
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DegreeProgram | null>(null);
  const [confirmCascadeDelete, setConfirmCascadeDelete] = useState(false);

  useEffect(() => {
    void api
      .listOrganizations()
      .then((res) => setOrgs(res.items))
      .catch(() => setOrgs([]));
  }, []);

  // Consistent, mutually exclusive status counters: Todos === Publicados + Rascunhos + Arquivados
  const counts = useMemo(() => {
    const all = catalog.degree_programs;
    let published = 0;
    let draft = 0;
    let archived = 0;
    for (const c of all) {
      if (c.status === 'published') published += 1;
      else if (c.status === 'archived') archived += 1;
      else draft += 1;
    }
    return { all: all.length, published, draft, archived };
  }, [catalog.degree_programs]);

  const filteredCourses = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.degree_programs.filter((c) => {
      if (statusFilter === 'published' && c.status !== 'published') return false;
      if (statusFilter === 'draft' && (c.status === 'published' || c.status === 'archived'))
        return false;
      if (statusFilter === 'archived' && c.status !== 'archived') return false;
      if (q && !`${c.title} ${c.code} ${c.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [catalog.degree_programs, statusFilter, query]);

  const openCreateModal = () => {
    setEditing(null);
    setTitle('');
    setCode('');
    setDescription('');
    setImageUrl('');
    setOrgId(orgs.length === 1 ? orgs[0].id : '');
    setStatus(canPublish ? 'published' : 'draft');
    setModalOpen(true);
  };

  const openEditModal = (course: DegreeProgram) => {
    setEditing(course);
    setTitle(course.title);
    setCode(course.code);
    setDescription(course.description);
    setImageUrl(course.image_url ?? '');
    setOrgId(course.organization_id ?? '');
    setStatus((course.status as 'draft' | 'published' | 'archived') || 'draft');
    setModalOpen(true);
  };

  const handleSave = async (openAfter: boolean) => {
    if (!title.trim()) return;
    setBusy(true);
    try {
      let courseId = editing?.id;
      if (editing) {
        await api.builderUpdateDegreeProgram(editing.id, {
          title: title.trim(),
          code: code.trim(),
          description: description.trim(),
          image_url: imageUrl.trim(),
          organization_id: orgId || null,
          ...(canPublish ? { status } : {}),
        });
        onNotify('Curso atualizado.');
      } else {
        const created = await api.builderCreateDegreeProgram({
          title: title.trim(),
          code: code.trim(),
          description: description.trim(),
          image_url: imageUrl.trim(),
          organization_id: orgId || null,
          status: canPublish ? status : 'draft',
        });
        courseId = created.id;
        onNotify('Curso criado com sucesso!');
      }
      await onRefresh();
      setModalOpen(false);
      if (openAfter && courseId) {
        onOpenCourse(courseId);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar curso.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicate = async (course: DegreeProgram) => {
    try {
      await api.builderDuplicate('degree_program', course.id);
      await onRefresh();
      onNotify(`Curso "${course.title}" duplicado.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao duplicar curso.', 'error');
    }
  };

  const handleArchiveToggle = async (course: DegreeProgram) => {
    try {
      const nextStatus = course.status === 'archived' ? 'draft' : 'archived';
      await api.builderUpdateDegreeProgram(course.id, { status: nextStatus });
      await onRefresh();
      onNotify(nextStatus === 'archived' ? 'Curso arquivado.' : 'Curso restaurado para rascunho.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao alterar status do curso.', 'error');
    }
  };

  const handleArchiveCourseOnly = async (course: DegreeProgram) => {
    setBusy(true);
    try {
      await api.builderUpdateDegreeProgram(course.id, { status: 'archived' });
      await onRefresh();
      setDeleteTarget(null);
      setConfirmCascadeDelete(false);
      onNotify('Curso arquivado.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao arquivar curso.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async (force = false) => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await api.builderDeleteDegreeProgram(deleteTarget.id, { force });
      await onRefresh();
      setDeleteTarget(null);
      setConfirmCascadeDelete(false);
      onNotify('Curso excluído permanentemente.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Não foi possível excluir o curso.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto bg-[#F7F8F5]">
      <div className="w-full space-y-6 px-4 py-6 sm:px-8 lg:px-10">
        {/* Header */}
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#58CC02] text-white shadow-xs">
              <GraduationCap className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-black tracking-tight text-slate-900">Meu Studio</h1>
              <p className="text-sm font-medium text-slate-500">
                Gerencie seus cursos, disciplinas e conteúdos educacionais.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#58CC02] px-5 text-xs font-extrabold text-white shadow-xs hover:bg-[#4cb402] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Criar curso
          </button>
        </header>

        {/* Filters + Search */}
        {catalog.degree_programs.length > 0 && (
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `Todos (${counts.all})` },
                  { id: 'published', label: `Publicados (${counts.published})` },
                  { id: 'draft', label: `Rascunhos (${counts.draft})` },
                  { id: 'archived', label: `Arquivados (${counts.archived})` },
                ] as Array<{ id: CourseStatusFilter; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                    statusFilter === f.id
                      ? 'bg-[#58CC02]/15 text-[#2E7200]'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative min-w-[240px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Pesquisar cursos por nome ou código..."
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:border-[#58CC02] focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Empty State vs Courses Grid */}
        {catalog.degree_programs.length === 0 ? (
          <Card className="flex flex-col items-center justify-center py-20 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#58CC02]/15 text-[#2E7200]">
              <GraduationCap className="h-8 w-8" />
            </div>
            <h2 className="mt-4 text-xl font-black text-slate-900">
              Comece criando seu primeiro curso.
            </h2>
            <p className="mt-1.5 max-w-md text-sm text-slate-500">
              Organize suas disciplinas e conteúdos em um único lugar.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#58CC02] px-5 py-2.5 text-sm font-extrabold text-white shadow-xs hover:bg-[#4cb402] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Criar curso
            </button>
          </Card>
        ) : filteredCourses.length === 0 ? (
          <Card className="flex flex-col items-center justify-center py-14 text-center">
            <p className="text-sm font-bold text-slate-700">
              Nenhum curso encontrado para o filtro selecionado.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setStatusFilter('all');
              }}
              className="mt-2 text-xs font-extrabold text-[#3B8B00] hover:underline cursor-pointer"
            >
              Limpar filtros
            </button>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {filteredCourses.map((course) => {
              const st = STATUS_META[course.status] ?? STATUS_META.draft;
              return (
                <article
                  key={course.id}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition hover:border-slate-300 hover:shadow-md"
                >
                  {/* Cover image or visual header */}
                  {course.image_url ? (
                    <div className="relative h-32 w-full overflow-hidden bg-slate-100">
                      <img
                        src={course.image_url}
                        alt={course.title}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
                      />
                      <div className="absolute right-3 top-3">
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between bg-gradient-to-r from-[#58CC02]/12 via-emerald-50/70 to-white px-5 py-4 border-b border-slate-100">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#58CC02] text-white shadow-xs">
                        <GraduationCap className="h-5 w-5" />
                      </div>
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </div>
                  )}

                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        {course.code && (
                          <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                            {course.code}
                          </span>
                        )}
                        <h2 className="mt-1.5 line-clamp-2 text-base font-black text-slate-900">
                          {course.title}
                        </h2>
                      </div>

                      <DropdownMenu.Root>
                        <DropdownMenu.Trigger asChild>
                          <button
                            type="button"
                            aria-label={`Ações do curso ${course.title}`}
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
                              onSelect={() => openEditModal(course)}
                              className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none hover:bg-slate-100 cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" /> Editar curso
                            </DropdownMenu.Item>
                            <DropdownMenu.Item
                              onSelect={() => void handleDuplicate(course)}
                              className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none hover:bg-slate-100 cursor-pointer"
                            >
                              <Copy className="h-3.5 w-3.5" /> Duplicar curso
                            </DropdownMenu.Item>
                            {canPublish && (
                              <DropdownMenu.Item
                                onSelect={() => void handleArchiveToggle(course)}
                                className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none hover:bg-slate-100 cursor-pointer"
                              >
                                {course.status === 'archived' ? (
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
                                  onSelect={() => {
                                    setConfirmCascadeDelete(false);
                                    setDeleteTarget(course);
                                  }}
                                  className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-rose-600 outline-none hover:bg-rose-50 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" /> Excluir curso
                                </DropdownMenu.Item>
                              </>
                            )}
                          </DropdownMenu.Content>
                        </DropdownMenu.Portal>
                      </DropdownMenu.Root>
                    </div>

                    <p className="mt-2 line-clamp-2 min-h-[36px] text-xs leading-relaxed text-slate-500">
                      {course.description || 'Sem descrição resumida.'}
                    </p>

                    {/* Counters: Disciplinas / Módulos / Lições */}
                    <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center">
                      <div>
                        <p className="text-sm font-black text-slate-900">
                          {course.subject_count ?? 0}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-500">Disciplinas</p>
                      </div>
                      <div>
                        <p className="text-sm font-black text-slate-900">
                          {course.module_count ?? 0}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-500">Módulos</p>
                      </div>
                      <div>
                        <p className="text-sm font-black text-slate-900">
                          {course.lesson_count ?? 0}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-500">Lições</p>
                      </div>
                    </div>

                    {/* Independent status of disciplines inside the course */}
                    {(course.subject_count ?? 0) > 0 && (
                      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                        <span className="text-slate-400">Disciplinas:</span>
                        {(course.published_subject_count ?? 0) > 0 && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">
                            {course.published_subject_count} publicada
                            {(course.published_subject_count ?? 0) > 1 ? 's' : ''}
                          </span>
                        )}
                        {(course.draft_subject_count ?? 0) > 0 && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">
                            {course.draft_subject_count} rascunho
                            {(course.draft_subject_count ?? 0) > 1 ? 's' : ''}
                          </span>
                        )}
                        {(course.archived_subject_count ?? 0) > 0 && (
                          <span className="rounded-full bg-rose-50 px-2 py-0.5 text-rose-600">
                            {course.archived_subject_count} arquivada
                            {(course.archived_subject_count ?? 0) > 1 ? 's' : ''}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="mt-3 flex items-center justify-between text-[11px] font-semibold text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        Atualizado {formatDate(course.updated_at)}
                      </span>
                    </div>

                    <div className="mt-4 border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        onClick={() => onOpenCourse(course.id)}
                        className="w-full rounded-xl bg-[#58CC02] px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-[#4cb402] cursor-pointer"
                      >
                        Abrir curso
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* CREATE / EDIT COURSE MODAL */}
      <Dialog.Root open={modalOpen} onOpenChange={setModalOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[94vw] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <Dialog.Title className="text-lg font-black text-slate-900">
                {editing ? 'Editar curso' : 'Criar curso'}
              </Dialog.Title>
              <Dialog.Close className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </Dialog.Close>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Cadastre as informações essenciais do curso para organizar suas disciplinas e trilhas.
            </p>

            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <Input
                    label="Nome do curso *"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ex.: Sistemas de Informação"
                    required
                  />
                </div>
                <Input
                  label="Código"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Ex.: SI"
                />
              </div>

              <Textarea
                label="Descrição"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Resumo do curso, proposta pedagógica ou matriz..."
              />

              <Input
                label="Imagem de identificação (URL opcional)"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://..."
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs font-extrabold uppercase tracking-wide text-slate-600">
                    Instituição (opcional)
                  </span>
                  <select
                    value={orgId}
                    onChange={(e) => setOrgId(e.target.value)}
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
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'draft' | 'published' | 'archived')}
                    disabled={!canPublish}
                    className="h-11 w-full rounded-2xl border-2 border-slate-200 bg-slate-50/70 px-3 text-sm font-semibold text-slate-800 focus:border-[#58CC02] focus:bg-white focus:outline-none disabled:opacity-60"
                  >
                    <option value="draft">Rascunho</option>
                    {canPublish && <option value="published">Publicado</option>}
                    {canPublish && <option value="archived">Arquivado</option>}
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
                <Button variant="ghost" size="sm" onClick={() => setModalOpen(false)}>
                  Cancelar
                </Button>
                {!editing && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy || !title.trim()}
                    onClick={() => void handleSave(false)}
                  >
                    Salvar no catálogo
                  </Button>
                )}
                <Button
                  variant="brand"
                  size="sm"
                  disabled={busy || !title.trim()}
                  onClick={() => void handleSave(!editing)}
                >
                  {editing ? 'Salvar alterações' : 'Criar e abrir curso'}
                </Button>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* DELETE COURSE CONFIRMATION */}
      <Dialog.Root
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => {
          if (!o) {
            setDeleteTarget(null);
            setConfirmCascadeDelete(false);
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <Dialog.Title className="text-base font-black text-slate-900">
              Excluir curso &quot;{deleteTarget?.title}&quot;?
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-sm text-slate-600">
              {(deleteTarget?.subject_count ?? 0) > 0
                ? deleteTarget?.status === 'archived'
                  ? `Este curso arquivado ainda possui ${deleteTarget.subject_count} disciplina(s) vinculada(s). Você pode excluí-lo definitivamente junto com todo o seu conteúdo abaixo.`
                  : `Este curso possui ${deleteTarget?.subject_count} disciplina(s) vinculada(s). Para preservar os dados, você pode arquivá-lo — ou confirmar a exclusão definitiva em cascata.`
                : 'Tem certeza que deseja excluir este curso permanentemente? Esta ação não pode ser desfeita.'}
            </Dialog.Description>

            {(deleteTarget?.subject_count ?? 0) > 0 && (
              <label className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs font-semibold text-rose-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmCascadeDelete}
                  onChange={(e) => setConfirmCascadeDelete(e.target.checked)}
                  className="mt-0.5 accent-rose-600"
                />
                <span>
                  Confirmo que desejo excluir permanentemente o curso, suas{' '}
                  {deleteTarget?.subject_count} disciplina(s), módulos, lições e trilhas vinculadas.
                  Esta ação não pode ser desfeita.
                </span>
              </label>
            )}

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setDeleteTarget(null);
                  setConfirmCascadeDelete(false);
                }}
              >
                Cancelar
              </Button>
              {(deleteTarget?.subject_count ?? 0) > 0 && deleteTarget?.status !== 'archived' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (deleteTarget) void handleArchiveCourseOnly(deleteTarget);
                  }}
                  className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
                >
                  Arquivar curso
                </button>
              )}
              <button
                type="button"
                disabled={
                  busy || ((deleteTarget?.subject_count ?? 0) > 0 && !confirmCascadeDelete)
                }
                onClick={() => void handleConfirmDelete((deleteTarget?.subject_count ?? 0) > 0)}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-rose-700 disabled:opacity-45 cursor-pointer"
              >
                {(deleteTarget?.subject_count ?? 0) > 0
                  ? 'Excluir definitivamente'
                  : 'Confirmar exclusão'}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
