import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ChevronRight,
  LogOut,
  ShieldCheck,
  Sliders,
  Trophy,
  User as UserIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { ProfileAccountSection } from '@/features/profile/ProfileAccountSection';
import { ProfileGamificationSection } from '@/features/profile/ProfileGamificationSection';
import { ProfilePreferencesSection } from '@/features/profile/ProfilePreferencesSection';
import { ProfilePrivacySection } from '@/features/profile/ProfilePrivacySection';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { useOfflineStore } from '@/stores/offlineStore';

type ProfileSectionId = 'account' | 'preferences' | 'gamification' | 'privacy';

interface ProfileNavEntry {
  id: ProfileSectionId;
  title: string;
  description: string;
  icon: typeof UserIcon;
}

const PROFILE_SECTIONS: ProfileNavEntry[] = [
  {
    id: 'account',
    title: 'Minha conta',
    description: 'Nome, foto, e-mail, dados da conta e senha',
    icon: UserIcon,
  },
  {
    id: 'preferences',
    title: 'Preferências',
    description: 'Meta diária, fuso horário, acessibilidade e sons',
    icon: Sliders,
  },
  {
    id: 'gamification',
    title: 'Gamificação',
    description: 'XP acumulado, nível, sequência e conquistas',
    icon: Trophy,
  },
  {
    id: 'privacy',
    title: 'Privacidade e segurança',
    description: 'Exportar dados (LGPD), sessões e encerramento',
    icon: ShieldCheck,
  },
];

function isValidSection(value: string | undefined): value is ProfileSectionId {
  return (
    value === 'account' ||
    value === 'preferences' ||
    value === 'gamification' ||
    value === 'privacy'
  );
}

export function ProfilePage() {
  const { section } = useParams<{ section?: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const resetOfflineMemory = useOfflineStore((s) => s.resetMemory);
  const queryClient = useQueryClient();

  const hasExplicitSection = isValidSection(section);
  const activeSection: ProfileSectionId = hasExplicitSection ? section : 'account';

  const handleLogout = async () => {
    await logout();
    resetOfflineMemory();
    queryClient.clear();
    navigate('/auth', { replace: true });
  };

  const renderSection = (id: ProfileSectionId) => {
    switch (id) {
      case 'preferences':
        return <ProfilePreferencesSection />;
      case 'gamification':
        return <ProfileGamificationSection />;
      case 'privacy':
        return <ProfilePrivacySection />;
      case 'account':
      default:
        return <ProfileAccountSection />;
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {user?.avatar_url ? (
            <img
              src={user.avatar_url}
              alt={`Avatar de ${user.full_name}`}
              className="h-12 w-12 shrink-0 rounded-2xl border-2 border-[#58CC02]/40 object-cover"
            />
          ) : (
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#58CC02] text-white">
              <UserIcon className="h-6 w-6" aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-black text-slate-900">Perfil</h1>
            <p className="truncate text-xs font-bold text-slate-500">
              {user?.full_name} • {user?.email}
            </p>
          </div>
        </div>

        <Button variant="outline" size="sm" onClick={handleLogout}>
          <LogOut className="h-4 w-4" aria-hidden="true" /> Sair da conta
        </Button>
      </div>

      {/* MOBILE VIEW (< md): clean list menu at /profile OR focused sub-screen at /profile/:section */}
      <div className="md:hidden">
        {!hasExplicitSection ? (
          <div className="space-y-2.5" aria-label="Menu do Perfil">
            {PROFILE_SECTIONS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(`/profile/${item.id}`)}
                  className="flex min-h-16 w-full items-center gap-3.5 rounded-3xl border-2 border-slate-200 bg-white p-4 text-left shadow-[0_2px_0_rgba(148,163,184,0.18)] transition hover:border-[#58CC02]/50 active:scale-[0.99] cursor-pointer"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#58CC02]/12 text-[#3B8B00]">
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
              onClick={() => navigate('/profile')}
              className="-ml-2 px-2"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Voltar para Perfil
            </Button>
            {renderSection(activeSection)}
          </div>
        )}
      </div>

      {/* DESKTOP / TABLET VIEW (md+): 2-column vertical tabs + focused content panel */}
      <div className="hidden gap-6 md:grid md:grid-cols-[240px_minmax(0,1fr)] md:items-start">
        <Card className="sticky top-20 space-y-1.5 p-2.5">
          <p className="px-3 pb-1 pt-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            Configurações pessoais
          </p>
          <nav aria-label="Seções do Perfil" className="space-y-1">
            {PROFILE_SECTIONS.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => navigate(`/profile/${item.id}`)}
                  className={cn(
                    'flex min-h-12 w-full items-center gap-3 rounded-2xl border-2 px-3 py-2.5 text-left transition cursor-pointer',
                    isActive
                      ? 'border-[#58CC02]/40 bg-[#58CC02]/12 text-[#2E7200]'
                      : 'border-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-extrabold">{item.title}</p>
                  </div>
                </button>
              );
            })}
          </nav>

          {user && user.roles.length > 0 && (
            <div className="border-t border-slate-100 px-3 pt-3 pb-1">
              <p className="text-[11px] font-extrabold uppercase text-slate-400">Perfil de acesso</p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {user.roles.map((r) => (
                  <Badge key={r} tone="sky" className="text-[10px]">
                    {r}
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </Card>

        <div className="min-w-0 max-w-3xl">{renderSection(activeSection)}</div>
      </div>
    </div>
  );
}
