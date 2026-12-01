import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Award, ChevronRight, Flame, Target, Trophy, Zap } from 'lucide-react';
import { api } from '@/api/endpoints';
import { AchievementCard } from '@/components/learning-ui/GamificationWidgets';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/ProgressBar';

export function ProfileGamificationSection() {
  const navigate = useNavigate();

  const { data: gamification, isLoading: loadingGam } = useQuery({
    queryKey: ['gamification', 'me'],
    queryFn: () => api.getMyGamification(),
  });

  const { data: achievementsData, isLoading: loadingAch } = useQuery({
    queryKey: ['achievements', 'me'],
    queryFn: () => api.getMyAchievements(),
  });

  const achievements = achievementsData?.items ?? [];
  const unlockedCount = achievements.filter((a) => a.unlocked).length;
  const previewAchievements = [
    ...achievements.filter((a) => a.unlocked).slice(0, 2),
    ...achievements.filter((a) => !a.unlocked).slice(0, 2),
  ].slice(0, 4);

  const levelPct = gamification?.level.next_level_xp
    ? Math.min(
        100,
        Math.round(
          ((gamification.total_xp - gamification.level.min_xp) /
            Math.max(1, gamification.level.next_level_xp - gamification.level.min_xp)) *
            100,
        ),
      )
    : 100;

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-xl font-black text-slate-900">Gamificação</h2>
        <p className="text-sm font-semibold text-slate-500">
          Acompanhe seu XP, nível, constância de estudos e conquistas desbloqueadas.
        </p>
      </div>

      {/* Compact Gamification Summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="space-y-1 p-4">
          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-amber-700">
            <Zap className="h-4 w-4 fill-[#FFC800] text-[#D9A700]" aria-hidden="true" />
            XP acumulado
          </div>
          <p className="text-2xl font-black text-slate-900">
            {loadingGam ? '—' : (gamification?.total_xp ?? 0)}
          </p>
          <p className="text-[11px] font-semibold text-slate-500">Total validado no servidor</p>
        </Card>

        <Card className="space-y-1 p-4">
          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-[#0C6E9E]">
            <Award className="h-4 w-4 text-[#1CB0F6]" aria-hidden="true" />
            Nível atual
          </div>
          <p className="text-2xl font-black text-slate-900">
            {loadingGam ? '—' : `Nível ${gamification?.level.current ?? 1}`}
          </p>
          <p className="truncate text-[11px] font-semibold text-slate-500">
            {gamification?.level.name ?? 'Calouro Explorador'}
          </p>
        </Card>

        <Card className="space-y-1 p-4">
          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-orange-700">
            <Flame className="h-4 w-4 fill-orange-500 text-orange-600" aria-hidden="true" />
            Sequência
          </div>
          <p className="text-2xl font-black text-slate-900">
            {loadingGam ? '—' : `${gamification?.streak.current ?? 0}d`}
          </p>
          <p className="text-[11px] font-semibold text-slate-500">
            Recorde: {gamification?.streak.longest ?? 0} dias
          </p>
        </Card>

        <Card className="space-y-1 p-4">
          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-[#2E7200]">
            <Target className="h-4 w-4 text-[#58CC02]" aria-hidden="true" />
            Meta diária
          </div>
          <p className="text-2xl font-black text-slate-900">
            {loadingGam
              ? '—'
              : `${gamification?.daily_goal.earned_today_xp ?? 0}/${gamification?.daily_goal.target_xp ?? 50}`}
          </p>
          <p className="text-[11px] font-semibold text-slate-500">
            {gamification?.daily_goal.completed ? 'Meta concluída hoje!' : 'XP ganhos hoje'}
          </p>
        </Card>
      </div>

      {/* Level progress bar */}
      {gamification && (
        <Card className="space-y-2.5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-black text-slate-900">
              Progresso do Nível {gamification.level.current} — {gamification.level.name}
            </p>
            <Badge tone="sky">
              {gamification.level.xp_to_next > 0
                ? `Faltam ${gamification.level.xp_to_next} XP`
                : 'Nível máximo'}
            </Badge>
          </div>
          <ProgressBar
            value={levelPct}
            color="brand"
            label={`Progresso de nível: ${levelPct}%`}
          />
        </Card>
      )}

      {/* Achievements Preview + CTA */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="flex items-center gap-2 text-base font-black text-slate-900">
              <Trophy className="h-5 w-5 text-[#FFC800]" aria-hidden="true" />
              Conquistas
            </h3>
            <p className="text-xs font-semibold text-slate-500">
              {loadingAch
                ? 'Carregando conquistas...'
                : `${unlockedCount} de ${achievements.length} conquistas desbloqueadas`}
            </p>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate('/profile/achievements')}
            className="w-full sm:w-auto"
          >
            Ver todas as conquistas
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        {previewAchievements.length > 0 && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {previewAchievements.map((item) => (
              <AchievementCard key={item.id} item={item} />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
