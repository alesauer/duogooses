import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  BookOpen,
  ChevronRight,
  FolderArchive,
  Globe,
  Loader2,
  Save,
  Server,
  ShieldCheck,
  Smartphone,
  Trophy,
} from 'lucide-react';
import { api } from '@/api/endpoints';
import type { AdminPlatformSettingsResponse } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';

export function AdminPlatformSettingsView() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery<AdminPlatformSettingsResponse>({
    queryKey: ['admin', 'platform-settings'],
    queryFn: () => api.adminGetPlatformSettings(),
  });

  const [platformName, setPlatformName] = useState('DuoGooses');
  const [logoUrl, setLogoUrl] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#58CC02');
  const [institutionalInfo, setInstitutionalInfo] = useState('');
  const [passwordMinLength, setPasswordMinLength] = useState(8);
  const [sessionMaxDays, setSessionMaxDays] = useState(14);
  const [allowSelfReg, setAllowSelfReg] = useState(true);
  const [aiDailyLimit, setAiDailyLimit] = useState(50);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setPlatformName(data.general.platform_name);
    setLogoUrl(data.general.logo_url);
    setPrimaryColor(data.general.primary_color);
    setInstitutionalInfo(data.general.institutional_info);
    setPasswordMinLength(data.security.password_min_length);
    setSessionMaxDays(data.security.session_max_days);
    setAllowSelfReg(data.security.allow_self_registration);
    setAiDailyLimit(data.ai.ai_daily_user_limit);
  }, [data]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await api.adminUpdatePlatformSettings({
        platform_name: platformName.trim(),
        logo_url: logoUrl.trim(),
        primary_color: primaryColor.trim(),
        institutional_info: institutionalInfo.trim(),
        password_min_length: Number(passwordMinLength),
        session_max_days: Number(sessionMaxDays),
        allow_self_registration: allowSelfReg,
        ai_daily_user_limit: Number(aiDailyLimit),
      });
      queryClient.setQueryData(['admin', 'platform-settings'], updated);
      setFeedback('Configurações da plataforma salvas e registradas na auditoria.');
    } catch {
      setFeedback('Erro ao salvar configurações da plataforma.');
    } finally {
      setSaving(false);
    }
  };

  if (isLoading || !data) {
    return (
      <Card className="flex items-center justify-center gap-2 py-12 text-sm font-bold text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando configurações...
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div className="space-y-0.5">
        <h2 className="flex items-center gap-2 text-xl font-black text-slate-900">
          <Server className="h-5 w-5 text-[#1CB0F6]" aria-hidden="true" />
          Configurações da plataforma
        </h2>
        <p className="text-sm font-semibold text-slate-500">
          Central organizada por categoria com indicação transparente de disponibilidade.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-2xl border-2 border-[#58CC02] bg-[#58CC02]/15 px-4 py-3 text-xs font-extrabold text-[#2E7200]"
        >
          {feedback}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4">
        {/* Geral — Disponível */}
        <Card className="space-y-4 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-black text-slate-900">
              <Globe className="h-4 w-4 text-[#58CC02]" /> Geral
            </h3>
            <Badge tone="brand">Disponível</Badge>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">
                Nome da plataforma
              </span>
              <Input
                value={platformName}
                onChange={(e) => setPlatformName(e.target.value)}
                required
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">
                Cor primária da marca
              </span>
              <Input value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">
                URL do logotipo
              </span>
              <Input
                type="url"
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="https://..."
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">
                Informações institucionais
              </span>
              <Input
                value={institutionalInfo}
                onChange={(e) => setInstitutionalInfo(e.target.value)}
                placeholder="Rodapé, mantenedora ou contato"
              />
            </label>
          </div>
        </Card>

        {/* Segurança — Disponível */}
        <Card className="space-y-4 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-black text-slate-900">
              <ShieldCheck className="h-4 w-4 text-[#1CB0F6]" /> Segurança e Limites
            </h3>
            <Badge tone="brand">Disponível</Badge>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">
                Tamanho mínimo de senha
              </span>
              <Input
                type="number"
                min={8}
                max={64}
                value={passwordMinLength}
                onChange={(e) => setPasswordMinLength(Number(e.target.value))}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">
                Validade máxima sessão (dias)
              </span>
              <Input
                type="number"
                min={1}
                max={90}
                value={sessionMaxDays}
                onChange={(e) => setSessionMaxDays(Number(e.target.value))}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">
                Limite diário IA / usuário
              </span>
              <Input
                type="number"
                min={5}
                max={1000}
                value={aiDailyLimit}
                onChange={(e) => setAiDailyLimit(Number(e.target.value))}
              />
            </label>
          </div>
          <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-slate-200 p-3 text-xs font-bold text-slate-700">
            <span>Permitir auto-cadastro público de estudantes (B2C)</span>
            <input
              type="checkbox"
              checked={allowSelfReg}
              onChange={(e) => setAllowSelfReg(e.target.checked)}
              className="h-4 w-4 accent-[#58CC02]"
            />
          </label>
        </Card>

        <Button type="submit" variant="brand" disabled={saving} className="w-full sm:w-auto">
          <Save className="h-4 w-4" /> {saving ? 'Salvando...' : 'Salvar configurações globais'}
        </Button>
      </form>

      {/* Remaining categories with explicit availability badges */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Card className="space-y-2 p-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-black text-slate-900">
              <Trophy className="h-4 w-4 text-[#FFC800]" /> Gamificação
            </h3>
            <Badge tone="brand">Disponível</Badge>
          </div>
          <p className="text-xs font-semibold text-slate-600">
            Regras de XP, níveis, streak e conquistas centralizadas na seção dedicada.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate('/admin/gamification')}
          >
            Abrir Gamificação <ChevronRight className="h-4 w-4" />
          </Button>
        </Card>

        <Card className="space-y-2 p-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-black text-slate-900">
              <BookOpen className="h-4 w-4 text-[#58CC02]" /> Aprendizagem & Privacidade
            </h3>
            <Badge tone="brand">Disponível</Badge>
          </div>
          <p className="text-xs font-semibold text-slate-600">
            Revisão editorial obrigatória para rascunhos IA, correção autoritativa no servidor e
            exportação/anonimização LGPD ativas.
          </p>
        </Card>

        <Card className="space-y-2 p-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-black text-slate-900">
              <Smartphone className="h-4 w-4 text-[#1CB0F6]" /> PWA & Offline
            </h3>
            <Badge tone="brand">Disponível</Badge>
          </div>
          <p className="text-xs font-semibold text-slate-600">
            Service Worker ativo, download explícito em IndexedDB, limpeza no logout e sync
            idempotente.
          </p>
        </Card>

        <Card className="space-y-2 bg-slate-50/70 p-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-black text-slate-800">
              <Bell className="h-4 w-4 text-slate-500" /> Comunicação & Arquivos
            </h3>
            <Badge tone="neutral">Planejada</Badge>
          </div>
          <p className="text-xs font-semibold text-slate-600">
            <FolderArchive className="mr-1 inline h-3.5 w-3.5" />
            Provedores externos de SMTP/Notificações push e Storage S3 serão configurados nesta
            central quando contratados.
          </p>
        </Card>
      </div>
    </div>
  );
}
