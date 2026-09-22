'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Shield, Lock, User, AlertCircle, Loader2, ArrowRight, ShieldAlert } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { apiClient } from '@/lib/api-client';

interface ObserverLoginResponse {
  observerId: string;
  token: string;
  username: string;
  role: string;
}

interface AdminLoginResponse {
  adminId: string;
  token: string;
  username: string;
  role: string;
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login, isAuthenticated, role } = useAuth();

  const roleParam = searchParams.get('role');
  const [loginRole, setLoginRole] = useState<'OBSERVER' | 'ADMIN'>(
    roleParam === 'admin' ? 'ADMIN' : 'OBSERVER'
  );

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const redirectUrl =
    searchParams.get('redirect') ||
    (loginRole === 'ADMIN' ? '/admin/dashboard' : '/stations');

  // Redirect if already logged in
  useEffect(() => {
    if (isAuthenticated) {
      if (role === 'ADMIN') {
        router.push(searchParams.get('redirect') || '/admin/dashboard');
      } else if (role === 'OBSERVER') {
        router.push(searchParams.get('redirect') || '/stations');
      }
    }
  }, [isAuthenticated, role, router, searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanUsername = username.trim();
    if (cleanUsername.length < 1) {
      setErrorMessage('Username is required.');
      return;
    }
    if (password.length < 1) {
      setErrorMessage('Password is required.');
      return;
    }

    setIsLoading(true);

    try {
      if (loginRole === 'ADMIN') {
        const response = await apiClient.post<AdminLoginResponse>('/api/admin/login', {
          username: cleanUsername,
          password,
        });

        login(response.token, {
          id: response.adminId,
          username: response.username,
          role: response.role,
        });

        router.push(searchParams.get('redirect') || '/admin/dashboard');
      } else {
        const response = await apiClient.post<ObserverLoginResponse>(
          '/api/observers/login',
          {
            username: cleanUsername,
            password,
          }
        );

        login(response.token, {
          id: response.observerId,
          username: response.username,
          role: response.role,
        });

        router.push(searchParams.get('redirect') || '/stations');
      }
    } catch (err: any) {
      setErrorMessage(
        err?.message || 'Authentication failed. Please check credentials and try again.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-140px)] flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 bg-white">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex justify-center">
          <div
            className={`p-2.5 rounded-lg border ${
              loginRole === 'ADMIN'
                ? 'bg-slate-900 text-white border-slate-700'
                : 'bg-blue-50 text-blue-600 border-blue-200'
            }`}
          >
            {loginRole === 'ADMIN' ? (
              <ShieldAlert className="w-8 h-8" />
            ) : (
              <Shield className="w-8 h-8" />
            )}
          </div>
        </div>
        <h1 className="mt-4 text-center text-2xl font-bold tracking-tight text-slate-900">
          {loginRole === 'ADMIN' ? 'Administrator Console Access' : 'Observer Access Portal'}
        </h1>
        <p className="mt-1.5 text-center text-xs text-slate-500">
          {loginRole === 'ADMIN'
            ? 'Sign in with administrative privileges to manage conflicts and audit tallies.'
            : 'Sign in with your pseudonymous credentials to report polling station data.'}
        </p>

        {/* Role Toggle Tabs */}
        <div className="mt-4 flex rounded-lg p-1 bg-slate-100 border border-slate-200">
          <button
            type="button"
            onClick={() => {
              setLoginRole('OBSERVER');
              setErrorMessage(null);
            }}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-all ${
              loginRole === 'OBSERVER'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Observer Portal
          </button>
          <button
            type="button"
            onClick={() => {
              setLoginRole('ADMIN');
              setErrorMessage(null);
            }}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-all ${
              loginRole === 'ADMIN'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Administrator Console
          </button>
        </div>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-6 sm:px-8 border border-slate-200 rounded-xl shadow-xs space-y-6">
          {errorMessage && (
            <div className="flex items-start gap-2.5 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <div className="flex-1 font-medium">{errorMessage}</div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="username"
                className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5"
              >
                {loginRole === 'ADMIN' ? 'Admin Username' : 'Observer Username / Codename'}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <User className="w-4 h-4" />
                </div>
                <input
                  id="username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={loginRole === 'ADMIN' ? 'admin' : 'obs-nairobi-042'}
                  className="block w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent placeholder:text-slate-400 text-slate-900"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="block w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent placeholder:text-slate-400 text-slate-900"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className={`w-full flex items-center justify-center gap-2 py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white rounded-md transition-colors disabled:opacity-60 ${
                loginRole === 'ADMIN'
                  ? 'bg-slate-900 hover:bg-slate-800 active:bg-slate-950'
                  : 'bg-blue-600 hover:bg-blue-700 active:bg-blue-800'
              }`}
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Authenticating...</span>
                </>
              ) : (
                <>
                  <span>
                    {loginRole === 'ADMIN' ? 'Sign In as Administrator' : 'Sign In as Observer'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Architecture Disclaimer */}
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-[11px] text-slate-600 leading-relaxed">
            <span className="font-semibold text-slate-800 block mb-0.5">
              Cryptographic Access Control
            </span>
            {loginRole === 'ADMIN'
              ? 'Administrator sessions are signed with strict JWT roles and all actions write immutable SHA-256 audit log records.'
              : 'Observer accounts are pseudonymous. No personal identifiers or phone numbers are required or stored. Your identity is cryptographically hashed with SHA-256 for audit verifiability.'}
          </div>

          {/* Links */}
          {loginRole === 'OBSERVER' && (
            <div className="pt-4 border-t border-slate-200 text-center text-xs text-slate-600">
              Need an observer codename?{' '}
              <Link
                href="/signup"
                className="font-semibold text-blue-600 hover:text-blue-800 underline transition-colors"
              >
                Register Anonymous Observer
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[calc(100vh-140px)] flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
