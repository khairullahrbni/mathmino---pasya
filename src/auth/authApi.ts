export interface AuthUser {
  username: string;
  email?: string;
}

export type AuthFailure =
  | 'not_configured'
  | 'network'
  | 'credentials'
  | 'duplicate'
  | 'invalid'
  | 'rate_limit'
  | 'server'
  | 'session';

export class AuthApiError extends Error {
  constructor(readonly reason: AuthFailure) {
    super(reason);
    this.name = 'AuthApiError';
  }
}

const apiBaseUrl = import.meta.env.VITE_AUTH_API_URL?.replace(/\/+$/, '');
const loginField = import.meta.env.VITE_AUTH_LOGIN_FIELD || 'identifier';
const paths = {
  login: import.meta.env.VITE_AUTH_LOGIN_PATH || 'auth/login',
  register: import.meta.env.VITE_AUTH_REGISTER_PATH || 'auth/register',
  session: import.meta.env.VITE_AUTH_SESSION_PATH || 'auth/me',
  logout: import.meta.env.VITE_AUTH_LOGOUT_PATH || 'auth/logout',
};

function endpoint(path: string) {
  if (!apiBaseUrl) throw new AuthApiError('not_configured');
  return `${apiBaseUrl}/${path.replace(/^\/+/, '')}`;
}

function errorForStatus(status: number): AuthApiError {
  if (status === 401) return new AuthApiError('credentials');
  if (status === 409) return new AuthApiError('duplicate');
  if (status === 400 || status === 422) return new AuthApiError('invalid');
  if (status === 429) return new AuthApiError('rate_limit');
  return new AuthApiError(status >= 500 ? 'server' : 'invalid');
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  let url: string;
  try {
    url = endpoint(path);
  } catch (error) {
    if (error instanceof AuthApiError) throw error;
    throw new AuthApiError('not_configured');
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new AuthApiError('network');
  }

  if (!response.ok) throw errorForStatus(response.status);
  return response;
}

async function readUser(response: Response): Promise<AuthUser | null> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new AuthApiError('session');
  }

  if (!body || typeof body !== 'object') throw new AuthApiError('session');
  const record = body as Record<string, unknown>;
  if (record.user === null) return null;
  const candidate = record.user && typeof record.user === 'object'
    ? record.user as Record<string, unknown>
    : record;

  if (typeof candidate.username !== 'string' || !candidate.username.trim()) {
    throw new AuthApiError('session');
  }

  return {
    username: candidate.username,
    ...(typeof candidate.email === 'string' ? { email: candidate.email } : {}),
  };
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  let response: Response;
  try {
    response = await fetch(endpoint(paths.session), {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
  } catch {
    throw new AuthApiError(apiBaseUrl ? 'network' : 'not_configured');
  }

  if (response.status === 401) return null;
  if (response.status === 204) return null;
  if (!response.ok) throw errorForStatus(response.status);
  return readUser(response);
}

export async function login(identifier: string, password: string): Promise<AuthUser> {
  await request(paths.login, {
    method: 'POST',
    body: JSON.stringify({ [loginField]: identifier, password }),
  });

  const user = await getCurrentUser();
  if (!user) throw new AuthApiError('session');
  return user;
}

export async function register(username: string, email: string, password: string): Promise<void> {
  await request(paths.register, {
    method: 'POST',
    body: JSON.stringify({ username, email, password }),
  });
}

export async function logout(): Promise<void> {
  await request(paths.logout, { method: 'POST' });
}

export function authErrorMessage(error: unknown): string {
  if (!(error instanceof AuthApiError)) return 'Terjadi kendala. Coba lagi beberapa saat.';

  switch (error.reason) {
    case 'not_configured': return 'Layanan autentikasi belum dikonfigurasi. Atur VITE_AUTH_API_URL untuk menghubungkan server.';
    case 'network': return 'Tidak dapat terhubung ke server. Periksa koneksi dan coba lagi.';
    case 'credentials': return 'Username/email atau password tidak cocok.';
    case 'duplicate': return 'Username atau email sudah terdaftar.';
    case 'invalid': return 'Data belum valid. Periksa kembali isian kamu.';
    case 'rate_limit': return 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.';
    case 'session': return 'Server belum membuat sesi yang valid. Coba masuk kembali.';
    case 'server': return 'Server sedang bermasalah. Coba lagi nanti.';
  }
}