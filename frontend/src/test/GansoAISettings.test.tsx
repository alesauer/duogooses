import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AISettingsResponse, UserProfile } from '@/api/types';
import { ProfilePage } from '@/features/profile/ProfilePage';
import { useAuthStore } from '@/stores/authStore';

const mockGetMyAchievements = vi.fn();
const mockGetAISettings = vi.fn();
const mockUpdateAISettings = vi.fn();
const mockValidateAIKey = vi.fn();

vi.mock('@/api/endpoints', () => ({
  api: {
    getMyAchievements: () => mockGetMyAchievements(),
    getAISettings: () => mockGetAISettings(),
    updateAISettings: (body: unknown) => mockUpdateAISettings(body),
    validateAIKey: (body: unknown) => mockValidateAIKey(body),
    updateMe: vi.fn(),
    updatePreferences: vi.fn(),
    exportMyData: vi.fn(),
    deleteMyAccount: vi.fn(),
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

function renderProfile() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Ganso IA block on ProfilePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetMyAchievements.mockResolvedValue({ items: [] });
    mockGetAISettings.mockResolvedValue(MOCK_AI_SETTINGS);
  });

  it('does NOT render Ganso IA block for non-platform_admin users', () => {
    useAuthStore.setState({
      user: { ...BASE_USER, roles: ['teacher'] },
      accessToken: 'tok',
      csrfToken: 'csrf',
      initialized: true,
    });
    renderProfile();
    expect(screen.queryByRole('heading', { name: /Ganso IA/i })).not.toBeInTheDocument();
  });

  it('renders Ganso IA for platform_admin, selects Gemini/DeepSeek/OpenAI, validates and saves key', async () => {
    const user = userEvent.setup();
    useAuthStore.setState({
      user: BASE_USER,
      accessToken: 'tok',
      csrfToken: 'csrf',
      initialized: true,
    });

    mockValidateAIKey.mockResolvedValue({
      validation: {
        valid: true,
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        status_code: 200,
        latency_ms: 142,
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

    renderProfile();

    expect(await screen.findByRole('heading', { name: /Ganso IA/i })).toBeInTheDocument();

    const modelSelect = await screen.findByRole('combobox', { name: /Modelo de IA/i });
    await user.selectOptions(modelSelect, 'gemini::gemini-2.5-flash');

    const keyInput = screen.getByRole('textbox', { name: /Chave de API/i });
    await user.type(keyInput, 'AIzaSyTestKey1234569999');

    await user.click(screen.getByRole('button', { name: /Checar e validar chave/i }));

    await waitFor(() => {
      expect(mockValidateAIKey).toHaveBeenCalledWith({
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        api_key: 'AIzaSyTestKey1234569999',
        save_if_valid: false,
      });
    });
    expect(await screen.findByText(/Chave validada com sucesso!/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Salvar configuração/i }));

    await waitFor(() => {
      expect(mockUpdateAISettings).toHaveBeenCalledWith({
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        api_key: 'AIzaSyTestKey1234569999',
      });
    });
    expect(await screen.findByText(/AIza••••••9999/)).toBeInTheDocument();
  });
});
