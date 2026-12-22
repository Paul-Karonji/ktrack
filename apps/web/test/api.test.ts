import { describe, expect, it, vi } from 'vitest';
import { ApiError, SESSION_EXPIRED, api, isNetworkFailure, safeNext } from '@/lib/api';

const reply = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response(JSON.stringify(body), { status })));

describe('safeNext', () => {
  it.each(['//evil.example', 'https://evil.example', '/\\evil.example', 'javascript:alert(1)', '/\tx', '', null])(
    'refuses %j',
    (value) => expect(safeNext(value, '/home')).toBe('/home'),
  );
  it('keeps a same-site path', () => expect(safeNext('/submit?station=1', '/home')).toBe('/submit?station=1'));
});

describe('api', () => {
  it('sends the CSRF token on changes only', async () => {
    document.cookie = 'vw_csrf=abc123';
    reply(200, {});
    await api('/x', { method: 'POST', body: {} });
    await api('/x');
    const calls = vi.mocked(fetch).mock.calls;
    expect((calls[0][1]!.headers as Record<string, string>)['X-CSRF-Token']).toBe('abc123');
    expect((calls[1][1]!.headers as Record<string, string>)['X-CSRF-Token']).toBeUndefined();
  });

  it('announces an expired session, but not a failed sign-in', async () => {
    const heard = vi.fn();
    window.addEventListener(SESSION_EXPIRED, heard);
    reply(401, { message: 'no' });
    await expect(api('/auth/login', { method: 'POST' })).rejects.toThrow('no');
    expect(heard).not.toHaveBeenCalled();
    await expect(api('/me/submissions')).rejects.toBeInstanceOf(ApiError);
    expect(heard).toHaveBeenCalledOnce();
    window.removeEventListener(SESSION_EXPIRED, heard);
  });

  it('retries only what may succeed later', () => {
    expect(isNetworkFailure(new TypeError('offline'))).toBe(true);
    expect(isNetworkFailure(new ApiError(503, ''))).toBe(true);
    expect(isNetworkFailure(new ApiError(429, ''))).toBe(true);
    expect(isNetworkFailure(new ApiError(400, ''))).toBe(false);
  });
});
