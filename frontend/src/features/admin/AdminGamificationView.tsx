import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  Flame,
  Loader2,
  Plus,
  Save,
  ShieldCheck,
  Trophy,
  Zap,
} from 'lucide-react';
import { api } from '@/api/endpoints';
import type {
  AdminAchievementDefinition,
  AdminGamificationResponse,
  AdminLevelDefinition,
} from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';

type GamTab = 'xp' | 'levels' | 'streak' | 'achievements';

const CRITERIA_LABELS: Record<AdminAchievementDefinition['criteria_type'], string> = {
  lessons_completed: 'Lições concluídas',
  streak_days: 'Dias seguidos (streak)',
  total_xp: 'XP acumulado',
  perfect_lessons: 'Lições perfeitas (100%)',
};

function errMsg(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    return err.message;
  }
  return fallback;
}

export function AdminGamificationView() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<GamTab>('xp');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const { data, isLoading } = useQuery<AdminGamificationResponse>({
    queryKey: ['admin', 'gamification'],
    queryFn: () => api.adminGetGamification(),
  });

  const [rules, setRules] = useState({
    xp_easy: 10,
    xp_medium: 15,
    xp_hard: 20,
    xp_lesson_complete: 25,
    xp_accuracy_bonus: 10,
    xp_streak_bonus: 15,
    xp_daily_cap: 500,
    anti_farming_cooldown_hours: 12,
    default_timezone: 'America/Sao_Paulo',
    streak_min_xp_per_day: 10,
    streak_default_freezes: 1,
  });
  const [levels, setLevels] = useState<AdminLevelDefinition[]>([]);
  const [newAch, setNewAch] = useState({
    title: '',
    description: '',
    icon: 'trophy',
    criteria_type: 'lessons_completed' as AdminAchievementDefinition['criteria_type'],
    criteria_threshold: 5,
    xp_reward: 30,
  });

  useEffect(() => {
    if (!data) return;
    setRules({
      xp_easy: data.settings.xp_easy,
      xp_medium: data.settings.xp_medium,
      xp_hard: data.settings.xp_hard,
      xp_lesson_complete: data.settings.xp_lesson_complete,
      xp_accuracy_bonus: data.settings.xp_accuracy_bonus,
      xp_streak_bonus: data.settings.xp_streak_bonus,
      xp_daily_cap: data.settings.xp_daily_cap,
      anti_farming_cooldown_hours: data.settings.anti_farming_cooldown_hours,
      default_timezone: data.settings.default_timezone,
      streak_min_xp_per_day: data.settings.streak_min_xp_per_day,
      streak_default_freezes: data.settings.streak_default_freezes,
    });
    setLevels(data.levels);
  }, [data]);

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const updated = await api.adminUpdateGamificationSettings(rules);
      queryClient.setQueryData(['admin', 'gamification'], updated);
      setFeedback({
        kind: 'ok',
        text: `Regras salvas (versão v${updated.settings.version}) e auditadas. XP e conquistas anteriores foram preservados.`,
      });
    } catch (err) {
      setFeedback({ kind: 'err', text: errMsg(err, 'Erro ao salvar regras de gamificação.') });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveLevels = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const updated = await api.adminUpdateGamificationLevels(levels);
      queryClient.setQueryData(['admin', 'gamification'], updated);
      setFeedback({ kind: 'ok', text: 'Níveis atualizados e auditados com sucesso.' });
    } catch (err) {
      setFeedback({ kind: 'err', text: errMsg(err, 'Erro ao salvar níveis.') });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAchievement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAch.title.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const updated = await api.adminCreateAchievement({
        title: newAch.title.trim(),
        description: newAch.description.trim(),
        icon: newAch.icon,
        criteria_type: newAch.criteria_type,
        criteria_threshold: Number(newAch.criteria_threshold),
        xp_reward: Number(newAch.xp_reward),
        is_active: true,
        display_order: (data?.achievements.length ?? 0) + 1,
      });
      queryClient.setQueryData(['admin', 'gamification'], updated);
      setNewAch({
        title: '',
        description: '',
        icon: 'trophy',
        criteria_type: 'lessons_completed',
        criteria_threshold: 5,
        xp_reward: 30,
      });
      setFeedback({ kind: 'ok', text: 'Conquista criada e registrada na auditoria.' });
    } catch (err) {
      setFeedback({ kind: 'err', text: errMsg(err, 'Erro ao criar conquista.') });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAchievement = async (ach: AdminAchievementDefinition) => {
    setBusy(true);
    setFeedback(null);
    try {
      const updated = await api.adminUpdateAchievement(ach.id, { is_active: !ach.is_active });
      queryClient.setQueryData(['admin', 'gamification'], updated);
    } catch (err) {
      setFeedback({ kind: 'err', text: errMsg(err, 'Erro ao atualizar conquista.') });
    } finally {
      setBusy(false);
    }
  };

  if (isLoading || !data) {
    return (
      <Card className="flex items-center justify-center gap-2 py-12 text-sm font-bold text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando configurações de gamificação...
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <h2 className="flex items-center gap-2 text-xl font-black text-slate-900">
            <Trophy className="h-5 w-5 text-[#FFC800]" aria-hidden="true" />
            Gamificação
          </h2>
          <p className="text-sm font-semibold text-slate-500">
            Configure regras centralizadas de XP, níveis, sequência (streak) e conquistas.
          </p>
        </div>
        <Badge tone="sky">Regra v{data.settings.version}</Badge>
      </div>

      {/* Pedagogical guard notice */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-[#58CC02]/40 bg-[#58CC02]/10 px-4 py-3 text-xs font-semibold text-slate-700">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#3B8B00]" aria-hidden="true" />
        <span>
          <strong className="font-extrabold text-[#2E7200]">Segurança pedagógica:</strong> XP é
          separado do domínio acadêmico por competência. Todos os cálculos permanecem no backend e
          alterações nunca apagam XP ou conquistas já conquistadas.
        </span>
      </div>

      {/* 4 Sub-tabs matching mockup */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 sm:grid-cols-4">
        {(
          [
            ['xp', 'XP', Zap],
            ['levels', 'Níveis', Award],
            ['streak', 'Streak', Flame],
            ['achievements', 'Conquistas', Trophy],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTab(id);
              setFeedback(null);
            }}
            className={`flex min-h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
              tab === id
                ? 'bg-[#58CC02] text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-2xl border-2 px-4 py-3 text-xs font-extrabold ${
            feedback.kind === 'ok'
              ? 'border-[#58CC02] bg-[#58CC02]/15 text-[#2E7200]'
              : 'border-rose-300 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* TAB 1: XP */}
      {tab === 'xp' && (
        <Card>
          <form onSubmit={handleSaveRules} className="space-y-4">
            <h3 className="text-sm font-black text-slate-900">Regras de XP</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-xs font-extrabold uppercase text-slate-600">
                  XP por conclusão de lição
                </span>
                <Input
                  type="number"
                  min={1}
                  max={1000}
                  value={rules.xp_lesson_complete}
                  onChange={(e) => setRules({ ...rules, xp_lesson_complete: Number(e.target.value) })}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-extrabold uppercase text-slate-600">
                  Bônus de precisão (≥80%)
                </span>
                <Input
                  type="number"
                  min={0}
                  max={500}
                  value={rules.xp_accuracy_bonus}
                  onChange={(e) => setRules({ ...rules, xp_accuracy_bonus: Number(e.target.value) })}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-extrabold uppercase text-slate-600">
                  XP atividade fácil
                </span>
                <Input
                  type="number"
                  min={1}
                  max={500}
                  value={rules.xp_easy}
                  onChange={(e) => setRules({ ...rules, xp_easy: Number(e.target.value) })}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-extrabold uppercase text-slate-600">
                  XP atividade média
                </span>
                <Input
                  type="number"
                  min={1}
                  max={500}
                  value={rules.xp_medium}
                  onChange={(e) => setRules({ ...rules, xp_medium: Number(e.target.value) })}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-extrabold uppercase text-slate-600">
                  XP atividade difícil
                </span>
                <Input
                  type="number"
                  min={1}
                  max={500}
                  value={rules.xp_hard}
                  onChange={(e) => setRules({ ...rules, xp_hard: Number(e.target.value) })}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-extrabold uppercase text-slate-600">
                  Bônus por sequência (streak)
                </span>
                <Input
                  type="number"
                  min={0}
                  max={500}
                  value={rules.xp_streak_bonus}
                  onChange={(e) => setRules({ ...rules, xp_streak_bonus: Number(e.target.value) })}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-extrabold uppercase text-slate-600">
                  Limite diário de XP
                </span>
                <Input
                  type="number"
                  min={50}
                  max={10000}
                  value={rules.xp_daily_cap}
                  onChange={(e) => setRules({ ...rules, xp_daily_cap: Number(e.target.value) })}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-extrabold uppercase text-slate-600">
                  Cooldown anti-farming (horas)
                </span>
                <Input
                  type="number"
                  min={0}
                  max={168}
                  value={rules.anti_farming_cooldown_hours}
                  onChange={(e) =>
                    setRules({ ...rules, anti_farming_cooldown_hours: Number(e.target.value) })
                  }
                />
              </label>
            </div>
            <Button type="submit" variant="brand" disabled={busy} className="w-full sm:w-auto">
              <Save className="h-4 w-4" /> {busy ? 'Salvando...' : 'Salvar alterações'}
            </Button>
          </form>
        </Card>
      )}

      {/* TAB 2: LEVELS */}
      {tab === 'levels' && (
        <Card>
          <form onSubmit={handleSaveLevels} className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900">Níveis de progressão</h3>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const last = levels[levels.length - 1];
                  setLevels([
                    ...levels,
                    {
                      level: (last?.level ?? 0) + 1,
                      name: `Nível ${(last?.level ?? 0) + 1}`,
                      min_xp: (last?.min_xp ?? 0) + 500,
                      description: '',
                      badge_icon: 'award',
                    },
                  ]);
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Adicionar nível
              </Button>
            </div>

            <div className="space-y-2.5">
              {levels.map((lv, idx) => (
                <div
                  key={lv.level}
                  className="grid grid-cols-1 gap-2 rounded-2xl border border-slate-200 p-3 sm:grid-cols-[70px_minmax(0,1fr)_120px_minmax(0,1fr)]"
                >
                  <div className="flex items-center font-black text-slate-700">Nv. {lv.level}</div>
                  <Input
                    value={lv.name}
                    aria-label={`Nome do nível ${lv.level}`}
                    onChange={(e) => {
                      const next = [...levels];
                      next[idx] = { ...lv, name: e.target.value };
                      setLevels(next);
                    }}
                  />
                  <Input
                    type="number"
                    min={0}
                    aria-label={`XP mínimo do nível ${lv.level}`}
                    value={lv.min_xp}
                    onChange={(e) => {
                      const next = [...levels];
                      next[idx] = { ...lv, min_xp: Number(e.target.value) };
                      setLevels(next);
                    }}
                  />
                  <Input
                    value={lv.description}
                    placeholder="Descrição opcional"
                    onChange={(e) => {
                      const next = [...levels];
                      next[idx] = { ...lv, description: e.target.value };
                      setLevels(next);
                    }}
                  />
                </div>
              ))}
            </div>

            <Button type="submit" variant="brand" disabled={busy} className="w-full sm:w-auto">
              <Save className="h-4 w-4" /> Salvar níveis
            </Button>
          </form>
        </Card>
      )}

      {/* TAB 3: STREAK */}
      {tab === 'streak' && (
        <Card>
          <form onSubmit={handleSaveRules} className="space-y-4">
            <h3 className="text-sm font-black text-slate-900">Regras de Sequência (Streak)</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <label className="block space-y-1">
                <span className="text-xs font-extrabold uppercase text-slate-600">
                  Fuso horário padrão
                </span>
                <Input
                  value={rules.default_timezone}
                  onChange={(e) => setRules({ ...rules, default_timezone: e.target.value })}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-extrabold uppercase text-slate-600">
                  XP mínimo diário
                </span>
                <Input
                  type="number"
                  min={1}
                  max={500}
                  value={rules.streak_min_xp_per_day}
                  onChange={(e) =>
                    setRules({ ...rules, streak_min_xp_per_day: Number(e.target.value) })
                  }
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-extrabold uppercase text-slate-600">
                  Proteções (freezes) padrão
                </span>
                <Input
                  type="number"
                  min={0}
                  max={10}
                  value={rules.streak_default_freezes}
                  onChange={(e) =>
                    setRules({ ...rules, streak_default_freezes: Number(e.target.value) })
                  }
                />
              </label>
            </div>
            <Button type="submit" variant="brand" disabled={busy} className="w-full sm:w-auto">
              <Save className="h-4 w-4" /> Salvar regras de streak
            </Button>
          </form>
        </Card>
      )}

      {/* TAB 4: ACHIEVEMENTS */}
      {tab === 'achievements' && (
        <div className="space-y-4">
          <Card>
            <form onSubmit={handleCreateAchievement} className="space-y-3">
              <h3 className="text-sm font-black text-slate-900">Nova conquista</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs font-extrabold uppercase text-slate-600">Nome *</span>
                  <Input
                    value={newAch.title}
                    onChange={(e) => setNewAch({ ...newAch, title: e.target.value })}
                    placeholder="Ex.: Maratona Universitária"
                    required
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-extrabold uppercase text-slate-600">Critério</span>
                  <select
                    value={newAch.criteria_type}
                    onChange={(e) =>
                      setNewAch({
                        ...newAch,
                        criteria_type: e.target
                          .value as AdminAchievementDefinition['criteria_type'],
                      })
                    }
                    className="min-h-11 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-sm font-bold text-slate-900"
                  >
                    <option value="lessons_completed">Lições concluídas</option>
                    <option value="streak_days">Dias seguidos (streak)</option>
                    <option value="total_xp">XP acumulado</option>
                    <option value="perfect_lessons">Lições perfeitas (100%)</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-extrabold uppercase text-slate-600">
                    Meta numérica
                  </span>
                  <Input
                    type="number"
                    min={1}
                    value={newAch.criteria_threshold}
                    onChange={(e) =>
                      setNewAch({ ...newAch, criteria_threshold: Number(e.target.value) })
                    }
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-extrabold uppercase text-slate-600">
                    XP concedido
                  </span>
                  <Input
                    type="number"
                    min={0}
                    value={newAch.xp_reward}
                    onChange={(e) => setNewAch({ ...newAch, xp_reward: Number(e.target.value) })}
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-xs font-extrabold uppercase text-slate-600">Descrição</span>
                <Input
                  value={newAch.description}
                  onChange={(e) => setNewAch({ ...newAch, description: e.target.value })}
                />
              </label>
              <Button type="submit" variant="brand" size="sm" disabled={busy}>
                <Plus className="h-4 w-4" /> Adicionar conquista
              </Button>
            </form>
          </Card>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {data.achievements.map((a) => (
              <Card key={a.id} className="flex flex-col justify-between gap-2 p-4">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-black text-slate-900">{a.title}</p>
                    <Badge tone="gold">+{a.xp_reward} XP</Badge>
                  </div>
                  <p className="text-xs font-semibold text-slate-600">{a.description}</p>
                  <p className="text-[11px] font-bold text-slate-400">
                    Critério: {CRITERIA_LABELS[a.criteria_type] ?? a.criteria_type} ≥{' '}
                    {a.criteria_threshold}
                  </p>
                </div>
                <div className="flex items-center justify-between border-t border-slate-100 pt-2">
                  <Badge tone={a.is_active ? 'brand' : 'neutral'}>
                    {a.is_active ? 'Ativa' : 'Inativa'}
                  </Badge>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => void handleToggleAchievement(a)}
                  >
                    {a.is_active ? 'Desativar' : 'Ativar'}
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
