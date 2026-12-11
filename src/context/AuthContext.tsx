import React, { createContext, useCallback, useContext, useState } from 'react';
import { InspectedPdf } from '../lib/pdfEngine';
import { UserProfile } from '../types';

export interface LocalPdfSession extends InspectedPdf {
  fileName: string;
}

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  authLoading: boolean;
  localPdf: LocalPdfSession | null;
  setLocalPdf: (pdf: LocalPdfSession | null) => void;
  setAuthSession: (user: UserProfile, token: string) => void;
  updateUser: (user: UserProfile) => void;
  logout: () => void;
  apiFetch: (input: string, init?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [localPdf, setLocalPdf] = useState<LocalPdfSession | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/me', {
      credentials: 'include',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { user?: UserProfile };
        if (!cancelled && data.user) {
          setUser(data.user);
        }
      })
      .catch(() => {
        // ignore network error during session check
      })
      .finally(() => {
        if (!cancelled) setAuthLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const setAuthSession = useCallback((nextUser: UserProfile, nextToken: string) => {
    setUser(nextUser);
    setToken(nextToken);
    setAuthLoading(false);
  }, []);

  const updateUser = useCallback((nextUser: UserProfile) => {
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    setUser(null);
    setToken(null);
    void fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    }).catch(() => {
      // ignore logout request error
    });
  }, []);

  const apiFetch = useCallback(
    async (input: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (!headers.has('X-Requested-With')) {
        headers.set('X-Requested-With', 'XMLHttpRequest');
      }
      if (token && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      return fetch(input, { ...init, headers, credentials: 'include' });
    },
    [token],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        authLoading,
        localPdf,
        setLocalPdf,
        setAuthSession,
        updateUser,
        logout,
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider.');
  }
  return ctx;
}
