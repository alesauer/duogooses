import { create } from 'zustand';
import { offlineStorage } from '@/adapters/storage';
import { configureApiAuthBridge } from '@/api/client';
import { api } from '@/api/endpoints';
import type { UserProfile } from '@/api/types';

interface AuthState {
  user: UserProfile | null;
  accessToken: string | null;
  csrfToken: string | null;
  initialized: boolean;
  setSession: (user: UserProfile, accessToken: string, csrfToken: string) => void;
  setUser: (user: UserProfile) => void;
  bootstrap: () => Promise<void>;
  login: (email: string, password: string) => Promise<UserProfile>;
  register: (email: string, password: string, fullName: string) => Promise<UserProfile>;
  logout: () => Promise<void>;
}

let inFlightRefresh: Promise<string | null> | null = null;

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  accessToken: null,
  csrfToken: null,
  initialized: false,

  setSession: (user, accessToken, csrfToken) => {
    set({ user, accessToken, csrfToken, initialized: true });
  },

  setUser: (user) => set({ user }),

  bootstrap: async () => {
    if (get().initialized) return;
    try {
      const res = await api.refresh();
      set({
        user: res.user,
        accessToken: res.access_token,
        csrfToken: res.csrf_token,
        initialized: true,
      });
    } catch {
      set({ user: null, accessToken: null, csrfToken: null, initialized: true });
    }
  },

  login: async (email, password) => {
    const res = await api.login({ email, password });
    set({
      user: res.user,
      accessToken: res.access_token,
      csrfToken: res.csrf_token,
      initialized: true,
    });
    return res.user;
  },

  register: async (email, password, fullName) => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';
    const res = await api.register({ email, password, full_name: fullName, timezone: tz });
    set({
      user: res.user,
      accessToken: res.access_token,
      csrfToken: res.csrf_token,
      initialized: true,
    });
    return res.user;
  },

  logout: async () => {
    const currentUserId = get().user?.id;
    try {
      await api.logout();
    } catch {
      // Even if offline, clear local session and private offline data immediately (Critical Case #6)
    }
    if (currentUserId) {
      await offlineStorage.clearUserOfflineData(currentUserId);
    } else {
      await offlineStorage.clearAllOfflineData();
    }
    set({ user: null, accessToken: null, csrfToken: null, initialized: true });
  },
}));

configureApiAuthBridge({
  getAccessToken: () => useAuthStore.getState().accessToken,
  getCsrfToken: () => useAuthStore.getState().csrfToken,
  tryRefresh: async () => {
    if (!inFlightRefresh) {
      inFlightRefresh = api
        .refresh()
        .then((res) => {
          useAuthStore.getState().setSession(res.user, res.access_token, res.csrf_token);
          return res.access_token;
        })
        .catch(() => {
          useAuthStore.setState({ user: null, accessToken: null, csrfToken: null });
          return null;
        })
        .finally(() => {
          inFlightRefresh = null;
        });
    }
    return inFlightRefresh;
  },
});

export function isAuthorUser(user: UserProfile | null): boolean {
  if (!user) return false;
  if (user.roles.some((r) => r === 'platform_admin' || r === 'org_admin' || r === 'teacher')) {
    return true;
  }
  return user.organizations.some((o) => o.role === 'org_admin' || o.role === 'teacher');
}

export function isAdminPublisher(user: UserProfile | null): boolean {
  if (!user) return false;
  if (user.roles.some((r) => r === 'platform_admin' || r === 'org_admin')) return true;
  return user.organizations.some((o) => o.role === 'org_admin');
}

export function isPlatformAdmin(user: UserProfile | null): boolean {
  if (!user) return false;
  return user.roles.includes('platform_admin');
}
