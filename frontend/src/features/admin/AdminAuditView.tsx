import { useQuery } from '@tanstack/react-query';
import { FileSearch } from 'lucide-react';
import { api } from '@/api/endpoints';
import { Badge, Card } from '@/components/ui/Card';

export function AdminAuditView() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'audit-logs'],
    queryFn: () => api.listAuditLogs(1, 30),
  });

  const logs = data?.items ?? [];

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="flex items-center gap-2 text-xl font-black text-slate-900">
          <FileSearch className="h-5 w-5 text-[#1CB0F6]" aria-hidden="true" />
          Auditoria
        </h2>
        <p className="text-sm font-semibold text-slate-500">
          Registro recente de operações administrativas, editoriais e de segurança.
        </p>
      </div>

      {isLoading ? (
        <Card className="py-10 text-center text-sm font-bold text-slate-500">
          Carregando logs de auditoria...
        </Card>
      ) : logs.length === 0 ? (
        <Card className="py-10 text-center text-xs font-bold text-slate-500">
          Nenhum evento de auditoria registrado no escopo atual.
        </Card>
      ) : (
        <div className="space-y-2.5">
          {logs.map((entry) => (
            <Card key={entry.id} className="space-y-1.5 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge tone="sky">{entry.action}</Badge>
                <span className="text-[11px] font-bold text-slate-500">
                  {new Date(entry.created_at).toLocaleString('pt-BR')}
                </span>
              </div>
              <p className="text-xs font-bold text-slate-700">
                Recurso: <code className="font-mono text-slate-900">{entry.resource_type}</code>
                {entry.resource_id ? ` (${entry.resource_id.slice(0, 8)}...)` : ''}
              </p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
