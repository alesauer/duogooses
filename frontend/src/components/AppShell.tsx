import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CloudOff, RefreshCw, Zap } from 'lucide-react';
import { useOnlineStatus } from '@/adapters/connectivity';
import { api } from '@/api/endpoints';
import { APP_NAME } from '@/lib/utils';
import { isAdminPublisher, isAuthorUser, useAuthStore } from '@/stores/authStore';
import { useOfflineStore } from '@/stores/offlineStore';
import { StreakWidget } from './learning-ui/GamificationWidgets';
import { BottomNavigation, ResponsiveSidebar } from './learning-ui/Navigation';

export function AppShell() {
  const location = useLocation();
  const isFullWidthStudio = location.pathname.startsWith('/builder');
  const isWideAdmin = location.pathname.startsWith('/admin');
  const user = useAuthStore((s) => s.user);
  const online = useOnlineStatus();
  const queryClient = useQueryClient();
  const hydrateForUser = useOfflineStore((s) => s.hydrateForUser);
  const queuedCount = useOfflineStore((s) => s.queuedEvents.length);
  const isSyncing = useOfflineStore((s) => s.isSyncing);
  const syncNow = useOfflineStore((s) => s.syncNow);

  const isAuthor = isAuthorUser(user);
  const isAdmin = isAdminPublisher(user);

  const { data: gamification } = useQuery({
    queryKey: ['gamification', 'me'],
    queryFn: () => api.getMyGamification(),
    enabled: Boolean(user) && online,
    staleTime: 30_000,
  });

  useEffect(() => {
    if (user?.id) {
      void hydrateForUser(user.id);
    }
  }, [user?.id, hydrateForUser]);

  // Automatically flush queued offline events when connectivity returns
  useEffect(() => {
    if (online && user?.id && queuedCount > 0 && !isSyncing) {
      void syncNow(user.id).then(() => {
        void queryClient.invalidateQueries({ queryKey: ['gamification'] });
        void queryClient.invalidateQueries({ queryKey: ['progress'] });
        void queryClient.invalidateQueries({ queryKey: ['mastery'] });
      });
    }
  }, [online, user?.id, queuedCount, isSyncing, syncNow, queryClient]);

  return (
    <div className="flex min-h-dvh bg-[#F7F8F5]">
      <ResponsiveSidebar isAuthor={isAuthor} isAdmin={isAdmin} />

      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className="sticky top-0 z-30 border-b-2 border-slate-200/90 bg-white/95 px-4 py-2.5 backdrop-blur"
          style={{ paddingTop: 'max(0.625rem, env(safe-area-inset-top))' }}
        >
          <div
            className={
              isFullWidthStudio
                ? 'flex w-full max-w-none items-center justify-between gap-3'
                : isWideAdmin
                  ? 'mx-auto flex max-w-7xl items-center justify-between gap-3'
                  : 'mx-auto flex max-w-5xl items-center justify-between gap-3'
            }
          >
            <div className="flex items-center gap-2 md:hidden">
              <img src="/icons/icon.svg" alt="" className="h-8 w-8 rounded-xl" />
              <span className="text-lg font-black tracking-tight text-[#58CC02]">{APP_NAME}</span>
            </div>

            <div className="hidden text-sm font-extrabold text-slate-600 md:block">
              Olá, <span className="text-slate-900">{user?.full_name.split(' ')[0]}</span>!
            </div>

            <div className="flex items-center gap-2">
              {!online && (
                <span className="inline-flex items-center gap-1 rounded-2xl border-2 border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-black text-amber-800">
                  <CloudOff className="h-3.5 w-3.5" aria-hidden="true" /> Offline
                </span>
              )}

              {queuedCount > 0 && (
                <button
                  type="button"
                  disabled={!online || isSyncing}
                  onClick={() => user?.id && void syncNow(user.id)}
                  className="inline-flex items-center gap-1 rounded-2xl border-2 border-[#1CB0F6] bg-[#1CB0F6]/10 px-2.5 py-1 text-xs font-black text-[#0C6E9E] cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
                  {queuedCount} pendente{queuedCount > 1 ? 's' : ''}
                </button>
              )}

              {gamification && (
                <>
                  <StreakWidget streak={gamification.streak} compact />
                  <div className="inline-flex items-center gap-1 rounded-2xl border-2 border-[#FFC800]/60 bg-[#FFC800]/15 px-3 py-1.5 text-sm font-black text-[#855C00]">
                    <Zap className="h-4 w-4 fill-[#FFC800] text-[#D9A700]" aria-hidden="true" />
                    <span>{gamification.total_xp}</span>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main
          className={
            isFullWidthStudio
              ? 'flex min-h-0 w-full max-w-none min-w-0 flex-1 flex-col p-0 pb-16 md:pb-0'
              : isWideAdmin
                ? 'mx-auto w-full max-w-7xl flex-1 px-4 py-5 pb-24 md:px-8 md:py-7 md:pb-10'
                : 'mx-auto w-full max-w-5xl flex-1 px-4 py-5 pb-24 md:px-8 md:py-7 md:pb-10'
          }
        >
          <Outlet />
        </main>
      </div>

      <BottomNavigation isAuthor={isAuthor} isAdmin={isAdmin} />
    </div>
  );
}
