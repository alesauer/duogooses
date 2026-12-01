import { useQuery } from '@tanstack/react-query';
import { ArrowRight, HardDrive, Loader2, Mail, Plug, ShoppingBag } from 'lucide-react';
import { api } from '@/api/endpoints';
import { Badge, Card } from '@/components/ui/Card';

export function AdminIntegrationsView() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'integrations'],
    queryFn: () => api.adminGetIntegrations(),
  });

  if (isLoading || !data) {
    return (
      <Card className="flex items-center justify-center gap-2 py-12 text-sm font-bold text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando integrações...
      </Card>
    );
  }

  const { kiwify, other_integrations } = data;

  return (
    <div className="space-y-5">
      <div className="space-y-0.5">
        <h2 className="flex items-center gap-2 text-xl font-black text-slate-900">
          <Plug className="h-5 w-5 text-[#1CB0F6]" aria-hidden="true" />
          Central de Integrações
        </h2>
        <p className="text-sm font-semibold text-slate-500">
          Arquitetura preparada para extensão comercial (Kiwify) e serviços externos da plataforma.
        </p>
      </div>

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
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {other_integrations.map((item) => (
          <Card key={item.provider} className="space-y-2 p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-black text-slate-900">
                {item.provider === 'smtp' ? (
                  <Mail className="h-4 w-4 text-[#1CB0F6]" />
                ) : (
                  <HardDrive className="h-4 w-4 text-slate-500" />
                )}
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
    </div>
  );
}
