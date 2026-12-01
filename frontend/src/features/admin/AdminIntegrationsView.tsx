import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  HardDrive,
  KeyRound,
  Loader2,
  Mail,
  Plug,
  Save,
  Send,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  XCircle,
} from 'lucide-react';
import { api } from '@/api/endpoints';
import type { ResendDomainInfo, ResendIntegrationConfig } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { useAuthStore } from '@/stores/authStore';

function errMsg(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    return err.message;
  }
  return fallback;
}

const RESEND_STATUS_META: Record<
  ResendIntegrationConfig['status'],
  { label: string; tone: 'brand' | 'sky' | 'neutral' }
> = {
  active: { label: 'Ativo', tone: 'brand' },
  configured: { label: 'Configurado (pausado)', tone: 'sky' },
  not_configured: { label: 'Não configurado', tone: 'neutral' },
};

export function AdminIntegrationsView() {
  const currentUser = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'integrations'],
    queryFn: () => api.adminGetIntegrations(),
  });

  // Resend form state
  const [enabled, setEnabled] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [fromName, setFromName] = useState('DuoGooses');
  const [fromEmail, setFromEmail] = useState('');
  const [replyTo, setReplyTo] = useState('');
  const [appBaseUrl, setAppBaseUrl] = useState('');
  const [domains, setDomains] = useState<ResendDomainInfo[]>([]);
  const [hydrated, setHydrated] = useState(false);

  // Actions & feedback
  const [saving, setSaving] = useState(false);
  const [validating, setValidating] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [testToEmail, setTestToEmail] = useState(currentUser?.email ?? '');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [testFeedback, setTestFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null,
  );

  const resend = data?.resend;

  useEffect(() => {
    if (!resend || hydrated) return;
    setEnabled(resend.enabled);
    setFromName(resend.from_name || 'DuoGooses');
    setFromEmail(resend.from_email || '');
    setReplyTo(resend.reply_to || '');
    setAppBaseUrl(resend.app_base_url || window.location.origin);
    setDomains(resend.verified_domains ?? []);
    setHydrated(true);
  }, [resend, hydrated]);

  useEffect(() => {
    if (currentUser?.email && !testToEmail) {
      setTestToEmail(currentUser.email);
    }
  }, [currentUser?.email, testToEmail]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'integrations'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
  };

  const handleSaveResend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await api.adminUpdateResendIntegration({
        enabled,
        api_key: apiKeyInput.trim() || undefined,
        from_name: fromName.trim() || 'DuoGooses',
        from_email: fromEmail.trim(),
        reply_to: replyTo.trim(),
        app_base_url: appBaseUrl.trim(),
      });
      setApiKeyInput('');
      setEnabled(updated.enabled);
      setFromName(updated.from_name);
      setFromEmail(updated.from_email);
      setReplyTo(updated.reply_to);
      setAppBaseUrl(updated.app_base_url);
      if (updated.verified_domains.length > 0) {
        setDomains(updated.verified_domains);
      }
      invalidate();
      setFeedback({
        kind: 'ok',
        text: updated.enabled
          ? 'Configuração do Resend salva e envio automático ativado!'
          : 'Configuração do Resend salva com sucesso.',
      });
    } catch (err) {
      setFeedback({ kind: 'err', text: errMsg(err, 'Erro ao salvar configuração do Resend.') });
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await api.adminUpdateResendIntegration({
        enabled: false,
        clear_api_key: true,
        from_name: fromName.trim() || 'DuoGooses',
        from_email: fromEmail.trim(),
        reply_to: replyTo.trim(),
        app_base_url: appBaseUrl.trim(),
      });
      setEnabled(false);
      setApiKeyInput('');
      setDomains([]);
      invalidate();
      setFeedback({ kind: 'ok', text: 'Chave de API removida e envio automático pausado.' });
    } catch (err) {
      setFeedback({ kind: 'err', text: errMsg(err, 'Erro ao remover chave do Resend.') });
    } finally {
      setSaving(false);
    }
  };

  const handleValidateResend = async () => {
    setValidating(true);
    setFeedback(null);
    try {
      const res = await api.adminValidateResendIntegration({
        api_key: apiKeyInput.trim() || undefined,
      });
      if (res.domains.length > 0) {
        setDomains(res.domains);
        if (!fromEmail.trim()) {
          const verified = res.domains.find((d) => d.status.toLowerCase() === 'verified');
          if (verified) {
            setFromEmail(`noreply@${verified.name}`);
          }
        }
      }
      invalidate();
      setFeedback({ kind: res.valid ? 'ok' : 'err', text: res.message });
    } catch (err) {
      setFeedback({ kind: 'err', text: errMsg(err, 'Erro ao validar conexão com o Resend.') });
    } finally {
      setValidating(false);
    }
  };

  const handleSendTestEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testToEmail.trim()) return;
    setSendingTest(true);
    setTestFeedback(null);
    try {
      const res = await api.adminSendResendTestEmail({
        to_email: testToEmail.trim(),
        api_key: apiKeyInput.trim() || undefined,
        from_name: fromName.trim() || undefined,
        from_email: fromEmail.trim() || undefined,
        reply_to: replyTo.trim() || undefined,
      });
      setTestFeedback({
        kind: 'ok',
        text: res.message_id ? `${res.message} (ID: ${res.message_id})` : res.message,
      });
    } catch (err) {
      setTestFeedback({
        kind: 'err',
        text: errMsg(err, 'Não foi possível enviar o e-mail de teste.'),
      });
    } finally {
      setSendingTest(false);
    }
  };

  if (isLoading || !data) {
    return (
      <Card className="flex items-center justify-center gap-2 py-12 text-sm font-bold text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando integrações...
      </Card>
    );
  }

  const { kiwify, other_integrations } = data;
  const resendStatus = resend ? RESEND_STATUS_META[resend.status] : RESEND_STATUS_META.not_configured;

  return (
    <div className="space-y-5">
      <div className="space-y-0.5">
        <h2 className="flex items-center gap-2 text-xl font-black text-slate-900">
          <Plug className="h-5 w-5 text-[#1CB0F6]" aria-hidden="true" />
          Central de Integrações
        </h2>
        <p className="text-sm font-semibold text-slate-500">
          Configure o envio de e-mails transacionais (Resend), extensão comercial (Kiwify) e
          serviços externos da plataforma.
        </p>
      </div>

      {/* Resend Transactional Email Configuration Block */}
      <Card className="space-y-5 border-2 border-slate-200 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-white">
              <Mail className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-black text-slate-900">
                  Resend — E-mails Transacionais
                </h3>
                <Badge tone={resendStatus.tone}>{resendStatus.label}</Badge>
              </div>
              <p className="text-xs font-semibold text-slate-600">
                {resend?.description ??
                  'Envio automático de convites de acesso, redefinição de senha e notificações via API Resend.'}
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSaveResend} className="space-y-4">
          {/* Enable Switch */}
          <label className="flex cursor-pointer items-start justify-between gap-3 rounded-2xl border-2 border-slate-200 bg-slate-50 p-3.5">
            <div className="space-y-0.5 text-xs">
              <p className="font-black text-slate-900">Ativar envio automático pelo Resend</p>
              <p className="font-semibold text-slate-500">
                Quando ativo, convites de novos usuários e links de recuperação de senha são
                disparados automaticamente por e-mail.
              </p>
            </div>
            <input
              type="checkbox"
              aria-label="Ativar envio automático pelo Resend"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="mt-1 h-5 w-5 shrink-0 accent-[#58CC02]"
            />
          </label>

          {/* API Key Input */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="resend-api-key"
                className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-slate-600"
              >
                <KeyRound className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                Chave de API Resend
              </label>
              {resend?.has_api_key && (
                <div className="flex items-center gap-2 text-[11px] font-extrabold text-[#2E7200]">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Salva (criptografada): {resend.api_key_masked}</span>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleClearKey()}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" /> Remover
                  </button>
                </div>
              )}
            </div>

            <div className="relative">
              <Input
                id="resend-api-key"
                type={showKey ? 'text' : 'password'}
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  resend?.has_api_key
                    ? 'Digite uma nova chave re_... apenas se desejar substituir a atual'
                    : 're_xxxxxxxxxxxxxxxxxxxxxxxxx'
                }
                autoComplete="off"
                className="pr-11 font-mono text-xs"
              />
              <button
                type="button"
                aria-label={showKey ? 'Ocultar chave' : 'Mostrar chave'}
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Sender & URL Fields */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">
                Nome do remetente
              </span>
              <Input
                value={fromName}
                onChange={(e) => setFromName(e.target.value)}
                placeholder="Ex.: DuoGooses"
                required
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">
                E-mail remetente (domínio verificado)
              </span>
              <Input
                type="email"
                value={fromEmail}
                onChange={(e) => setFromEmail(e.target.value)}
                placeholder="Ex.: noreply@mail.gooses.cc"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">
                Responder para / Reply-To (opcional)
              </span>
              <Input
                type="email"
                value={replyTo}
                onChange={(e) => setReplyTo(e.target.value)}
                placeholder="Ex.: suporte@gooses.cc"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">
                URL base dos links de convite/senha
              </span>
              <Input
                type="url"
                value={appBaseUrl}
                onChange={(e) => setAppBaseUrl(e.target.value)}
                placeholder="https://app.gooses.cc"
              />
            </label>
          </div>

          {/* Verified Domains detected from Resend */}
          {domains.length > 0 && (
            <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-slate-50 p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase text-slate-500">
                <Globe className="h-3.5 w-3.5 text-[#1CB0F6]" aria-hidden="true" />
                Domínios detectados na conta Resend (clique para preencher o remetente)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {domains.map((d) => {
                  const isVerified = d.status.toLowerCase() === 'verified';
                  return (
                    <button
                      key={d.id || d.name}
                      type="button"
                      onClick={() => setFromEmail(`noreply@${d.name}`)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-extrabold transition cursor-pointer ${
                        isVerified
                          ? 'border-[#58CC02]/40 bg-[#58CC02]/10 text-[#2E7200] hover:bg-[#58CC02]/20'
                          : 'border-amber-300 bg-amber-50 text-amber-800'
                      }`}
                    >
                      <span>{d.name}</span>
                      <span className="text-[10px] opacity-80">
                        ({isVerified ? 'Verificado' : d.status}
                        {d.region ? ` • ${d.region}` : ''})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Last Validation Info */}
          {resend?.last_validated_at && (
            <p className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
              {resend.last_validation_ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#58CC02]" aria-hidden="true" />
              ) : (
                <XCircle className="h-4 w-4 shrink-0 text-rose-500" aria-hidden="true" />
              )}
              <span>
                Última validação ({new Date(resend.last_validated_at).toLocaleString('pt-BR')}):{' '}
                {resend.last_validation_message}
              </span>
            </p>
          )}

          {feedback && (
            <div
              role="status"
              className={`rounded-2xl border-2 px-3.5 py-2.5 text-xs font-extrabold ${
                feedback.kind === 'ok'
                  ? 'border-[#58CC02] bg-[#58CC02]/15 text-[#2E7200]'
                  : 'border-rose-300 bg-rose-50 text-rose-800'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={validating || saving || (!apiKeyInput.trim() && !resend?.has_api_key)}
              onClick={() => void handleValidateResend()}
              className="w-full sm:w-auto"
            >
              {validating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              )}
              {validating ? 'Validando...' : 'Validar conexão'}
            </Button>

            <Button
              type="submit"
              variant="brand"
              size="sm"
              disabled={saving || validating}
              className="w-full sm:w-auto"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" aria-hidden="true" />
              )}
              {saving ? 'Salvando...' : 'Salvar configuração'}
            </Button>
          </div>
        </form>

        {/* Send Test Email Sub-Block */}
        <form
          onSubmit={handleSendTestEmail}
          className="space-y-3 border-t-2 border-slate-100 pt-4"
        >
          <div>
            <p className="text-xs font-black uppercase text-slate-700">
              Testar envio real de e-mail
            </p>
            <p className="text-xs font-semibold text-slate-500">
              Dispare um e-mail de teste pelo Resend para validar domínio remetente e entrega na
              caixa de entrada.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[minmax(0,1fr)_auto]">
            <Input
              type="email"
              aria-label="E-mail de destino para teste"
              value={testToEmail}
              onChange={(e) => setTestToEmail(e.target.value)}
              placeholder="seu-email@dominio.com"
              required
            />
            <Button
              type="submit"
              variant="sky"
              size="sm"
              disabled={
                sendingTest ||
                !testToEmail.trim() ||
                (!apiKeyInput.trim() && !resend?.has_api_key)
              }
              className="w-full sm:w-auto"
            >
              {sendingTest ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
              {sendingTest ? 'Enviando...' : 'Enviar e-mail de teste'}
            </Button>
          </div>

          {testFeedback && (
            <div
              role="status"
              className={`rounded-2xl border-2 px-3.5 py-2.5 text-xs font-extrabold ${
                testFeedback.kind === 'ok'
                  ? 'border-[#58CC02] bg-[#58CC02]/15 text-[#2E7200]'
                  : 'border-rose-300 bg-rose-50 text-rose-800'
              }`}
            >
              {testFeedback.text}
            </div>
          )}
        </form>
      </Card>

      {/* Kiwify Prepared Architecture Card */}
      <Card className="space-y-4 border-2 border-purple-200 bg-gradient-to-br from-white via-white to-purple-50/40 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-purple-600 text-lg font-black text-white">
              K
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-black text-slate-900">{kiwify.name}</h3>
                <Badge tone="purple">Em breve — Domínio preparado</Badge>
              </div>
              <p className="text-xs font-semibold text-slate-600">{kiwify.description}</p>
            </div>
          </div>
        </div>

        {/* Conceptual Flow */}
        <div className="space-y-2">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
            Fluxo arquitetural planejado
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {kiwify.architecture_flow.map((step, i) => (
              <div key={step} className="flex items-center gap-1.5">
                <span className="rounded-xl border border-purple-200 bg-white px-2.5 py-1 text-xs font-extrabold text-purple-900">
                  {step}
                </span>
                {i < kiwify.architecture_flow.length - 1 && (
                  <ArrowRight className="h-3.5 w-3.5 text-purple-400" aria-hidden="true" />
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Planned capabilities */}
        <div className="grid grid-cols-1 gap-3 border-t border-purple-100 pt-3 text-xs sm:grid-cols-2">
          <div className="space-y-1">
            <p className="font-black text-slate-800">Eventos previstos de webhook</p>
            <div className="flex flex-wrap gap-1.5">
              {kiwify.supported_events.map((ev) => (
                <Badge key={ev} tone="neutral">
                  {ev}
                </Badge>
              ))}
            </div>
          </div>
          <div className="space-y-1">
            <p className="font-black text-slate-800">Endpoint de webhook reservado</p>
            <code className="block truncate rounded-xl bg-slate-100 px-2.5 py-1.5 font-mono text-[11px] text-slate-700">
              {kiwify.webhook_endpoint_planned}
            </code>
          </div>
        </div>

        <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
          <ShoppingBag className="h-3.5 w-3.5 text-purple-500" aria-hidden="true" />
          Tabelas <code className="font-mono">integration_configs</code> e{' '}
          <code className="font-mono">commercial_product_mappings</code> já estruturadas no
          PostgreSQL; credenciais e webhooks serão ativados na etapa comercial.
        </p>
      </Card>

      {/* Other Integrations */}
      {other_integrations.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {other_integrations.map((item) => (
            <Card key={item.provider} className="space-y-2 p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-black text-slate-900">
                  <HardDrive className="h-4 w-4 text-slate-500" aria-hidden="true" />
                  {item.name}
                </h3>
                <Badge tone={item.status === 'configured' ? 'brand' : 'neutral'}>
                  {item.status === 'configured' ? 'Configurado' : 'Planejada'}
                </Badge>
              </div>
              <p className="text-xs font-semibold text-slate-600">{item.description}</p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
