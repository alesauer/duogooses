import { useEffect, useState } from 'react';
import { Archive, BookOpen, Copy, GraduationCap, Plus, RotateCcw, Users, X } from 'lucide-react';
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

interface CatalogModalProps {
  catalog: StudioCatalog;
  activeSubjectId: string;
  canPublish: boolean;
  onClose: () => void;
  onSelectSubject: (subjectId: string) => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export function CatalogModal({
  catalog,
  activeSubjectId,
  canPublish,
  onClose,
  onSelectSubject,
  onRefresh,
  onNotify,
}: CatalogModalProps) {
  const [tab, setTab] = useState<'subjects' | 'courses'>('subjects');
  const [editingSubject, setEditingSubject] = useState<CatalogSubject | null>(null);
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [degreeId, setDegreeId] = useState('');
  const [accentColor, setAccentColor] = useState('#58CC02');
  const [teachers, setTeachers] = useState<TeacherCandidate[]>([]);
  const [assignedTeacherIds, setAssignedTeacherIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // Course form
  const [editingCourse, setEditingCourse] = useState<DegreeProgram | null>(null);
  const [courseTitle, setCourseTitle] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [courseDesc, setCourseDesc] = useState('');

  useEffect(() => {
    void api
      .builderListTeachers()
      .then((res) => setTeachers(res.items))
      .catch(() => setTeachers([]));
  }, []);

  const loadSubjectIntoForm = async (s: CatalogSubject | null) => {
    setEditingSubject(s);
    setTitle(s?.title ?? '');
    setCode(s?.code ?? '');
    setDescription(s?.description ?? '');
    setDegreeId(s?.degree_program_id ?? '');
    setAccentColor(s?.accent_color ?? '#58CC02');
    if (s) {
      try {
        const res = await api.builderGetSubjectTeachers(s.id);
        setAssignedTeacherIds(res.items.map((t) => t.id));
      } catch {
        setAssignedTeacherIds([]);
      }
    } else {
      setAssignedTeacherIds([]);
    }
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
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
        });
        onNotify('Disciplina atualizada.');
      } else {
        const created = await api.builderCreateSubject({
          title: title.trim(),
          code: code.trim(),
          description: description.trim(),
          accent_color: accentColor,
        });
        if (degreeId) {
          await api.builderUpdateSubject(created.id, { degree_program_id: degreeId });
        }
        subjectId = created.id;
        onSelectSubject(created.id);
        onNotify('Disciplina criada!');
      }
      if (subjectId && canPublish) {
        await api.builderSetSubjectTeachers(subjectId, assignedTeacherIds);
      }
      await onRefresh();
      await loadSubjectIntoForm(null);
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
      setEditingCourse(null);
      setCourseTitle('');
      setCourseCode('');
      setCourseDesc('');
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Catálogo de Cursos e Disciplinas"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
    >
      <Card className="flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden p-0">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-black text-slate-900">Cursos & Disciplinas</h2>
            <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-extrabold">
              <button
                type="button"
                onClick={() => setTab('subjects')}
                className={`rounded-lg px-3 py-1 cursor-pointer ${
                  tab === 'subjects' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                }`}
              >
                Disciplinas ({catalog.subjects.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('courses')}
                className={`rounded-lg px-3 py-1 cursor-pointer ${
                  tab === 'courses' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                }`}
              >
                Cursos ({catalog.degree_programs.length})
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar catálogo"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 overflow-y-auto md:grid-cols-12">
          {tab === 'subjects' ? (
            <>
              <div className="space-y-2 border-b border-slate-200 p-5 md:col-span-6 md:border-r md:border-b-0">
                <div className="flex items-center justify-between pb-1">
                  <p className="text-xs font-black uppercase text-slate-500">Disciplinas</p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void loadSubjectIntoForm(null)}
                  >
                    <Plus className="h-3.5 w-3.5" /> Nova
                  </Button>
                </div>
                {catalog.subjects.map((s) => (
                  <div
                    key={s.id}
                    className={`rounded-2xl border p-3 transition ${
                      s.id === activeSubjectId
                        ? 'border-[#58CC02] bg-[#58CC02]/5'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSubject(s.id);
                          onClose();
                        }}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <BookOpen className="h-4 w-4 shrink-0 text-[#58CC02]" />
                          <span className="truncate text-sm font-black text-slate-900">
                            {s.title}
                          </span>
                          {s.code && <Badge tone="neutral">{s.code}</Badge>}
                        </div>
                        <p className="mt-1 text-[11px] font-semibold text-slate-500">
                          {s.lesson_count} lições • {s.activity_count} atividades • {s.status}
                        </p>
                      </button>
                      <div className="flex shrink-0 gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void loadSubjectIntoForm(s)}
                        >
                          Editar
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          title="Duplicar disciplina"
                          onClick={async () => {
                            await api.builderDuplicate('subject', s.id);
                            await onRefresh();
                            onNotify('Disciplina duplicada como rascunho!');
                          }}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                        {canPublish &&
                          (s.status === 'archived' ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              title="Restaurar"
                              onClick={async () => {
                                await api.builderRestoreSubject(s.id);
                                await onRefresh();
                                onNotify('Disciplina restaurada para rascunho.');
                              }}
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </Button>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              title="Arquivar"
                              onClick={async () => {
                                await api.editorialAction('subject', s.id, 'archive');
                                await onRefresh();
                                onNotify('Disciplina arquivada.');
                              }}
                            >
                              <Archive className="h-3.5 w-3.5 text-slate-400" />
                            </Button>
                          ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleSaveSubject} className="space-y-3.5 p-5 md:col-span-6">
                <p className="text-xs font-black uppercase text-slate-500">
                  {editingSubject ? 'Editar disciplina' : 'Nova disciplina'}
                </p>
                <label className="block space-y-1">
                  <span className="text-xs font-extrabold text-slate-600">Nome *</span>
                  <Input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ex.: Cálculo I, Direito Civil..."
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-extrabold text-slate-600">Código</span>
                    <Input
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder="MAT101"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-extrabold text-slate-600">Cor de destaque</span>
                    <Input
                      type="color"
                      value={accentColor}
                      onChange={(e) => setAccentColor(e.target.value)}
                      className="h-11 p-1"
                    />
                  </label>
                </div>
                <label className="block space-y-1">
                  <span className="text-xs font-extrabold text-slate-600">Curso vinculado</span>
                  <select
                    value={degreeId}
                    onChange={(e) => setDegreeId(e.target.value)}
                    className="min-h-11 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-sm font-bold"
                  >
                    <option value="">Sem curso específico (catálogo geral)</option>
                    {catalog.degree_programs.map((dp) => (
                      <option key={dp.id} value={dp.id}>
                        {dp.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-extrabold text-slate-600">Descrição</span>
                  <Textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </label>
                {canPublish && teachers.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="flex items-center gap-1.5 text-xs font-extrabold text-slate-600">
                      <Users className="h-3.5 w-3.5" /> Professores responsáveis
                    </span>
                    <div className="max-h-28 space-y-1 overflow-y-auto rounded-2xl border border-slate-200 p-2">
                      {teachers.map((t) => {
                        const checked = assignedTeacherIds.includes(t.id);
                        return (
                          <label
                            key={t.id}
                            className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer"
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
                            <span>{t.full_name}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="submit" variant="brand" disabled={busy}>
                    {busy ? 'Salvando...' : editingSubject ? 'Salvar disciplina' : 'Criar disciplina'}
                  </Button>
                </div>
              </form>
            </>
          ) : (
            <>
              <div className="space-y-2 border-b border-slate-200 p-5 md:col-span-6 md:border-r md:border-b-0">
                <div className="flex items-center justify-between pb-1">
                  <p className="text-xs font-black uppercase text-slate-500">Cursos de Graduação</p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setEditingCourse(null);
                      setCourseTitle('');
                      setCourseCode('');
                      setCourseDesc('');
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" /> Novo
                  </Button>
                </div>
                {catalog.degree_programs.map((dp) => (
                  <div
                    key={dp.id}
                    className="flex items-center justify-between rounded-2xl border border-slate-200 p-3"
                  >
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-sm font-black text-slate-900">
                        <GraduationCap className="h-4 w-4 text-[#58CC02]" />
                        <span className="truncate">{dp.title}</span>
                      </p>
                      {dp.code && (
                        <p className="text-[11px] font-semibold text-slate-500">{dp.code}</p>
                      )}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEditingCourse(dp);
                        setCourseTitle(dp.title);
                        setCourseCode(dp.code);
                        setCourseDesc(dp.description);
                      }}
                    >
                      Editar
                    </Button>
                  </div>
                ))}
              </div>
              <form onSubmit={handleSaveCourse} className="space-y-3.5 p-5 md:col-span-6">
                <p className="text-xs font-black uppercase text-slate-500">
                  {editingCourse ? 'Editar curso' : 'Novo curso'}
                </p>
                <label className="block space-y-1">
                  <span className="text-xs font-extrabold text-slate-600">Nome do curso *</span>
                  <Input
                    required
                    value={courseTitle}
                    onChange={(e) => setCourseTitle(e.target.value)}
                    placeholder="Ex.: Engenharia de Software"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-extrabold text-slate-600">Código</span>
                  <Input
                    value={courseCode}
                    onChange={(e) => setCourseCode(e.target.value)}
                    placeholder="ENG-SW"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-extrabold text-slate-600">Descrição</span>
                  <Textarea
                    rows={3}
                    value={courseDesc}
                    onChange={(e) => setCourseDesc(e.target.value)}
                  />
                </label>
                <div className="flex justify-end pt-2">
                  <Button type="submit" variant="brand" disabled={busy}>
                    {busy ? 'Salvando...' : editingCourse ? 'Salvar curso' : 'Criar curso'}
                  </Button>
                </div>
              </form>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
