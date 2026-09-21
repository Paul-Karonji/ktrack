/**
 * VoteWatch API Client
 * Manages JWT authentication, persistent storage, error handling, and typed HTTP requests.
 */

export interface ApiErrorResponse {
  message: string | string[];
  error?: string;
  statusCode?: number;
  errors?: Record<string, any>;
}

export class ApiClientError extends Error {
  public status: number;
  public data?: ApiErrorResponse | unknown;

  constructor(status: number, message: string, data?: ApiErrorResponse | unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.data = data;
  }
}

const TOKEN_STORAGE_KEY = 'votewatch_jwt_token';

class ApiClient {
  private baseUrl: string;

  constructor() {
    this.baseUrl = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');
  }

  /**
   * Retrieves the stored JWT token from localStorage (safe for SSR).
   */
  public getToken(): string | null {
    if (typeof window === 'undefined') {
      return null;
    }
    try {
      return localStorage.getItem(TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  }

  /**
   * Updates or removes the stored JWT token.
   */
  public setToken(token: string | null): void {
    if (typeof window === 'undefined') {
      return;
    }
    try {
      if (token) {
        localStorage.setItem(TOKEN_STORAGE_KEY, token);
      } else {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
      }
    } catch {
      // Storage unavailable
    }
  }

  /**
   * Normalizes the endpoint path to ensure it maps correctly to the backend /api routes.
   */
  private buildUrl(endpoint: string): string {
    if (endpoint.startsWith('http://') || endpoint.startsWith('https://')) {
      return endpoint;
    }

    const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    // NestJS routes are mapped at /api/* and root
    if (cleanEndpoint.startsWith('/api')) {
      return `${this.baseUrl}${cleanEndpoint}`;
    }
    return `${this.baseUrl}/api${cleanEndpoint}`;
  }

  /**
   * Core request dispatcher with automatic auth header injection and typed response.
   */
  public async request<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const url = this.buildUrl(endpoint);
    const headers = new Headers(options.headers || {});

    // Attach JWT Bearer token if present
    const token = this.getToken();
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    // Default to JSON content type unless body is FormData or already set
    if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const response = await fetch(url, {
      ...options,
      headers,
    });

    if (!response.ok) {
      let errorBody: any = null;
      try {
        errorBody = await response.json();
      } catch {
        try {
          errorBody = await response.text();
        } catch {
          errorBody = null;
        }
      }

      const errorMessage =
        (typeof errorBody === 'object' && errorBody?.message)
          ? Array.isArray(errorBody.message)
            ? errorBody.message.join(', ')
            : errorBody.message
          : `HTTP ${response.status}: ${response.statusText}`;

      throw new ApiClientError(response.status, errorMessage, errorBody);
    }

    // Return empty object or null if 204 No Content
    if (response.status === 204) {
      return {} as T;
    }

    const contentType = response.headers.get('content-type');
    if (contentType && contentType.includes('application/json')) {
      return (await response.json()) as T;
    }

    return (await response.text()) as unknown as T;
  }

  public get<T = any>(endpoint: string, options?: RequestInit): Promise<T> {
    return this.request<T>(endpoint, { ...options, method: 'GET' });
  }

  public post<T = any>(endpoint: string, data?: unknown, options?: RequestInit): Promise<T> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'POST',
      body: data instanceof FormData ? data : JSON.stringify(data),
    });
  }

  public put<T = any>(endpoint: string, data?: unknown, options?: RequestInit): Promise<T> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'PUT',
      body: data instanceof FormData ? data : JSON.stringify(data),
    });
  }

  public patch<T = any>(endpoint: string, data?: unknown, options?: RequestInit): Promise<T> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'PATCH',
      body: data instanceof FormData ? data : JSON.stringify(data),
    });
  }

  public delete<T = any>(endpoint: string, options?: RequestInit): Promise<T> {
    return this.request<T>(endpoint, { ...options, method: 'DELETE' });
  }
}

export const apiClient = new ApiClient();
