import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ApiError } from '@/api/client';
import { api } from '@/api/endpoints';
import { Mascot } from '@/components/learning-ui/Mascot';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { APP_NAME } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';

const loginSchema = z.object({
  email: z.string().email('Informe um e-mail válido.'),
  password: z.string().min(1, 'Informe sua senha.'),
});

const registerSchema = z.object({
  full_name: z.string().min(2, 'Informe seu nome completo.'),
  email: z.string().email('Informe um e-mail válido.'),
  password: z.string().min(8, 'A senha precisa ter pelo menos 8 caracteres.'),
});

type LoginValues = z.infer<typeof loginSchema>;
type RegisterValues = z.infer<typeof registerSchema>;

export function AuthPage() {
  const [searchParams] = useSearchParams();
  const inviteToken = searchParams.get('invite') || '';
  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'invite'>(
    inviteToken ? 'invite' : 'login',
  );
  const [serverError, setServerError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [forgotEmail, setForgotEmail] = useState('');
  const [invitePassword, setInvitePassword] = useState('');
  const [inviteConfirm, setInviteConfirm] = useState('');
  const [busy, setBusy] = useState(false);

  const login = useAuthStore((s) => s.login);
  const registerUser = useAuthStore((s) => s.register);
  const setSession = useAuthStore((s) => s.setSession);
  const navigate = useNavigate();

  const loginForm = useForm<LoginValues>({ resolver: zodResolver(loginSchema) });
  const registerForm = useForm<RegisterValues>({ resolver: zodResolver(registerSchema) });

  const onLogin = async (values: LoginValues) => {
    setServerError(null);
    setBusy(true);
    try {
      await login(values.email, values.password);
      navigate('/', { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Não foi possível entrar.');
    } finally {
      setBusy(false);
    }
  };

  const onRegister = async (values: RegisterValues) => {
    setServerError(null);
    setBusy(true);
    try {
      await registerUser(values.email, values.password, values.full_name);
      navigate('/', { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Não foi possível criar conta.');
    } finally {
      setBusy(false);
    }
  };

  const onForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setInfoMessage(null);
    setBusy(true);
    try {
      const res = await api.forgotPassword(forgotEmail);
      setInfoMessage(res.message);
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Erro ao solicitar recuperação.');
    } finally {
      setBusy(false);
    }
  };

  const onAcceptInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    if (invitePassword.length < 8) {
      setServerError('A senha precisa ter pelo menos 8 caracteres.');
      return;
    }
    if (invitePassword !== inviteConfirm) {
      setServerError('A confirmação de senha não confere.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.acceptInvite({ token: inviteToken, new_password: invitePassword });
      setSession(res.user, res.access_token, res.csrf_token);
      navigate('/', { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Convite inválido ou expirado.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#F7F8F5] px-4 py-8">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <Mascot
            mood={mode === 'register' ? 'celebrating' : 'happy'}
            size="lg"
          />
          <h1 className="mt-3 text-3xl font-black tracking-tight text-[#58CC02]">{APP_NAME}</h1>
          <p className="mt-1 text-sm font-bold text-slate-600">
            Estudo universitário em sessões curtas, interativas e progressivas.
          </p>
        </div>

        <Card className="space-y-5 p-6">
          <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setServerError(null);
                setInfoMessage(null);
              }}
              className={`min-h-10 rounded-xl text-sm font-extrabold transition cursor-pointer ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setServerError(null);
                setInfoMessage(null);
              }}
              className={`min-h-10 rounded-xl text-sm font-extrabold transition cursor-pointer ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              Criar conta
            </button>
          </div>

          {serverError && (
            <div
              role="alert"
              className="rounded-2xl border-2 border-[#FF6B6B]/40 bg-[#FF6B6B]/10 px-4 py-3 text-sm font-bold text-[#B42323]"
            >
              {serverError}
            </div>
          )}

          {infoMessage && (
            <div
              role="status"
              className="rounded-2xl border-2 border-[#58CC02]/40 bg-[#58CC02]/10 px-4 py-3 text-sm font-bold text-[#2E7200]"
            >
              {infoMessage}
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={loginForm.handleSubmit(onLogin)} className="space-y-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                  E-mail
                </span>
                <Input
                  type="email"
                  autoComplete="email"
                  placeholder="voce@universidade.edu.br"
                  {...loginForm.register('email')}
                />
                {loginForm.formState.errors.email && (
                  <p className="text-xs font-bold text-[#DC4C4C]">
                    {loginForm.formState.errors.email.message}
                  </p>
                )}
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                  Senha
                </span>
                <Input
                  type="password"
                  autoComplete="current-password"
                  placeholder="Sua senha"
                  {...loginForm.register('password')}
                />
                {loginForm.formState.errors.password && (
                  <p className="text-xs font-bold text-[#DC4C4C]">
                    {loginForm.formState.errors.password.message}
                  </p>
                )}
              </label>

              <Button type="submit" variant="brand" size="lg" className="w-full" disabled={busy}>
                {busy ? 'Entrando...' : 'Entrar na plataforma'}
              </Button>

              <button
                type="button"
                onClick={() => setMode('forgot')}
                className="w-full text-center text-xs font-extrabold text-[#1CB0F6] hover:underline cursor-pointer"
              >
                Esqueci minha senha
              </button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={registerForm.handleSubmit(onRegister)} className="space-y-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                  Nome completo
                </span>
                <Input
                  type="text"
                  autoComplete="name"
                  placeholder="Ex.: Ana Souza"
                  {...registerForm.register('full_name')}
                />
                {registerForm.formState.errors.full_name && (
                  <p className="text-xs font-bold text-[#DC4C4C]">
                    {registerForm.formState.errors.full_name.message}
                  </p>
                )}
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                  E-mail
                </span>
                <Input
                  type="email"
                  autoComplete="email"
                  placeholder="ana@universidade.edu.br"
                  {...registerForm.register('email')}
                />
                {registerForm.formState.errors.email && (
                  <p className="text-xs font-bold text-[#DC4C4C]">
                    {registerForm.formState.errors.email.message}
                  </p>
                )}
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                  Senha (mín. 8 caracteres)
                </span>
                <Input
                  type="password"
                  autoComplete="new-password"
                  placeholder="Crie uma senha forte"
                  {...registerForm.register('password')}
                />
                {registerForm.formState.errors.password && (
                  <p className="text-xs font-bold text-[#DC4C4C]">
                    {registerForm.formState.errors.password.message}
                  </p>
                )}
              </label>

              <Button type="submit" variant="brand" size="lg" className="w-full" disabled={busy}>
                {busy ? 'Criando conta...' : 'Começar gratuitamente'}
              </Button>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={onForgot} className="space-y-4">
              <p className="text-sm font-semibold text-slate-600">
                Informe seu e-mail cadastrado para receber as instruções de redefinição.
              </p>
              <Input
                type="email"
                required
                placeholder="voce@universidade.edu.br"
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
              />
              <Button type="submit" variant="sky" size="lg" className="w-full" disabled={busy}>
                {busy ? 'Enviando...' : 'Enviar recuperação'}
              </Button>
              <button
                type="button"
                onClick={() => setMode('login')}
                className="w-full text-center text-xs font-extrabold text-slate-500 hover:underline cursor-pointer"
              >
                Voltar para login
              </button>
            </form>
          )}

          {mode === 'invite' && (
            <form onSubmit={onAcceptInvite} className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-black text-slate-900">Ativar convite de acesso</h2>
                <p className="text-xs font-semibold text-slate-600">
                  Defina sua senha pessoal (mínimo 8 caracteres) para concluir seu cadastro.
                </p>
              </div>
              <Input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Crie sua senha"
                value={invitePassword}
                onChange={(e) => setInvitePassword(e.target.value)}
              />
              <Input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Confirme sua senha"
                value={inviteConfirm}
                onChange={(e) => setInviteConfirm(e.target.value)}
              />
              <Button type="submit" variant="brand" size="lg" className="w-full" disabled={busy}>
                {busy ? 'Ativando conta...' : 'Ativar conta e entrar'}
              </Button>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
