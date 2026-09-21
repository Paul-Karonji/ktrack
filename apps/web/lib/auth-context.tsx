'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiClient } from './api-client';

export interface AuthUser {
  id: string;
  username: string;
  role: 'OBSERVER' | 'ADMIN' | string;
}

interface AuthContextType {
  user: AuthUser | null;
  token: string | null;
  role: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (token: string, user: AuthUser) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const USER_STORAGE_KEY = 'votewatch_auth_user';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Rehydrate auth state on mount
  useEffect(() => {
    try {
      const storedToken = apiClient.getToken();
      const storedUserRaw = localStorage.getItem(USER_STORAGE_KEY);
      if (storedToken && storedUserRaw) {
        const parsedUser = JSON.parse(storedUserRaw) as AuthUser;
        setToken(storedToken);
        setUser(parsedUser);
      }
    } catch {
      // Ignore parse or storage errors
    } finally {
      setIsLoading(false);
    }
  }, []);

  const login = useCallback((newToken: string, newUser: AuthUser) => {
    setToken(newToken);
    setUser(newUser);
    apiClient.setToken(newToken);
    try {
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(newUser));
    } catch {
      // Storage unavailable
    }
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    apiClient.setToken(null);
    try {
      localStorage.removeItem(USER_STORAGE_KEY);
    } catch {
      // Storage unavailable
    }
  }, []);

  const value: AuthContextType = {
    user,
    token,
    role: user?.role || null,
    isAuthenticated: !!token && !!user,
    isLoading,
    login,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
