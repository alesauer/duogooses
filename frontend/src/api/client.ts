import { API_BASE_URL } from '@/lib/utils';

export class ApiError extends Error {
  status: number;
  code: string;
  details: Record<string, unknown>;
  requestId?: string;

  constructor(
    status: number,
    code: string,
    message: string,
    details: Record<string, unknown> = {},
    requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

interface AuthTokenBridge {
  getAccessToken: () => string | null;
  getCsrfToken: () => string | null;
  tryRefresh: () => Promise<string | null>;
}

let bridge: AuthTokenBridge = {
  getAccessToken: () => null,
  getCsrfToken: () => null,
  tryRefresh: async () => null,
};

export function configureApiAuthBridge(nextBridge: AuthTokenBridge) {
  bridge = nextBridge;
}

export function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  skipAuth?: boolean;
  headers?: Record<string, string>;
}

export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const url = `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  const method = options.method ?? 'GET';

  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;

  const buildHeaders = (token: string | null): Record<string, string> => {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...options.headers,
    };
    if (options.body !== undefined && !isFormData) {
      headers['Content-Type'] = 'application/json';
    }
    if (token && !options.skipAuth) {
      headers.Authorization = `Bearer ${token}`;
    }
    const csrf = bridge.getCsrfToken() || readCookie('dg_csrf_token');
    if (csrf) {
      headers['X-CSRF-Token'] = csrf;
    }
    return headers;
  };

  const execute = (token: string | null) =>
    fetch(url, {
      method,
      credentials: 'include',
      headers: buildHeaders(token),
      body:
        options.body === undefined
          ? undefined
          : isFormData
            ? (options.body as FormData)
            : JSON.stringify(options.body),
    });

  let response = await execute(bridge.getAccessToken());

  // Transparent single-flight refresh on expired access token
  if (response.status === 401 && !options.skipAuth && !path.startsWith('/auth/')) {
    const newToken = await bridge.tryRefresh();
    if (newToken) {
      response = await execute(newToken);
    }
  }

  const text = await response.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { message: text };
    }
  }

  if (!response.ok) {
    throw new ApiError(
      response.status,
      String(parsed.code || 'HTTP_ERROR'),
      String(parsed.message || `Erro HTTP ${response.status}`),
      (parsed.details as Record<string, unknown>) || {},
      parsed.request_id ? String(parsed.request_id) : undefined,
    );
  }

  return parsed as T;
}
