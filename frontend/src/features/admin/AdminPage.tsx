import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  ChevronRight,
  FileSearch,
  LayoutDashboard,
  Plug,
  Server,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { AdminAISettingsView } from '@/features/admin/AdminAISettingsView';
import { AdminAuditView } from '@/features/admin/AdminAuditView';
import { AdminDashboardView } from '@/features/admin/AdminDashboardView';
import { AdminGamificationView } from '@/features/admin/AdminGamificationView';
import { AdminIntegrationsView } from '@/features/admin/AdminIntegrationsView';
import { AdminOrganizationsView } from '@/features/admin/AdminOrganizationsView';
import { AdminPlatformSettingsView } from '@/features/admin/AdminPlatformSettingsView';
import { AdminUsersView } from '@/features/admin/AdminUsersView';
import { cn } from '@/lib/utils';
import { isPlatformAdmin, useAuthStore } from '@/stores/authStore';

type AdminSectionId =
  | 'overview'
  | 'users'
  | 'organizations'
  | 'gamification'
  | 'ai'
  | 'integrations'
  | 'settings'
  | 'audit';

interface AdminNavItem {
  id: AdminSectionId;
  title: string;
  description: string;
  icon: typeof LayoutDashboard;
  platformAdminOnly?: boolean;
}

const ADMIN_SECTIONS: AdminNavItem[] = [
  {
    id: 'overview',
    title: 'Visão geral',
    description: 'Dashboard real com indicadores, perfis e atividades',
    icon: LayoutDashboard,
  },
  {
    id: 'users',
    title: 'Usuários',
    description: 'Cadastro, convites, papéis, instituições e acesso',
    icon: Users,
  },
  {
    id: 'organizations',
    title: 'Instituições',
    description: 'Gestão multi-tenant, cursos, membros e configurações',
    icon: Building2,
  },
  {
    id: 'gamification',
    title: 'Gamificação',
    description: 'Regras de XP, níveis, streak e conquistas',
    icon: Trophy,
    platformAdminOnly: true,
  },
  {
    id: 'ai',
    title: 'Inteligência Artificial',
    description: 'Ganso IA: OpenAI, Gemini, DeepSeek e validação',
    icon: Sparkles,
    platformAdminOnly: true,
  },
  {
    id: 'integrations',
    title: 'Integrações',
    description: 'Kiwify (comercial), SMTP e armazenamento externo',
    icon: Plug,
    platformAdminOnly: true,
  },
  {
    id: 'settings',
    title: 'Configurações',
    description: 'Central categorizada de políticas da plataforma',
    icon: Server,
    platformAdminOnly: true,
  },
  {
    id: 'audit',
    title: 'Auditoria',
    description: 'Trilha filtrável de eventos administrativos e segurança',
    icon: FileSearch,
  },
];

export function AdminPage() {
  const { section } = useParams<{ section?: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const canManagePlatform = isPlatformAdmin(user);

  const allowedSections = ADMIN_SECTIONS.filter(
    (item) => !item.platformAdminOnly || canManagePlatform,
  );
  const allowedIds = new Set(allowedSections.map((s) => s.id));
  const hasExplicitSection = Boolean(section && allowedIds.has(section as AdminSectionId));
  const activeSection: AdminSectionId = hasExplicitSection
    ? (section as AdminSectionId)
    : 'overview';

  const handleNavigate = (next: string) => {
    navigate(`/admin/${next}`);
  };

  const renderSection = (id: AdminSectionId) => {
    switch (id) {
      case 'users':
        return <AdminUsersView />;
      case 'organizations':
        return <AdminOrganizationsView />;
      case 'gamification':
        return canManagePlatform ? (
          <AdminGamificationView />
        ) : (
          <AdminDashboardView onNavigate={handleNavigate} />
        );
      case 'ai':
        return canManagePlatform ? (
          <AdminAISettingsView />
        ) : (
          <AdminDashboardView onNavigate={handleNavigate} />
        );
      case 'integrations':
        return canManagePlatform ? (
          <AdminIntegrationsView />
        ) : (
          <AdminDashboardView onNavigate={handleNavigate} />
        );
      case 'settings':
        return canManagePlatform ? (
          <AdminPlatformSettingsView />
        ) : (
          <AdminDashboardView onNavigate={handleNavigate} />
        );
      case 'audit':
        return <AdminAuditView />;
      case 'overview':
      default:
        return <AdminDashboardView onNavigate={handleNavigate} />;
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#1CB0F6] text-white">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-slate-900">Administração</h1>
            <p className="text-xs font-bold text-slate-500">
              Central SaaS de usuários, instituições, gamificação, IA, integrações e auditoria.
            </p>
          </div>
        </div>
        <Badge tone="sky">{canManagePlatform ? 'Admin da Plataforma' : 'Admin Institucional'}</Badge>
      </div>

      {/* MOBILE VIEW (< md): clean vertical list at /admin OR focused sub-screen at /admin/:section */}
      <div className="md:hidden">
        {!hasExplicitSection ? (
          <div className="space-y-2.5" aria-label="Menu da Administração">
            {allowedSections.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(`/admin/${item.id}`)}
                  className="flex min-h-16 w-full items-center gap-3.5 rounded-3xl border-2 border-slate-200 bg-white p-4 text-left shadow-[0_2px_0_rgba(148,163,184,0.18)] transition hover:border-[#1CB0F6]/50 cursor-pointer"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#1CB0F6]/12 text-[#0C6E9E]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-black text-slate-900">{item.title}</p>
                    <p className="text-xs font-semibold text-slate-500">{item.description}</p>
                  </div>
                  <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        ) : (
          <div className="space-y-4">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => navigate('/admin')}
              className="-ml-2 px-2"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Voltar para Administração
            </Button>
            {renderSection(activeSection)}
          </div>
        )}
      </div>

      {/* DESKTOP / TABLET VIEW (md+): 2-column vertical menu + wide responsive content */}
      <div className="hidden gap-6 md:grid md:grid-cols-[240px_minmax(0,1fr)] md:items-start">
        <Card className="sticky top-20 space-y-1.5 p-2.5">
          <p className="px-3 pb-1 pt-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            Administração
          </p>
          <nav aria-label="Seções da Administração" className="space-y-1">
            {allowedSections.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => navigate(`/admin/${item.id}`)}
                  className={cn(
                    'flex min-h-11 w-full items-center gap-3 rounded-2xl border-2 px-3 py-2 text-left transition cursor-pointer',
                    isActive
                      ? 'border-[#1CB0F6]/40 bg-[#1CB0F6]/12 text-[#0C6E9E]'
                      : 'border-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate text-sm font-extrabold">{item.title}</span>
                </button>
              );
            })}
          </nav>
        </Card>

        <div className="min-w-0">{renderSection(activeSection)}</div>
      </div>
    </div>
  );
}
