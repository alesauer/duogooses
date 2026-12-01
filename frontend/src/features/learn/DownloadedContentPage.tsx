import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CloudDownload,
  CloudOff,
  HardDrive,
  Play,
  RefreshCw,
  Trash2,
  Wifi,
} from 'lucide-react';
import { useOnlineStatus } from '@/adapters/connectivity';
import { Mascot } from '@/components/learning-ui/Mascot';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { useAuthStore } from '@/stores/authStore';
import { useOfflineStore } from '@/stores/offlineStore';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DownloadedContentPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const online = useOnlineStatus();

  const downloadedLessons = useOfflineStore((s) => s.downloadedLessons);
  const queuedEvents = useOfflineStore((s) => s.queuedEvents);
  const isSyncing = useOfflineStore((s) => s.isSyncing);
  const lastSyncedAt = useOfflineStore((s) => s.lastSyncedAt);
  const lastSyncSummary = useOfflineStore((s) => s.lastSyncSummary);
  const syncNow = useOfflineStore((s) => s.syncNow);
  const removeDownload = useOfflineStore((s) => s.removeDownload);

  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const estimatedBytes = useMemo(() => {
    try {
      const payload = JSON.stringify({ downloadedLessons, queuedEvents });
      return new Blob([payload]).size;
    } catch {
      return 0;
    }
  }, [downloadedLessons, queuedEvents]);

  const handleSync = async () => {
    if (!user?.id || !online) return;
    setSyncNotice(null);
    const res = await syncNow(user.id);
    if (res) {
      void queryClient.invalidateQueries({ queryKey: ['gamification'] });
      void queryClient.invalidateQueries({ queryKey: ['progress'] });
      void queryClient.invalidateQueries({ queryKey: ['mastery'] });
      setSyncNotice(
        `Sincronização concluída: ${res.summary.accepted} aceita(s), ${res.summary.duplicates} duplicada(s), ${res.summary.conflicts} conflito(s).`,
      );
    } else {
      setSyncNotice('Nenhuma pendência na fila para sincronizar.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => navigate('/learn')}
            className="-ml-2 mb-1 w-fit px-2"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Voltar para Estudar
          </Button>
          <h1 className="flex items-center gap-2 text-2xl font-black text-slate-900">
            <CloudDownload className="h-6 w-6 text-[#1CB0F6]" aria-hidden="true" />
            Conteúdos baixados
          </h1>
          <p className="text-sm font-semibold text-slate-500">
            Estude suas lições baixadas mesmo sem internet e sincronize respostas com segurança.
          </p>
        </div>

        <Button
          type="button"
          variant="sky"
          size="sm"
          disabled={!online || queuedEvents.length === 0 || isSyncing}
          onClick={handleSync}
          className="w-full sm:w-auto"
        >
          <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
          {isSyncing ? 'Sincronizando...' : `Sincronizar (${queuedEvents.length})`}
        </Button>
      </div>

      {/* Status summary cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="space-y-1 p-4">
          <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-slate-500">
            {online ? (
              <Wifi className="h-3.5 w-3.5 text-[#58CC02]" aria-hidden="true" />
            ) : (
              <CloudOff className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
            )}
            Conexão
          </p>
          <p className="text-lg font-black text-slate-900">{online ? 'Online' : 'Offline'}</p>
          <p className="text-[11px] font-semibold text-slate-500">
            {online ? 'Pronto para sincronizar' : 'Modo offline seguro'}
          </p>
        </Card>

        <Card className="space-y-1 p-4">
          <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-slate-500">
            <HardDrive className="h-3.5 w-3.5 text-[#1CB0F6]" aria-hidden="true" />
            Espaço usado
          </p>
          <p className="text-lg font-black text-slate-900">{formatBytes(estimatedBytes)}</p>
          <p className="text-[11px] font-semibold text-slate-500">
            {downloadedLessons.length} liç{downloadedLessons.length === 1 ? 'ão' : 'ões'} no IndexedDB
          </p>
        </Card>

        <Card className="space-y-1 p-4">
          <p className="text-xs font-extrabold uppercase text-slate-500">Pendências</p>
          <p className="text-lg font-black text-slate-900">{queuedEvents.length}</p>
          <p className="text-[11px] font-semibold text-slate-500">
            {queuedEvents.length === 0 ? 'Tudo sincronizado' : 'Aguardando envio'}
          </p>
        </Card>

        <Card className="space-y-1 p-4">
          <p className="text-xs font-extrabold uppercase text-slate-500">Última sincronização</p>
          <p className="text-sm font-black text-slate-900">
            {lastSyncedAt ? new Date(lastSyncedAt).toLocaleString('pt-BR') : 'Ainda não realizada'}
          </p>
          {lastSyncSummary && (
            <p className="text-[11px] font-semibold text-[#2E7200]">
              {lastSyncSummary.accepted} aceita(s)
            </p>
          )}
        </Card>
      </div>

      {syncNotice && (
        <div
          role="status"
          className="rounded-2xl border-2 border-[#58CC02] bg-[#58CC02]/15 px-4 py-3 text-xs font-extrabold text-[#2E7200]"
        >
          {syncNotice}
        </div>
      )}

      {/* Downloaded lessons list */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-black text-slate-900">Lições disponíveis offline</h2>
          <Badge tone="sky">{downloadedLessons.length} baixada(s)</Badge>
        </div>

        <p className="text-xs font-semibold text-slate-600">
          O servidor continua sendo a autoridade final para correção, XP e domínio. Ao sair da
          conta, os conteúdos baixados são removidos automaticamente deste dispositivo.
        </p>

        {downloadedLessons.length === 0 ? (
          <div className="rounded-2xl bg-slate-50 px-4 py-8 text-center">
            <Mascot mood="happy" size="sm" className="mx-auto" />
            <p className="mt-3 text-sm font-black text-slate-800">
              Nenhuma lição baixada neste dispositivo.
            </p>
            <p className="mt-1 text-xs font-semibold text-slate-500">
              Na aba Estudar, toque no ícone de nuvem em qualquer lição para baixá-la para uso
              offline.
            </p>
            <Button
              type="button"
              variant="brand"
              size="sm"
              onClick={() => navigate('/learn')}
              className="mt-4"
            >
              Explorar trilhas de estudo
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {downloadedLessons.map((bundle) => (
              <div
                key={bundle.lesson.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border-2 border-slate-200 bg-white p-4"
              >
                <div className="space-y-1">
                  <Badge tone="brand">{bundle.subject_title}</Badge>
                  <p className="text-sm font-black text-slate-900">{bundle.lesson.title}</p>
                  <p className="text-xs font-semibold text-slate-500">
                    {bundle.lesson.activities.length} atividade(s) • Baixada em{' '}
                    {new Date(bundle.downloaded_at).toLocaleDateString('pt-BR')}
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <Button
                    type="button"
                    variant="brand"
                    size="sm"
                    onClick={() => navigate(`/lesson/${bundle.lesson.id}`)}
                    className="flex-1"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" /> Estudar
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`Remover download de ${bundle.lesson.title}`}
                    onClick={() => user?.id && void removeDownload(user.id, bundle.lesson.id)}
                  >
                    <Trash2 className="h-4 w-4 text-slate-600" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
