import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { api } from '@/api/endpoints';
import type { AIProviderConfigItem, AIProviderSlug, AISettingsResponse } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    return err.message;
  }
  return fallback;
}

interface ProviderCardProps {
  provider: AIProviderConfigItem;
  isActive: boolean;
  onSettingsUpdated: (next: AISettingsResponse) => void;
}

function AIProviderCard({ provider, isActive, onSettingsUpdated }: ProviderCardProps) {
  const [selectedModel, setSelectedModel] = useState(
    provider.selected_model || provider.default_model,
  );
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [hideKey, setHideKey] = useState(true);
  const [isValidating, setIsValidating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
    latencyMs?: number;
  } | null>(null);

  const handleValidate = async () => {
    const trimmed = apiKeyInput.trim();
    if (!trimmed && !provider.has_api_key) {
      setFeedback({
        kind: 'error',
        text: `Informe uma chave de API para ${provider.label} antes de validar.`,
      });
      return;
    }

    setIsValidating(true);
    setFeedback(null);
    try {
      const res = await api.validateAIKey({
        provider: provider.id,
        model: selectedModel,
        api_key: trimmed || undefined,
        save_if_valid: false,
      });
      onSettingsUpdated(res.settings);
      setFeedback({
        kind: res.validation.valid ? 'success' : 'error',
        text: res.validation.message,
        latencyMs: res.validation.latency_ms,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: extractErrorMessage(err, `Falha ao validar conexão com ${provider.label}.`),
      });
    } finally {
      setIsValidating(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = apiKeyInput.trim();
    if (!trimmed && !provider.has_api_key) {
      setFeedback({
        kind: 'error',
        text: `Adicione a chave de API de ${provider.label} para salvar e ativar este provedor.`,
      });
      return;
    }

    setIsSaving(true);
    setFeedback(null);
    try {
      const updated = await api.updateAISettings({
        provider: provider.id,
        model: selectedModel,
        api_key: trimmed || undefined,
      });
      onSettingsUpdated(updated);
      setApiKeyInput('');
      setFeedback({
        kind: 'success',
        text: `${provider.label} (${selectedModel}) salvo e definido como provedor ativo do Ganso IA.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: extractErrorMessage(err, `Não foi possível salvar ${provider.label}.`),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearKey = async () => {
    setIsSaving(true);
    setFeedback(null);
    try {
      const updated = await api.updateAISettings({
        provider: provider.id,
        model: selectedModel,
        clear_api_key: true,
      });
      onSettingsUpdated(updated);
      setApiKeyInput('');
      setFeedback({
        kind: 'info',
        text: `Chave de API removida para ${provider.label}.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: extractErrorMessage(err, `Não foi possível remover a chave de ${provider.label}.`),
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card
      className={`space-y-4 transition ${
        isActive ? 'border-2 border-[#58CC02] bg-[#58CC02]/[0.03]' : 'border-2 border-slate-200'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-black uppercase tracking-wide text-slate-900">
              {provider.label}
            </h3>
            {isActive && <Badge tone="brand">Ativo</Badge>}
            {provider.has_api_key ? (
              <Badge tone="sky">Chave configurada</Badge>
            ) : (
              <Badge tone="neutral">Sem chave</Badge>
            )}
          </div>
          <a
            href={provider.docs_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1899D6] hover:underline"
          >
            Gerenciar chaves em {provider.label}
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>

        {provider.last_check_status === 'valid' && (
          <Badge tone="brand">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Conexão validada
            {provider.last_checked_at
              ? ` (${new Date(provider.last_checked_at).toLocaleDateString('pt-BR')})`
              : ''}
          </Badge>
        )}
        {provider.last_check_status === 'invalid' && (
          <Badge tone="coral">
            <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> Erro na última validação
          </Badge>
        )}
      </div>

      {provider.last_check_status === 'invalid' && provider.last_check_message && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-700">
          Último erro registrado: {provider.last_check_message}
        </p>
      )}

      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-xs font-extrabold uppercase text-slate-600">Modelo</span>
            <select
              aria-label={`Modelo ${provider.label}`}
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="min-h-11 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-sm font-bold text-slate-900 focus:border-[#1CB0F6] focus:bg-white focus:outline-none"
            >
              {provider.models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-1.5">
            <label
              htmlFor={`ai-key-${provider.id}`}
              className="block text-xs font-extrabold uppercase text-slate-600"
            >
              Chave de API ({provider.label})
            </label>
            <div className="relative">
              <Input
                id={`ai-key-${provider.id}`}
                type={hideKey ? 'password' : 'text'}
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  provider.has_api_key
                    ? 'Chave configurada — cole uma nova para substituir'
                    : provider.key_placeholder
                }
                autoComplete="off"
                spellCheck={false}
                className="pr-11 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => setHideKey((prev) => !prev)}
                aria-label={
                  hideKey
                    ? `Mostrar chave digitada de ${provider.label}`
                    : `Ocultar chave digitada de ${provider.label}`
                }
                className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 cursor-pointer"
              >
                {hideKey ? (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>

            {provider.has_api_key && (
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
                <KeyRound className="h-3.5 w-3.5 text-[#58CC02]" aria-hidden="true" />
                Chave configurada:{' '}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-800">
                  {provider.api_key_masked}
                </code>
              </p>
            )}
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            aria-live="polite"
            className={`flex items-start gap-2.5 rounded-2xl border-2 px-4 py-3 text-xs font-extrabold ${
              feedback.kind === 'success'
                ? 'border-[#58CC02] bg-[#58CC02]/15 text-[#2E7200]'
                : feedback.kind === 'error'
                  ? 'border-rose-300 bg-rose-50 text-rose-800'
                  : 'border-sky-300 bg-sky-50 text-sky-900'
            }`}
          >
            {feedback.kind === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : feedback.kind === 'error' ? (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <div className="space-y-0.5">
              <p>{feedback.text}</p>
              {typeof feedback.latencyMs === 'number' && feedback.latencyMs > 0 && (
                <p className="text-[11px] font-bold opacity-80">Latência: {feedback.latencyMs} ms</p>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
          <Button
            type="button"
            variant="sky"
            size="sm"
            disabled={isValidating || isSaving}
            onClick={handleValidate}
            className="w-full sm:w-auto"
          >
            {isValidating ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            )}
            Validar conexão
          </Button>

          <Button
            type="submit"
            variant="brand"
            size="sm"
            disabled={isSaving || isValidating}
            className="w-full sm:w-auto"
          >
            {isSaving ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-4 w-4" aria-hidden="true" />
            )}
            {isActive ? 'Salvar alterações' : 'Salvar e ativar'}
          </Button>

          {provider.has_api_key && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isSaving || isValidating}
              onClick={handleClearKey}
              className="w-full text-rose-600 hover:bg-rose-50 hover:text-rose-700 sm:w-auto"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Remover chave
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}

const FEATURE_CAPABILITIES = [
  { key: 'pedagogical_assistant', label: 'Assistente pedagógico', status: 'Disponível' },
  { key: 'error_explanation', label: 'Explicações de erro', status: 'Disponível' },
  { key: 'question_generation', label: 'Geração de rascunhos de questões', status: 'Disponível (com revisão)' },
  { key: 'recommendations', label: 'Recomendações adaptativas via LLM', status: 'Planejada' },
  { key: 'answer_analysis', label: 'Análise de respostas discursivas', status: 'Planejada' },
];

export function AdminAISettingsView() {
  const queryClient = useQueryClient();
  const [switchingLocal, setSwitchingLocal] = useState(false);

  const { data: settings, isLoading } = useQuery<AISettingsResponse>({
    queryKey: ['ai', 'settings'],
    queryFn: () => api.getAISettings(),
  });

  const handleSettingsUpdated = (next: AISettingsResponse) => {
    queryClient.setQueryData(['ai', 'settings'], next);
  };

  const handleUseLocalMode = async () => {
    setSwitchingLocal(true);
    try {
      const updated = await api.updateAISettings({ provider: 'local' });
      handleSettingsUpdated(updated);
    } finally {
      setSwitchingLocal(false);
    }
  };

  const providers = settings?.providers ?? [];
  const activeSlug = settings?.active_provider ?? 'local';
  const activeProviderMeta = providers.find((p) => p.id === (activeSlug as AIProviderSlug));

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="flex items-center gap-2 text-xl font-black text-slate-900">
          <Sparkles className="h-5 w-5 text-[#1CB0F6]" aria-hidden="true" />
          Inteligência Artificial (Ganso IA)
        </h2>
        <p className="text-sm font-semibold text-slate-500">
          Gerencie provedores (OpenAI, Gemini, DeepSeek), modelos, validação e credenciais
          criptografadas.
        </p>
      </div>

      {/* Active provider + scope banner */}
      <Card className="space-y-3 border-2 border-[#1CB0F6]/40 bg-gradient-to-br from-white via-white to-sky-50/40">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              Provedor ativo
            </p>
            <p className="text-base font-black text-slate-900">
              {activeSlug !== 'local' && activeProviderMeta
                ? `${activeProviderMeta.label} — ${settings?.active_model || activeProviderMeta.default_model}`
                : 'Modo local pedagógico (sem provedor externo ativo)'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={activeSlug !== 'local' ? 'brand' : 'neutral'}>
              {activeSlug !== 'local' ? 'API Externa Ativa' : 'Modo Local'}
            </Badge>
            {activeSlug !== 'local' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={switchingLocal}
                onClick={handleUseLocalMode}
              >
                {switchingLocal ? 'Desativando...' : 'Desativar provedor externo'}
              </Button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-slate-200/80 pt-3 text-[11px] font-bold text-slate-600">
          <span className="inline-flex items-center gap-1">
            <Globe className="h-3.5 w-3.5 text-[#1CB0F6]" aria-hidden="true" />
            Escopo: Plataforma Global
          </span>
          <span className="inline-flex items-center gap-1 text-slate-500">
            <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
            Preparado para escopo por instituição e controle de custos
          </span>
        </div>
      </Card>

      {isLoading ? (
        <Card className="flex items-center justify-center gap-2 py-10 text-sm font-bold text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Carregando provedores de IA...
        </Card>
      ) : (
        <div className="space-y-4">
          {providers.map((prov) => (
            <AIProviderCard
              key={prov.id}
              provider={prov}
              isActive={activeSlug === prov.id}
              onSettingsUpdated={handleSettingsUpdated}
            />
          ))}
        </div>
      )}

      {/* Prepared Feature Routing Matrix */}
      <Card className="space-y-3 p-4">
        <h3 className="text-sm font-black text-slate-900">
          Mapa de funcionalidades atendidas pelo Gateway IA
        </h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {FEATURE_CAPABILITIES.map((f) => (
            <div
              key={f.key}
              className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs"
            >
              <span className="font-bold text-slate-800">{f.label}</span>
              <Badge tone={f.status === 'Planejada' ? 'neutral' : 'brand'}>{f.status}</Badge>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
