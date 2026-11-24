import type { MePayload, SessionPayload, SetupStatus, UserDto } from '@shared/dto/auth';
import { type ReactNode, createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  api,
  resetCsrfToken,
  setSuppressAuthRedirect,
  withSuppressedAuthRedirect,
} from '../services/api';

interface AuthContextType {
  user: UserDto | null;
  loading: boolean;
  needsSetup: boolean;
  login: (email: string, password: string, rememberMe?: boolean) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  checkSetup: () => Promise<void>;
  setup: (email: string, password: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [setupComplete, setSetupComplete] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);

  const fetchUser = async () => {
    try {
      const response = await api.get<MePayload>('/auth/me');
      if (response.success) {
        setUser(response.data.user ?? response.data);
      } else {
        setUser(null);
        resetCsrfToken();
      }
    } catch {
      // 401：会话已失效，之前下发的 CSRF token 也随之作废
      setUser(null);
      resetCsrfToken();
    } finally {
      setLoading(false);
      setSuppressAuthRedirect(false);
    }
  };

  const checkSetup = useCallback(async () => {
    setSuppressAuthRedirect(true);
    try {
      const statusResponse = await api.get<SetupStatus>('/auth/setup-status');
      if (statusResponse.data?.needsSetup) {
        setNeedsSetup(true);
        setLoading(false);
        setSuppressAuthRedirect(false);
        return;
      }
      setSetupComplete(true);
    } catch {
      // If check fails, assume setup is needed (fresh DB without admin)
      // This prevents redirecting to /login when the DB query fails
      setNeedsSetup(true);
      setLoading(false);
      setSuppressAuthRedirect(false);
    }
  }, []);

  const login = async (email: string, password: string, rememberMe = false) => {
    await withSuppressedAuthRedirect(async () => {
      const response = await api.post<SessionPayload>('/auth/login', {
        email,
        password,
        rememberMe,
      });
      if (response.success) {
        setUser(response.data.user);
      } else {
        throw new Error(response.error?.message || 'Login failed');
      }
    });
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setUser(null);
    }
  };

  const logoutAll = async () => {
    try {
      await api.post('/auth/logout-all');
    } finally {
      setUser(null);
    }
  };

  const changePassword = async (currentPassword: string, newPassword: string) => {
    await withSuppressedAuthRedirect(async () => {
      const response = await api.post<void>('/auth/change-password', {
        currentPassword,
        newPassword,
      });
      if (!response.success) {
        throw new Error(response.error?.message || 'Failed to change password');
      }
    });
  };

  const setup = async (email: string, password: string) => {
    const response = await api.post<SessionPayload>('/auth/setup', {
      email,
      password,
      confirmPassword: password,
    });
    if (response.success) {
      setUser(response.data.user);
      setNeedsSetup(false);
      setSetupComplete(true);
      setSuppressAuthRedirect(false);
    } else {
      throw new Error(response.error?.message || 'Setup failed');
    }
  };

  useEffect(() => {
    checkSetup();
  }, [checkSetup]);

  useEffect(() => {
    if (setupComplete && !user) {
      fetchUser();
    }
  }, [setupComplete, user]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        needsSetup,
        login,
        logout,
        logoutAll,
        changePassword,
        checkSetup,
        setup,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
