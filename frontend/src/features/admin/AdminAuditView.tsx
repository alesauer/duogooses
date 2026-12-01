import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, FileSearch, Loader2, Search } from 'lucide-react';
import { api } from '@/api/endpoints';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';

export function AdminAuditView() {
  const [category, setCategory] = useState('');
  const [actionSearch, setActionSearch] = useState('');
  const [days, setDays] = useState(30);
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'audit-logs', { page, category, actionSearch, days }],
    queryFn: () =>
      api.listAuditLogs({
        page,
        per_page: 20,
        category: category || undefined,
        action: actionSearch.trim() || undefined,
        days: days || undefined,
      }),
  });

  const logs = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 20));

  return (
    <div className="space-y-5">
      <div className="space-y-0.5">
        <h2 className="flex items-center gap-2 text-xl font-black text-slate-900">
          <FileSearch className="h-5 w-5 text-[#1CB0F6]" aria-hidden="true" />
          Auditoria administrativa
        </h2>
        <p className="text-sm font-semibold text-slate-500">
          Histórico imutável de eventos administrativos, editoriais e de segurança (sem exposição de
          segredos).
        </p>
      </div>

      {/* Filters */}
      <Card className="grid grid-cols-1 gap-2.5 p-4 sm:grid-cols-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <Input
            value={actionSearch}
            onChange={(e) => {
              setActionSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Filtrar operação (ex.: user_created)..."
            className="pl-10"
          />
        </div>

        <select
          aria-label="Filtrar por categoria"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(1);
          }}
          className="min-h-11 rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800"
        >
          <option value="">Categoria: Todas</option>
          <option value="admin">Administração (admin.*)</option>
          <option value="user">Usuários (user.*)</option>
          <option value="auth">Autenticação (auth.*)</option>
          <option value="ai">Inteligência Artificial (ai.*)</option>
          <option value="gamification">Gamificação (gamification.*)</option>
          <option value="builder">Content Builder (builder.*)</option>
          <option value="editorial">Editorial (editorial.*)</option>
        </select>

        <select
          aria-label="Filtrar por período"
          value={days}
          onChange={(e) => {
            setDays(Number(e.target.value));
            setPage(1);
          }}
          className="min-h-11 rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800"
        >
          <option value={7}>Últimos 7 dias</option>
          <option value={30}>Últimos 30 dias</option>
          <option value={90}>Últimos 90 dias</option>
          <option value={0}>Todo o histórico</option>
        </select>
      </Card>

      {isLoading ? (
        <Card className="flex items-center justify-center gap-2 py-12 text-sm font-bold text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando logs de auditoria...
        </Card>
      ) : logs.length === 0 ? (
        <Card className="py-10 text-center text-xs font-bold text-slate-500">
          Nenhum evento de auditoria encontrado com os filtros atuais.
        </Card>
      ) : (
        <>
          <div className="space-y-2.5">
            {logs.map((entry) => (
              <Card key={entry.id} className="space-y-1.5 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="sky">{entry.action}</Badge>
                    {entry.organization_name && (
                      <Badge tone="neutral">{entry.organization_name}</Badge>
                    )}
                  </div>
                  <span className="text-[11px] font-bold text-slate-500">
                    {new Date(entry.created_at).toLocaleString('pt-BR')}
                  </span>
                </div>
                <p className="text-xs font-bold text-slate-700">
                  Responsável: <span className="text-slate-900">{entry.actor_name || 'Sistema'}</span>
                  {entry.actor_email ? ` (${entry.actor_email})` : ''} • Recurso:{' '}
                  <code className="font-mono text-slate-900">{entry.resource_type}</code>
                </p>
                {entry.metadata && Object.keys(entry.metadata).length > 0 && (
                  <details className="text-[11px] text-slate-500">
                    <summary className="cursor-pointer font-extrabold text-slate-600">
                      Ver detalhes do evento
                    </summary>
                    <pre className="mt-1.5 overflow-x-auto rounded-xl bg-slate-50 p-2.5 font-mono text-[11px] text-slate-700">
                      {JSON.stringify(entry.metadata, null, 2)}
                    </pre>
                  </details>
                )}
              </Card>
            ))}
          </div>

          <div className="flex items-center justify-between text-xs font-bold text-slate-600">
            <span>
              Total: {total} evento(s) • Página {page} de {totalPages}
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-4 w-4" /> Anterior
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Próxima <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
