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
const mockAdminDeleteOrganization = vi.fn();
const mockAdminGetGamification = vi.fn();
const mockAdminUpdateGamificationSettings = vi.fn();
const mockAdminGetIntegrations = vi.fn();
const mockAdminUpdateResendIntegration = vi.fn();
const mockAdminValidateResendIntegration = vi.fn();
const mockAdminSendResendTestEmail = vi.fn();
const mockAdminUploadLogo = vi.fn();
const mockAdminGetPlatformSettings = vi.fn();
const mockAdminUpdatePlatformSettings = vi.fn();
const mockListAuditLogs = vi.fn();
const mockBuilderGetCatalog = vi.fn();

vi.mock('@/api/endpoints', () => ({
  api: {
    adminGetDashboard: (p?: unknown) => mockAdminGetDashboard(p),
    adminListUsers: (p?: unknown) => mockAdminListUsers(p),
    adminCreateUser: (b: unknown) => mockAdminCreateUser(b),
    adminListOrganizations: (p?: unknown) => mockAdminListOrganizations(p),
    adminGetOrganizationDetail: (id: string) => mockAdminGetOrganizationDetail(id),
    adminDeleteOrganization: (id: string, b?: unknown) => mockAdminDeleteOrganization(id, b),
    adminGetGamification: () => mockAdminGetGamification(),
    adminUpdateGamificationSettings: (b: unknown) => mockAdminUpdateGamificationSettings(b),
    adminGetIntegrations: () => mockAdminGetIntegrations(),
    adminUpdateResendIntegration: (b: unknown) => mockAdminUpdateResendIntegration(b),
    adminValidateResendIntegration: (b?: unknown) => mockAdminValidateResendIntegration(b),
    adminSendResendTestEmail: (b: unknown) => mockAdminSendResendTestEmail(b),
    adminUploadLogo: (f: File) => mockAdminUploadLogo(f),
    adminGetPlatformSettings: () => mockAdminGetPlatformSettings(),
    adminUpdatePlatformSettings: (b: unknown) => mockAdminUpdatePlatformSettings(b),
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
      resend: {
        provider: 'resend',
        name: 'Resend',
        status: 'not_configured',
        enabled: false,
        description: 'Envio transacional de convites e recuperação de senha via Resend.',
        has_api_key: false,
        api_key_masked: '',
        from_name: 'DuoGooses',
        from_email: '',
        reply_to: '',
        app_base_url: 'http://localhost:3080',
        verified_domains: [],
        last_validated_at: null,
        last_validation_ok: null,
        last_validation_message: '',
        updated_at: null,
      },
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

  it('configures, validates, and sends a test email via Resend block in Integrations', async () => {
    const user = userEvent.setup();
    mockAdminValidateResendIntegration.mockResolvedValue({
      valid: true,
      scope: 'full_access',
      domains: [{ id: 'd1', name: 'mail.gooses.cc', status: 'verified', region: 'sa-east-1' }],
      message: 'Conexão validada! 1 de 1 domínio(s) verificado(s).',
      checked_at: '2026-12-01T20:00:00Z',
    });
    const savedResend = {
      provider: 'resend' as const,
      name: 'Resend',
      status: 'active' as const,
      enabled: true,
      description: 'Envio transacional via Resend.',
      has_api_key: true,
      api_key_masked: 're_t••••5678',
      from_name: 'DuoGooses',
      from_email: 'noreply@mail.gooses.cc',
      reply_to: '',
      app_base_url: 'http://localhost:3080',
      verified_domains: [{ id: 'd1', name: 'mail.gooses.cc', status: 'verified', region: 'sa-east-1' }],
      last_validated_at: '2026-12-01T20:00:00Z',
      last_validation_ok: true,
      last_validation_message: 'Conexão validada!',
      updated_at: '2026-12-01T20:00:00Z',
    };
    mockAdminUpdateResendIntegration.mockImplementation(async () => {
      mockAdminGetIntegrations.mockResolvedValue({
        resend: savedResend,
        kiwify: {
          provider: 'kiwify',
          name: 'Kiwify',
          status: 'planned',
          description: 'Integração comercial',
          architecture_flow: ['Produto Kiwify', 'Curso DuoGooses'],
          supported_events: ['compra_aprovada'],
          webhook_endpoint_planned: '/api/v1/integrations/kiwify/webhook',
          mappings: [],
        },
        other_integrations: [],
      });
      return savedResend;
    });
    mockAdminSendResendTestEmail.mockResolvedValue({
      sent: true,
      message_id: 're_msg_test_1',
      message: 'E-mail de teste enviado para admin@duogooses.edu.br com sucesso!',
    });

    renderAdmin('/admin/integrations');
    const keyInput = (await screen.findAllByLabelText(/Chave de API Resend/i))[0];
    await user.type(keyInput, 're_test_dummy_12345678');

    const validateBtn = screen.getAllByRole('button', { name: /Validar conexão/i })[0];
    await user.click(validateBtn);

    await waitFor(() => {
      expect(mockAdminValidateResendIntegration).toHaveBeenCalledWith({
        api_key: 're_test_dummy_12345678',
      });
    });

    const saveBtn = screen.getAllByRole('button', { name: /Salvar configuração/i })[0];
    await user.click(saveBtn);

    await waitFor(() => {
      expect(mockAdminUpdateResendIntegration).toHaveBeenCalledWith(
        expect.objectContaining({
          api_key: 're_test_dummy_12345678',
          from_email: 'noreply@mail.gooses.cc',
        }),
      );
    });

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /Enviar e-mail de teste/i })[0]).toBeEnabled();
    });

    const testBtn = screen.getAllByRole('button', { name: /Enviar e-mail de teste/i })[0];
    await user.click(testBtn);

    await waitFor(() => {
      expect(mockAdminSendResendTestEmail).toHaveBeenCalledWith(
        expect.objectContaining({ to_email: 'admin@duogooses.edu.br' }),
      );
    });
  });

  it('uploads a logo file via LogoUploader and saves it in Platform Settings', async () => {
    const user = userEvent.setup();
    const baseSettings = {
      general: {
        platform_name: 'DuoGooses',
        logo_url: '',
        primary_color: '#58CC02',
        institutional_info: '',
      },
      security: {
        password_min_length: 8,
        session_max_days: 14,
        allow_self_registration: true,
      },
      ai: { ai_daily_user_limit: 50, ai_feature_routing: {} },
      learning: {},
      capabilities: { general: 'available' },
      updated_at: null,
    };
    mockAdminGetPlatformSettings.mockResolvedValue(baseSettings);
    mockAdminUploadLogo.mockResolvedValue({
      url: '/api/v1/admin/uploads/logos/logo_0123456789abcdef0123456789abcdef.png',
      filename: 'logo_0123456789abcdef0123456789abcdef.png',
      mime_type: 'image/png',
      size_bytes: 128,
    });
    mockAdminUpdatePlatformSettings.mockResolvedValue({
      ...baseSettings,
      general: {
        ...baseSettings.general,
        logo_url: '/api/v1/admin/uploads/logos/logo_0123456789abcdef0123456789abcdef.png',
      },
    });

    renderAdmin('/admin/settings');
    const fileInput = (await screen.findAllByLabelText(/Selecionar arquivo de Logotipo da plataforma/i))[0];
    const pngFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'marca.png', {
      type: 'image/png',
    });
    await user.upload(fileInput, pngFile);

    await waitFor(() => {
      expect(mockAdminUploadLogo).toHaveBeenCalledWith(pngFile);
    });

    const saveBtn = screen.getAllByRole('button', { name: /Salvar configurações globais/i })[0];
    await user.click(saveBtn);

    await waitFor(() => {
      expect(mockAdminUpdatePlatformSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          logo_url: '/api/v1/admin/uploads/logos/logo_0123456789abcdef0123456789abcdef.png',
        }),
      );
    });
  });

  it('opens Delete Institution modal showing impact summary and deletes with slug confirmation', async () => {
    const user = userEvent.setup();
    mockAdminGetOrganizationDetail.mockResolvedValue({
      organization: {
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
        created_at: '2026-11-30T10:00:00Z',
        updated_at: '2026-11-30T10:00:00Z',
      },
      summary: {
        total_users: 2,
        admins_count: 1,
        teachers_count: 0,
        students_count: 1,
        pending_invites_count: 0,
        courses_count: 1,
        subjects_count: 1,
        published_subjects_count: 1,
        classes_count: 0,
        enrollments_count: 0,
        trails_count: 0,
      },
      users: [],
      admins: [],
      pending_invites: [],
      courses: [],
      audit_logs: [],
    });
    mockAdminDeleteOrganization.mockResolvedValue({
      message: "Instituição 'Faculdade Exemplo' excluída com sucesso.",
      deleted_organization_id: 'org-1',
      content_action: 'unlink',
      unlinked_members_count: 2,
      affected_courses_count: 1,
      affected_subjects_count: 1,
    });

    renderAdmin('/admin/organizations');
    const manageBtn = (await screen.findAllByRole('button', { name: /^Gerenciar$/i }))[0];
    await user.click(manageBtn);

    const deleteTrigger = (await screen.findAllByRole('button', { name: /^Excluir$/i }))[0];
    await user.click(deleteTrigger);

    const confirmInput = (await screen.findAllByPlaceholderText('fac-ex'))[0];
    await user.type(confirmInput, 'fac-ex');

    const submitDelete = screen.getAllByRole('button', { name: /Excluir definitivamente/i })[0];
    await user.click(submitDelete);

    await waitFor(() => {
      expect(mockAdminDeleteOrganization).toHaveBeenCalledWith(
        'org-1',
        expect.objectContaining({
          content_action: 'unlink',
          confirm_name: 'fac-ex',
        }),
      );
    });
  });
});
