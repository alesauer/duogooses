import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Building2, CheckCircle2, GraduationCap, Plus, Users } from 'lucide-react';
import { api } from '@/api/endpoints';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';

export function TeacherDashboardPage() {
  const queryClient = useQueryClient();
  const [selectedOrgId, setSelectedOrgId] = useState<string>('');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [newClassName, setNewClassName] = useState('');
  const [newClassCode, setNewClassCode] = useState('');
  const [enrollEmail, setEnrollEmail] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const { data: orgsData } = useQuery({
    queryKey: ['organizations'],
    queryFn: () => api.listOrganizations(),
  });
  const orgs = orgsData?.items ?? [];
  const activeOrgId = selectedOrgId || orgs[0]?.id || '';

  const { data: overview } = useQuery({
    queryKey: ['analytics', 'overview', activeOrgId],
    queryFn: () => api.getAnalyticsOverview(activeOrgId || undefined),
  });

  const { data: classesData } = useQuery({
    queryKey: ['organizations', activeOrgId, 'classes'],
    queryFn: () => api.listClasses(activeOrgId),
    enabled: Boolean(activeOrgId),
  });
  const classes = classesData?.items ?? [];
  const activeClassId = selectedClassId || classes[0]?.id || '';

  const { data: classReport } = useQuery({
    queryKey: ['analytics', 'class', activeClassId],
    queryFn: () => api.getClassReport(activeClassId),
    enabled: Boolean(activeClassId),
  });

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId || !newClassName.trim() || !newClassCode.trim()) return;
    await api.createClass(activeOrgId, {
      name: newClassName.trim(),
      code: newClassCode.trim(),
      term: '2026.2',
    });
    setNewClassName('');
    setNewClassCode('');
    await queryClient.invalidateQueries({ queryKey: ['organizations', activeOrgId, 'classes'] });
    flash('Turma criada com sucesso!');
  };

  const handleEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId || !activeClassId || !enrollEmail.trim()) return;
    try {
      await api.enrollStudent(activeOrgId, activeClassId, enrollEmail.trim());
      setEnrollEmail('');
      await queryClient.invalidateQueries({ queryKey: ['analytics', 'class', activeClassId] });
      await queryClient.invalidateQueries({ queryKey: ['organizations', activeOrgId, 'classes'] });
      flash('Estudante matriculado na turma!');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Erro ao matricular estudante.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-black text-slate-900">
            <BarChart3 className="h-6 w-6 text-[#1CB0F6]" aria-hidden="true" /> Painel Docente &
            Institucional
          </h1>
          <p className="text-sm font-semibold text-slate-500">
            Acompanhe engajamento, precisão, domínio por competência e turmas isoladas por
            organização.
          </p>
        </div>

        {orgs.length > 0 && (
          <select
            aria-label="Filtrar por organização"
            value={activeOrgId}
            onChange={(e) => {
              setSelectedOrgId(e.target.value);
              setSelectedClassId('');
            }}
            className="min-h-11 rounded-2xl border-2 border-slate-200 bg-white px-3.5 text-sm font-extrabold text-slate-800"
          >
            {orgs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {notice && (
        <div
          role="status"
          className="rounded-2xl border-2 border-[#58CC02] bg-[#58CC02]/15 px-4 py-2.5 text-sm font-extrabold text-[#2E7200]"
        >
          {notice}
        </div>
      )}

      {/* KPIs */}
      {overview && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card className="p-4">
            <p className="text-xs font-extrabold uppercase text-slate-500">Alunos ativos (14d)</p>
            <p className="mt-1 text-3xl font-black text-slate-900">
              {overview.kpis.active_learners_14d}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-extrabold uppercase text-slate-500">Tentativas (14d)</p>
            <p className="mt-1 text-3xl font-black text-[#1CB0F6]">{overview.kpis.attempts_14d}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-extrabold uppercase text-slate-500">Precisão média</p>
            <p className="mt-1 text-3xl font-black text-[#58CC02]">
              {overview.kpis.accuracy_pct_14d}%
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-extrabold uppercase text-slate-500">Em revisão editorial</p>
            <p className="mt-1 text-3xl font-black text-[#D9A700]">
              {overview.kpis.pending_review_count}
            </p>
          </Card>
        </div>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="text-base font-black text-slate-900">Atividade diária (últimos 14 dias)</h2>
          <div className="h-64 w-full">
            {overview && overview.daily_trend.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={overview.daily_trend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="attempts" name="Tentativas" fill="#1CB0F6" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="correct" name="Acertos" fill="#58CC02" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs font-bold text-slate-400">
                Ainda não há tentativas registradas no período.
              </div>
            )}
          </div>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-base font-black text-slate-900">Domínio médio por competência</h2>
          <div className="h-64 w-full">
            {overview && overview.competency_mastery.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={overview.competency_mastery} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="code" width={72} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar
                    dataKey="avg_mastery_pct"
                    name="Domínio (%)"
                    fill="#58CC02"
                    radius={[0, 6, 6, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs font-bold text-slate-400">
                Competências aparecerão aqui assim que estudantes praticarem.
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Editorial Review Queue */}
      {overview && overview.review_queue.length > 0 && (
        <Card className="space-y-3">
          <h2 className="text-base font-black text-slate-900">Fila de Revisão Editorial</h2>
          <div className="space-y-2">
            {overview.review_queue.map((item) => (
              <div
                key={item.lesson_id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 p-3"
              >
                <div>
                  <p className="text-sm font-extrabold text-slate-900">{item.title}</p>
                  <p className="text-xs font-semibold text-slate-500">
                    Atualizada em {new Date(item.updated_at).toLocaleString('pt-BR')}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="gold"
                    size="sm"
                    onClick={async () => {
                      await api.editorialAction('lesson', item.lesson_id, 'approve');
                      await api.editorialAction('lesson', item.lesson_id, 'publish');
                      await queryClient.invalidateQueries({ queryKey: ['analytics'] });
                      flash(`Lição '${item.title}' aprovada e publicada!`);
                    }}
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Aprovar e publicar
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Classes & Enrollments */}
      {activeOrgId && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-black text-slate-900">
              <Building2 className="h-5 w-5 text-[#58CC02]" aria-hidden="true" /> Turmas e
              Desempenho Institucional
            </h2>
          </div>

          <form onSubmit={handleCreateClass} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Input
              placeholder="Nome da turma (ex.: Turma A)"
              value={newClassName}
              onChange={(e) => setNewClassName(e.target.value)}
            />
            <Input
              placeholder="Código (ex.: EST-2026A)"
              value={newClassCode}
              onChange={(e) => setNewClassCode(e.target.value)}
            />
            <Button type="submit" variant="sky">
              <Plus className="h-4 w-4" aria-hidden="true" /> Criar turma
            </Button>
          </form>

          {classes.length > 0 && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {classes.map((cls) => (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => setSelectedClassId(cls.id)}
                    className={`flex items-center gap-2 rounded-2xl border-2 px-3.5 py-2 text-xs font-extrabold transition cursor-pointer ${
                      cls.id === activeClassId
                        ? 'border-[#1CB0F6] bg-[#1CB0F6]/12 text-[#0C6E9E]'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    <GraduationCap className="h-4 w-4" aria-hidden="true" />
                    <span>{cls.name}</span>
                    <Badge tone="neutral">{cls.student_count}</Badge>
                  </button>
                ))}
              </div>

              {activeClassId && (
                <form onSubmit={handleEnroll} className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    type="email"
                    placeholder="E-mail do estudante para matricular nesta turma..."
                    value={enrollEmail}
                    onChange={(e) => setEnrollEmail(e.target.value)}
                  />
                  <Button type="submit" variant="brand" size="sm">
                    <Users className="h-4 w-4" aria-hidden="true" /> Matricular
                  </Button>
                </form>
              )}

              {classReport && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b-2 border-slate-200 text-slate-500 uppercase">
                        <th className="py-2 pr-3">Estudante</th>
                        <th className="py-2 px-3">Lições</th>
                        <th className="py-2 px-3">Tentativas</th>
                        <th className="py-2 px-3">Precisão</th>
                        <th className="py-2 px-3">Domínio médio</th>
                        <th className="py-2 pl-3">XP</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-bold text-slate-800">
                      {classReport.students.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-slate-400">
                            Nenhum estudante matriculado nesta turma ainda.
                          </td>
                        </tr>
                      ) : (
                        classReport.students.map((st) => (
                          <tr key={st.user_id}>
                            <td className="py-2.5 pr-3">
                              <p className="font-extrabold text-slate-900">{st.full_name}</p>
                              <p className="text-[11px] font-semibold text-slate-500">{st.email}</p>
                            </td>
                            <td className="py-2.5 px-3">{st.completed_lessons}</td>
                            <td className="py-2.5 px-3">{st.attempts}</td>
                            <td className="py-2.5 px-3">{st.accuracy_pct}%</td>
                            <td className="py-2.5 px-3">
                              <Badge tone="brand">{st.avg_mastery_pct}%</Badge>
                            </td>
                            <td className="py-2.5 pl-3">{st.total_xp} XP</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
