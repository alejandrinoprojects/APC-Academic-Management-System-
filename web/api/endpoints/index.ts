import { apiFetch } from '@/api/client';
import type { AuthSessionResponse } from '@/types/auth';

export const authApi = {
  directory: () => apiFetch<Record<string, unknown>>('/auth'),
  login: (payload: { email: string; password: string }) =>
    apiFetch<AuthSessionResponse>('/auth', {
      method: 'POST',
      body: JSON.stringify({ action: 'login', ...payload }),
    }),
  switchUser: (payload: { userId?: string; email?: string }) =>
    apiFetch<AuthSessionResponse>('/auth', {
      method: 'POST',
      body: JSON.stringify({ action: 'switch', ...payload }),
    }),
  verifySession: (sessionToken: string) =>
    apiFetch<AuthSessionResponse>('/auth', {
      method: 'POST',
      body: JSON.stringify({ action: 'verify_session', sessionToken }),
    }),
  logout: (sessionToken?: string | null) =>
    apiFetch<{ loggedOut: boolean; revoked: boolean }>('/auth', {
      method: 'POST',
      body: JSON.stringify({ action: 'logout', sessionToken: sessionToken ?? '' }),
    }),
};

export const schoolsApi = {
  list: () => apiFetch<Array<Record<string, unknown>>>('/schools'),
  save: (payload: Record<string, unknown>) =>
    apiFetch<Record<string, unknown>>('/schools', { method: 'POST', body: JSON.stringify(payload) }),
};

export const coursesApi = {
  list: (params?: { edition?: string; code?: string }) => {
    const qs = new URLSearchParams();
    if (params?.edition) qs.set('edition', params.edition);
    if (params?.code) qs.set('code', params.code);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiFetch<Array<Record<string, unknown>>>(`/courses${suffix}`);
  },
  save: (payload: Record<string, unknown>) =>
    apiFetch<Record<string, unknown>>('/courses', { method: 'POST', body: JSON.stringify(payload) }),
  remove: (edition: string, code: string) =>
    apiFetch<Record<string, unknown>>(
      `/courses?edition=${encodeURIComponent(edition)}&code=${encodeURIComponent(code)}`,
      { method: 'DELETE' },
    ),
};

export const obeApi = {
  list: () => apiFetch<Record<string, unknown>>('/obe'),
  save: (payload: Record<string, unknown>) =>
    apiFetch<Record<string, unknown>>('/obe', { method: 'POST', body: JSON.stringify(payload) }),
};

export const versionsApi = {
  list: () => apiFetch<Record<string, unknown>>('/versions'),
  save: (payload: Record<string, unknown>) =>
    apiFetch<Record<string, unknown>>('/versions', { method: 'POST', body: JSON.stringify(payload) }),
};

export const benchmarksApi = {
  list: () => apiFetch<Record<string, unknown>>('/benchmarks'),
  save: (payload: Record<string, unknown>) =>
    apiFetch<Record<string, unknown>>('/benchmarks', { method: 'POST', body: JSON.stringify(payload) }),
};

export const pillarsApi = {
  list: () => apiFetch<Record<string, unknown>>('/pillars'),
  save: (payload: Record<string, unknown>) =>
    apiFetch<Record<string, unknown>>('/pillars', { method: 'POST', body: JSON.stringify(payload) }),
};

export const facultyApi = {
  list: () => apiFetch<Array<Record<string, unknown>>>('/faculty'),
  save: (payload: Record<string, unknown>) =>
    apiFetch<Record<string, unknown>>('/faculty', { method: 'POST', body: JSON.stringify(payload) }),
};

export const registrarApi = {
  list: () => apiFetch<Record<string, unknown>>('/registrar'),
  save: (payload: Record<string, unknown>) =>
    apiFetch<Record<string, unknown>>('/registrar', { method: 'POST', body: JSON.stringify(payload) }),
  pdfStatus: () => apiFetch<Record<string, unknown>>('/registrar-pdf?status=1'),
  pdfSheet: (sheet: number | string) =>
    apiFetch<Record<string, unknown>>(`/registrar-pdf?sheet=${encodeURIComponent(String(sheet))}`),
};

export const auditApi = {
  list: () => apiFetch<Array<Record<string, unknown>>>('/audit'),
  append: (payload: Record<string, unknown>) =>
    apiFetch<Record<string, unknown>>('/audit', { method: 'POST', body: JSON.stringify(payload) }),
  verify: (hash: string) =>
    apiFetch<Record<string, unknown>>('/audit', {
      method: 'POST',
      body: JSON.stringify({ action: 'verify', hash }),
    }),
};

export const subsystemsApi = {
  list: () => apiFetch<{ subsystems: Array<Record<string, unknown>> }>('/subsystems'),
  save: (payload: Record<string, unknown>) =>
    apiFetch<Record<string, unknown>>('/subsystems', { method: 'POST', body: JSON.stringify(payload) }),
};

export const kvApi = {
  get: (key: string) => apiFetch<unknown>(`/kv?key=${encodeURIComponent(key)}`),
  set: (key: string, value: unknown) =>
    apiFetch<Record<string, unknown>>(`/kv?key=${encodeURIComponent(key)}`, {
      method: 'PUT',
      body: JSON.stringify({ key, value }),
    }),
  remove: (key: string) =>
    apiFetch<Record<string, unknown>>(`/kv?key=${encodeURIComponent(key)}`, {
      method: 'DELETE',
    }),
};
