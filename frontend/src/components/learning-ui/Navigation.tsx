import { NavLink } from 'react-router-dom';
import {
  BarChart3,
  BookOpen,
  Home,
  Layers,
  RotateCcw,
  User,
} from 'lucide-react';
import { APP_NAME, cn } from '@/lib/utils';
import { Mascot } from './Mascot';

interface NavItem {
  to: string;
  label: string;
  icon: typeof Home;
  authorOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Início', icon: Home },
  { to: '/learn', label: 'Estudar', icon: BookOpen },
  { to: '/review', label: 'Revisar', icon: RotateCcw },
  { to: '/builder', label: 'Builder', icon: Layers, authorOnly: true },
  { to: '/teacher', label: 'Docente', icon: BarChart3, authorOnly: true },
  { to: '/profile', label: 'Perfil', icon: User },
];

export function BottomNavigation({ isAuthor }: { isAuthor: boolean }) {
  const items = NAV_ITEMS.filter((i) => !i.authorOnly || isAuthor);
  return (
    <nav
      aria-label="Navegação principal mobile"
      className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-slate-200 bg-white/95 backdrop-blur md:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <ul className="mx-auto flex max-w-lg items-center justify-around px-1 py-1.5">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <li key={item.to} className="flex-1">
              <NavLink
                to={item.to}
                end={item.to === '/'}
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
      </ul>
    </nav>
  );
}

export function ResponsiveSidebar({ isAuthor }: { isAuthor: boolean }) {
  const items = NAV_ITEMS.filter((i) => !i.authorOnly || isAuthor);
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
      <div className="rounded-2xl border-2 border-slate-100 bg-slate-50 p-3.5 text-xs font-semibold text-slate-500">
        <p className="font-extrabold text-slate-700">PWA & Offline Seguro</p>
        <p className="mt-1">
          Baixe lições para estudar sem internet. O servidor valida suas respostas ao reconectar.
        </p>
      </div>
    </aside>
  );
}
