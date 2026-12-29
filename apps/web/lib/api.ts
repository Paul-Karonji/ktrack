export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The request never got an answer, so it is safe to keep it and try again. */
export const isNetworkFailure = (error: unknown) =>
  !(error instanceof ApiError) || error.status >= 500 || error.status === 408 || error.status === 429;

export const SESSION_EXPIRED = 'kt:session-expired';

function csrfToken(): string {
  return document.cookie.match(/(?:^|;\s*)vw_csrf=([^;]+)/)?.[1] ?? '';
}

export async function api<T>(path: string, init: { method?: string; body?: unknown; timeoutMs?: number } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const form = typeof FormData !== 'undefined' && init.body instanceof FormData;
  if (init.body !== undefined && !form) headers['Content-Type'] = 'application/json';
  if (init.method && init.method !== 'GET') headers['X-CSRF-Token'] = csrfToken();

  const response = await fetch(`/api${path}`, {
    method: init.method ?? 'GET',
    headers,
    body: form ? (init.body as FormData) : init.body === undefined ? undefined : JSON.stringify(init.body),
    credentials: 'same-origin',
    signal: AbortSignal.timeout(init.timeoutMs ?? 30_000),
  });
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message = data?.message ?? 'The server could not be reached. Try again';
    if (response.status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event(SESSION_EXPIRED));
    throw new ApiError(response.status, message);
  }
  // A captive portal can answer 200 with a web page: that is not the server.
  if (data === null) throw new ApiError(502, 'The server could not be reached. Try again');
  return data as T;
}

export const errorText = (error: unknown) =>
  error instanceof ApiError ? error.message : 'No connection. Check your network and try again';

/** Only same-site paths may be used as a post-login destination. */
export function safeNext(value: string | null | undefined, fallback: string): string {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return fallback;
  // Backslashes and control characters can be normalised into a host name.
  if ([...value].some((c) => c === '\\' || c < ' ')) return fallback;
  return value;
}
