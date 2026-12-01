import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CloudDownload,
  Download,
  LogOut,
  RefreshCw,
  ShieldAlert,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { api } from '@/api/endpoints';
import { AchievementCard } from '@/components/learning-ui/GamificationWidgets';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { GansoAISettingsCard } from '@/features/profile/GansoAISettingsCard';
import { isPlatformAdmin, useAuthStore } from '@/stores/authStore';
import { useOfflineStore } from '@/stores/offlineStore';

const TIMEZONES = [
  'America/Sao_Paulo',
  'America/Manaus',
  'America/Recife',
  'America/Fortaleza',
  'America/Rio_Branco',
  'UTC',
  'Europe/Lisbon',
];

export function ProfilePage() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const logout = useAuthStore((s) => s.logout);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const downloadedLessons = useOfflineStore((s) => s.downloadedLessons);
  const queuedEvents = useOfflineStore((s) => s.queuedEvents);
  const isSyncing = useOfflineStore((s) => s.isSyncing);
  const syncNow = useOfflineStore((s) => s.syncNow);
  const removeDownload = useOfflineStore((s) => s.removeDownload);
  const resetOfflineMemory = useOfflineStore((s) => s.resetMemory);

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [timezone, setTimezone] = useState(user?.timezone || 'America/Sao_Paulo');
  const [dailyGoalXp, setDailyGoalXp] = useState(user?.daily_goal_xp || 50);
  const [reducedMotion, setReducedMotion] = useState(Boolean(user?.preferences.reduced_motion));
  const [soundEffects, setSoundEffects] = useState(Boolean(user?.preferences.sound_effects));
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const { data: achievements } = useQuery({
    queryKey: ['achievements', 'me'],
    queryFn: () => api.getMyAchievements(),
  });

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const updated = await api.updateMe({
      full_name: fullName,
      timezone,
      daily_goal_xp: Number(dailyGoalXp),
    });
    await api.updatePreferences({
      reduced_motion: reducedMotion,
      sound_effects: soundEffects,
    });
    setUser({
      ...updated,
      preferences: { ...updated.preferences, reduced_motion: reducedMotion, sound_effects: soundEffects },
    });
    void queryClient.invalidateQueries({ queryKey: ['gamification'] });
    setStatusMsg('Perfil e preferências salvos com sucesso!');
    setTimeout(() => setStatusMsg(null), 3000);
  };

  const handleExportLGPD = async () => {
    const data = await api.exportMyData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `duogooses-meus-dados-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLogout = async () => {
    await logout();
    resetOfflineMemory();
    queryClient.clear();
    navigate('/auth', { replace: true });
  };

  const handleDeleteAccount = async () => {
    await api.deleteMyAccount();
    await handleLogout();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-14 w-14 items-center justify-center rounded-3xl bg-[#58CC02] text-white">
            <UserIcon className="h-7 w-7" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-slate-900">{user?.full_name}</h1>
            <p className="text-xs font-bold text-slate-500">{user?.email}</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {user?.roles.map((r) => (
                <Badge key={r} tone="sky">
                  {r}
                </Badge>
              ))}
            </div>
          </div>
        </div>

        <Button variant="outline" onClick={handleLogout}>
          <LogOut className="h-4 w-4" aria-hidden="true" /> Sair da conta
        </Button>
      </div>

      {statusMsg && (
        <div
          role="status"
          className="rounded-2xl border-2 border-[#58CC02] bg-[#58CC02]/15 px-4 py-3 text-sm font-extrabold text-[#2E7200]"
        >
          {statusMsg}
        </div>
      )}

      {isPlatformAdmin(user) && <GansoAISettingsCard />}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <form onSubmit={saveProfile} className="space-y-4">
            <h2 className="text-base font-black text-slate-900">Perfil & Preferências</h2>

            <label className="block space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">Nome completo</span>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-xs font-extrabold uppercase text-slate-600">
                  Fuso horário (streak)
                </span>
                <select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="min-h-11 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-sm font-bold text-slate-900"
                >
                  {TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-extrabold uppercase text-slate-600">
                  Meta diária (XP)
                </span>
                <Input
                  type="number"
                  min={10}
                  max={500}
                  step={10}
                  value={dailyGoalXp}
                  onChange={(e) => setDailyGoalXp(Number(e.target.value))}
                />
              </label>
            </div>

            <div className="space-y-2.5 pt-1">
              <label className="flex items-center justify-between rounded-2xl border border-slate-200 p-3">
                <span className="text-sm font-bold text-slate-700">Reduzir animações</span>
                <input
                  type="checkbox"
                  checked={reducedMotion}
                  onChange={(e) => setReducedMotion(e.target.checked)}
                  className="h-5 w-5 accent-[#58CC02]"
                />
              </label>
              <label className="flex items-center justify-between rounded-2xl border border-slate-200 p-3">
                <span className="text-sm font-bold text-slate-700">Efeitos sonoros</span>
                <input
                  type="checkbox"
                  checked={soundEffects}
                  onChange={(e) => setSoundEffects(e.target.checked)}
                  className="h-5 w-5 accent-[#58CC02]"
                />
              </label>
            </div>

            <Button type="submit" variant="brand" className="w-full">
              Salvar alterações
            </Button>
          </form>
        </Card>

        {/* Offline Storage & Sync */}
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-black text-slate-900">
              <CloudDownload className="h-5 w-5 text-[#1CB0F6]" aria-hidden="true" /> Offline &
              Sincronização
            </h2>
            <Button
              variant="sky"
              size="sm"
              disabled={queuedEvents.length === 0 || isSyncing}
              onClick={() => user?.id && void syncNow(user.id)}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
              Sincronizar ({queuedEvents.length})
            </Button>
          </div>
          <p className="text-xs font-semibold text-slate-600">
            Lições baixadas são armazenadas localmente no IndexedDB e limpas automaticamente ao sair
            da conta.
          </p>
          {downloadedLessons.length === 0 ? (
            <p className="rounded-2xl bg-slate-50 p-4 text-xs font-bold text-slate-500">
              Nenhuma lição baixada neste dispositivo.
            </p>
          ) : (
            <div className="space-y-2">
              {downloadedLessons.map((b) => (
                <div
                  key={b.lesson.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-slate-800">
                      {b.lesson.title}
                    </p>
                    <p className="text-xs font-semibold text-slate-500">{b.subject_title}</p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => user?.id && void removeDownload(user.id, b.lesson.id)}
                  >
                    <Trash2 className="h-4 w-4 text-slate-500" aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Achievements */}
      <Card className="space-y-4">
        <h2 className="text-base font-black text-slate-900">Conquistas</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {(achievements?.items ?? []).map((item) => (
            <AchievementCard key={item.id} item={item} />
          ))}
        </div>
      </Card>

      {/* LGPD Privacy Controls */}
      <Card className="space-y-4 border-slate-300">
        <h2 className="flex items-center gap-2 text-base font-black text-slate-900">
          <ShieldAlert className="h-5 w-5 text-slate-700" aria-hidden="true" /> Privacidade & LGPD
        </h2>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" size="sm" onClick={handleExportLGPD}>
            <Download className="h-4 w-4" aria-hidden="true" /> Exportar meus dados (JSON)
          </Button>
          {!confirmDelete ? (
            <Button variant="coral" size="sm" onClick={() => setConfirmDelete(true)}>
              Encerrar e anonimizar conta
            </Button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="coral" size="sm" onClick={handleDeleteAccount}>
                Confirmar exclusão permanente
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
                Cancelar
              </Button>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
