import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Clock,
  Loader2,
  Sliders,
  Sparkles,
  Target,
  Volume2,
  Wifi,
} from 'lucide-react';
import { api } from '@/api/endpoints';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { useAuthStore } from '@/stores/authStore';

const TIMEZONES = [
  { value: 'America/Sao_Paulo', label: 'Brasília / São Paulo (UTC-3)' },
  { value: 'America/Manaus', label: 'Manaus / Amazonas (UTC-4)' },
  { value: 'America/Recife', label: 'Recife / Nordeste (UTC-3)' },
  { value: 'America/Fortaleza', label: 'Fortaleza (UTC-3)' },
  { value: 'America/Rio_Branco', label: 'Rio Branco / Acre (UTC-5)' },
  { value: 'Europe/Lisbon', label: 'Lisboa (UTC+0/+1)' },
  { value: 'UTC', label: 'UTC (Universal)' },
];

const QUICK_GOALS = [20, 50, 100, 150];

interface SwitchRowProps {
  id: string;
  icon: typeof Sparkles;
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

function SwitchRow({ id, icon: Icon, title, description, checked, onChange }: SwitchRowProps) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5">
      <div className="flex min-w-0 items-start gap-3">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <label htmlFor={id} className="block cursor-pointer text-sm font-extrabold text-slate-800">
            {title}
          </label>
          <p className="text-xs font-semibold text-slate-500">{description}</p>
        </div>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#1CB0F6] ${
          checked ? 'bg-[#58CC02]' : 'bg-slate-300'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

export function ProfilePreferencesSection() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const queryClient = useQueryClient();

  const [timezone, setTimezone] = useState(user?.timezone || 'America/Sao_Paulo');
  const [dailyGoalXp, setDailyGoalXp] = useState(user?.daily_goal_xp || 50);
  const [reducedMotion, setReducedMotion] = useState(Boolean(user?.preferences.reduced_motion));
  const [soundEffects, setSoundEffects] = useState(Boolean(user?.preferences.sound_effects));
  const [emailReminders, setEmailReminders] = useState(Boolean(user?.preferences.email_reminders));
  const [showLeaderboard, setShowLeaderboard] = useState(
    Boolean(user?.preferences.show_leaderboard ?? true),
  );
  const [offlineWifiOnly, setOfflineWifiOnly] = useState(
    Boolean(user?.preferences.offline_wifi_only),
  );

  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');

  if (!user) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveState('saving');
    setErrorMessage('');
    try {
      const clampedGoal = Math.min(500, Math.max(10, Number(dailyGoalXp) || 50));
      const updated = await api.updateMe({
        timezone,
        daily_goal_xp: clampedGoal,
      });
      const prefRes = await api.updatePreferences({
        reduced_motion: reducedMotion,
        sound_effects: soundEffects,
        email_reminders: emailReminders,
        show_leaderboard: showLeaderboard,
        offline_wifi_only: offlineWifiOnly,
      });
      setUser({
        ...updated,
        preferences: prefRes.preferences,
      });
      setDailyGoalXp(clampedGoal);
      void queryClient.invalidateQueries({ queryKey: ['gamification'] });
      setSaveState('saved');
    } catch (err) {
      setSaveState('error');
      setErrorMessage(
        err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
          ? err.message
          : 'Erro ao salvar suas preferências. Tente novamente.',
      );
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <h2 className="text-xl font-black text-slate-900">Preferências</h2>
          <p className="text-sm font-semibold text-slate-500">
            Personalize sua rotina de estudos, acessibilidade e notificações.
          </p>
        </div>

        <div aria-live="polite" className="min-h-6">
          {saveState === 'saving' && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-3 py-1 text-xs font-extrabold text-[#0C6E9E]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Salvando...
            </span>
          )}
          {saveState === 'saved' && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#58CC02]/15 px-3 py-1 text-xs font-extrabold text-[#2E7200]">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Salvo
            </span>
          )}
          {saveState === 'error' && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-extrabold text-rose-700">
              <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" /> Erro ao salvar
            </span>
          )}
        </div>
      </div>

      {/* Group 1: Learning preferences */}
      <Card className="space-y-4">
        <h3 className="flex items-center gap-2 text-sm font-black text-slate-900">
          <Target className="h-4 w-4 text-[#58CC02]" aria-hidden="true" />
          Preferências de aprendizagem
        </h3>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <label htmlFor="pref-daily-goal" className="block text-xs font-extrabold uppercase text-slate-600">
              Meta diária (XP)
            </label>
            <Input
              id="pref-daily-goal"
              type="number"
              min={10}
              max={500}
              step={10}
              value={dailyGoalXp}
              onChange={(e) => {
                setDailyGoalXp(Number(e.target.value));
                setSaveState('idle');
              }}
            />
            <div className="flex flex-wrap gap-1.5">
              {QUICK_GOALS.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => {
                    setDailyGoalXp(g);
                    setSaveState('idle');
                  }}
                  className={`min-h-8 rounded-xl border px-3 text-xs font-extrabold transition cursor-pointer ${
                    dailyGoalXp === g
                      ? 'border-[#58CC02] bg-[#58CC02]/15 text-[#2E7200]'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {g} XP
                </button>
              ))}
            </div>
          </div>

          <label className="block space-y-2">
            <span className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-slate-600">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" /> Fuso horário (streak)
            </span>
            <select
              aria-label="Fuso horário"
              value={timezone}
              onChange={(e) => {
                setTimezone(e.target.value);
                setSaveState('idle');
              }}
              className="min-h-11 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-sm font-bold text-slate-900 focus:border-[#58CC02] focus:bg-white focus:outline-none"
            >
              {TIMEZONES.map((tz) => (
                <option key={tz.value} value={tz.value}>
                  {tz.label}
                </option>
              ))}
            </select>
            <span className="block text-[11px] font-semibold text-slate-500">
              Define o horário de virada do dia para sua sequência de estudos e meta diária.
            </span>
          </label>
        </div>
      </Card>

      {/* Group 2: Visual & interaction preferences */}
      <Card className="space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-black text-slate-900">
          <Sliders className="h-4 w-4 text-[#1CB0F6]" aria-hidden="true" />
          Experiência visual e interação
        </h3>

        <div className="space-y-2.5">
          <SwitchRow
            id="pref-reduced-motion"
            icon={Sparkles}
            title="Reduzir animações"
            description="Diminui transições e efeitos de movimento. Quando desativado, a plataforma também respeita a opção de movimento reduzido do sistema operacional."
            checked={reducedMotion}
            onChange={(v) => {
              setReducedMotion(v);
              setSaveState('idle');
            }}
          />
          <SwitchRow
            id="pref-sound-effects"
            icon={Volume2}
            title="Efeitos sonoros"
            description="Sons leves ao acertar questões e concluir lições."
            checked={soundEffects}
            onChange={(v) => {
              setSoundEffects(v);
              setSaveState('idle');
            }}
          />
          <SwitchRow
            id="pref-email-reminders"
            icon={Bell}
            title="Lembretes por e-mail"
            description="Preferência para receber lembretes de estudo quando o serviço de e-mail estiver ativo."
            checked={emailReminders}
            onChange={(v) => {
              setEmailReminders(v);
              setSaveState('idle');
            }}
          />
          <SwitchRow
            id="pref-show-leaderboard"
            icon={Target}
            title="Participar de comparativos de progresso"
            description="Controla sua visibilidade em recursos competitivos e rankings da plataforma."
            checked={showLeaderboard}
            onChange={(v) => {
              setShowLeaderboard(v);
              setSaveState('idle');
            }}
          />
          <SwitchRow
            id="pref-wifi-only"
            icon={Wifi}
            title="Baixar lições offline apenas no Wi-Fi"
            description="Preferência pessoal para economizar dados móveis em conteúdos baixados."
            checked={offlineWifiOnly}
            onChange={(v) => {
              setOfflineWifiOnly(v);
              setSaveState('idle');
            }}
          />
        </div>
      </Card>

      {saveState === 'error' && errorMessage && (
        <div
          role="alert"
          className="rounded-2xl border-2 border-rose-300 bg-rose-50 px-4 py-3 text-xs font-extrabold text-rose-800"
        >
          {errorMessage}
        </div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button
          type="submit"
          variant="brand"
          disabled={saveState === 'saving'}
          className="w-full sm:w-auto"
        >
          {saveState === 'saving' ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Salvando...
            </>
          ) : (
            'Salvar preferências'
          )}
        </Button>
      </div>
    </form>
  );
}
