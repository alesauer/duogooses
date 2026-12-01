import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Download,
  Loader2,
  MonitorSmartphone,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '@/api/endpoints';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { useAuthStore } from '@/stores/authStore';
import { useOfflineStore } from '@/stores/offlineStore';

function getErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    return err.message;
  }
  return fallback;
}

export function ProfilePrivacySection() {
  const logout = useAuthStore((s) => s.logout);
  const resetOfflineMemory = useOfflineStore((s) => s.resetMemory);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [exporting, setExporting] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteAcknowledged, setDeleteAcknowledged] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const { data: sessionsData, isLoading: loadingSessions, refetch: refetchSessions } = useQuery({
    queryKey: ['users', 'me', 'sessions'],
    queryFn: () => api.listMySessions(),
  });

  const sessions = sessionsData?.items ?? [];

  const handleExportLGPD = async () => {
    setExporting(true);
    setExportFeedback(null);
    try {
      const data = await api.exportMyData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `duogooses-meus-dados-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setExportFeedback('Exportação concluída! O arquivo JSON foi baixado para o seu dispositivo.');
    } catch (err) {
      setExportFeedback(getErrorMessage(err, 'Não foi possível exportar seus dados agora.'));
    } finally {
      setExporting(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setRevokingId(sessionId);
    try {
      await api.revokeMySession(sessionId);
      await refetchSessions();
    } finally {
      setRevokingId(null);
    }
  };

  const canConfirmDelete =
    deleteAcknowledged &&
    deleteConfirmText.trim().toUpperCase() === 'EXCLUIR' &&
    deletePassword.length >= 1;

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfirmDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await api.deleteMyAccount({
        password: deletePassword,
        confirmation_text: deleteConfirmText.trim().toUpperCase(),
      });
      await logout();
      resetOfflineMemory();
      queryClient.clear();
      navigate('/auth', { replace: true });
    } catch (err) {
      setDeleteError(
        getErrorMessage(err, 'Não foi possível confirmar o encerramento da conta. Verifique sua senha.'),
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-xl font-black text-slate-900">Privacidade e segurança</h2>
        <p className="text-sm font-semibold text-slate-500">
          Controle seus dados pessoais (LGPD), sessões conectadas e encerramento da conta.
        </p>
      </div>

      {/* LGPD Data Portability */}
      <Card className="space-y-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-[#1CB0F6]">
            <Download className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-black text-slate-900">Exportar meus dados (LGPD)</h3>
            <p className="text-xs font-semibold text-slate-600">
              Baixe um arquivo JSON com seu perfil, preferências, vínculos organizacionais e eventos
              recentes de auditoria da sua conta.
            </p>
          </div>
        </div>

        {exportFeedback && (
          <p
            role="status"
            className="rounded-2xl border border-[#58CC02]/40 bg-[#58CC02]/10 px-3.5 py-2.5 text-xs font-extrabold text-[#2E7200]"
          >
            {exportFeedback}
          </p>
        )}

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={exporting}
          onClick={handleExportLGPD}
          className="w-full sm:w-auto"
        >
          {exporting ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="h-4 w-4" aria-hidden="true" />
          )}
          Exportar meus dados (JSON)
        </Button>
      </Card>

      {/* Active Sessions */}
      <Card className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-black text-slate-900">
            <MonitorSmartphone className="h-4 w-4 text-slate-700" aria-hidden="true" />
            Sessões ativas
          </h3>
          <Badge tone="neutral">{sessions.length} ativa{sessions.length === 1 ? '' : 's'}</Badge>
        </div>

        {loadingSessions ? (
          <p className="text-xs font-bold text-slate-500">Carregando sessões...</p>
        ) : sessions.length === 0 ? (
          <p className="rounded-2xl bg-slate-50 p-3 text-xs font-semibold text-slate-500">
            Nenhuma sessão persistente adicional registrada no momento.
          </p>
        ) : (
          <div className="space-y-2">
            {sessions.map((s) => (
              <div
                key={s.id}
                className="flex flex-col justify-between gap-2 rounded-2xl border border-slate-200 p-3 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate text-xs font-extrabold text-slate-800">{s.user_agent}</p>
                    {s.is_current && <Badge tone="brand">Sessão atual</Badge>}
                  </div>
                  <p className="text-[11px] font-semibold text-slate-500">
                    Iniciada em {new Date(s.created_at).toLocaleString('pt-BR')}
                    {s.ip_address ? ` • IP ${s.ip_address}` : ''}
                  </p>
                </div>
                {!s.is_current && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={revokingId === s.id}
                    onClick={() => void handleRevokeSession(s.id)}
                    className="w-full text-rose-600 hover:bg-rose-50 sm:w-auto"
                  >
                    {revokingId === s.id ? 'Encerrando...' : 'Encerrar sessão'}
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* LGPD Transparency */}
      <Card className="space-y-2 bg-slate-50/70">
        <h3 className="flex items-center gap-2 text-sm font-black text-slate-900">
          <ShieldCheck className="h-4 w-4 text-[#58CC02]" aria-hidden="true" />
          Informações de privacidade
        </h3>
        <ul className="list-disc space-y-1 pl-5 text-xs font-semibold text-slate-600">
          <li>Coletamos apenas os dados necessários para autenticação, progresso acadêmico e gamificação.</li>
          <li>Dados baixados para estudo offline são limpos automaticamente deste dispositivo ao sair da conta.</li>
          <li>Registros de auditoria exigidos por segurança e conformidade legal podem ser retidos de forma anonimizada.</li>
        </ul>
      </Card>

      {/* Account Deactivation / Anonymization */}
      <Card className="space-y-3 border-2 border-rose-200 bg-rose-50/30">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-600">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-black text-rose-900">Encerrar e anonimizar conta</h3>
            <p className="text-xs font-semibold text-rose-800/80">
              Desativa seu acesso permanentemente, revoga todas as sessões e anonimiza seus dados
              pessoais identificáveis, preservando apenas registros exigidos por obrigação legal.
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="coral"
          size="sm"
          onClick={() => {
            setShowDeleteModal(true);
            setDeleteError(null);
          }}
          className="w-full sm:w-auto"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Solicitar encerramento da conta
        </Button>
      </Card>

      {/* Reinforced Confirmation Modal */}
      {showDeleteModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-3 sm:items-center sm:p-4"
        >
          <div className="w-full max-w-md rounded-3xl border-2 border-rose-200 bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-rose-700">
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                <h3 id="delete-account-modal-title" className="text-base font-black">
                  Confirmar encerramento da conta
                </h3>
              </div>
              <button
                type="button"
                aria-label="Fechar janela"
                onClick={() => setShowDeleteModal(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleDeleteAccount} className="mt-4 space-y-3.5">
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-900">
                <p className="font-black">Esta ação é irreversível:</p>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  <li>Seu nome, e-mail e avatar serão anonimizados e todas as sessões revogadas.</li>
                  <li>Você perderá o acesso ao seu histórico, XP e conquistas nesta conta.</li>
                  <li>Registros mínimos de auditoria podem permanecer anonimizados por obrigação legal.</li>
                </ul>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-slate-200 p-3 text-xs font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={deleteAcknowledged}
                  onChange={(e) => setDeleteAcknowledged(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-rose-600"
                />
                <span>Compreendo que o encerramento e a anonimização da minha conta são definitivos.</span>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-extrabold uppercase text-slate-600">
                  Digite <span className="text-rose-700">EXCLUIR</span> para confirmar
                </span>
                <Input
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="EXCLUIR"
                  autoComplete="off"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-extrabold uppercase text-slate-600">
                  Confirme sua senha atual
                </span>
                <Input
                  type="password"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </label>

              {deleteError && (
                <p
                  role="alert"
                  className="rounded-2xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-extrabold text-rose-800"
                >
                  {deleteError}
                </p>
              )}

              <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setShowDeleteModal(false)}
                  disabled={deleting}
                  className="w-full sm:w-auto"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  variant="coral"
                  disabled={!canConfirmDelete || deleting}
                  className="w-full sm:w-auto"
                >
                  {deleting ? 'Encerrando...' : 'Confirmar encerramento'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
