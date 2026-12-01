import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  BarChart3,
  BookOpen,
  CloudDownload,
  Home,
  Layers,
  Menu,
  RotateCcw,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { APP_NAME, cn } from '@/lib/utils';
import { Mascot } from './Mascot';

interface NavItem {
  to: string;
  label: string;
  icon: typeof Home;
  authorOnly?: boolean;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Início', icon: Home },
  { to: '/learn', label: 'Estudar', icon: BookOpen },
  { to: '/review', label: 'Revisar', icon: RotateCcw },
  { to: '/builder', label: 'Builder', icon: Layers, authorOnly: true },
  { to: '/teacher', label: 'Docente', icon: BarChart3, authorOnly: true },
  { to: '/profile', label: 'Perfil', icon: User },
  { to: '/admin', label: 'Administração', icon: ShieldCheck, adminOnly: true },
];

function isVisibleForRole(item: NavItem, isAuthor: boolean, isAdmin: boolean): boolean {
  if (item.adminOnly && !isAdmin) return false;
  if (item.authorOnly && !isAuthor) return false;
  return true;
}

export function BottomNavigation({
  isAuthor,
  isAdmin = false,
}: {
  isAuthor: boolean;
  isAdmin?: boolean;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();

  const primaryItems = NAV_ITEMS.filter((i) => !i.authorOnly && !i.adminOnly);
  const secondaryItems = NAV_ITEMS.filter(
    (i) => (i.authorOnly || i.adminOnly) && isVisibleForRole(i, isAuthor, isAdmin),
  );
  const hasMoreMenu = secondaryItems.length > 0;
  const isSecondaryActive = secondaryItems.some((i) => location.pathname.startsWith(i.to));

  return (
    <>
      <nav
        aria-label="Navegação principal mobile"
        className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-slate-200 bg-white/95 backdrop-blur md:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <ul className="mx-auto flex max-w-lg items-center justify-around px-1.5 py-1.5">
          {primaryItems.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to} className="min-w-0 flex-1">
                <NavLink
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setDrawerOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1 text-[11px] font-extrabold transition',
                      isActive
                        ? 'bg-[#58CC02]/15 text-[#3B8B00]'
                        : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800',
                    )
                  }
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              </li>
            );
          })}

          {hasMoreMenu && (
            <li className="min-w-0 flex-1">
              <button
                type="button"
                aria-expanded={drawerOpen}
                aria-controls="mobile-more-drawer"
                onClick={() => setDrawerOpen((prev) => !prev)}
                className={cn(
                  'flex min-h-12 w-full flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1 text-[11px] font-extrabold transition cursor-pointer',
                  drawerOpen || isSecondaryActive
                    ? 'bg-[#1CB0F6]/15 text-[#0C6E9E]'
                    : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800',
                )}
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
                <span className="truncate">Mais</span>
              </button>
            </li>
          )}
        </ul>
      </nav>

      {/* Mobile Bottom Sheet Drawer for Builder, Docente, Administração & Downloads */}
      {drawerOpen && hasMoreMenu && (
        <div
          id="mobile-more-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Mais áreas da plataforma"
          className="fixed inset-0 z-50 flex items-end bg-slate-950/45 md:hidden"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="w-full rounded-t-3xl border-t-2 border-slate-200 bg-white p-5 shadow-2xl"
            style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <p className="text-base font-black text-slate-900">Mais áreas</p>
              <button
                type="button"
                aria-label="Fechar menu"
                onClick={() => setDrawerOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-2xl text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-2">
              {secondaryItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setDrawerOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex min-h-13 items-center gap-3 rounded-2xl border-2 px-4 py-3 text-sm font-extrabold transition',
                        isActive
                          ? 'border-[#1CB0F6]/40 bg-[#1CB0F6]/12 text-[#0C6E9E]'
                          : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100',
                      )
                    }
                  >
                    <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}

              <NavLink
                to="/learn/downloads"
                onClick={() => setDrawerOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-13 items-center gap-3 rounded-2xl border-2 px-4 py-3 text-sm font-extrabold transition',
                    isActive
                      ? 'border-[#58CC02]/40 bg-[#58CC02]/12 text-[#2E7200]'
                      : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100',
                  )
                }
              >
                <CloudDownload className="h-5 w-5 shrink-0 text-[#1CB0F6]" aria-hidden="true" />
                <span>Conteúdos baixados (Offline)</span>
              </NavLink>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function ResponsiveSidebar({
  isAuthor,
  isAdmin = false,
}: {
  isAuthor: boolean;
  isAdmin?: boolean;
}) {
  const items = NAV_ITEMS.filter((i) => isVisibleForRole(i, isAuthor, isAdmin));
  return (
    <aside
      aria-label="Navegação lateral"
      className="hidden w-64 shrink-0 border-r-2 border-slate-200 bg-white md:flex md:flex-col md:justify-between md:p-5"
    >
      <div className="space-y-6">
        <div className="flex items-center gap-3 px-2">
          <Mascot size="sm" mood="happy" />
          <div>
            <p className="text-xl font-black tracking-tight text-[#58CC02]">{APP_NAME}</p>
            <p className="text-[11px] font-bold text-slate-500">Graduação Gamificada</p>
          </div>
        </div>
        <nav className="space-y-1.5">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-12 items-center gap-3 rounded-2xl border-2 px-4 py-2.5 text-sm font-extrabold transition',
                    isActive
                      ? 'border-[#1CB0F6]/40 bg-[#1CB0F6]/12 text-[#0C6E9E]'
                      : 'border-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                  )
                }
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>
      <NavLink
        to="/learn/downloads"
        className="block rounded-2xl border-2 border-slate-100 bg-slate-50 p-3.5 text-xs font-semibold text-slate-500 transition hover:border-[#1CB0F6]/40 hover:bg-sky-50/40"
      >
        <p className="flex items-center gap-1.5 font-extrabold text-slate-700">
          <CloudDownload className="h-4 w-4 text-[#1CB0F6]" aria-hidden="true" />
          Conteúdos baixados
        </p>
        <p className="mt-1">
          Estude sem internet. O servidor valida suas respostas ao reconectar.
        </p>
      </NavLink>
    </aside>
  );
}
