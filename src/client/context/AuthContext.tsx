import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AuthUser, UserRole } from '../../shared/types.ts';
import { apiFetch } from '../lib/api.ts';

export interface BuildingOption {
  id: string;
  code: string;
  name: string;
  zone: string;
  hasVerifiedRamp: boolean;
  liftOperational: boolean;
}

export interface DepartmentOption {
  id: string;
  code: string;
  name: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  guestMode: boolean;
  buildings: BuildingOption[];
  departments: DepartmentOption[];
  setGuestMode: (enabled: boolean) => void;
  setUser: (user: AuthUser | null) => void;
  refreshUser: () => Promise<void>;
  demoLogin: (role: UserRole) => Promise<AuthUser>;
  login: (params: {
    email: string;
    password: string;
    expectedRole?: UserRole;
    rememberMe: boolean;
  }) => Promise<AuthUser>;
  register: (params: {
    fullName: string;
    email: string;
    password: string;
    role: UserRole;
    departmentId?: string | null;
    campusIdNumber?: string;
    phone?: string;
    inviteCode?: string;
    rememberMe: boolean;
  }) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [guestMode, setGuestMode] = useState(false);
  const [buildings, setBuildings] = useState<BuildingOption[]>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/me');
      setUser(res.user);
      setGuestMode(false);
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [meta, me] = await Promise.all([
          apiFetch<{ buildings: BuildingOption[]; departments: DepartmentOption[] }>(
            '/api/meta/bootstrap'
          ).catch(() => ({ buildings: [], departments: [] })),
          apiFetch<{ user: AuthUser }>('/api/auth/me').catch(() => null),
        ]);
        if (!active) return;
        setBuildings(meta.buildings);
        setDepartments(meta.departments);
        setUser(me?.user ?? null);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const demoLogin = useCallback(async (role: UserRole) => {
    const res = await apiFetch<{ user: AuthUser }>('/api/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
    setUser(res.user);
    setGuestMode(false);
    return res.user;
  }, []);

  const login = useCallback(
    async (params: {
      email: string;
      password: string;
      expectedRole?: UserRole;
      rememberMe: boolean;
    }) => {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      setUser(res.user);
      setGuestMode(false);
      return res.user;
    },
    []
  );

  const register = useCallback(
    async (params: {
      fullName: string;
      email: string;
      password: string;
      role: UserRole;
      departmentId?: string | null;
      campusIdNumber?: string;
      phone?: string;
      inviteCode?: string;
      rememberMe: boolean;
    }) => {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      setUser(res.user);
      setGuestMode(false);
      return res.user;
    },
    []
  );

  const logout = useCallback(async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        guestMode,
        buildings,
        departments,
        setGuestMode,
        setUser,
        refreshUser,
        demoLogin,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
