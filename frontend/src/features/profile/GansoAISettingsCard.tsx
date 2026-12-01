import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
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

const FALLBACK_PROVIDERS: AIProviderConfigItem[] = [
  {
    id: 'openai',
    label: 'OpenAI',
    default_model: 'gpt-4o-mini',
    models: [
      { id: 'gpt-4o-mini', label: 'OpenAI — GPT-4o mini (rápido e econômico)' },
      { id: 'gpt-4.1-mini', label: 'OpenAI — GPT-4.1 mini' },
      { id: 'gpt-4o', label: 'OpenAI — GPT-4o' },
    ],
    key_placeholder: 'sk-proj-...',
    docs_url: 'https://platform.openai.com/api-keys',
    has_api_key: false,
    api_key_masked: '',
    selected_model: 'gpt-4o-mini',
    last_check_status: 'unchecked',
    last_check_message: '',
    last_checked_at: null,
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    default_model: 'gemini-2.5-flash',
    models: [
      { id: 'gemini-2.5-flash', label: 'Gemini — 2.5 Flash (rápido e econômico)' },
      { id: 'gemini-2.5-pro', label: 'Gemini — 2.5 Pro' },
      { id: 'gemini-2.0-flash', label: 'Gemini — 2.0 Flash' },
    ],
    key_placeholder: 'AIzaSy...',
    docs_url: 'https://aistudio.google.com/apikey',
    has_api_key: false,
    api_key_masked: '',
    selected_model: 'gemini-2.5-flash',
    last_check_status: 'unchecked',
    last_check_message: '',
    last_checked_at: null,
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    default_model: 'deepseek-chat',
    models: [
      { id: 'deepseek-chat', label: 'DeepSeek — Chat (V3)' },
      { id: 'deepseek-reasoner', label: 'DeepSeek — Reasoner (R1)' },
    ],
    key_placeholder: 'sk-...',
    docs_url: 'https://platform.deepseek.com/api_keys',
    has_api_key: false,
    api_key_masked: '',
    selected_model: 'deepseek-chat',
    last_check_status: 'unchecked',
    last_check_message: '',
    last_checked_at: null,
  },
];

function encodeSelection(provider: AIProviderSlug, model: string): string {
  return `${provider}::${model}`;
}

function decodeSelection(value: string): { provider: AIProviderSlug; model: string } {
  const [rawProvider, rawModel] = value.split('::');
  const provider: AIProviderSlug =
    rawProvider === 'gemini' || rawProvider === 'deepseek' ? rawProvider : 'openai';
  return { provider, model: rawModel || '' };
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    return err.message;
  }
  return fallback;
}

export function GansoAISettingsCard() {
  const queryClient = useQueryClient();

  const { data: settings, isLoading } = useQuery<AISettingsResponse>({
    queryKey: ['ai', 'settings'],
    queryFn: () => api.getAISettings(),
  });

  const providers = useMemo(
    () => (settings?.providers?.length ? settings.providers : FALLBACK_PROVIDERS),
    [settings],
  );

  const [selectedValue, setSelectedValue] = useState<string>('openai::gpt-4o-mini');
  const [initializedFromServer, setInitializedFromServer] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [hideKey, setHideKey] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
    latencyMs?: number;
  } | null>(null);

  useEffect(() => {
    if (!settings || initializedFromServer) return;
    if (
      settings.active_provider === 'openai' ||
      settings.active_provider === 'gemini' ||
      settings.active_provider === 'deepseek'
    ) {
      const p = settings.providers.find((item) => item.id === settings.active_provider);
      const model = settings.active_model || p?.selected_model || p?.default_model || '';
      setSelectedValue(encodeSelection(settings.active_provider, model));
    } else {
      const first = settings.providers[0];
      if (first) {
        setSelectedValue(encodeSelection(first.id, first.selected_model || first.default_model));
      }
    }
    setInitializedFromServer(true);
  }, [settings, initializedFromServer]);

  const { provider: selectedProviderId, model: selectedModelId } = decodeSelection(selectedValue);
  const activeProviderConfig = useMemo(
    () => providers.find((p) => p.id === selectedProviderId) ?? providers[0],
    [providers, selectedProviderId],
  );

  const handleModelChange = (nextVal: string) => {
    setSelectedValue(nextVal);
    setApiKeyInput('');
    setFeedback(null);
  };

  const handleCheckAndValidate = async () => {
    const trimmedKey = apiKeyInput.trim();
    if (!trimmedKey && !activeProviderConfig?.has_api_key) {
      setFeedback({
        kind: 'error',
        text: 'Cole a chave de API do modelo selecionado antes de validar.',
      });
      return;
    }

    setIsChecking(true);
    setFeedback(null);
    try {
      const res = await api.validateAIKey({
        provider: selectedProviderId,
        model: selectedModelId,
        api_key: trimmedKey || undefined,
        save_if_valid: false,
      });
      queryClient.setQueryData(['ai', 'settings'], res.settings);
      setFeedback({
        kind: res.validation.valid ? 'success' : 'error',
        text: res.validation.message,
        latencyMs: res.validation.latency_ms,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: extractErrorMessage(err, 'Falha ao validar a chave de API.'),
      });
    } finally {
      setIsChecking(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedKey = apiKeyInput.trim();
    if (!trimmedKey && !activeProviderConfig?.has_api_key) {
      setFeedback({
        kind: 'error',
        text: 'Informe uma chave de API para ativar este provedor no Ganso IA.',
      });
      return;
    }

    setIsSaving(true);
    setFeedback(null);
    try {
      const updated = await api.updateAISettings({
        provider: selectedProviderId,
        model: selectedModelId,
        api_key: trimmedKey || undefined,
      });
      queryClient.setQueryData(['ai', 'settings'], updated);
      setApiKeyInput('');
      setFeedback({
        kind: 'success',
        text: `Configuração do Ganso IA salva (${activeProviderConfig?.label} — ${selectedModelId}). Clique em "Checar e validar chave" para testar a conexão.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: extractErrorMessage(err, 'Não foi possível salvar a configuração do Ganso IA.'),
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
        provider: selectedProviderId,
        model: selectedModelId,
        clear_api_key: true,
      });
      queryClient.setQueryData(['ai', 'settings'], updated);
      setApiKeyInput('');
      setFeedback({
        kind: 'info',
        text: `Chave de API removida para ${activeProviderConfig?.label}.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: extractErrorMessage(err, 'Não foi possível remover a chave.'),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const activeProviderLabel =
    settings?.active_provider && settings.active_provider !== 'local'
      ? `${providers.find((p) => p.id === settings.active_provider)?.label ?? settings.active_provider} (${settings.active_model})`
      : 'Modo local pedagógico';

  return (
    <Card className="space-y-4 border-2 border-[#1CB0F6]/40 bg-gradient-to-br from-white via-white to-sky-50/40">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="flex items-center gap-2 text-base font-black text-slate-900">
              <Sparkles className="h-5 w-5 text-[#1CB0F6]" aria-hidden="true" />
              Ganso IA
            </h2>
            <Badge tone="sky">Admin da Plataforma</Badge>
          </div>
          <p className="text-xs font-semibold text-slate-600">
            Configure o modelo de IA ativo da plataforma (OpenAI, Gemini ou DeepSeek). As chaves
            são criptografadas no servidor e nunca retornam em texto puro.
          </p>
        </div>

        <Badge tone={settings?.active_provider && settings.active_provider !== 'local' ? 'brand' : 'neutral'}>
          Ativo: {activeProviderLabel}
        </Badge>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 rounded-2xl bg-slate-50 p-4 text-xs font-bold text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Carregando configurações do Ganso IA...
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Campo 1: Combobox de Modelo de IA */}
            <label className="block space-y-1.5">
              <span className="text-xs font-extrabold uppercase text-slate-600">
                Modelo de IA
              </span>
              <select
                aria-label="Modelo de IA"
                value={selectedValue}
                onChange={(e) => handleModelChange(e.target.value)}
                className="min-h-11 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-sm font-bold text-slate-900 focus:border-[#1CB0F6] focus:bg-white focus:outline-none"
              >
                {providers.map((prov) => (
                  <optgroup key={prov.id} label={prov.label}>
                    {prov.models.map((m) => (
                      <option key={`${prov.id}::${m.id}`} value={encodeSelection(prov.id, m.id)}>
                        {m.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {activeProviderConfig?.docs_url && (
                <a
                  href={activeProviderConfig.docs_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1899D6] hover:underline"
                >
                  Obter chave em {activeProviderConfig.label}
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </label>

            {/* Campo 2: Chave de API (text com alternância de visibilidade) */}
            <div className="space-y-1.5">
              <label htmlFor="ganso-ai-api-key" className="block text-xs font-extrabold uppercase text-slate-600">
                Chave de API ({activeProviderConfig?.label})
              </label>
              <div className="relative">
                <Input
                  id="ganso-ai-api-key"
                  type={hideKey ? 'password' : 'text'}
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={
                    activeProviderConfig?.has_api_key
                      ? 'Chave já salva — cole uma nova apenas para substituir'
                      : activeProviderConfig?.key_placeholder || 'Cole sua chave de API...'
                  }
                  autoComplete="off"
                  spellCheck={false}
                  className="pr-11 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => setHideKey((prev) => !prev)}
                  aria-label={hideKey ? 'Mostrar chave de API' : 'Ocultar chave de API'}
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200/70 hover:text-slate-800"
                >
                  {hideKey ? (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
                {activeProviderConfig?.has_api_key ? (
                  <span className="inline-flex items-center gap-1 text-slate-600">
                    <KeyRound className="h-3.5 w-3.5 text-[#58CC02]" aria-hidden="true" />
                    Chave salva:{' '}
                    <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-800">
                      {activeProviderConfig.api_key_masked}
                    </code>
                  </span>
                ) : (
                  <span className="text-slate-500">Nenhuma chave salva para este provedor.</span>
                )}

                {activeProviderConfig?.last_check_status === 'valid' && (
                  <span className="inline-flex items-center gap-1 text-[#2E7200]">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Validada
                  </span>
                )}
                {activeProviderConfig?.last_check_status === 'invalid' && (
                  <span className="inline-flex items-center gap-1 text-rose-600">
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Última checagem falhou
                  </span>
                )}
              </div>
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
                    ? 'border-rose-400 bg-rose-50 text-rose-800'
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
                  <p className="text-[11px] font-bold opacity-80">
                    Tempo de resposta: {feedback.latencyMs} ms
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <Button
              type="button"
              variant="sky"
              disabled={isChecking || isSaving}
              onClick={handleCheckAndValidate}
            >
              {isChecking ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              )}
              Checar e validar chave
            </Button>

            <Button type="submit" variant="brand" disabled={isSaving || isChecking}>
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-4 w-4" aria-hidden="true" />
              )}
              Salvar configuração
            </Button>

            {activeProviderConfig?.has_api_key && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isSaving || isChecking}
                onClick={handleClearKey}
                className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Remover chave
              </Button>
            )}
          </div>
        </form>
      )}
    </Card>
  );
}
