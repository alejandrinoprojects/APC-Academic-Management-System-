import type { ApiResponse } from '@/types/db';

export const API_V1_BASE = '/ams_api/v1';

let _sessionToken: string | null = null;

export function setApiSessionToken(token: string | null) {
  _sessionToken = token;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiFetch<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const url = endpoint.startsWith('/') ? `${API_V1_BASE}${endpoint}` : `${API_V1_BASE}/${endpoint}`;
  const headers = new Headers(options.headers);
  headers.set('X-APC-Subsystem', 'CMS');
  if (_sessionToken && !headers.has('X-APC-Session-Token')) {
    headers.set('X-APC-Session-Token', _sessionToken);
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    cache: 'no-store',
    ...options,
    headers,
  });

  const text = await response.text();
  let parsed: ApiResponse<T> | null = null;
  try {
    parsed = text ? (JSON.parse(text) as ApiResponse<T>) : null;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    throw new ApiError(
      parsed?.error || parsed?.message || `API ${response.status}: ${response.statusText}`,
      response.status,
    );
  }

  if (!parsed || parsed.ok === false) {
    throw new ApiError(parsed?.error || parsed?.message || 'API returned error', response.status);
  }

  return (parsed.data ?? (parsed as unknown as T)) as T;
}
