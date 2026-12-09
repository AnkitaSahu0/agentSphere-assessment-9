'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch, getStoredSession, saveStoredSession, SessionData } from '@/lib/api';

interface AuthContextValue {
  session: SessionData | null;
  loading: boolean;
  setSession: (s: SessionData | null) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  loading: true,
  setSession: () => {},
  logout: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSessionState] = useState<SessionData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const stored = getStoredSession();
    setSessionState(stored);
    setLoading(false);
  }, []);

  const setSession = (s: SessionData | null) => {
    saveStoredSession(s);
    setSessionState(s);
  };

  const logout = async () => {
    try {
      if (session?.accessToken) {
        await apiFetch('/auth/logout', {
          method: 'POST',
          body: JSON.stringify({ refreshToken: session.refreshToken }),
        });
      }
    } catch {
      // ignore logout network errors
    } finally {
      setSession(null);
    }
  };

  return (
    <AuthContext.Provider value={{ session, loading, setSession, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
