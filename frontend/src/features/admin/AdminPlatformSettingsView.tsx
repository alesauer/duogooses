import { useNavigate } from 'react-router-dom';
import { ChevronRight, Lock, Server, ShieldCheck, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';

export function AdminPlatformSettingsView() {
  const navigate = useNavigate();

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="flex items-center gap-2 text-xl font-black text-slate-900">
          <Server className="h-5 w-5 text-[#1CB0F6]" aria-hidden="true" />
          Configurações da plataforma
        </h2>
        <p className="text-sm font-semibold text-slate-500">
          Governança global, políticas de segurança e integrações da plataforma DuoGooses.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card className="space-y-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-black text-slate-900">
              <Sparkles className="h-4 w-4 text-[#1CB0F6]" aria-hidden="true" />
              Provedor de IA (Ganso IA)
            </h3>
            <Badge tone="brand">Ativo</Badge>
          </div>
          <p className="text-xs font-semibold text-slate-600">
            Configure OpenAI, Google Gemini ou DeepSeek com validação em tempo real e chaves
            criptografadas em repouso.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate('/admin/ai')}
            className="w-full sm:w-auto"
          >
            Configurar Inteligência Artificial
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </Card>

        <Card className="space-y-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-black text-slate-900">
              <ShieldCheck className="h-4 w-4 text-[#58CC02]" aria-hidden="true" />
              Segurança e Privacidade
            </h3>
            <Badge tone="sky">Server-side</Badge>
          </div>
          <ul className="list-disc space-y-1 pl-4 text-xs font-semibold text-slate-600">
            <li>Autenticação JWT + Refresh rotativo com proteção CSRF.</li>
            <li>Senhas protegidas com Argon2id e chaves de IA com Fernet em repouso.</li>
            <li>Correção, XP e permissões validados exclusivamente no servidor.</li>
          </ul>
        </Card>
      </div>

      <Card className="space-y-2 bg-slate-50/80 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-black text-slate-800">
            <Lock className="h-4 w-4 text-slate-500" aria-hidden="true" />
            Integrações externas futuras
          </h3>
          <Badge tone="neutral">Planejado</Badge>
        </div>
        <p className="text-xs font-semibold text-slate-600">
          Configurações dedicadas de SMTP, armazenamento S3 e parâmetros por instituição serão
          ativadas nesta área assim que habilitadas na infraestrutura.
        </p>
      </Card>
    </div>
  );
}
