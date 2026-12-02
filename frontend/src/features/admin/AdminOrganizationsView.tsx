import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  PauseCircle,
  Plus,
  Save,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { api } from '@/api/endpoints';
import type { AdminOrganizationDetail, AdminOrganizationRow } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { LogoUploader } from '@/components/ui/LogoUploader';
import { isPlatformAdmin, useAuthStore } from '@/stores/authStore';

const ORG_STATUS: Record<string, { label: string; tone: 'brand' | 'gold' | 'neutral' }> = {
  active: { label: 'Ativa', tone: 'brand' },
  suspended: { label: 'Suspensa', tone: 'gold' },
  archived: { label: 'Arquivada', tone: 'neutral' },
};

const MEMBER_ROLE_LABELS: Record<string, string> = {
  org_admin: 'Admin Inst.',
  teacher: 'Professor',
  student: 'Estudante',
};

const AVATAR_COLORS = [
  'bg-[#58CC02]',
  'bg-[#1CB0F6]',
  'bg-amber-500',
  'bg-purple-500',
  'bg-teal-500',
];

function orgInitials(name: string): string {
  const words = name
    .replace(/\[Exemplo\]/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'IN';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function errMsg(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    return err.message;
  }
  return fallback;
}

type OrgDetailTab = 'overview' | 'users' | 'courses' | 'settings' | 'admins' | 'audit';

export function AdminOrganizationsView() {
  const user = useAuthStore((s) => s.user);
  const canCreate = isPlatformAdmin(user);
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<OrgDetailTab>('overview');

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    trade_name: '',
    identifier: '',
    cnpj: '',
    slug: '',
    description: '',
    logo_url: '',
    contact_email: '',
    contact_phone: '',
    timezone: 'America/Sao_Paulo',
    status: 'active' as 'active' | 'suspended' | 'archived',
  });
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Settings tab edit form
  const [editForm, setEditForm] = useState<typeof form | null>(null);

  // Member link form (inside detailTab === 'users')
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<'student' | 'teacher' | 'org_admin'>('student');

  // Delete institution modal state
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteContentAction, setDeleteContentAction] = useState<'unlink' | 'delete_all'>('unlink');
  const [deleteTargetOrgId, setDeleteTargetOrgId] = useState('');
  const [deleteConfirmName, setDeleteConfirmName] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const { data: listData, isLoading } = useQuery({
    queryKey: ['admin', 'organizations', { page, search, statusFilter }],
    queryFn: () =>
      api.adminListOrganizations({
        page,
        per_page: 12,
        q: search.trim() || undefined,
        status: statusFilter || undefined,
      }),
  });

  const { data: detail, isLoading: loadingDetail } = useQuery<AdminOrganizationDetail>({
    queryKey: ['admin', 'organization-detail', selectedOrgId],
    queryFn: () => api.adminGetOrganizationDetail(selectedOrgId!),
    enabled: Boolean(selectedOrgId),
  });

  const orgs = listData?.items ?? [];
  const total = listData?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 12));

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'organizations'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'orgs-dropdown'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
    if (selectedOrgId) {
      void queryClient.invalidateQueries({
        queryKey: ['admin', 'organization-detail', selectedOrgId],
      });
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await api.adminCreateOrganization({
        name: form.name.trim(),
        trade_name: form.trade_name.trim() || undefined,
        identifier: form.identifier.trim() || undefined,
        cnpj: form.cnpj.trim() || undefined,
        slug: form.slug.trim() || undefined,
        description: form.description.trim() || undefined,
        logo_url: form.logo_url.trim() || undefined,
        contact_email: form.contact_email.trim() || undefined,
        contact_phone: form.contact_phone.trim() || undefined,
        timezone: form.timezone,
        status: form.status,
      });
      invalidate();
      setCreateOpen(false);
      setForm({
        name: '',
        trade_name: '',
        identifier: '',
        cnpj: '',
        slug: '',
        description: '',
        logo_url: '',
        contact_email: '',
        contact_phone: '',
        timezone: 'America/Sao_Paulo',
        status: 'active',
      });
    } catch (err) {
      setFeedback({ kind: 'err', text: errMsg(err, 'Erro ao criar instituição.') });
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (
    orgId: string,
    nextStatus: 'active' | 'suspended' | 'archived',
  ) => {
    setBusy(true);
    setFeedback(null);
    try {
      await api.adminSetOrganizationStatus(orgId, nextStatus);
      invalidate();
      setFeedback({
        kind: 'ok',
        text: `Status da instituição alterado para ${ORG_STATUS[nextStatus].label} (dados preservados).`,
      });
    } catch (err) {
      setFeedback({ kind: 'err', text: errMsg(err, 'Erro ao atualizar status.') });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveOrgSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrgId || !editForm) return;
    setBusy(true);
    setFeedback(null);
    try {
      await api.adminUpdateOrganization(selectedOrgId, {
        name: editForm.name.trim(),
        trade_name: editForm.trade_name.trim(),
        identifier: editForm.identifier.trim(),
        cnpj: editForm.cnpj.trim(),
        slug: editForm.slug.trim(),
        description: editForm.description.trim(),
        logo_url: editForm.logo_url.trim(),
        contact_email: editForm.contact_email.trim(),
        contact_phone: editForm.contact_phone.trim(),
        timezone: editForm.timezone,
      });
      invalidate();
      setFeedback({ kind: 'ok', text: 'Configurações da instituição salvas com sucesso.' });
    } catch (err) {
      setFeedback({ kind: 'err', text: errMsg(err, 'Erro ao salvar instituição.') });
    } finally {
      setBusy(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrgId || !memberEmail.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      await api.addOrgMember(selectedOrgId, {
        email: memberEmail.trim().toLowerCase(),
        role: memberRole,
      });
      setMemberEmail('');
      invalidate();
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      setFeedback({ kind: 'ok', text: 'Membro vinculado à instituição com sucesso.' });
    } catch (err) {
      setFeedback({ kind: 'err', text: errMsg(err, 'Erro ao vincular membro.') });
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (userId: string, fullName: string) => {
    if (!selectedOrgId) return;
    setBusy(true);
    setFeedback(null);
    try {
      await api.removeOrgMember(selectedOrgId, userId);
      invalidate();
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      setFeedback({
        kind: 'ok',
        text: `Vínculo de ${fullName} removido desta instituição.`,
      });
    } catch (err) {
      setFeedback({ kind: 'err', text: errMsg(err, 'Erro ao remover vínculo.') });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteOrganization = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    const orgObj = detail.organization;
    const s = detail.summary;
    const hasDeps =
      s.total_users > 0 ||
      s.courses_count > 0 ||
      s.subjects_count > 0 ||
      (s.classes_count ?? 0) > 0 ||
      (s.trails_count ?? 0) > 0;

    setBusy(true);
    setDeleteError(null);
    try {
      const res = await api.adminDeleteOrganization(
        orgObj.id,
        hasDeps
          ? {
              content_action: deleteContentAction,
              target_organization_id:
                deleteContentAction === 'unlink' && deleteTargetOrgId ? deleteTargetOrgId : null,
              confirm_name: deleteConfirmName.trim(),
            }
          : {},
      );
      setDeleteOpen(false);
      setSelectedOrgId(null);
      setFeedback({ kind: 'ok', text: res.message });
      invalidate();
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      void queryClient.invalidateQueries({ queryKey: ['builder'] });
    } catch (err) {
      setDeleteError(errMsg(err, 'Não foi possível excluir a instituição.'));
    } finally {
      setBusy(false);
    }
  };

  const openDetail = (org: AdminOrganizationRow) => {
    setSelectedOrgId(org.id);
    setDetailTab('overview');
    setFeedback(null);
    setEditForm({
      name: org.name,
      trade_name: org.trade_name || '',
      identifier: org.identifier || '',
      cnpj: org.cnpj || '',
      slug: org.slug,
      description: org.description || '',
      logo_url: org.logo_url || '',
      contact_email: org.contact_email || '',
      contact_phone: org.contact_phone || '',
      timezone: org.timezone || 'America/Sao_Paulo',
      status: org.status,
    });
  };

  // --- INSTITUTION 6-TAB DETAIL VIEW ---
  if (selectedOrgId) {
    const org = detail?.organization;
    const st = ORG_STATUS[org?.status ?? 'active'] ?? ORG_STATUS.active;
    const tabs: Array<{ id: OrgDetailTab; label: string }> = [
      { id: 'overview', label: 'Visão geral' },
      { id: 'users', label: `Usuários (${detail?.summary.total_users ?? 0})` },
      { id: 'courses', label: `Cursos (${detail?.summary.courses_count ?? 0})` },
      { id: 'settings', label: 'Configurações' },
      { id: 'admins', label: `Administradores (${detail?.summary.admins_count ?? 0})` },
      { id: 'audit', label: 'Auditoria' },
    ];

    return (
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSelectedOrgId(null)}
              className="-ml-2 mb-1 px-2"
            >
              <ArrowLeft className="h-4 w-4" /> Voltar para Instituições
            </Button>
            <div className="flex flex-wrap items-center gap-2.5">
              {org?.logo_url && (
                <img
                  src={org.logo_url}
                  alt={`Logotipo de ${org.name}`}
                  className="h-10 w-10 rounded-xl border border-slate-200 bg-white object-contain p-1"
                />
              )}
              <h2 className="text-xl font-black text-slate-900">
                {org?.name || 'Carregando instituição...'}
              </h2>
              {org && <Badge tone={st.tone}>{st.label}</Badge>}
            </div>
            {org && (
              <p className="text-xs font-semibold text-slate-500">
                Slug: {org.slug}
                {org.identifier ? ` • ID: ${org.identifier}` : ''}
                {org.cnpj ? ` • CNPJ: ${org.cnpj}` : ''}
              </p>
            )}
          </div>

          {org && (
            <div className="flex flex-wrap gap-2">
              {org.status !== 'active' && (
                <Button
                  type="button"
                  variant="brand"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleStatusChange(org.id, 'active')}
                >
                  <CheckCircle2 className="h-4 w-4" /> Reativar
                </Button>
              )}
              {org.status === 'active' && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleStatusChange(org.id, 'suspended')}
                >
                  <PauseCircle className="h-4 w-4 text-amber-600" /> Suspender
                </Button>
              )}
              {org.status !== 'archived' && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleStatusChange(org.id, 'archived')}
                >
                  <Archive className="h-4 w-4" /> Arquivar
                </Button>
              )}
              {canCreate && (
                <Button
                  type="button"
                  variant="coral"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    setDeleteContentAction('unlink');
                    setDeleteTargetOrgId('');
                    setDeleteConfirmName('');
                    setDeleteError(null);
                    setDeleteOpen(true);
                  }}
                >
                  <Trash2 className="h-4 w-4" /> Excluir
                </Button>
              )}
            </div>
          )}
        </div>

        {feedback && (
          <div
            role="status"
            className={`rounded-2xl border-2 px-4 py-2.5 text-xs font-extrabold ${
              feedback.kind === 'ok'
                ? 'border-[#58CC02] bg-[#58CC02]/15 text-[#2E7200]'
                : 'border-rose-300 bg-rose-50 text-rose-800'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* 6 Tabs (wrap cleanly on mobile) */}
        <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setDetailTab(t.id)}
              className={`min-h-9 rounded-xl px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                detailTab === t.id
                  ? 'bg-[#1CB0F6] text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {loadingDetail || !detail ? (
          <Card className="flex items-center justify-center gap-2 py-12 text-xs font-bold text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando dados da instituição...
          </Card>
        ) : (
          <>
            {detailTab === 'overview' && (
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                <Card className="p-4">
                  <p className="text-xs font-extrabold uppercase text-slate-500">Total usuários</p>
                  <p className="mt-1 text-2xl font-black text-slate-900">
                    {detail.summary.total_users}
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-xs font-extrabold uppercase text-slate-500">Professores</p>
                  <p className="mt-1 text-2xl font-black text-slate-900">
                    {detail.summary.teachers_count}
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-xs font-extrabold uppercase text-slate-500">Estudantes</p>
                  <p className="mt-1 text-2xl font-black text-slate-900">
                    {detail.summary.students_count}
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-xs font-extrabold uppercase text-slate-500">Cursos</p>
                  <p className="mt-1 text-2xl font-black text-slate-900">
                    {detail.summary.courses_count}
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-xs font-extrabold uppercase text-slate-500">Disciplinas</p>
                  <p className="mt-1 text-2xl font-black text-slate-900">
                    {detail.summary.subjects_count}
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-xs font-extrabold uppercase text-slate-500">
                    Conteúdos publicados
                  </p>
                  <p className="mt-1 text-2xl font-black text-slate-900">
                    {detail.summary.published_subjects_count}
                  </p>
                </Card>
              </div>
            )}

            {detailTab === 'users' && (
              <div className="space-y-4">
                <Card className="space-y-3 p-4">
                  <div>
                    <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-900">
                      <UserPlus className="h-4 w-4 text-[#58CC02]" aria-hidden="true" />
                      Vincular usuário existente à instituição
                    </h3>
                    <p className="text-xs font-semibold text-slate-500">
                      Informe o e-mail de uma conta cadastrada e defina o papel nesta instituição.
                    </p>
                  </div>
                  <form
                    onSubmit={handleAddMember}
                    className="grid grid-cols-1 gap-2.5 sm:grid-cols-[minmax(0,1fr)_170px_auto]"
                  >
                    <Input
                      type="email"
                      value={memberEmail}
                      onChange={(e) => setMemberEmail(e.target.value)}
                      placeholder="usuario@instituicao.edu.br"
                      required
                    />
                    <select
                      aria-label="Papel do membro na instituição"
                      value={memberRole}
                      onChange={(e) =>
                        setMemberRole(e.target.value as 'student' | 'teacher' | 'org_admin')
                      }
                      className="min-h-11 rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800"
                    >
                      <option value="student">Estudante</option>
                      <option value="teacher">Professor</option>
                      <option value="org_admin">Admin Inst.</option>
                    </select>
                    <Button type="submit" variant="brand" size="sm" disabled={busy}>
                      Vincular
                    </Button>
                  </form>
                </Card>

                <Card className="space-y-2.5 p-4">
                  <h3 className="text-sm font-black text-slate-900">Membros vinculados</h3>
                  {detail.users.length === 0 ? (
                    <p className="text-xs font-semibold text-slate-500">
                      Nenhum membro vinculado ainda.
                    </p>
                  ) : (
                    detail.users.map((u) => {
                      const isSelfNonPlatform = !canCreate && u.user_id === user?.id;
                      return (
                        <div
                          key={u.user_id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 p-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-black text-slate-900">{u.full_name}</p>
                            <p className="truncate font-semibold text-slate-500">{u.email}</p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone="sky">{MEMBER_ROLE_LABELS[u.role] ?? u.role}</Badge>
                            <Badge tone={u.status === 'active' ? 'brand' : 'gold'}>
                              {u.status === 'active' ? 'Ativo' : u.status}
                            </Badge>
                            {!isSelfNonPlatform && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={busy}
                                aria-label={`Desvincular ${u.full_name}`}
                                onClick={() => void handleRemoveMember(u.user_id, u.full_name)}
                                className="text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">Desvincular</span>
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </Card>
                {detail.pending_invites.length > 0 && (
                  <Card className="space-y-2 p-4">
                    <h3 className="text-sm font-black text-slate-900">Convites pendentes</h3>
                    {detail.pending_invites.map((inv) => (
                      <div
                        key={inv.id}
                        className="flex items-center justify-between rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900"
                      >
                        <span>{inv.email}</span>
                        <span>Expira em {new Date(inv.expires_at).toLocaleDateString('pt-BR')}</span>
                      </div>
                    ))}
                  </Card>
                )}
              </div>
            )}

            {detailTab === 'courses' && (
              <Card className="space-y-2.5 p-4">
                <h3 className="text-sm font-black text-slate-900">Cursos associados</h3>
                {detail.courses.length === 0 ? (
                  <p className="text-xs font-semibold text-slate-500">
                    Nenhum curso vinculado a esta instituição.
                  </p>
                ) : (
                  detail.courses.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between rounded-2xl border border-slate-200 p-3 text-xs"
                    >
                      <div>
                        <p className="font-black text-slate-900">{c.title}</p>
                        <p className="font-semibold text-slate-500">{c.code}</p>
                      </div>
                      <Badge tone={c.status === 'published' ? 'brand' : 'neutral'}>
                        {c.status}
                      </Badge>
                    </div>
                  ))
                )}
              </Card>
            )}

            {detailTab === 'settings' && editForm && (
              <Card>
                <form onSubmit={handleSaveOrgSettings} className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block space-y-1">
                      <span className="text-xs font-extrabold uppercase text-slate-600">Nome *</span>
                      <Input
                        value={editForm.name}
                        onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                        required
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-extrabold uppercase text-slate-600">
                        Nome fantasia
                      </span>
                      <Input
                        value={editForm.trade_name}
                        onChange={(e) => setEditForm({ ...editForm, trade_name: e.target.value })}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-extrabold uppercase text-slate-600">
                        Identificador
                      </span>
                      <Input
                        value={editForm.identifier}
                        onChange={(e) => setEditForm({ ...editForm, identifier: e.target.value })}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-extrabold uppercase text-slate-600">CNPJ</span>
                      <Input
                        value={editForm.cnpj}
                        onChange={(e) => setEditForm({ ...editForm, cnpj: e.target.value })}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-extrabold uppercase text-slate-600">
                        E-mail de contato
                      </span>
                      <Input
                        type="email"
                        value={editForm.contact_email}
                        onChange={(e) =>
                          setEditForm({ ...editForm, contact_email: e.target.value })
                        }
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-extrabold uppercase text-slate-600">
                        Telefone
                      </span>
                      <Input
                        value={editForm.contact_phone}
                        onChange={(e) =>
                          setEditForm({ ...editForm, contact_phone: e.target.value })
                        }
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-extrabold uppercase text-slate-600">Slug</span>
                      <Input
                        value={editForm.slug}
                        onChange={(e) => setEditForm({ ...editForm, slug: e.target.value })}
                      />
                    </label>
                  </div>
                  <LogoUploader
                    label="Logotipo da instituição"
                    value={editForm.logo_url}
                    onChange={(nextUrl) => setEditForm({ ...editForm, logo_url: nextUrl })}
                  />
                  <label className="block space-y-1">
                    <span className="text-xs font-extrabold uppercase text-slate-600">
                      Descrição
                    </span>
                    <Input
                      value={editForm.description}
                      onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                    />
                  </label>
                  <Button type="submit" variant="brand" size="sm" disabled={busy}>
                    <Save className="h-4 w-4" /> Salvar configurações
                  </Button>
                </form>
              </Card>
            )}

            {detailTab === 'admins' && (
              <Card className="space-y-2.5 p-4">
                <h3 className="text-sm font-black text-slate-900">Administradores institucionais</h3>
                {detail.admins.length === 0 ? (
                  <p className="text-xs font-semibold text-slate-500">
                    Nenhum administrador institucional atribuído ainda.
                  </p>
                ) : (
                  detail.admins.map((a) => (
                    <div
                      key={a.user_id}
                      className="flex items-center justify-between rounded-2xl border border-slate-200 p-3 text-xs"
                    >
                      <div>
                        <p className="font-black text-slate-900">{a.full_name}</p>
                        <p className="font-semibold text-slate-500">{a.email}</p>
                      </div>
                      <Badge tone="sky">Admin Institucional</Badge>
                    </div>
                  ))
                )}
              </Card>
            )}

            {detailTab === 'audit' && (
              <Card className="space-y-2 p-4">
                <h3 className="text-sm font-black text-slate-900">Auditoria da instituição</h3>
                {detail.audit_logs.length === 0 ? (
                  <p className="text-xs font-semibold text-slate-500">
                    Nenhum evento de auditoria para esta instituição.
                  </p>
                ) : (
                  detail.audit_logs.map((a) => (
                    <div
                      key={a.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs"
                    >
                      <Badge tone="sky">{a.action}</Badge>
                      <span className="font-semibold text-slate-500">
                        {new Date(a.created_at).toLocaleString('pt-BR')}
                      </span>
                    </div>
                  ))
                )}
              </Card>
            )}
          </>
        )}

        {/* Delete Institution Confirmation Modal */}
        {deleteOpen && detail && org && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-org-title"
            className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-2 sm:items-center sm:p-4"
          >
            {(() => {
              const s = detail.summary;
              const hasContent =
                s.courses_count > 0 || s.subjects_count > 0 || (s.trails_count ?? 0) > 0;
              const hasDeps =
                hasContent || s.total_users > 0 || (s.classes_count ?? 0) > 0;
              const otherOrgs = orgs.filter((o) => o.id !== org.id);
              const confirmMatches =
                !hasDeps ||
                deleteConfirmName.trim().toLowerCase() === org.name.trim().toLowerCase() ||
                deleteConfirmName.trim().toLowerCase() === org.slug.trim().toLowerCase();

              return (
                <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-3xl border-2 border-rose-200 bg-white p-5 shadow-2xl">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <h3
                      id="delete-org-title"
                      className="flex items-center gap-2 text-lg font-black text-rose-700"
                    >
                      <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                      Excluir instituição
                    </h3>
                    <button
                      type="button"
                      aria-label="Fechar modal de exclusão"
                      onClick={() => setDeleteOpen(false)}
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <form onSubmit={handleDeleteOrganization} className="mt-4 space-y-4">
                    <p className="text-xs font-semibold text-slate-700">
                      Você está prestes a excluir permanentemente{' '}
                      <strong className="font-black text-slate-900">{org.name}</strong> (
                      <code className="font-mono">{org.slug}</code>).
                    </p>

                    {/* Real Dependency Impact Summary */}
                    <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                      <p className="font-black uppercase text-slate-600">
                        Impacto nos vínculos associados
                      </p>
                      <ul className="space-y-1 font-semibold text-slate-700">
                        <li>
                          • <strong>{s.total_users} conta(s) vinculada(s)</strong>: as contas de
                          usuários, XP e conquistas <strong>NÃO serão excluídos</strong> — apenas o
                          vínculo com esta instituição será removido.
                        </li>
                        <li>
                          • <strong>{s.courses_count} curso(s)</strong>,{' '}
                          <strong>{s.subjects_count} disciplina(s)</strong> e{' '}
                          <strong>{s.trails_count ?? 0} trilha(s)</strong> vinculados.
                        </li>
                        <li>
                          • <strong>{s.classes_count ?? 0} turma(s)</strong> e{' '}
                          <strong>{s.pending_invites_count} convite(s) pendente(s)</strong> serão
                          encerrados. Logs de auditoria são preservados.
                        </li>
                      </ul>
                    </div>

                    {/* Course / Content Action Selector */}
                    {hasContent && (
                      <div className="space-y-2.5">
                        <p className="text-xs font-extrabold uppercase text-slate-600">
                          O que fazer com os cursos e disciplinas vinculados?
                        </p>

                        <label
                          className={`flex cursor-pointer items-start gap-2.5 rounded-2xl border-2 p-3 text-xs ${
                            deleteContentAction === 'unlink'
                              ? 'border-[#58CC02] bg-[#58CC02]/10'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <input
                            type="radio"
                            name="org_delete_content_action"
                            checked={deleteContentAction === 'unlink'}
                            onChange={() => setDeleteContentAction('unlink')}
                            className="mt-0.5 accent-[#58CC02]"
                          />
                          <div className="space-y-1.5">
                            <p className="font-black text-slate-900">
                              Preservar cursos e disciplinas (Recomendado)
                            </p>
                            <p className="font-semibold text-slate-600">
                              Mantém todos os cursos, disciplinas, lições e histórico de estudo,
                              movendo-os para o Catálogo Global ou para outra instituição.
                            </p>
                            {deleteContentAction === 'unlink' && (
                              <select
                                aria-label="Destino dos cursos preservados"
                                value={deleteTargetOrgId}
                                onChange={(e) => setDeleteTargetOrgId(e.target.value)}
                                className="mt-1 min-h-10 w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-800"
                              >
                                <option value="">Mover para Catálogo Global (sem instituição)</option>
                                {otherOrgs.map((o) => (
                                  <option key={o.id} value={o.id}>
                                    Transferir para: {o.name}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        </label>

                        <label
                          className={`flex cursor-pointer items-start gap-2.5 rounded-2xl border-2 p-3 text-xs ${
                            deleteContentAction === 'delete_all'
                              ? 'border-rose-400 bg-rose-50'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <input
                            type="radio"
                            name="org_delete_content_action"
                            checked={deleteContentAction === 'delete_all'}
                            onChange={() => setDeleteContentAction('delete_all')}
                            className="mt-0.5 accent-rose-600"
                          />
                          <div className="space-y-0.5">
                            <p className="font-black text-rose-800">
                              Excluir também cursos, disciplinas e lições (Irreversível)
                            </p>
                            <p className="font-semibold text-rose-700">
                              Apaga permanentemente todos os cursos, disciplinas, módulos, lições e
                              progresso pedagógico pertencentes a esta instituição.
                            </p>
                          </div>
                        </label>
                      </div>
                    )}

                    {/* Reinforced Name Confirmation */}
                    {hasDeps && (
                      <label className="block space-y-1">
                        <span className="text-xs font-extrabold uppercase text-slate-600">
                          Digite <span className="text-rose-700">{org.slug}</span> ou{' '}
                          <span className="text-rose-700">{org.name}</span> para confirmar *
                        </span>
                        <Input
                          value={deleteConfirmName}
                          onChange={(e) => setDeleteConfirmName(e.target.value)}
                          placeholder={org.slug}
                          required
                        />
                      </label>
                    )}

                    {deleteError && (
                      <p
                        role="alert"
                        className="rounded-2xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-extrabold text-rose-800"
                      >
                        {deleteError}
                      </p>
                    )}

                    <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeleteOpen(false)}
                      >
                        Cancelar
                      </Button>
                      <Button
                        type="submit"
                        variant="coral"
                        size="sm"
                        disabled={busy || !confirmMatches}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        {busy ? 'Excluindo...' : 'Excluir definitivamente'}
                      </Button>
                    </div>
                  </form>
                </div>
              );
            })()}
          </div>
        )}
      </div>
    );
  }

  // --- LISTING VIEW ---
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-0.5">
          <h2 className="flex items-center gap-2 text-xl font-black text-slate-900">
            <Building2 className="h-5 w-5 text-[#1CB0F6]" aria-hidden="true" />
            Instituições
          </h2>
          <p className="text-sm font-semibold text-slate-500">
            Gerencie as instituições (tenants) isoladas da plataforma.
          </p>
        </div>

        {canCreate && (
          <Button
            type="button"
            variant="brand"
            size="sm"
            onClick={() => {
              setFeedback(null);
              setCreateOpen(true);
            }}
            className="w-full sm:w-auto"
          >
            <Plus className="h-4 w-4" /> + Nova instituição
          </Button>
        )}
      </div>

      {/* Search & Status filter */}
      {feedback && (
        <div
          role="status"
          className={`rounded-2xl border-2 px-4 py-2.5 text-xs font-extrabold ${
            feedback.kind === 'ok'
              ? 'border-[#58CC02] bg-[#58CC02]/15 text-[#2E7200]'
              : 'border-rose-300 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}
      <Card className="grid grid-cols-1 gap-2.5 p-4 sm:grid-cols-[minmax(0,1fr)_180px]">
        <div className="relative">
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
            placeholder="Buscar instituição por nome, slug ou identificador..."
            className="pl-10"
          />
        </div>
        <select
          aria-label="Filtrar status de instituição"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="min-h-11 rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800"
        >
          <option value="">Status: Todas</option>
          <option value="active">Ativas</option>
          <option value="suspended">Suspensas</option>
          <option value="archived">Arquivadas</option>
        </select>
      </Card>

      {isLoading ? (
        <Card className="flex items-center justify-center gap-2 py-12 text-sm font-bold text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando instituições...
        </Card>
      ) : orgs.length === 0 ? (
        <Card className="py-10 text-center text-sm font-bold text-slate-500">
          Nenhuma instituição encontrada.
        </Card>
      ) : (
        <>
          <div className="space-y-3">
            {orgs.map((org, idx) => {
              const st = ORG_STATUS[org.status] ?? ORG_STATUS.active;
              return (
                <Card
                  key={org.id}
                  className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    {org.logo_url ? (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white p-1">
                        <img
                          src={org.logo_url}
                          alt={`Logotipo de ${org.name}`}
                          className="h-full w-full object-contain"
                        />
                      </div>
                    ) : (
                      <div
                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-sm font-black text-white ${AVATAR_COLORS[idx % AVATAR_COLORS.length]}`}
                      >
                        {orgInitials(org.name)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-black text-slate-900">{org.name}</p>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </div>
                      <p className="truncate text-xs font-semibold text-slate-500">
                        {org.slug}
                        {org.identifier ? ` • ${org.identifier}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                    <div className="text-left text-xs font-bold text-slate-600 sm:text-right">
                      <p>{org.users_count ?? 0} usuário(s)</p>
                      <p className="text-[11px] font-semibold text-slate-400">
                        {org.courses_count ?? 0} curso(s)
                      </p>
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={() => openDetail(org)}>
                      Gerenciar
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>

          <div className="flex items-center justify-between text-xs font-bold text-slate-600">
            <span>
              Total: {total} instituição(ões) • Página {page} de {totalPages}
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

      {/* Create Institution Modal */}
      {createOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-org-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-2 sm:items-center sm:p-4"
        >
          <div className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-3xl border-2 border-slate-200 bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 id="create-org-title" className="text-lg font-black text-slate-900">
                Nova instituição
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

            <form onSubmit={handleCreate} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs font-extrabold uppercase text-slate-600">Nome *</span>
                  <Input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Ex.: Faculdade de Tecnologia"
                    required
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-extrabold uppercase text-slate-600">
                    Nome fantasia
                  </span>
                  <Input
                    value={form.trade_name}
                    onChange={(e) => setForm({ ...form, trade_name: e.target.value })}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-extrabold uppercase text-slate-600">
                    Identificador único
                  </span>
                  <Input
                    value={form.identifier}
                    onChange={(e) => setForm({ ...form, identifier: e.target.value })}
                    placeholder="Ex.: FATEC-01"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-extrabold uppercase text-slate-600">CNPJ</span>
                  <Input
                    value={form.cnpj}
                    onChange={(e) => setForm({ ...form, cnpj: e.target.value })}
                    placeholder="00.000.000/0001-00"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-extrabold uppercase text-slate-600">
                    E-mail de contato
                  </span>
                  <Input
                    type="email"
                    value={form.contact_email}
                    onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-extrabold uppercase text-slate-600">Telefone</span>
                  <Input
                    value={form.contact_phone}
                    onChange={(e) => setForm({ ...form, contact_phone: e.target.value })}
                  />
                </label>
              </div>
              <LogoUploader
                label="Logotipo da instituição"
                value={form.logo_url}
                onChange={(nextUrl) => setForm({ ...form, logo_url: nextUrl })}
              />
              <label className="block space-y-1">
                <span className="text-xs font-extrabold uppercase text-slate-600">Descrição</span>
                <Input
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </label>

              {feedback?.kind === 'err' && (
                <p
                  role="alert"
                  className="rounded-2xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-extrabold text-rose-800"
                >
                  {feedback.text}
                </p>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <Button type="button" variant="ghost" size="sm" onClick={() => setCreateOpen(false)}>
                  Cancelar
                </Button>
                <Button type="submit" variant="brand" size="sm" disabled={busy}>
                  {busy ? 'Criando...' : 'Criar instituição'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
