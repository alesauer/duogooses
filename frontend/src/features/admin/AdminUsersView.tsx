import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Save, Shield, Users } from 'lucide-react';
import { api } from '@/api/endpoints';
import type { RoleSlug, UserProfile } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { useAuthStore } from '@/stores/authStore';

const ALL_ROLES: Array<{ slug: RoleSlug; label: string }> = [
  { slug: 'platform_admin', label: 'Admin Plataforma' },
  { slug: 'org_admin', label: 'Admin Instituição' },
  { slug: 'teacher', label: 'Professor / Autor' },
  { slug: 'student', label: 'Estudante' },
];

function UserRoleRow({
  target,
  isSelf,
  onSaved,
}: {
  target: UserProfile;
  isSelf: boolean;
  onSaved: () => void;
}) {
  const [roles, setRoles] = useState<RoleSlug[]>(target.roles);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const toggleRole = (slug: RoleSlug) => {
    if (isSelf && slug === 'platform_admin' && roles.includes('platform_admin')) {
      return; // Prevent accidental self-lockout
    }
    setRoles((prev) => {
      if (prev.includes(slug)) {
        const next = prev.filter((r) => r !== slug);
        return next.length > 0 ? next : prev;
      }
      return [...prev, slug];
    });
    setStatus(null);
  };

  const dirty =
    [...roles].sort().join(',') !== [...target.roles].sort().join(',');

  const handleSave = async () => {
    setSaving(true);
    setStatus(null);
    try {
      await api.adminUpdateUserRoles(target.id, roles);
      setStatus('Papéis atualizados.');
      onSaved();
    } catch {
      setStatus('Erro ao atualizar papéis.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="truncate text-sm font-black text-slate-900">{target.full_name}</p>
            {isSelf && <Badge tone="brand">Você</Badge>}
          </div>
          <p className="truncate text-xs font-semibold text-slate-500">{target.email}</p>
        </div>
        <Badge tone={target.is_active ? 'brand' : 'neutral'}>
          {target.is_active ? 'Ativo' : 'Inativo'}
        </Badge>
      </div>

      <div className="flex flex-wrap gap-2">
        {ALL_ROLES.map((r) => {
          const checked = roles.includes(r.slug);
          const locked = isSelf && r.slug === 'platform_admin' && checked;
          return (
            <button
              key={r.slug}
              type="button"
              disabled={locked}
              onClick={() => toggleRole(r.slug)}
              className={`min-h-9 rounded-xl border-2 px-3 py-1 text-xs font-extrabold transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-70 ${
                checked
                  ? 'border-[#1CB0F6] bg-[#1CB0F6]/15 text-[#0C6E9E]'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {r.label}
            </button>
          );
        })}
      </div>

      {(dirty || status) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
          <span className="text-xs font-bold text-slate-600">{status || 'Alterações pendentes'}</span>
          {dirty && (
            <Button type="button" variant="brand" size="sm" disabled={saving} onClick={handleSave}>
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Salvar papéis
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}

export function AdminUsersView() {
  const currentUser = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'users'],
    queryFn: () => api.adminListUsers(1, 50),
  });

  const users = data?.items ?? [];

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="flex items-center gap-2 text-xl font-black text-slate-900">
          <Users className="h-5 w-5 text-[#1CB0F6]" aria-hidden="true" />
          Usuários e permissões
        </h2>
        <p className="text-sm font-semibold text-slate-500">
          Gerencie papéis globais dos usuários da plataforma. Todas as alterações são auditadas.
        </p>
      </div>

      <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-600">
        <Shield className="h-4 w-4 shrink-0 text-[#58CC02]" aria-hidden="true" />
        Acesso restrito a <strong className="font-extrabold">platform_admin</strong>. Alterações são
        validadas no backend.
      </div>

      {isLoading ? (
        <Card className="py-10 text-center text-sm font-bold text-slate-500">
          Carregando usuários...
        </Card>
      ) : (
        <div className="space-y-3">
          {users.map((u) => (
            <UserRoleRow
              key={u.id}
              target={u}
              isSelf={u.id === currentUser?.id}
              onSaved={() => void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] })}
            />
          ))}
        </div>
      )}
    </div>
  );
}
