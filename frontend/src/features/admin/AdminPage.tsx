import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Building2,
  ChevronRight,
  FileSearch,
  LayoutDashboard,
  Server,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { api } from '@/api/endpoints';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { AdminAISettingsView } from '@/features/admin/AdminAISettingsView';
import { AdminAuditView } from '@/features/admin/AdminAuditView';
import { AdminOrganizationsView } from '@/features/admin/AdminOrganizationsView';
import { AdminPlatformSettingsView } from '@/features/admin/AdminPlatformSettingsView';
import { AdminUsersView } from '@/features/admin/AdminUsersView';
import { cn } from '@/lib/utils';
import { isPlatformAdmin, useAuthStore } from '@/stores/authStore';

type AdminSectionId = 'overview' | 'ai' | 'users' | 'organizations' | 'settings' | 'audit';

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
    description: 'Resumo administrativo e atalhos rápidos',
    icon: LayoutDashboard,
  },
  {
    id: 'ai',
    title: 'Inteligência Artificial',
    description: 'Ganso IA: OpenAI, Gemini, DeepSeek e validação de chaves',
    icon: Sparkles,
    platformAdminOnly: true,
  },
  {
    id: 'users',
    title: 'Usuários e permissões',
    description: 'Contas cadastradas e papéis globais da plataforma',
    icon: Users,
    platformAdminOnly: true,
  },
  {
    id: 'organizations',
    title: 'Instituições',
    description: 'Gestão de organizações e isolamento multi-tenant',
    icon: Building2,
  },
  {
    id: 'settings',
    title: 'Configurações da plataforma',
    description: 'Governança global, segurança e integrações',
    icon: Server,
    platformAdminOnly: true,
  },
  {
    id: 'audit',
    title: 'Auditoria',
    description: 'Trilha de eventos administrativos e de segurança',
    icon: FileSearch,
  },
];

function AdminOverview({
  canManagePlatform,
  onNavigate,
}: {
  canManagePlatform: boolean;
  onNavigate: (id: AdminSectionId) => void;
}) {
  const { data: aiSettings } = useQuery({
    queryKey: ['ai', 'settings'],
    queryFn: () => api.getAISettings(),
    enabled: canManagePlatform,
  });

  const { data: orgsData } = useQuery({
    queryKey: ['organizations'],
    queryFn: () => api.listOrganizations(),
  });

  const visibleShortcuts = ADMIN_SECTIONS.filter(
    (s) => s.id !== 'overview' && (!s.platformAdminOnly || canManagePlatform),
  );

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-xl font-black text-slate-900">Visão geral da Administração</h2>
        <p className="text-sm font-semibold text-slate-500">
          Área separada do Perfil pessoal, restrita a administradores autorizados.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {canManagePlatform && (
          <Card className="space-y-1.5 p-4">
            <p className="text-xs font-extrabold uppercase text-slate-500">Ganso IA</p>
            <p className="text-lg font-black text-slate-900">
              {aiSettings?.active_provider && aiSettings.active_provider !== 'local'
                ? `${aiSettings.active_provider.toUpperCase()} (${aiSettings.active_model})`
                : 'Modo local pedagógico'}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('ai')}
              className="text-xs font-extrabold text-[#1899D6] hover:underline cursor-pointer"
            >
              Gerenciar provedores e chaves →
            </button>
          </Card>
        )}

        <Card className="space-y-1.5 p-4">
          <p className="text-xs font-extrabold uppercase text-slate-500">Instituições acessíveis</p>
          <p className="text-lg font-black text-slate-900">
            {orgsData?.items.length ?? 0}{' '}
            {(orgsData?.items.length ?? 0) === 1 ? 'instituição' : 'instituições'}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('organizations')}
            className="text-xs font-extrabold text-[#1899D6] hover:underline cursor-pointer"
          >
            Ver instituições →
          </button>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {visibleShortcuts.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className="flex min-h-16 items-center gap-3.5 rounded-3xl border-2 border-slate-200 bg-white p-4 text-left transition hover:border-[#1CB0F6]/50 cursor-pointer"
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
    </div>
  );
}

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

  const renderSection = (id: AdminSectionId) => {
    switch (id) {
      case 'ai':
        return canManagePlatform ? (
          <AdminAISettingsView />
        ) : (
          <AdminOverview
            canManagePlatform={false}
            onNavigate={(next) => navigate(`/admin/${next}`)}
          />
        );
      case 'users':
        return canManagePlatform ? (
          <AdminUsersView />
        ) : (
          <AdminOverview
            canManagePlatform={false}
            onNavigate={(next) => navigate(`/admin/${next}`)}
          />
        );
      case 'organizations':
        return <AdminOrganizationsView />;
      case 'settings':
        return canManagePlatform ? (
          <AdminPlatformSettingsView />
        ) : (
          <AdminOverview
            canManagePlatform={false}
            onNavigate={(next) => navigate(`/admin/${next}`)}
          />
        );
      case 'audit':
        return <AdminAuditView />;
      case 'overview':
      default:
        return (
          <AdminOverview
            canManagePlatform={canManagePlatform}
            onNavigate={(next) => navigate(`/admin/${next}`)}
          />
        );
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
              Configurações globais, Inteligência Artificial e governança da plataforma.
            </p>
          </div>
        </div>
        <Badge tone="sky">{canManagePlatform ? 'Admin da Plataforma' : 'Admin Institucional'}</Badge>
      </div>

      {/* MOBILE VIEW (< md): clean list menu at /admin OR focused sub-screen at /admin/:section */}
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

      {/* DESKTOP / TABLET VIEW (md+): 2-column vertical navigation + main panel */}
      <div className="hidden gap-6 md:grid md:grid-cols-[250px_minmax(0,1fr)] md:items-start">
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
                    'flex min-h-12 w-full items-center gap-3 rounded-2xl border-2 px-3 py-2.5 text-left transition cursor-pointer',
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

        <div className="min-w-0 max-w-4xl">{renderSection(activeSection)}</div>
      </div>
    </div>
  );
}
