import { Flame, Shield, Sparkles, Target, Trophy, Zap } from 'lucide-react';
import { Badge, Card } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/ProgressBar';
import type { AchievementItem, GamificationProfile, MasteryItem } from '@/api/types';

export function XPReward({ xp, label = 'XP ganhos' }: { xp: number; label?: string }) {
  return (
    <div className="inline-flex items-center gap-1.5 rounded-2xl bg-[#FFC800]/20 px-3.5 py-1.5 text-sm font-black text-[#855C00]">
      <Zap className="h-4 w-4 fill-[#FFC800] text-[#D9A700]" aria-hidden="true" />
      <span>+{xp}</span>
      <span className="text-xs font-bold opacity-80">{label}</span>
    </div>
  );
}

export function StreakWidget({
  streak,
  compact = false,
}: {
  streak: GamificationProfile['streak'];
  compact?: boolean;
}) {
  if (compact) {
    return (
      <div
        className="inline-flex items-center gap-1.5 rounded-2xl border-2 border-orange-200 bg-orange-50 px-3 py-1.5 text-sm font-black text-orange-700"
        title={`Sequência atual: ${streak.current} dias (recorde: ${streak.longest})`}
      >
        <Flame
          className={`h-4 w-4 ${streak.active_today ? 'fill-orange-500 text-orange-600' : 'text-slate-400'}`}
          aria-hidden="true"
        />
        <span>{streak.current}</span>
      </div>
    );
  }

  return (
    <Card className="flex items-center justify-between gap-4 border-orange-200/80 bg-gradient-to-br from-orange-50/80 to-white">
      <div className="flex items-center gap-3.5">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-100 text-orange-600">
          <Flame className="h-7 w-7 fill-orange-500" aria-hidden="true" />
        </div>
        <div>
          <p className="text-xs font-extrabold uppercase tracking-wider text-orange-700">
            Sequência diária
          </p>
          <p className="text-2xl font-black text-slate-900">
            {streak.current} {streak.current === 1 ? 'dia' : 'dias'}
          </p>
          <p className="text-xs font-semibold text-slate-600">
            Recorde: {streak.longest}d •{' '}
            {streak.active_today ? 'Ativa hoje!' : 'Conclua 1 atividade hoje'}
          </p>
        </div>
      </div>
      <Badge tone="sky" className="shrink-0">
        <Shield className="h-3.5 w-3.5" aria-hidden="true" />
        {streak.freeze_tokens} {streak.freeze_tokens === 1 ? 'proteção' : 'proteções'}
      </Badge>
    </Card>
  );
}

export function DailyGoal({ dailyGoal }: { dailyGoal: GamificationProfile['daily_goal'] }) {
  const pct = Math.min(100, Math.round((dailyGoal.earned_today_xp / Math.max(1, dailyGoal.target_xp)) * 100));
  return (
    <Card className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Target className="h-5 w-5 text-[#1CB0F6]" aria-hidden="true" />
          <h3 className="text-sm font-black text-slate-900">Meta diária</h3>
        </div>
        <Badge tone={dailyGoal.completed ? 'brand' : 'gold'}>
          {dailyGoal.earned_today_xp} / {dailyGoal.target_xp} XP
        </Badge>
      </div>
      <ProgressBar
        value={pct}
        color={dailyGoal.completed ? 'brand' : 'gold'}
        label={`Meta diária: ${pct}% concluída`}
      />
      <p className="text-xs font-semibold text-slate-500">
        {dailyGoal.completed
          ? 'Meta concluída hoje! Fuso configurado: '
          : `Faltam ${Math.max(0, dailyGoal.target_xp - dailyGoal.earned_today_xp)} XP hoje • Fuso: `}
        <span className="font-bold text-slate-700">{dailyGoal.timezone}</span>
      </p>
    </Card>
  );
}

export function AchievementCard({ item }: { item: AchievementItem }) {
  return (
    <div
      className={`flex items-start gap-3.5 rounded-2xl border-2 p-4 transition ${
        item.unlocked
          ? 'border-[#FFC800]/60 bg-[#FFC800]/10'
          : 'border-slate-200 bg-slate-50/70 opacity-85'
      }`}
    >
      <div
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
          item.unlocked ? 'bg-[#FFC800] text-slate-900' : 'bg-slate-200 text-slate-500'
        }`}
      >
        <Trophy className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <p className="truncate text-sm font-black text-slate-900">{item.title}</p>
          <Badge tone={item.unlocked ? 'gold' : 'neutral'}>+{item.xp_reward} XP</Badge>
        </div>
        <p className="mt-0.5 text-xs font-semibold text-slate-600">{item.description}</p>
        {item.condition_label && (
          <p className="mt-1 text-[11px] font-bold text-slate-500">
            {item.unlocked ? 'Desbloqueada' : `Meta: ${item.condition_label}`}
          </p>
        )}
      </div>
    </div>
  );
}

const STAGE_LABEL: Record<MasteryItem['stage'], { text: string; tone: 'neutral' | 'sky' | 'gold' | 'brand' }> = {
  novice: { text: 'Iniciante', tone: 'neutral' },
  developing: { text: 'Em desenvolvimento', tone: 'gold' },
  proficient: { text: 'Proficiente', tone: 'sky' },
  mastered: { text: 'Dominado', tone: 'brand' },
};

export function SkillMastery({ items }: { items: MasteryItem[] }) {
  return (
    <Card className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-[#58CC02]" aria-hidden="true" />
          <h3 className="text-base font-black text-slate-900">Domínio por competência</h3>
        </div>
        <Badge tone="sky">Separado de XP</Badge>
      </div>
      {items.length === 0 ? (
        <p className="text-sm font-semibold text-slate-500">
          Complete atividades vinculadas a competências para acompanhar seu domínio real (evidências,
          dificuldade e retenção).
        </p>
      ) : (
        <div className="space-y-3">
          {items.map((m) => {
            const st = STAGE_LABEL[m.stage] || STAGE_LABEL.novice;
            return (
              <div key={m.competency_id} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-extrabold text-slate-800">
                    {m.code} — {m.name}
                  </span>
                  <div className="flex items-center gap-2">
                    <Badge tone={st.tone}>{st.text}</Badge>
                    <span className="font-black text-slate-700">{m.mastery_pct}%</span>
                  </div>
                </div>
                <ProgressBar
                  value={m.mastery_pct}
                  color={m.stage === 'mastered' ? 'brand' : m.stage === 'proficient' ? 'sky' : 'gold'}
                  label={`Domínio de ${m.name}: ${m.mastery_pct}%`}
                />
                <p className="text-[11px] font-semibold text-slate-500">
                  {m.evidence_count} evidências registradas • {m.consecutive_correct} acertos seguidos
                </p>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
