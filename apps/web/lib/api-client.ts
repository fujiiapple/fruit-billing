export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch('/api' + path, {
    ...options,
    cache: 'no-store',
    credentials: 'same-origin',
    headers: {
      ...(options?.body ? { 'Content-Type': 'application/json' } : {}),
      ...options?.headers,
    },
  });
  const data = await response.json().catch(() => null);
  if (response.status === 401 && path !== '/auth/login' && path !== '/auth/me' && typeof window !== 'undefined') {
    window.dispatchEvent(new Event('fruit-auth-expired'));
  }
  if (!response.ok || data === null) {
    throw new ApiError(response.status, data?.error || 'Could not reach the billing service.');
  }
  return data as T;
}
