import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Loader2, Plus } from 'lucide-react';
import { api } from '@/api/endpoints';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';

export function AdminOrganizationsView() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['organizations'],
    queryFn: () => api.listOrganizations(),
  });

  const orgs = data?.items ?? [];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setFeedback(null);
    try {
      await api.createOrganization({
        name: name.trim(),
        description: description.trim() || undefined,
      });
      setName('');
      setDescription('');
      setFeedback('Instituição cadastrada com sucesso.');
      await queryClient.invalidateQueries({ queryKey: ['organizations'] });
    } catch {
      setFeedback('Erro ao cadastrar instituição.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="flex items-center gap-2 text-xl font-black text-slate-900">
          <Building2 className="h-5 w-5 text-[#1CB0F6]" aria-hidden="true" />
          Instituições
        </h2>
        <p className="text-sm font-semibold text-slate-500">
          Cadastre e consulte instituições (tenants) isoladas na plataforma.
        </p>
      </div>

      <Card>
        <form onSubmit={handleCreate} className="space-y-3">
          <h3 className="text-sm font-black text-slate-900">Nova instituição</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">Nome</span>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Faculdade de Engenharia"
                required
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">
                Descrição (opcional)
              </span>
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Campus, departamento ou unidade"
              />
            </label>
          </div>
          {feedback && (
            <p className="text-xs font-extrabold text-[#2E7200]" role="status">
              {feedback}
            </p>
          )}
          <Button type="submit" variant="brand" size="sm" disabled={creating} className="w-full sm:w-auto">
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Criar instituição
          </Button>
        </form>
      </Card>

      {isLoading ? (
        <Card className="py-10 text-center text-sm font-bold text-slate-500">
          Carregando instituições...
        </Card>
      ) : orgs.length === 0 ? (
        <Card className="py-8 text-center text-xs font-bold text-slate-500">
          Nenhuma instituição cadastrada ainda.
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {orgs.map((org) => (
            <Card key={org.id} className="space-y-1.5 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-black text-slate-900">{org.name}</p>
                <Badge tone={org.is_active ? 'brand' : 'neutral'}>
                  {org.is_active ? 'Ativa' : 'Inativa'}
                </Badge>
              </div>
              {org.description && (
                <p className="text-xs font-semibold text-slate-600">{org.description}</p>
              )}
              <p className="text-[11px] font-bold text-slate-400">
                Slug: {org.slug} • Fuso: {org.timezone}
              </p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
