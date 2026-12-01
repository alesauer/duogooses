import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AISettingsResponse, UserProfile } from '@/api/types';
import { BottomNavigation, ResponsiveSidebar } from '@/components/learning-ui/Navigation';
import { AdminPage } from '@/features/admin/AdminPage';
import { DownloadedContentPage } from '@/features/learn/DownloadedContentPage';
import { AchievementsPage } from '@/features/profile/AchievementsPage';
import { ProfilePage } from '@/features/profile/ProfilePage';
import { useAuthStore } from '@/stores/authStore';
import { useOfflineStore } from '@/stores/offlineStore';

const mockGetMyAchievements = vi.fn();
const mockGetMyGamification = vi.fn();
const mockGetAISettings = vi.fn();
const mockUpdateAISettings = vi.fn();
const mockValidateAIKey = vi.fn();
const mockUpdateMe = vi.fn();
const mockUpdatePreferences = vi.fn();
const mockListMySessions = vi.fn();
const mockExportMyData = vi.fn();
const mockDeleteMyAccount = vi.fn();
const mockListOrganizations = vi.fn();

vi.mock('@/api/endpoints', () => ({
  api: {
    getMyAchievements: () => mockGetMyAchievements(),
    getMyGamification: () => mockGetMyGamification(),
    getAISettings: () => mockGetAISettings(),
    updateAISettings: (body: unknown) => mockUpdateAISettings(body),
    validateAIKey: (body: unknown) => mockValidateAIKey(body),
    updateMe: (body: unknown) => mockUpdateMe(body),
    updatePreferences: (body: unknown) => mockUpdatePreferences(body),
    listMySessions: () => mockListMySessions(),
    revokeMySession: vi.fn(),
    changeMyPassword: vi.fn(),
    exportMyData: () => mockExportMyData(),
    deleteMyAccount: (body?: unknown) => mockDeleteMyAccount(body),
    listOrganizations: () => mockListOrganizations(),
    adminListUsers: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, per_page: 30 }),
    listAuditLogs: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, per_page: 30 }),
  },
}));

const BASE_USER: UserProfile = {
  id: 'u-1',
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

const MOCK_AI_SETTINGS: AISettingsResponse = {
  active_provider: 'local',
  active_model: '',
  updated_at: null,
  providers: [
    {
      id: 'openai',
      label: 'OpenAI',
      default_model: 'gpt-4o-mini',
      models: [{ id: 'gpt-4o-mini', label: 'OpenAI — GPT-4o mini (rápido e econômico)' }],
      key_placeholder: 'sk-proj-...',
      docs_url: 'https://platform.openai.com/api-keys',
      has_api_key: false,
      api_key_masked: '',
      selected_model: 'gpt-4o-mini',
      last_check_status: 'unchecked',
      last_check_message: '',
      last_checked_at: null,
    },
    {
      id: 'gemini',
      label: 'Google Gemini',
      default_model: 'gemini-2.5-flash',
      models: [{ id: 'gemini-2.5-flash', label: 'Gemini — 2.5 Flash (rápido e econômico)' }],
      key_placeholder: 'AIzaSy...',
      docs_url: 'https://aistudio.google.com/apikey',
      has_api_key: false,
      api_key_masked: '',
      selected_model: 'gemini-2.5-flash',
      last_check_status: 'unchecked',
      last_check_message: '',
      last_checked_at: null,
    },
    {
      id: 'deepseek',
      label: 'DeepSeek',
      default_model: 'deepseek-chat',
      models: [{ id: 'deepseek-chat', label: 'DeepSeek — Chat (V3)' }],
      key_placeholder: 'sk-...',
      docs_url: 'https://platform.deepseek.com/api_keys',
      has_api_key: false,
      api_key_masked: '',
      selected_model: 'deepseek-chat',
      last_check_status: 'unchecked',
      last_check_message: '',
      last_checked_at: null,
    },
  ],
};

function renderWithRoutes(initialPath: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/profile/achievements" element={<AchievementsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/profile/:section" element={<ProfilePage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/admin/:section" element={<AdminPage />} />
          <Route path="/learn/downloads" element={<DownloadedContentPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Profile, Administration (Ganso IA), Navigation & Downloads reorganization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: BASE_USER,
      accessToken: 'tok',
      csrfToken: 'csrf',
      initialized: true,
    });
    mockGetMyAchievements.mockResolvedValue({
      items: [
        {
          id: 'a-1',
          slug: 'first_lesson',
          title: 'Primeira Lição!',
          description: 'Concluiu sua primeira lição na plataforma.',
          icon: 'rocket',
          xp_reward: 20,
          criteria_type: 'lessons_completed',
          criteria_threshold: 1,
          condition_label: 'Concluir 1 lição',
          current_progress: 1,
          unlocked: true,
          unlocked_at: '2026-11-30T12:00:00Z',
        },
        {
          id: 'a-2',
          slug: 'xp_500',
          title: 'Meio Milhar',
          description: 'Alcançou 500 XP acumulados.',
          icon: 'trophy',
          xp_reward: 50,
          criteria_type: 'total_xp',
          criteria_threshold: 500,
          condition_label: 'Acumular 500 XP',
          current_progress: 150,
          unlocked: false,
          unlocked_at: null,
        },
      ],
    });
    mockGetMyGamification.mockResolvedValue({
      total_xp: 150,
      level: {
        current: 2,
        name: 'Estudante Curioso',
        badge_icon: 'book-open',
        min_xp: 100,
        next_level_xp: 250,
        xp_to_next: 100,
      },
      daily_goal: {
        target_xp: 50,
        earned_today_xp: 30,
        completed: false,
        timezone: 'America/Sao_Paulo',
      },
      streak: {
        current: 3,
        longest: 5,
        active_today: true,
        freeze_tokens: 1,
        last_active_date: '2026-11-30',
      },
      missions: [],
      recent_xp: [],
    });
    mockGetAISettings.mockResolvedValue(MOCK_AI_SETTINGS);
    mockListMySessions.mockResolvedValue({
      items: [
        {
          id: 'sess-1',
          user_agent: 'Chrome Mobile',
          ip_address: '127.0.0.1',
          created_at: '2026-11-30T10:00:00Z',
          expires_at: '2026-12-14T10:00:00Z',
          is_current: true,
        },
      ],
    });
    mockListOrganizations.mockResolvedValue({ items: [] });
  });

  it('keeps Profile strictly personal (no Ganso IA, no Offline & Sync) and saves preferences with feedback', async () => {
    const user = userEvent.setup();
    mockUpdateMe.mockResolvedValue({ ...BASE_USER, daily_goal_xp: 100 });
    mockUpdatePreferences.mockResolvedValue({
      preferences: { ...BASE_USER.preferences, reduced_motion: true },
    });

    renderWithRoutes('/profile/preferences');

    // Ganso IA and Offline & Sincronização must NOT appear inside Profile
    expect(screen.queryByText(/Ganso IA/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Offline & Sincronização/i)).not.toBeInTheDocument();

    const saveBtns = screen.getAllByRole('button', { name: /Salvar preferências/i });
    await user.click(saveBtns[0]);

    await waitFor(() => {
      expect(mockUpdateMe).toHaveBeenCalled();
      expect(mockUpdatePreferences).toHaveBeenCalled();
    });
    expect(screen.getAllByText(/^Salvo$/i).length).toBeGreaterThan(0);
  });

  it('displays Gamification summary and opens dedicated Achievements page with filters', async () => {
    renderWithRoutes('/profile/achievements');

    expect(await screen.findByRole('heading', { name: /Todas as conquistas/i })).toBeInTheDocument();
    expect(await screen.findByText('Primeira Lição!')).toBeInTheDocument();
    expect(screen.getByText('Meio Milhar')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Desbloqueadas \(1\)/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Em progresso \(1\)/i })).toBeInTheDocument();
  });

  it('moves Ganso IA into Administration → Inteligência Artificial with separate provider blocks and key validation', async () => {
    const user = userEvent.setup();
    mockValidateAIKey.mockResolvedValue({
      validation: {
        valid: true,
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        status_code: 200,
        latency_ms: 120,
        message: 'Chave validada com sucesso! Conexão ativa com Google Gemini (modelo gemini-2.5-flash).',
        error_code: null,
        checked_at: '2026-11-30T22:00:00Z',
      },
      settings: MOCK_AI_SETTINGS,
    });
    mockUpdateAISettings.mockResolvedValue({
      ...MOCK_AI_SETTINGS,
      active_provider: 'gemini',
      active_model: 'gemini-2.5-flash',
      providers: MOCK_AI_SETTINGS.providers.map((p) =>
        p.id === 'gemini'
          ? { ...p, has_api_key: true, api_key_masked: 'AIza••••••9999' }
          : p,
      ),
    });

    renderWithRoutes('/admin/ai');

    expect(
      (await screen.findAllByRole('heading', { name: /Inteligência Artificial \(Ganso IA\)/i }))
        .length,
    ).toBeGreaterThan(0);

    // Separate provider blocks for OpenAI, Google Gemini, DeepSeek
    expect((await screen.findAllByRole('heading', { name: /^OpenAI$/i })).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('heading', { name: /^Google Gemini$/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('heading', { name: /^DeepSeek$/i }).length).toBeGreaterThan(0);

    const geminiKeyInput = screen.getAllByLabelText(/Chave de API \(Google Gemini\)/i)[0];
    await user.type(geminiKeyInput, 'AIzaSyTestKey1234569999');

    const validateButtons = screen.getAllByRole('button', { name: /Validar conexão/i });
    // Second card is Gemini (OpenAI = 0, Gemini = 1, DeepSeek = 2)
    await user.click(validateButtons[1]);

    await waitFor(() => {
      expect(mockValidateAIKey).toHaveBeenCalledWith({
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        api_key: 'AIzaSyTestKey1234569999',
        save_if_valid: false,
      });
    });
    expect(screen.getAllByText(/Chave validada com sucesso!/i).length).toBeGreaterThan(0);

    const saveButtons = screen.getAllByRole('button', { name: /Salvar e ativar/i });
    await user.click(saveButtons[1]);

    await waitFor(() => {
      expect(mockUpdateAISettings).toHaveBeenCalledWith({
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        api_key: 'AIzaSyTestKey1234569999',
      });
    });
    expect(screen.getAllByText(/AIza••••••9999/).length).toBeGreaterThan(0);
  });

  it('hides Administração from student/teacher navigation and exposes it for admins', () => {
    const { rerender } = render(
      <MemoryRouter>
        <ResponsiveSidebar isAuthor={false} isAdmin={false} />
        <BottomNavigation isAuthor={false} isAdmin={false} />
      </MemoryRouter>,
    );
    expect(screen.queryByText('Administração')).not.toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <ResponsiveSidebar isAuthor={true} isAdmin={true} />
        <BottomNavigation isAuthor={true} isAdmin={true} />
      </MemoryRouter>,
    );
    expect(screen.getByText('Administração')).toBeInTheDocument();
  });

  it('renders Downloaded Content under Learn preserving offline bundles and pending sync queue', async () => {
    const mockSync = vi.fn().mockResolvedValue({
      summary: { accepted: 1, duplicates: 0, conflicts: 0, rejected: 0 },
      results: [],
      gamification: null,
    });
    useOfflineStore.setState({
      downloadedLessons: [
        {
          lesson: {
            id: 'l-1',
            module_id: 'm-1',
            lesson_version_id: 'lv-1',
            version_number: 1,
            title: 'Lição Offline Preservada',
            summary: '',
            objective: '',
            content_html: '<p>Conteúdo</p>',
            estimated_minutes: 5,
            preview: false,
            activities: [],
          },
          subject_id: 'subj-1',
          subject_title: 'Disciplina QA',
          downloaded_at: '2026-11-30T10:00:00Z',
        },
      ],
      queuedEvents: [
        {
          client_event_id: 'off-1',
          user_id: 'u-1',
          event_type: 'attempt',
          activity_version_id: 'av-1',
          submitted_answer: {},
          response_time_ms: 1000,
          created_at: '2026-11-30T10:05:00Z',
        },
      ],
      isSyncing: false,
      lastSyncedAt: null,
      lastSyncSummary: null,
      syncNow: mockSync,
    });

    const user = userEvent.setup();
    renderWithRoutes('/learn/downloads');

    expect(screen.getByRole('heading', { name: /Conteúdos baixados/i })).toBeInTheDocument();
    expect(screen.getByText('Lição Offline Preservada')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sincronizar \(1\)/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Sincronizar \(1\)/i }));
    await waitFor(() => {
      expect(mockSync).toHaveBeenCalledWith('u-1');
    });
  });

  it('enforces reinforced confirmation before enabling account deletion in Privacy & Security', async () => {
    const user = userEvent.setup();
    renderWithRoutes('/profile/privacy');

    const openModalBtns = screen.getAllByRole('button', { name: /Solicitar encerramento da conta/i });
    await user.click(openModalBtns[0]);

    const confirmBtn = screen.getByRole('button', { name: /Confirmar encerramento/i });
    expect(confirmBtn).toBeDisabled();

    await user.click(screen.getByRole('checkbox'));
    await user.type(screen.getByPlaceholderText('EXCLUIR'), 'EXCLUIR');
    await user.type(screen.getByLabelText(/Confirme sua senha atual/i), 'SenhaForte123!');

    expect(confirmBtn).toBeEnabled();
  });
});
