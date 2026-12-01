import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  BookOpen,
  Building2,
  GraduationCap,
  Loader2,
  Mail,
  Plug,
  Sparkles,
  Users,
} from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { api } from '@/api/endpoints';
import { Badge, Card } from '@/components/ui/Card';

const ROLE_COLORS: Record<string, string> = {
  student: '#58CC02',
  teacher: '#1CB0F6',
  org_admin: '#A855F7',
  platform_admin: '#F59E0B',
};

export function AdminDashboardView({
  onNavigate,
}: {
  onNavigate: (section: string) => void;
}) {
  const [days, setDays] = useState(30);

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'dashboard', days],
    queryFn: () => api.adminGetDashboard({ days }),
  });

  if (isLoading || !data) {
    return (
      <Card className="flex items-center justify-center gap-2 py-12 text-sm font-bold text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando indicadores administrativos...
      </Card>
    );
  }

  const { kpis, users_by_role, recent_activities, ai_status, integrations_status } = data;
  const chartData = users_by_role.filter((item) => item.count > 0);

  return (
    <div className="space-y-5">
      {/* Header + period selector */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-black text-slate-900">Visão geral da Administração</h2>
          <p className="text-sm font-semibold text-slate-500">
            Indicadores reais consolidados diretamente do banco de dados.
          </p>
        </div>

        <select
          aria-label="Período dos indicadores"
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          className="min-h-10 w-full rounded-2xl border-2 border-slate-200 bg-white px-3.5 text-xs font-extrabold text-slate-700 sm:w-auto"
        >
          <option value={7}>Últimos 7 dias</option>
          <option value={30}>Últimos 30 dias</option>
          <option value={90}>Últimos 90 dias</option>
          <option value={0}>Todo o período</option>
        </select>
      </div>

      {/* 4 Primary KPI Cards — 1 col mobile / 2 col sm / 4 col lg */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="space-y-1.5 p-4">
          <div className="flex items-center justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#58CC02]/15 text-[#3B8B00]">
              <Users className="h-5 w-5" aria-hidden="true" />
            </div>
            <Badge tone="brand">+{kpis.new_users_period}</Badge>
          </div>
          <p className="text-2xl font-black text-slate-900">{kpis.total_users}</p>
          <p className="text-xs font-extrabold text-slate-500">Usuários</p>
          <p className="text-[11px] font-semibold text-slate-400">
            {kpis.active_users} ativos • {kpis.suspended_users} suspensos
          </p>
        </Card>

        <Card className="space-y-1.5 p-4">
          <div className="flex items-center justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-purple-100 text-purple-700">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <Badge tone="purple">+{kpis.recent_organizations}</Badge>
          </div>
          <p className="text-2xl font-black text-slate-900">{kpis.total_organizations}</p>
          <p className="text-xs font-extrabold text-slate-500">Instituições</p>
          <p className="text-[11px] font-semibold text-slate-400">Tenants isolados</p>
        </Card>

        <Card className="space-y-1.5 p-4">
          <div className="flex items-center justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#1CB0F6]/15 text-[#0C6E9E]">
              <GraduationCap className="h-5 w-5" aria-hidden="true" />
            </div>
            <Badge tone="sky">{kpis.published_courses} pub.</Badge>
          </div>
          <p className="text-2xl font-black text-slate-900">{kpis.total_courses}</p>
          <p className="text-xs font-extrabold text-slate-500">Cursos</p>
          <p className="text-[11px] font-semibold text-slate-400">
            {kpis.total_subjects} disciplinas ({kpis.published_subjects} pub.)
          </p>
        </Card>

        <Card className="space-y-1.5 p-4">
          <div className="flex items-center justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
              <BookOpen className="h-5 w-5" aria-hidden="true" />
            </div>
            <Badge tone="gold">{kpis.published_lessons} pub.</Badge>
          </div>
          <p className="text-2xl font-black text-slate-900">{kpis.total_lessons}</p>
          <p className="text-xs font-extrabold text-slate-500">Lições</p>
          <p className="text-[11px] font-semibold text-slate-400">Catálogo acadêmico</p>
        </Card>
      </div>

      {/* Operational strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="flex items-center justify-between gap-3 p-3.5">
          <div className="flex items-center gap-2.5">
            <Mail className="h-4 w-4 text-amber-600" aria-hidden="true" />
            <div className="text-xs">
              <p className="font-black text-slate-900">{kpis.pending_invites} convite(s)</p>
              <p className="font-semibold text-slate-500">Pendentes de ativação</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('users')}
            className="text-xs font-extrabold text-[#1899D6] hover:underline cursor-pointer"
          >
            Ver →
          </button>
        </Card>

        <Card className="flex items-center justify-between gap-3 p-3.5">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-4 w-4 text-[#1CB0F6]" aria-hidden="true" />
            <div className="text-xs">
              <p className="font-black text-slate-900">
                Ganso IA:{' '}
                {ai_status.active_provider !== 'local'
                  ? ai_status.active_provider.toUpperCase()
                  : 'Local'}
              </p>
              <p className="font-semibold text-slate-500">
                {ai_status.configured_count} chave(s) salva(s)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('ai')}
            className="text-xs font-extrabold text-[#1899D6] hover:underline cursor-pointer"
          >
            Configurar →
          </button>
        </Card>

        <Card className="flex items-center justify-between gap-3 p-3.5">
          <div className="flex items-center gap-2.5">
            <Plug className="h-4 w-4 text-purple-600" aria-hidden="true" />
            <div className="text-xs">
              <p className="font-black text-slate-900">Integrações</p>
              <p className="font-semibold text-slate-500">
                {integrations_status.map((i) => i.label).join(', ')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('integrations')}
            className="text-xs font-extrabold text-[#1899D6] hover:underline cursor-pointer"
          >
            Abrir →
          </button>
        </Card>
      </div>

      {/* Bottom 2-column panel: Users by Role Donut + Recent Activities */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="space-y-4 p-5">
          <h3 className="text-sm font-black text-slate-900">Usuários por perfil</h3>
          <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-[170px_minmax(0,1fr)]">
            <div className="relative mx-auto h-40 w-40">
              {chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={chartData}
                      dataKey="count"
                      nameKey="label"
                      innerRadius={48}
                      outerRadius={72}
                      paddingAngle={2}
                    >
                      {chartData.map((entry) => (
                        <Cell
                          key={entry.role}
                          fill={ROLE_COLORS[entry.role] || '#94A3B8'}
                        />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center rounded-full border-4 border-slate-100 text-xs font-bold text-slate-400">
                  Sem dados
                </div>
              )}
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xl font-black text-slate-900">{kpis.total_users}</span>
                <span className="text-[10px] font-bold text-slate-500">Usuários</span>
              </div>
            </div>

            <div className="space-y-2">
              {users_by_role.map((item) => {
                const pct =
                  kpis.total_users > 0 ? Math.round((item.count / kpis.total_users) * 100) : 0;
                return (
                  <div key={item.role} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 font-bold text-slate-700">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: ROLE_COLORS[item.role] || '#94A3B8' }}
                      />
                      {item.label}
                    </span>
                    <span className="font-black text-slate-900">
                      {item.count} <span className="font-semibold text-slate-400">({pct}%)</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </Card>

        <Card className="space-y-3 p-5">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-black text-slate-900">
              <Activity className="h-4 w-4 text-[#1CB0F6]" aria-hidden="true" />
              Atividades recentes
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="text-xs font-extrabold text-[#1899D6] hover:underline cursor-pointer"
            >
              Ver todas
            </button>
          </div>

          {recent_activities.length === 0 ? (
            <p className="py-6 text-center text-xs font-semibold text-slate-500">
              Nenhuma atividade registrada ainda.
            </p>
          ) : (
            <div className="space-y-2">
              {recent_activities.slice(0, 6).map((act) => (
                <div
                  key={act.id}
                  className="flex items-start justify-between gap-2 rounded-2xl bg-slate-50 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-black text-slate-800">{act.action}</p>
                    <p className="truncate text-[11px] font-semibold text-slate-500">
                      {act.actor_name} • {act.resource_type}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] font-semibold text-slate-400">
                    {new Date(act.created_at).toLocaleDateString('pt-BR')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
