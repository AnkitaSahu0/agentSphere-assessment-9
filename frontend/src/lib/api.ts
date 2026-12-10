'use client';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ||
  (typeof window !== 'undefined' && !['localhost', '127.0.0.1'].includes(window.location.hostname)
    ? '/api/v1'
    : 'http://localhost:4000/api/v1');

export interface SessionData {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    email: string;
    fullName: string;
    role: 'org_owner' | 'ai_builder' | 'workflow_operator' | 'auditor' | 'platform_admin';
  };
  tenant: {
    id: string;
    name: string;
    slug: string;
    plan: string;
  };
}

const STORAGE_KEY = 'agentsphere_session';

export function getStoredSession(): SessionData | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SessionData) : null;
  } catch {
    return null;
  }
}

export function saveStoredSession(session: SessionData | null) {
  if (typeof window === 'undefined') return;
  if (!session) localStorage.removeItem(STORAGE_KEY);
  else localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

let activeRefreshPromise: Promise<SessionData | null> | null = null;

async function tryRefreshToken(): Promise<SessionData | null> {
  if (activeRefreshPromise) return activeRefreshPromise;
  const current = getStoredSession();
  if (!current?.refreshToken) return null;

  activeRefreshPromise = (async () => {
    try {
      const resp = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: current.refreshToken }),
      });
      if (!resp.ok) {
        saveStoredSession(null);
        return null;
      }
      const next = (await resp.json()) as SessionData;
      saveStoredSession(next);
      return next;
    } catch {
      return null;
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}

export class ApiError extends Error {
  status: number;
  code: string;
  requestId?: string;
  constructor(message: string, status: number, code = 'API_ERROR', requestId?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {}
): Promise<T> {
  const session = getStoredSession();
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (!options.skipAuth && session?.accessToken) {
    headers.set('Authorization', `Bearer ${session.accessToken}`);
  }

  let resp = await fetch(`${API_BASE}${path}`, { ...options, headers });

  if (resp.status === 401 && !options.skipAuth && session?.refreshToken) {
    const refreshed = await tryRefreshToken();
    if (refreshed?.accessToken) {
      headers.set('Authorization', `Bearer ${refreshed.accessToken}`);
      resp = await fetch(`${API_BASE}${path}`, { ...options, headers });
    }
  }

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new ApiError(
      data?.error?.message || `Request failed (${resp.status})`,
      resp.status,
      data?.error?.code,
      data?.error?.requestId
    );
  }
  return data as T;
}

export { API_BASE };
