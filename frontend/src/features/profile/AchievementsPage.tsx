import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Award,
  BookCheck,
  Flame,
  Lock,
  Rocket,
  Sparkles,
  Star,
  Trophy,
  Zap,
} from 'lucide-react';
import { api } from '@/api/endpoints';
import type { AchievementItem } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/ProgressBar';

type AchievementFilter = 'all' | 'unlocked' | 'in_progress' | 'locked';

const ICON_MAP: Record<string, typeof Trophy> = {
  rocket: Rocket,
  'book-check': BookCheck,
  flame: Flame,
  zap: Zap,
  star: Star,
  trophy: Trophy,
  sparkles: Sparkles,
};

function getAchievementStatus(item: AchievementItem): 'unlocked' | 'in_progress' | 'locked' {
  if (item.unlocked) return 'unlocked';
  if ((item.current_progress ?? 0) > 0) return 'in_progress';
  return 'locked';
}

export function AchievementsPage() {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<AchievementFilter>('all');

  const { data, isLoading } = useQuery({
    queryKey: ['achievements', 'me'],
    queryFn: () => api.getMyAchievements(),
  });

  const items = useMemo(() => data?.items ?? [], [data?.items]);

  const counts = useMemo(() => {
    let unlocked = 0;
    let inProgress = 0;
    let locked = 0;
    for (const item of items) {
      const st = getAchievementStatus(item);
      if (st === 'unlocked') unlocked += 1;
      else if (st === 'in_progress') inProgress += 1;
      else locked += 1;
    }
    return { all: items.length, unlocked, in_progress: inProgress, locked };
  }, [items]);

  const filtered = useMemo(() => {
    if (filter === 'all') return items;
    return items.filter((i) => getAchievementStatus(i) === filter);
  }, [items, filter]);

  const filterTabs: Array<{ id: AchievementFilter; label: string; count: number }> = [
    { id: 'all', label: 'Todas', count: counts.all },
    { id: 'unlocked', label: 'Desbloqueadas', count: counts.unlocked },
    { id: 'in_progress', label: 'Em progresso', count: counts.in_progress },
    { id: 'locked', label: 'Bloqueadas', count: counts.locked },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => navigate('/profile/gamification')}
            className="-ml-2 mb-1 w-fit px-2"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Voltar para Perfil
          </Button>
          <h1 className="flex items-center gap-2 text-2xl font-black text-slate-900">
            <Trophy className="h-6 w-6 text-[#FFC800]" aria-hidden="true" />
            Todas as conquistas
          </h1>
          <p className="text-sm font-semibold text-slate-500">
            {counts.unlocked} de {counts.all} conquistas desbloqueadas na sua jornada.
          </p>
        </div>

        <Badge tone="gold" className="w-fit px-3 py-1 text-xs">
          <Award className="h-3.5 w-3.5" aria-hidden="true" />
          {counts.all > 0 ? `${Math.round((counts.unlocked / counts.all) * 100)}% concluído` : '0%'}
        </Badge>
      </div>

      {/* Filter pills — wraps cleanly on small screens */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filtrar conquistas">
        {filterTabs.map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(tab.id)}
              className={`min-h-10 rounded-2xl border-2 px-3.5 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                active
                  ? 'border-[#58CC02] bg-[#58CC02]/15 text-[#2E7200]'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tab.label} ({tab.count})
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <Card className="py-10 text-center text-sm font-bold text-slate-500">
          Carregando conquistas...
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="py-10 text-center text-sm font-bold text-slate-500">
          Nenhuma conquista nesta categoria ainda.
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {filtered.map((item) => {
            const status = getAchievementStatus(item);
            const Icon = ICON_MAP[item.icon] || Trophy;
            const target = Math.max(1, item.criteria_threshold ?? 1);
            const current = Math.min(target, item.current_progress ?? (item.unlocked ? target : 0));
            const pct = Math.round((current / target) * 100);

            return (
              <Card
                key={item.id}
                className={`space-y-3 p-4 ${
                  status === 'unlocked'
                    ? 'border-[#FFC800]/60 bg-[#FFC800]/10'
                    : status === 'in_progress'
                      ? 'border-[#1CB0F6]/40 bg-white'
                      : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                      status === 'unlocked'
                        ? 'bg-[#FFC800] text-slate-900'
                        : status === 'in_progress'
                          ? 'bg-[#1CB0F6]/15 text-[#0C6E9E]'
                          : 'bg-slate-200 text-slate-500'
                    }`}
                  >
                    {status === 'locked' ? (
                      <Lock className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <h2 className="text-sm font-black text-slate-900">{item.title}</h2>
                      <Badge tone={status === 'unlocked' ? 'gold' : 'neutral'}>
                        +{item.xp_reward} XP
                      </Badge>
                    </div>
                    <p className="text-xs font-semibold text-slate-600">{item.description}</p>
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-slate-200/70 pt-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
                    <span className="text-slate-600">
                      Condição: {item.condition_label || item.description}
                    </span>
                    <Badge
                      tone={
                        status === 'unlocked'
                          ? 'brand'
                          : status === 'in_progress'
                            ? 'sky'
                            : 'neutral'
                      }
                    >
                      {status === 'unlocked'
                        ? 'Desbloqueada'
                        : status === 'in_progress'
                          ? `Em progresso (${current}/${target})`
                          : 'Bloqueada'}
                    </Badge>
                  </div>

                  {status !== 'unlocked' && (
                    <ProgressBar
                      value={pct}
                      color={status === 'in_progress' ? 'sky' : 'brand'}
                      label={`Progresso de ${item.title}: ${pct}%`}
                    />
                  )}

                  {status === 'unlocked' && item.unlocked_at && (
                    <p className="text-[11px] font-semibold text-[#2E7200]">
                      Desbloqueada em {new Date(item.unlocked_at).toLocaleDateString('pt-BR')}
                    </p>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
