'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ShieldAlert, Lock, User, AlertCircle, Loader2, ArrowRight } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { apiClient } from '@/lib/api-client';

interface AdminGuardProps {
  children: React.ReactNode;
}

export function AdminGuard({ children }: AdminGuardProps) {
  const { user, isAuthenticated, role, isLoading: isAuthLoading, login, logout } = useAuth();
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (isAuthLoading) {
    return (
      <div className="min-h-[calc(100vh-140px)] flex items-center justify-center bg-white">
        <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
      </div>
    );
  }

  // Authorized Admin
  if (isAuthenticated && role === 'ADMIN') {
    return <>{children}</>;
  }

  // Not authorized as Admin
  const handleInlineLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanUsername = username.trim();
    if (!cleanUsername || !password) {
      setErrorMessage('Username and password are required.');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await apiClient.post<{
        adminId: string;
        token: string;
        username: string;
        role: string;
      }>('/api/admin/login', {
        username: cleanUsername,
        password,
      });

      login(response.token, {
        id: response.adminId,
        username: response.username,
        role: response.role,
      });
    } catch (err: any) {
      setErrorMessage(
        err?.message || 'Authentication failed. Please verify administrator credentials.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-140px)] flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 bg-white">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex justify-center">
          <div className="p-3 bg-slate-900 text-white rounded-xl border border-slate-800 shadow-sm">
            <ShieldAlert className="w-8 h-8" />
          </div>
        </div>
        <h1 className="mt-4 text-center text-2xl font-bold tracking-tight text-slate-900">
          Administrator Access Required
        </h1>
        <p className="mt-1.5 text-center text-xs text-slate-500">
          This section of the VoteWatch command center is restricted to authorized election administrators.
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-6 sm:px-8 border border-slate-200 rounded-xl shadow-xs space-y-6">
          {isAuthenticated && role !== 'ADMIN' && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs">
              <span className="font-bold block mb-1">Role Restriction</span>
              Currently logged in as{' '}
              <span className="font-mono font-semibold">{user?.username}</span> with role{' '}
              <span className="font-mono font-semibold">{role}</span>. An administrator account is required.
              <button
                type="button"
                onClick={logout}
                className="mt-2 text-xs font-semibold text-red-600 hover:text-red-800 underline block"
              >
                Sign out current account
              </button>
            </div>
          )}

          {errorMessage && (
            <div className="flex items-start gap-2.5 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <div className="flex-1">{errorMessage}</div>
            </div>
          )}

          <form onSubmit={handleInlineLogin} className="space-y-4">
            <div>
              <label
                htmlFor="admin-guard-user"
                className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5"
              >
                Administrator Username
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <User className="w-4 h-4" />
                </div>
                <input
                  id="admin-guard-user"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin"
                  className="block w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent placeholder:text-slate-400 text-slate-900"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-guard-pass"
                className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  id="admin-guard-pass"
                  type="password"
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
              disabled={isSubmitting}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors disabled:opacity-60 shadow-xs"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifying Credentials...</span>
                </>
              ) : (
                <>
                  <span>Sign In to Console</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="pt-4 border-t border-slate-200 text-center text-xs text-slate-500">
            Or return to{' '}
            <Link href="/" className="text-blue-600 hover:underline font-semibold">
              Public Overview
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
