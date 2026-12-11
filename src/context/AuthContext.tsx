import React, { createContext, useCallback, useContext, useState } from 'react';
import { InspectedPdf } from '../lib/pdfEngine';
import { UserProfile } from '../types';

export interface LocalPdfSession extends InspectedPdf {
  fileName: string;
}

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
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
  const [localPdf, setLocalPdf] = useState<LocalPdfSession | null>(null);

  const setAuthSession = useCallback((nextUser: UserProfile, nextToken: string) => {
    setUser(nextUser);
    setToken(nextToken);
  }, []);

  const updateUser = useCallback((nextUser: UserProfile) => {
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    setUser(null);
    setToken(null);
  }, []);

  const apiFetch = useCallback(
    async (input: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (token && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      return fetch(input, { ...init, headers });
    },
    [token],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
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
