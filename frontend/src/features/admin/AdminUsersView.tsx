import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  Filter,
  KeyRound,
  Loader2,
  Mail,
  Plus,
  Search,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { api } from '@/api/endpoints';
import type { AdminUserDetail, AdminUserRow, RoleSlug } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { isPlatformAdmin, useAuthStore } from '@/stores/authStore';

const ROLE_LABELS: Record<string, { label: string; tone: 'sky' | 'brand' | 'purple' | 'neutral' }> =
  {
    platform_admin: { label: 'Admin Plat.', tone: 'purple' },
    org_admin: { label: 'Admin Inst.', tone: 'sky' },
    teacher: { label: 'Professor', tone: 'brand' },
    student: { label: 'Estudante', tone: 'neutral' },
  };

const STATUS_META: Record<string, { label: string; tone: 'brand' | 'coral' | 'gold' }> = {
  active: { label: 'Ativo', tone: 'brand' },
  suspended: { label: 'Suspenso', tone: 'coral' },
  invited: { label: 'Convidado', tone: 'gold' },
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getErrMsg(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    return err.message;
  }
  return fallback;
}

export function AdminUsersView() {
  const currentUser = useAuthStore((s) => s.user);
  const canManagePlatform = isPlatformAdmin(currentUser);
  const queryClient = useQueryClient();

  // Filters & server-side pagination
  const [search, setSearch] = useState('');
  const [orgFilter, setOrgFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [daysFilter, setDaysFilter] = useState(0);
  const [sortBy, setSortBy] = useState('newest');
  const [page, setPage] = useState(1);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Create Wizard state (4 tabs matching mockup: Dados, Papéis e acesso, Cursos, Resumo)
  const [createOpen, setCreateOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<'data' | 'roles' | 'courses' | 'summary'>('data');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newOrgId, setNewOrgId] = useState('');
  const [newOrgRole, setNewOrgRole] = useState<'student' | 'teacher' | 'org_admin'>('student');
  const [newGlobalRoles, setNewGlobalRoles] = useState<RoleSlug[]>(['student']);
  const [newSendInvite, setNewSendInvite] = useState(true);
  const [newPassword, setNewPassword] = useState('');
  const [newCourseIds, setNewCourseIds] = useState<string[]>([]);
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [generatedLink, setGeneratedLink] = useState<{ title: string; url: string } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Detail & Edit Drawer
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [editName, setEditName] = useState('');
  const [editGlobalRoles, setEditGlobalRoles] = useState<RoleSlug[]>([]);
  const [editMemberships, setEditMemberships] = useState<
    Array<{
      organization_id: string;
      role: 'org_admin' | 'teacher' | 'student';
      status: 'active' | 'suspended';
    }>
  >([]);
  const [editCourseIds, setEditCourseIds] = useState<string[]>([]);
  const [addOrgId, setAddOrgId] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const { data: orgsData } = useQuery({
    queryKey: ['admin', 'orgs-dropdown'],
    queryFn: () => api.adminListOrganizations({ page: 1, per_page: 100 }),
  });
  const orgOptions = useMemo(() => orgsData?.items ?? [], [orgsData?.items]);

  const { data: catalogData } = useQuery({
    queryKey: ['builder', 'catalog-courses-admin'],
    queryFn: () => api.builderGetCatalog(),
    enabled: createOpen || Boolean(selectedUserId),
  });
  const courseOptions = useMemo(
    () => catalogData?.degree_programs ?? [],
    [catalogData?.degree_programs],
  );

  const { data: usersData, isLoading } = useQuery({
    queryKey: [
      'admin',
      'users',
      { page, search, orgFilter, roleFilter, statusFilter, daysFilter, sortBy },
    ],
    queryFn: () =>
      api.adminListUsers({
        page,
        per_page: 12,
        q: search.trim() || undefined,
        organization_id: orgFilter || undefined,
        role: roleFilter || undefined,
        status: statusFilter || undefined,
        days: daysFilter || undefined,
        sort: sortBy,
      }),
  });

  const { data: userDetail, isLoading: loadingDetail } = useQuery<AdminUserDetail>({
    queryKey: ['admin', 'user-detail', selectedUserId],
    queryFn: () => api.adminGetUserDetail(selectedUserId!),
    enabled: Boolean(selectedUserId),
  });

  const users = usersData?.items ?? [];
  const total = usersData?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 12));

  const invalidateUsers = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'organizations'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'organization-detail'] });
    if (selectedUserId) {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'user-detail', selectedUserId] });
    }
  };

  const resetWizard = () => {
    setWizardStep('data');
    setNewName('');
    setNewEmail('');
    setNewOrgId(orgOptions[0]?.id ?? '');
    setNewOrgRole('student');
    setNewGlobalRoles(['student']);
    setNewSendInvite(true);
    setNewPassword('');
    setNewCourseIds([]);
    setCreateError(null);
  };

  const openCreateModal = () => {
    resetWizard();
    setCreateOpen(true);
  };

  const handleCreateUser = async () => {
    setCreateBusy(true);
    setCreateError(null);
    try {
      const created = await api.adminCreateUser({
        full_name: newName.trim(),
        email: newEmail.trim(),
        organization_id: newOrgId || null,
        org_role: newOrgRole,
        global_roles: canManagePlatform ? newGlobalRoles : ['student'],
        status: newSendInvite ? 'invited' : 'active',
        send_invite: newSendInvite,
        password: !newSendInvite && newPassword.trim() ? newPassword.trim() : undefined,
        course_ids: newCourseIds,
      });
      invalidateUsers();
      setCreateOpen(false);
      if (created.invite_url) {
        setGeneratedLink({
          title: `Convite criado para ${created.full_name}`,
          url: `${window.location.origin}${created.invite_url}`,
        });
      }
    } catch (err) {
      setCreateError(getErrMsg(err, 'Erro ao cadastrar usuário.'));
    } finally {
      setCreateBusy(false);
    }
  };

  const handleStatusToggle = async (u: AdminUserRow | AdminUserDetail) => {
    const nextStatus = u.status === 'suspended' ? 'active' : 'suspended';
    setActionBusy(true);
    setActionMsg(null);
    try {
      await api.adminSetUserStatus(u.id, nextStatus);
      invalidateUsers();
      setActionMsg(
        nextStatus === 'suspended'
          ? 'Usuário suspenso e sessões encerradas.'
          : 'Usuário reativado com sucesso.',
      );
    } catch (err) {
      setActionMsg(getErrMsg(err, 'Erro ao alterar status do usuário.'));
    } finally {
      setActionBusy(false);
    }
  };

  const handleSendInvite = async (userId: string, name: string) => {
    setActionBusy(true);
    setActionMsg(null);
    try {
      const res = await api.adminSendUserInvite(userId);
      invalidateUsers();
      setGeneratedLink({
        title: `Link de convite para ${name}`,
        url: `${window.location.origin}${res.invite_url}`,
      });
      setActionMsg(res.message);
    } catch (err) {
      setActionMsg(getErrMsg(err, 'Não foi possível gerar convite.'));
    } finally {
      setActionBusy(false);
    }
  };

  const handleResetAccess = async (userId: string, name: string) => {
    setActionBusy(true);
    setActionMsg(null);
    try {
      const res = await api.adminResetUserAccess(userId);
      setGeneratedLink({
        title: `Link de redefinição para ${name}`,
        url: `${window.location.origin}${res.reset_url}`,
      });
      setActionMsg(res.message);
    } catch (err) {
      setActionMsg(getErrMsg(err, 'Erro ao redefinir acesso.'));
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userDetail) return;
    setActionBusy(true);
    setActionMsg(null);
    try {
      await api.adminUpdateUser(userDetail.id, {
        full_name: editName.trim(),
        ...(canManagePlatform ? { global_roles: editGlobalRoles } : {}),
        memberships: editMemberships,
        course_ids: editCourseIds,
      });
      invalidateUsers();
      setEditMode(false);
      setActionMsg('Dados, vínculos institucionais e cursos atualizados com sucesso.');
    } catch (err) {
      setActionMsg(getErrMsg(err, 'Erro ao salvar alterações.'));
    } finally {
      setActionBusy(false);
    }
  };

  const handleAnonymize = async (u: AdminUserDetail) => {
    setActionBusy(true);
    setActionMsg(null);
    try {
      await api.adminAnonymizeUser(u.id);
      invalidateUsers();
      setSelectedUserId(null);
    } catch (err) {
      setActionMsg(getErrMsg(err, 'Erro ao anonimizar usuário.'));
    } finally {
      setActionBusy(false);
    }
  };

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const activeFiltersCount = [orgFilter, roleFilter, statusFilter, daysFilter ? '1' : ''].filter(
    Boolean,
  ).length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-0.5">
          <h2 className="flex items-center gap-2 text-xl font-black text-slate-900">
            <Users className="h-5 w-5 text-[#1CB0F6]" aria-hidden="true" />
            Usuários e permissões
          </h2>
          <p className="text-sm font-semibold text-slate-500">
            Gerencie cadastros, convites, instituições, papéis e acesso.
          </p>
        </div>

        <Button
          type="button"
          variant="brand"
          size="sm"
          onClick={openCreateModal}
          className="w-full sm:w-auto"
        >
          <Plus className="h-4 w-4" aria-hidden="true" /> + Novo usuário
        </Button>
      </div>

      {/* Generated Invite / Reset Link Banner */}
      {generatedLink && (
        <Card className="space-y-2 border-2 border-[#58CC02] bg-[#58CC02]/10 p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-black text-[#2E7200]">{generatedLink.title}</p>
              <p className="text-[11px] font-semibold text-slate-700">
                Compartilhe este link temporário para o usuário definir sua própria senha:
              </p>
            </div>
            <button
              type="button"
              onClick={() => setGeneratedLink(null)}
              aria-label="Fechar aviso"
              className="rounded-lg p-1 text-slate-500 hover:bg-white/60 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input value={generatedLink.url} readOnly className="flex-1 bg-white font-mono text-xs" />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void copyLink(generatedLink.url)}
            >
              {copiedUrl ? <Check className="h-4 w-4 text-[#58CC02]" /> : <Copy className="h-4 w-4" />}
              {copiedUrl ? 'Copiado!' : 'Copiar link'}
            </Button>
          </div>
        </Card>
      )}

      {/* Search & Filters (Mobile expandable drawer + Desktop inline bar) */}
      <Card className="space-y-3 p-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Buscar por nome ou e-mail..."
              className="pl-10"
            />
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setMobileFiltersOpen((v) => !v)}
            className="sm:hidden"
          >
            <Filter className="h-4 w-4" aria-hidden="true" />
            Filtros {activeFiltersCount > 0 ? `(${activeFiltersCount})` : ''}
          </Button>
        </div>

        <div
          className={`${
            mobileFiltersOpen ? 'grid' : 'hidden sm:grid'
          } grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5`}
        >
          <select
            aria-label="Filtrar por instituição"
            value={orgFilter}
            onChange={(e) => {
              setOrgFilter(e.target.value);
              setPage(1);
            }}
            className="min-h-10 rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800"
          >
            <option value="">Instituição: Todas</option>
            {orgOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por papel"
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
            className="min-h-10 rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800"
          >
            <option value="">Papel: Todos</option>
            <option value="student">Estudante</option>
            <option value="teacher">Professor</option>
            <option value="org_admin">Admin Institucional</option>
            {canManagePlatform && <option value="platform_admin">Admin Plataforma</option>}
          </select>

          <select
            aria-label="Filtrar por status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="min-h-10 rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800"
          >
            <option value="">Status: Todos</option>
            <option value="active">Ativo</option>
            <option value="invited">Convidado</option>
            <option value="suspended">Suspenso</option>
          </select>

          <select
            aria-label="Filtrar por período"
            value={daysFilter}
            onChange={(e) => {
              setDaysFilter(Number(e.target.value));
              setPage(1);
            }}
            className="min-h-10 rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800"
          >
            <option value={0}>Período: Todos</option>
            <option value={7}>Últimos 7 dias</option>
            <option value={30}>Últimos 30 dias</option>
            <option value={90}>Últimos 90 dias</option>
          </select>

          <select
            aria-label="Ordenar usuários"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="min-h-10 rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800"
          >
            <option value="newest">Mais recentes</option>
            <option value="oldest">Mais antigos</option>
            <option value="name_asc">Nome (A–Z)</option>
            <option value="name_desc">Nome (Z–A)</option>
            <option value="last_login">Último acesso</option>
          </select>
        </div>
      </Card>

      {/* Listing: Mobile Cards + Desktop Table */}
      {isLoading ? (
        <Card className="flex items-center justify-center gap-2 py-12 text-sm font-bold text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando usuários...
        </Card>
      ) : users.length === 0 ? (
        <Card className="py-10 text-center text-sm font-bold text-slate-500">
          Nenhum usuário encontrado com os filtros atuais.
        </Card>
      ) : (
        <>
          {/* Mobile / Tablet Cards (< lg) */}
          <div className="space-y-3 lg:hidden">
            {users.map((u) => {
              const st = STATUS_META[u.status] ?? STATUS_META.active;
              return (
                <Card key={u.id} className="space-y-3 p-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#1CB0F6]/15 text-sm font-black text-[#0C6E9E]">
                      {getInitials(u.full_name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-black text-slate-900">{u.full_name}</p>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </div>
                      <p className="truncate text-xs font-semibold text-slate-500">{u.email}</p>
                      <p className="mt-0.5 text-[11px] font-bold text-slate-500">
                        {u.organizations.length > 0
                          ? u.organizations.map((o) => o.organization_name || 'Instituição').join(', ')
                          : 'Plataforma'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {u.effective_roles.map((r) => {
                      const rm = ROLE_LABELS[r] ?? { label: r, tone: 'neutral' as const };
                      return (
                        <Badge key={r} tone={rm.tone}>
                          {rm.label}
                        </Badge>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                    <span className="text-[11px] font-semibold text-slate-400">
                      Cadastro: {new Date(u.created_at).toLocaleDateString('pt-BR')}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSelectedUserId(u.id);
                        setEditMode(false);
                        setActionMsg(null);
                      }}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Detalhes
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Desktop Administrative Table (lg+) */}
          <Card className="hidden overflow-hidden p-0 lg:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b-2 border-slate-100 bg-slate-50/80 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Usuário</th>
                    <th className="px-4 py-3">Instituição</th>
                    <th className="px-4 py-3">Papéis</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Último acesso</th>
                    <th className="px-4 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => {
                    const st = STATUS_META[u.status] ?? STATUS_META.active;
                    return (
                      <tr key={u.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1CB0F6]/15 text-xs font-black text-[#0C6E9E]">
                              {getInitials(u.full_name)}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate font-black text-slate-900">{u.full_name}</p>
                              <p className="truncate text-xs font-semibold text-slate-500">
                                {u.email}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs font-bold text-slate-700">
                          {u.organizations.length > 0
                            ? u.organizations.map((o) => o.organization_name || 'Instituição').join(', ')
                            : 'Plataforma'}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {u.effective_roles.map((r) => {
                              const rm = ROLE_LABELS[r] ?? { label: r, tone: 'neutral' as const };
                              return (
                                <Badge key={r} tone={rm.tone} className="text-[10px]">
                                  {rm.label}
                                </Badge>
                              );
                            })}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={st.tone}>{st.label}</Badge>
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold text-slate-500">
                          {u.last_login_at
                            ? new Date(u.last_login_at).toLocaleDateString('pt-BR')
                            : 'Nunca acessou'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSelectedUserId(u.id);
                              setEditMode(false);
                              setActionMsg(null);
                            }}
                          >
                            <Eye className="h-4 w-4" aria-hidden="true" /> Gerenciar
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Server-side Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-600">
            <span>
              Mostrando {users.length} de {total} usuário(s) • Página {page} de {totalPages}
            </span>
            <div className="flex items-center gap-2">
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

      {/* + Novo Usuário 4-Step Wizard Modal */}
      {createOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-user-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-2 sm:items-center sm:p-4"
        >
          <div className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-3xl border-2 border-slate-200 bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h3 id="create-user-title" className="flex items-center gap-2 text-lg font-black text-slate-900">
                <UserPlus className="h-5 w-5 text-[#58CC02]" aria-hidden="true" />
                Novo usuário
              </h3>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setCreateOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 4 Wizard Tabs */}
            <div className="mt-3 grid grid-cols-4 gap-1.5 rounded-2xl bg-slate-100 p-1 text-center text-[11px] font-extrabold">
              {(
                [
                  ['data', 'Dados'],
                  ['roles', 'Papéis'],
                  ['courses', 'Cursos'],
                  ['summary', 'Resumo'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setWizardStep(id)}
                  className={`rounded-xl py-2 transition cursor-pointer ${
                    wizardStep === id
                      ? 'bg-[#58CC02] text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="mt-4 space-y-4">
              {wizardStep === 'data' && (
                <div className="space-y-3.5">
                  <label className="block space-y-1">
                    <span className="text-xs font-extrabold uppercase text-slate-600">
                      Nome completo *
                    </span>
                    <Input
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Ex.: João Silva"
                      required
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-extrabold uppercase text-slate-600">E-mail *</span>
                    <Input
                      type="email"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="joao@universidade.edu.br"
                      required
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-extrabold uppercase text-slate-600">
                      Instituição {!canManagePlatform && '*'}
                    </span>
                    <select
                      value={newOrgId}
                      onChange={(e) => setNewOrgId(e.target.value)}
                      className="min-h-11 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-sm font-bold text-slate-900"
                    >
                      {canManagePlatform && <option value="">Sem instituição (Global)</option>}
                      {orgOptions.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                    <input
                      type="checkbox"
                      checked={newSendInvite}
                      onChange={(e) => setNewSendInvite(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[#58CC02]"
                    />
                    <div className="text-xs">
                      <p className="font-extrabold text-slate-800">
                        Enviar convite com link temporário (recomendado)
                      </p>
                      <p className="font-semibold text-slate-500">
                        O próprio usuário definirá sua senha com segurança sem o administrador precisar criar senha.
                      </p>
                    </div>
                  </label>

                  {!newSendInvite && (
                    <label className="block space-y-1">
                      <span className="text-xs font-extrabold uppercase text-slate-600">
                        Senha inicial (mín. 8 caracteres)
                      </span>
                      <Input
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        minLength={8}
                      />
                    </label>
                  )}
                </div>
              )}

              {wizardStep === 'roles' && (
                <div className="space-y-4">
                  {newOrgId && (
                    <label className="block space-y-1.5">
                      <span className="text-xs font-extrabold uppercase text-slate-600">
                        Papel na instituição selecionada
                      </span>
                      <select
                        value={newOrgRole}
                        onChange={(e) =>
                          setNewOrgRole(e.target.value as 'student' | 'teacher' | 'org_admin')
                        }
                        className="min-h-11 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-sm font-bold text-slate-900"
                      >
                        <option value="student">Estudante</option>
                        <option value="teacher">Professor / Autor</option>
                        <option value="org_admin">Administrador Institucional</option>
                      </select>
                    </label>
                  )}

                  {canManagePlatform && (
                    <div className="space-y-2">
                      <p className="text-xs font-extrabold uppercase text-slate-600">
                        Papéis globais da plataforma
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {(['student', 'teacher', 'org_admin', 'platform_admin'] as RoleSlug[]).map(
                          (r) => {
                            const active = newGlobalRoles.includes(r);
                            return (
                              <button
                                key={r}
                                type="button"
                                onClick={() =>
                                  setNewGlobalRoles((prev) =>
                                    prev.includes(r)
                                      ? prev.length > 1
                                        ? prev.filter((x) => x !== r)
                                        : prev
                                      : [...prev, r],
                                  )
                                }
                                className={`min-h-10 rounded-xl border-2 px-3 text-xs font-extrabold cursor-pointer ${
                                  active
                                    ? 'border-[#1CB0F6] bg-[#1CB0F6]/15 text-[#0C6E9E]'
                                    : 'border-slate-200 bg-slate-50 text-slate-600'
                                }`}
                              >
                                {ROLE_LABELS[r]?.label ?? r}
                              </button>
                            );
                          },
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {wizardStep === 'courses' && (
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-slate-600">
                    Opcionalmente, vincule cursos de autoria/docência a este usuário:
                  </p>
                  {courseOptions.length === 0 ? (
                    <p className="rounded-2xl bg-slate-50 p-3 text-xs font-bold text-slate-500">
                      Nenhum curso cadastrado ainda.
                    </p>
                  ) : (
                    <div className="max-h-56 space-y-2 overflow-y-auto">
                      {courseOptions.map((c) => {
                        const checked = newCourseIds.includes(c.id);
                        return (
                          <label
                            key={c.id}
                            className="flex cursor-pointer items-center justify-between gap-2 rounded-2xl border border-slate-200 p-3"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-xs font-black text-slate-900">{c.title}</p>
                              <p className="text-[11px] font-semibold text-slate-500">{c.code}</p>
                            </div>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setNewCourseIds((prev) =>
                                  prev.includes(c.id)
                                    ? prev.filter((id) => id !== c.id)
                                    : [...prev, c.id],
                                )
                              }
                              className="h-4 w-4 accent-[#58CC02]"
                            />
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {wizardStep === 'summary' && (
                <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs">
                  <p className="font-black text-slate-900">Confira antes de criar:</p>
                  <p>
                    <strong className="text-slate-700">Nome:</strong> {newName || '—'}
                  </p>
                  <p>
                    <strong className="text-slate-700">E-mail:</strong> {newEmail || '—'}
                  </p>
                  <p>
                    <strong className="text-slate-700">Instituição:</strong>{' '}
                    {orgOptions.find((o) => o.id === newOrgId)?.name || 'Plataforma Global'}
                  </p>
                  <p>
                    <strong className="text-slate-700">Acesso:</strong>{' '}
                    {newSendInvite ? 'Convite temporário (72h) sem senha pré-definida' : 'Senha definida no cadastro'}
                  </p>
                </div>
              )}

              {createError && (
                <p
                  role="alert"
                  className="rounded-2xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-extrabold text-rose-800"
                >
                  {createError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <Button type="button" variant="ghost" size="sm" onClick={() => setCreateOpen(false)}>
                  Cancelar
                </Button>
                <div className="flex gap-2">
                  {wizardStep !== 'summary' ? (
                    <Button
                      type="button"
                      variant="brand"
                      size="sm"
                      onClick={() =>
                        setWizardStep(
                          wizardStep === 'data'
                            ? 'roles'
                            : wizardStep === 'roles'
                              ? 'courses'
                              : 'summary',
                        )
                      }
                    >
                      Próximo →
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="brand"
                      size="sm"
                      disabled={createBusy || !newName.trim() || !newEmail.trim()}
                      onClick={handleCreateUser}
                    >
                      {createBusy ? 'Criando...' : 'Criar usuário'}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* User Detail & Actions Drawer */}
      {selectedUserId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Detalhes do usuário"
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/50"
          onClick={() => setSelectedUserId(null)}
        >
          <div
            className="h-full w-full max-w-lg overflow-y-auto bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black text-slate-900">Detalhes do usuário</h3>
              <button
                type="button"
                aria-label="Fechar detalhes"
                onClick={() => setSelectedUserId(null)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {loadingDetail || !userDetail ? (
              <div className="flex items-center justify-center gap-2 py-12 text-xs font-bold text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" /> Carregando detalhes...
              </div>
            ) : (
              <div className="mt-4 space-y-5">
                <div className="flex items-center gap-3">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#1CB0F6] text-lg font-black text-white">
                    {getInitials(userDetail.full_name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-lg font-black text-slate-900">
                      {userDetail.full_name}
                    </p>
                    <p className="truncate text-xs font-bold text-slate-500">{userDetail.email}</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <Badge tone={(STATUS_META[userDetail.status] ?? STATUS_META.active).tone}>
                        {(STATUS_META[userDetail.status] ?? STATUS_META.active).label}
                      </Badge>
                      {userDetail.effective_roles.map((r) => (
                        <Badge key={r} tone={ROLE_LABELS[r]?.tone ?? 'neutral'}>
                          {ROLE_LABELS[r]?.label ?? r}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </div>

                {actionMsg && (
                  <p
                    role="status"
                    className="rounded-2xl border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-extrabold text-sky-900"
                  >
                    {actionMsg}
                  </p>
                )}

                {/* Edit form toggle */}
                {editMode ? (
                  <form
                    onSubmit={handleSaveEdit}
                    className="space-y-3 rounded-2xl border-2 border-slate-200 p-4"
                  >
                    <label className="block space-y-1">
                      <span className="text-xs font-extrabold uppercase text-slate-600">Nome</span>
                      <Input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        required
                      />
                    </label>

                    {canManagePlatform && (
                      <div className="space-y-1.5">
                        <span className="text-xs font-extrabold uppercase text-slate-600">
                          Papéis globais
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {(['student', 'teacher', 'org_admin', 'platform_admin'] as RoleSlug[]).map(
                            (r) => {
                              const active = editGlobalRoles.includes(r);
                              const lockedSelf =
                                userDetail.id === currentUser?.id && r === 'platform_admin' && active;
                              return (
                                <button
                                  key={r}
                                  type="button"
                                  disabled={lockedSelf}
                                  onClick={() =>
                                    setEditGlobalRoles((prev) =>
                                      prev.includes(r)
                                        ? prev.length > 1
                                          ? prev.filter((x) => x !== r)
                                          : prev
                                        : [...prev, r],
                                    )
                                  }
                                  className={`min-h-9 rounded-xl border-2 px-3 text-xs font-extrabold cursor-pointer disabled:opacity-60 ${
                                    active
                                      ? 'border-[#1CB0F6] bg-[#1CB0F6]/15 text-[#0C6E9E]'
                                      : 'border-slate-200 bg-slate-50 text-slate-600'
                                  }`}
                                >
                                  {ROLE_LABELS[r]?.label ?? r}
                                </button>
                              );
                            },
                          )}
                        </div>
                      </div>
                    )}

                    {/* Multi-tenant institutional memberships */}
                    <div className="space-y-2 border-t border-slate-100 pt-3">
                      <span className="text-xs font-extrabold uppercase text-slate-600">
                        Instituições &amp; papéis por instituição
                      </span>
                      {editMemberships.length === 0 ? (
                        <p className="text-xs font-semibold text-slate-500">
                          Sem instituição vinculada.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {editMemberships.map((m) => {
                            const orgName =
                              orgOptions.find((o) => o.id === m.organization_id)?.name ??
                              userDetail.organizations.find(
                                (o) => o.organization_id === m.organization_id,
                              )?.organization_name ??
                              'Instituição';
                            return (
                              <div
                                key={m.organization_id}
                                className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 sm:flex-row sm:items-center sm:justify-between"
                              >
                                <span className="truncate text-xs font-black text-slate-800">
                                  {orgName}
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <select
                                    aria-label={`Papel em ${orgName}`}
                                    value={m.role}
                                    onChange={(e) =>
                                      setEditMemberships((prev) =>
                                        prev.map((row) =>
                                          row.organization_id === m.organization_id
                                            ? {
                                                ...row,
                                                role: e.target.value as
                                                  | 'org_admin'
                                                  | 'teacher'
                                                  | 'student',
                                              }
                                            : row,
                                        ),
                                      )
                                    }
                                    className="min-h-9 rounded-xl border border-slate-200 bg-white px-2 text-xs font-bold text-slate-800"
                                  >
                                    <option value="student">Estudante</option>
                                    <option value="teacher">Professor</option>
                                    <option value="org_admin">Admin Inst.</option>
                                  </select>
                                  {canManagePlatform && (
                                    <button
                                      type="button"
                                      aria-label={`Remover vínculo com ${orgName}`}
                                      onClick={() =>
                                        setEditMemberships((prev) =>
                                          prev.filter(
                                            (row) => row.organization_id !== m.organization_id,
                                          ),
                                        )
                                      }
                                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-rose-600 hover:bg-rose-50 cursor-pointer"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {(() => {
                        const availableOrgs = orgOptions.filter(
                          (o) => !editMemberships.some((m) => m.organization_id === o.id),
                        );
                        if (availableOrgs.length === 0) return null;
                        return (
                          <div className="flex flex-col gap-2 sm:flex-row">
                            <select
                              aria-label="Adicionar instituição ao usuário"
                              value={addOrgId}
                              onChange={(e) => setAddOrgId(e.target.value)}
                              className="min-h-10 flex-1 rounded-xl border-2 border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800"
                            >
                              <option value="">Selecionar instituição para vincular...</option>
                              {availableOrgs.map((o) => (
                                <option key={o.id} value={o.id}>
                                  {o.name}
                                </option>
                              ))}
                            </select>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={!addOrgId}
                              onClick={() => {
                                if (!addOrgId) return;
                                setEditMemberships((prev) => [
                                  ...prev,
                                  {
                                    organization_id: addOrgId,
                                    role: 'student',
                                    status: 'active',
                                  },
                                ]);
                                setAddOrgId('');
                              }}
                            >
                              <Plus className="h-3.5 w-3.5" /> Vincular
                            </Button>
                          </div>
                        );
                      })()}
                    </div>

                    {/* Linked courses for teacher/author scope */}
                    {courseOptions.length > 0 && (
                      <div className="space-y-2 border-t border-slate-100 pt-3">
                        <span className="text-xs font-extrabold uppercase text-slate-600">
                          Cursos vinculados (docência/autoria)
                        </span>
                        <div className="max-h-40 space-y-1.5 overflow-y-auto">
                          {courseOptions.map((c) => {
                            const checked = editCourseIds.includes(c.id);
                            return (
                              <label
                                key={c.id}
                                className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                              >
                                <span className="truncate font-bold text-slate-800">
                                  {c.title}{' '}
                                  <span className="font-semibold text-slate-400">({c.code})</span>
                                </span>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setEditCourseIds((prev) =>
                                      prev.includes(c.id)
                                        ? prev.filter((id) => id !== c.id)
                                        : [...prev, c.id],
                                    )
                                  }
                                  className="h-4 w-4 accent-[#58CC02]"
                                />
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="flex justify-end gap-2">
                      <Button type="button" variant="ghost" size="sm" onClick={() => setEditMode(false)}>
                        Cancelar
                      </Button>
                      <Button type="submit" variant="brand" size="sm" disabled={actionBusy}>
                        Salvar alterações
                      </Button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditName(userDetail.full_name);
                        setEditGlobalRoles(userDetail.roles);
                        const allowedOrgIds = new Set(orgOptions.map((o) => o.id));
                        setEditMemberships(
                          userDetail.organizations
                            .filter((m) => canManagePlatform || allowedOrgIds.has(m.organization_id))
                            .map((m) => ({
                              organization_id: m.organization_id,
                              role: m.role as 'org_admin' | 'teacher' | 'student',
                              status: (m.status === 'suspended' ? 'suspended' : 'active') as
                                | 'active'
                                | 'suspended',
                            })),
                        );
                        setEditCourseIds(userDetail.courses.map((c) => c.id));
                        setAddOrgId('');
                        setEditMode(true);
                      }}
                    >
                      Editar dados e vínculos
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={actionBusy}
                      onClick={() => void handleSendInvite(userDetail.id, userDetail.full_name)}
                    >
                      <Mail className="h-3.5 w-3.5" /> Enviar convite
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={actionBusy}
                      onClick={() => void handleResetAccess(userDetail.id, userDetail.full_name)}
                    >
                      <KeyRound className="h-3.5 w-3.5" /> Redefinir acesso
                    </Button>
                    {userDetail.id !== currentUser?.id && (
                      <>
                        <Button
                          type="button"
                          variant={userDetail.status === 'suspended' ? 'brand' : 'coral'}
                          size="sm"
                          disabled={actionBusy}
                          onClick={() => void handleStatusToggle(userDetail)}
                        >
                          {userDetail.status === 'suspended' ? (
                            <>
                              <UserCheck className="h-3.5 w-3.5" /> Reativar
                            </>
                          ) : (
                            <>
                              <UserX className="h-3.5 w-3.5" /> Suspender
                            </>
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={actionBusy}
                          onClick={() => void handleAnonymize(userDetail)}
                          className="text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Anonimizar (LGPD)
                        </Button>
                      </>
                    )}
                  </div>
                )}

                {/* Activity & Metadata */}
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-2xl bg-slate-50 p-3">
                    <p className="font-extrabold uppercase text-slate-400">XP acumulado</p>
                    <p className="mt-0.5 text-lg font-black text-slate-900">
                      {userDetail.activity_summary.total_xp} XP
                    </p>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-3">
                    <p className="font-extrabold uppercase text-slate-400">Lições concluídas</p>
                    <p className="mt-0.5 text-lg font-black text-slate-900">
                      {userDetail.activity_summary.completed_lessons}
                    </p>
                  </div>
                </div>

                {/* Institutions */}
                <div className="space-y-1.5">
                  <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-slate-500">
                    <Shield className="h-3.5 w-3.5" /> Instituições associadas
                  </p>
                  {userDetail.organizations.length === 0 ? (
                    <p className="text-xs font-semibold text-slate-500">
                      Sem vínculo institucional específico (escopo global).
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {userDetail.organizations.map((m) => (
                        <div
                          key={m.organization_id}
                          className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs"
                        >
                          <span className="font-extrabold text-slate-800">
                            {m.organization_name}
                          </span>
                          <Badge tone={ROLE_LABELS[m.role]?.tone ?? 'neutral'}>
                            {ROLE_LABELS[m.role]?.label ?? m.role}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Linked Courses */}
                {userDetail.courses.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-extrabold uppercase text-slate-500">
                      Cursos vinculados (docência)
                    </p>
                    <div className="space-y-1.5">
                      {userDetail.courses.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs"
                        >
                          <span className="truncate font-extrabold text-slate-800">{c.title}</span>
                          <Badge tone="neutral">{c.code}</Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Audit History */}
                <div className="space-y-1.5">
                  <p className="text-xs font-extrabold uppercase text-slate-500">
                    Histórico recente
                  </p>
                  {userDetail.audit_history.length === 0 ? (
                    <p className="text-xs font-semibold text-slate-500">Sem eventos registrados.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {userDetail.audit_history.slice(0, 6).map((h) => (
                        <div
                          key={h.id}
                          className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-[11px]"
                        >
                          <span className="font-extrabold text-slate-700">{h.action}</span>
                          <span className="font-semibold text-slate-400">
                            {new Date(h.created_at).toLocaleString('pt-BR')}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
