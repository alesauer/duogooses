import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserProfile } from '@/api/types';
import { AdminPage } from '@/features/admin/AdminPage';
import { useAuthStore } from '@/stores/authStore';

const mockAdminGetDashboard = vi.fn();
const mockAdminListUsers = vi.fn();
const mockAdminCreateUser = vi.fn();
const mockAdminListOrganizations = vi.fn();
const mockAdminGetOrganizationDetail = vi.fn();
const mockAdminGetGamification = vi.fn();
const mockAdminUpdateGamificationSettings = vi.fn();
const mockAdminGetIntegrations = vi.fn();
const mockAdminGetPlatformSettings = vi.fn();
const mockListAuditLogs = vi.fn();
const mockBuilderGetCatalog = vi.fn();

vi.mock('@/api/endpoints', () => ({
  api: {
    adminGetDashboard: (p?: unknown) => mockAdminGetDashboard(p),
    adminListUsers: (p?: unknown) => mockAdminListUsers(p),
    adminCreateUser: (b: unknown) => mockAdminCreateUser(b),
    adminListOrganizations: (p?: unknown) => mockAdminListOrganizations(p),
    adminGetOrganizationDetail: (id: string) => mockAdminGetOrganizationDetail(id),
    adminGetGamification: () => mockAdminGetGamification(),
    adminUpdateGamificationSettings: (b: unknown) => mockAdminUpdateGamificationSettings(b),
    adminGetIntegrations: () => mockAdminGetIntegrations(),
    adminGetPlatformSettings: () => mockAdminGetPlatformSettings(),
    listAuditLogs: (p?: unknown) => mockListAuditLogs(p),
    builderGetCatalog: () => mockBuilderGetCatalog(),
    getAISettings: vi.fn().mockResolvedValue({ active_provider: 'local', active_model: '', providers: [], updated_at: null }),
  },
}));

const PLATFORM_ADMIN: UserProfile = {
  id: 'u-admin',
  email: 'admin@duogooses.edu.br',
  full_name: 'Admin Plataforma',
  avatar_url: null,
  timezone: 'America/Sao_Paulo',
  daily_goal_xp: 50,
  preferences: {
    reduced_motion: false,
    sound_effects: true,
    email_reminders: false,
    show_leaderboard: true,
    offline_wifi_only: false,
  },
  roles: ['platform_admin'],
  organizations: [],
  is_active: true,
  created_at: '2026-11-30T10:00:00Z',
};

function renderAdmin(path: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/admin/:section" element={<AdminPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('SaaS Administration Evolution (Dashboard, Users, Orgs, Gamification, Integrations)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: PLATFORM_ADMIN,
      accessToken: 'tok',
      csrfToken: 'csrf',
      initialized: true,
    });
    mockAdminGetDashboard.mockResolvedValue({
      period_days: 30,
      kpis: {
        total_users: 42,
        active_users: 39,
        suspended_users: 1,
        invited_users: 2,
        new_users_period: 5,
        pending_invites: 2,
        total_organizations: 3,
        recent_organizations: 1,
        total_courses: 8,
        published_courses: 6,
        total_subjects: 14,
        published_subjects: 10,
        total_lessons: 64,
        published_lessons: 50,
      },
      users_by_role: [
        { role: 'student', label: 'Estudantes', count: 34 },
        { role: 'teacher', label: 'Professores', count: 5 },
        { role: 'org_admin', label: 'Admins (Inst.)', count: 2 },
        { role: 'platform_admin', label: 'Admins (Plat.)', count: 1 },
      ],
      recent_activities: [
        {
          id: 'ev-1',
          action: 'admin.user_created',
          resource_type: 'user',
          resource_id: 'u-2',
          actor_name: 'Admin Plataforma',
          created_at: '2026-12-01T10:00:00Z',
        },
      ],
      ai_status: {
        active_provider: 'openai',
        active_model: 'gpt-4o-mini',
        configured_count: 1,
        last_check_status: 'valid',
      },
      integrations_status: [{ provider: 'kiwify', label: 'Kiwify', status: 'planned' }],
    });
    mockAdminListOrganizations.mockResolvedValue({
      items: [
        {
          id: 'org-1',
          name: 'Faculdade Exemplo',
          trade_name: 'FacEx',
          identifier: 'FAC-01',
          cnpj: '',
          slug: 'fac-ex',
          description: '',
          logo_url: '',
          contact_email: '',
          contact_phone: '',
          timezone: 'America/Sao_Paulo',
          status: 'active',
          is_active: true,
          settings: {},
          users_count: 15,
          courses_count: 3,
          created_at: '2026-11-30T10:00:00Z',
          updated_at: '2026-11-30T10:00:00Z',
        },
      ],
      total: 1,
      page: 1,
      per_page: 12,
    });
    mockAdminListUsers.mockResolvedValue({
      items: [
        {
          id: 'u-2',
          email: 'carla@uni.edu.br',
          full_name: 'Carla Gestora',
          avatar_url: null,
          timezone: 'America/Sao_Paulo',
          roles: ['org_admin'],
          effective_roles: ['org_admin'],
          organizations: [
            {
              organization_id: 'org-1',
              organization_name: 'Faculdade Exemplo',
              role: 'org_admin',
              status: 'active',
            },
          ],
          status: 'active',
          is_active: true,
          has_pending_invite: false,
          last_login_at: null,
          created_at: '2026-11-30T10:00:00Z',
        },
      ],
      total: 1,
      page: 1,
      per_page: 12,
    });
    mockBuilderGetCatalog.mockResolvedValue({ degree_programs: [] });
    mockAdminGetGamification.mockResolvedValue({
      settings: {
        version: 1,
        xp_easy: 10,
        xp_medium: 15,
        xp_hard: 20,
        xp_lesson_complete: 25,
        xp_accuracy_bonus: 10,
        xp_streak_bonus: 15,
        xp_daily_cap: 500,
        anti_farming_cooldown_hours: 12,
        default_timezone: 'America/Sao_Paulo',
        streak_min_xp_per_day: 10,
        streak_default_freezes: 1,
        updated_at: null,
      },
      levels: [{ level: 1, name: 'Calouro', min_xp: 0, description: '', badge_icon: 'sprout' }],
      achievements: [],
    });
    mockAdminGetIntegrations.mockResolvedValue({
      kiwify: {
        provider: 'kiwify',
        name: 'Kiwify',
        status: 'planned',
        description: 'Integração comercial',
        architecture_flow: [
          'Produto Kiwify',
          'Mapeamento Comercial',
          'Curso DuoGooses',
          'Disciplinas e Trilhas',
          'Acesso do Aluno',
        ],
        supported_events: ['compra_aprovada', 'reembolso'],
        webhook_endpoint_planned: '/api/v1/integrations/kiwify/webhook',
        mappings: [],
      },
      other_integrations: [],
    });
    mockListAuditLogs.mockResolvedValue({ items: [], total: 0, page: 1, per_page: 20 });
  });

  it('renders Admin Dashboard with real backend KPIs and recent activities', async () => {
    renderAdmin('/admin/overview');
    expect((await screen.findAllByText('42')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('admin.user_created').length).toBeGreaterThan(0);
  });

  it('creates an invited user through the 4-step + Novo usuário wizard', async () => {
    const user = userEvent.setup();
    mockAdminCreateUser.mockResolvedValue({
      id: 'u-new',
      full_name: 'João Convidado',
      email: 'joao@uni.edu.br',
      status: 'invited',
      invite_url: '/auth?invite=tok-abc123',
    });

    renderAdmin('/admin/users');
    const newBtn = (await screen.findAllByRole('button', { name: /\+ Novo usuário/i }))[0];
    await user.click(newBtn);

    await user.type(screen.getByPlaceholderText('Ex.: João Silva'), 'João Convidado');
    await user.type(screen.getByPlaceholderText('joao@universidade.edu.br'), 'joao@uni.edu.br');
    await user.click(screen.getByRole('button', { name: /Resumo/i }));
    await user.click(screen.getByRole('button', { name: /^Criar usuário$/i }));

    await waitFor(() => {
      expect(mockAdminCreateUser).toHaveBeenCalledWith(
        expect.objectContaining({
          full_name: 'João Convidado',
          email: 'joao@uni.edu.br',
          send_invite: true,
        }),
      );
    });
    expect((await screen.findAllByText(/Convite criado para João Convidado/i)).length).toBeGreaterThan(0);
  });

  it('saves Gamification XP rules via AdminGamificationView', async () => {
    const user = userEvent.setup();
    mockAdminUpdateGamificationSettings.mockResolvedValue({
      settings: {
        version: 2,
        xp_easy: 10,
        xp_medium: 15,
        xp_hard: 20,
        xp_lesson_complete: 25,
        xp_accuracy_bonus: 10,
        xp_streak_bonus: 15,
        xp_daily_cap: 500,
        anti_farming_cooldown_hours: 12,
        default_timezone: 'America/Sao_Paulo',
        streak_min_xp_per_day: 10,
        streak_default_freezes: 1,
        updated_at: null,
      },
      levels: [],
      achievements: [],
    });

    renderAdmin('/admin/gamification');
    const saveBtns = await screen.findAllByRole('button', { name: /Salvar alterações/i });
    await user.click(saveBtns[0]);

    await waitFor(() => {
      expect(mockAdminUpdateGamificationSettings).toHaveBeenCalled();
    });
    expect((await screen.findAllByText(/versão v2/i)).length).toBeGreaterThan(0);
  });

  it('shows Kiwify prepared architecture in Integrations and hides platform_admin sections from org_admin', async () => {
    renderAdmin('/admin/integrations');
    expect((await screen.findAllByText('Produto Kiwify')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Curso DuoGooses').length).toBeGreaterThan(0);

    // Switch to org_admin: should NOT see Gamificação, Inteligência Artificial, or Integrações in menu
    useAuthStore.setState({
      user: { ...PLATFORM_ADMIN, roles: ['org_admin'] },
      accessToken: 'tok',
      csrfToken: 'csrf',
      initialized: true,
    });
    renderAdmin('/admin');
    expect(screen.queryByRole('button', { name: /^Integrações$/i })).not.toBeInTheDocument();
  });
});
