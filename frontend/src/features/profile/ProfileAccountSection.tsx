import { useState } from 'react';
import { Check, Copy, KeyRound, Loader2, Lock, Mail, Shield, User as UserIcon } from 'lucide-react';
import { api } from '@/api/endpoints';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { useAuthStore } from '@/stores/authStore';

const ROLE_LABELS: Record<string, string> = {
  platform_admin: 'Administrador da Plataforma',
  org_admin: 'Administrador Institucional',
  teacher: 'Professor / Autor',
  student: 'Estudante',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    return err.message;
  }
  return fallback;
}

export function ProfileAccountSection() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatar_url || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileStatus, setProfileStatus] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const [copiedId, setCopiedId] = useState(false);

  if (!user) return null;

  const createdDate = user.created_at
    ? new Date(user.created_at).toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })
    : 'Não disponível';

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileStatus(null);
    try {
      const updated = await api.updateMe({
        full_name: fullName.trim(),
        avatar_url: avatarUrl.trim(),
      });
      setUser(updated);
      setProfileStatus({ kind: 'success', text: 'Dados da conta salvos com sucesso.' });
    } catch (err) {
      setProfileStatus({
        kind: 'error',
        text: getErrorMessage(err, 'Erro ao salvar os dados da conta.'),
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordStatus(null);
    if (newPassword.length < 8) {
      setPasswordStatus({
        kind: 'error',
        text: 'A nova senha deve ter pelo menos 8 caracteres.',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordStatus({
        kind: 'error',
        text: 'A confirmação da nova senha não confere.',
      });
      return;
    }

    setSavingPassword(true);
    try {
      await api.changeMyPassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordStatus({
        kind: 'success',
        text: 'Senha alterada com sucesso. Outras sessões ativas foram encerradas por segurança.',
      });
    } catch (err) {
      setPasswordStatus({
        kind: 'error',
        text: getErrorMessage(err, 'Não foi possível alterar a senha.'),
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleCopyAccountId = async () => {
    try {
      await navigator.clipboard.writeText(user.id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    } catch {
      // Clipboard unavailable in insecure context
    }
  };

  const previewAvatar = avatarUrl.trim();
  const isSafeAvatarPreview =
    previewAvatar.startsWith('https://') || previewAvatar.startsWith('http://');

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-xl font-black text-slate-900">Minha conta</h2>
        <p className="text-sm font-semibold text-slate-500">
          Gerencie suas informações pessoais, avatar e credenciais de acesso.
        </p>
      </div>

      {/* Identity overview + edit name/avatar */}
      <Card>
        <form onSubmit={handleSaveAccount} className="space-y-5">
          <div className="flex flex-col items-center gap-4 border-b border-slate-100 pb-5 text-center sm:flex-row sm:text-left">
            {isSafeAvatarPreview ? (
              <img
                src={previewAvatar}
                alt={`Avatar de ${user.full_name}`}
                className="h-20 w-20 shrink-0 rounded-3xl border-2 border-[#58CC02]/40 object-cover"
              />
            ) : (
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-3xl bg-[#58CC02] text-2xl font-black text-white shadow-sm">
                {getInitials(fullName || user.full_name)}
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <p className="truncate text-lg font-black text-slate-900">{user.full_name}</p>
              <p className="truncate text-xs font-bold text-slate-500">{user.email}</p>
              <div className="flex flex-wrap justify-center gap-1.5 pt-1 sm:justify-start">
                {user.roles.map((r) => (
                  <Badge key={r} tone="sky">
                    {ROLE_LABELS[r] ?? r}
                  </Badge>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-slate-600">
                <UserIcon className="h-3.5 w-3.5" aria-hidden="true" /> Nome completo
              </span>
              <Input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                minLength={2}
                maxLength={160}
                required
              />
            </label>

            <label className="block space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-slate-600">
                <Mail className="h-3.5 w-3.5" aria-hidden="true" /> E-mail cadastrado
              </span>
              <Input value={user.email} readOnly disabled className="bg-slate-100 text-slate-500" />
              <span className="block text-[11px] font-semibold text-slate-500">
                Alteração de e-mail exige verificação dedicada e não está habilitada pelo perfil.
              </span>
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-extrabold uppercase text-slate-600">
              URL da foto / avatar (opcional)
            </span>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                type="url"
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder="https://exemplo.com/minha-foto.jpg"
                className="flex-1"
              />
              {avatarUrl && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAvatarUrl('')}
                  className="shrink-0"
                >
                  Remover foto
                </Button>
              )}
            </div>
          </label>

          {profileStatus && (
            <div
              role="status"
              aria-live="polite"
              className={`rounded-2xl border-2 px-4 py-3 text-xs font-extrabold ${
                profileStatus.kind === 'success'
                  ? 'border-[#58CC02] bg-[#58CC02]/15 text-[#2E7200]'
                  : 'border-rose-300 bg-rose-50 text-rose-800'
              }`}
            >
              {profileStatus.text}
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button type="submit" variant="brand" disabled={savingProfile} className="w-full sm:w-auto">
              {savingProfile ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Salvando...
                </>
              ) : (
                'Salvar dados da conta'
              )}
            </Button>
          </div>
        </form>
      </Card>

      {/* Account metadata (read-only) */}
      <Card className="space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-black text-slate-900">
          <Shield className="h-4 w-4 text-[#1CB0F6]" aria-hidden="true" />
          Informações da conta
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-[11px] font-extrabold uppercase text-slate-500">
              Identificação da conta
            </p>
            <div className="mt-1 flex items-center justify-between gap-2">
              <code className="truncate font-mono text-xs font-bold text-slate-800">{user.id}</code>
              <button
                type="button"
                onClick={handleCopyAccountId}
                className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-[11px] font-extrabold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                {copiedId ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#58CC02]" aria-hidden="true" /> Copiado
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Copiar
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-[11px] font-extrabold uppercase text-slate-500">Data de cadastro</p>
            <p className="mt-1 text-sm font-black text-slate-800">{createdDate}</p>
          </div>
        </div>
        <p className="text-[11px] font-semibold text-slate-500">
          Papéis e permissões administrativas são gerenciados exclusivamente por administradores da
          plataforma e não podem ser alterados pelo perfil pessoal.
        </p>
      </Card>

      {/* Change Password */}
      <Card>
        <form onSubmit={handleChangePassword} className="space-y-4">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-black text-slate-900">
              <KeyRound className="h-4 w-4 text-slate-700" aria-hidden="true" />
              Alterar senha
            </h3>
            <p className="mt-0.5 text-xs font-semibold text-slate-500">
              Use uma senha forte com ao menos 8 caracteres.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">Senha atual</span>
              <Input
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">Nova senha</span>
              <Input
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">
                Confirmar nova senha
              </span>
              <Input
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </label>
          </div>

          {passwordStatus && (
            <div
              role="status"
              aria-live="polite"
              className={`rounded-2xl border-2 px-4 py-3 text-xs font-extrabold ${
                passwordStatus.kind === 'success'
                  ? 'border-[#58CC02] bg-[#58CC02]/15 text-[#2E7200]'
                  : 'border-rose-300 bg-rose-50 text-rose-800'
              }`}
            >
              {passwordStatus.text}
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button
              type="submit"
              variant="outline"
              disabled={savingPassword}
              className="w-full sm:w-auto"
            >
              {savingPassword ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Atualizando...
                </>
              ) : (
                <>
                  <Lock className="h-4 w-4" aria-hidden="true" /> Atualizar senha
                </>
              )}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
