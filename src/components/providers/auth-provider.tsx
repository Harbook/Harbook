"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, onUnauthorized } from "@/lib/api-client";
import { useRouter } from "@/i18n/navigation";
import type {
  LoginPayload,
  LoginResult,
  RegisterPayload,
  SessionUser,
  TokenPair,
  TwoFactorChallenge,
} from "@/types/auth.types";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

interface AuthContextValue {
  user: SessionUser | null;
  status: AuthStatus;
  login(input: LoginPayload): Promise<LoginResult>;
  register(input: RegisterPayload): Promise<SessionUser>;
  /** challengeToken is optional: OAuth challenges live in an httpOnly cookie. */
  completeTwoFactor(challengeToken: string | undefined, code: string): Promise<SessionUser>;
  /** Ask the server to email a one-time code for the pending 2FA challenge. */
  requestEmailCode(challengeToken?: string): Promise<{ sent: boolean; maskedEmail: string }>;
  logout(): Promise<void>;
  logoutAll(): Promise<void>;
  refreshUser(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

type LoginApiResponse = { user: SessionUser; tokens: TokenPair } | TwoFactorChallenge;
type RegisterApiResponse = { user: SessionUser; tokens: TokenPair };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const router = useRouter();

  const refreshUser = useCallback(async () => {
    try {
      const data = await api.get<{ user: SessionUser }>("/auth/me");
      setUser(data.user);
      setStatus("authenticated");
    } catch {
      setUser(null);
      setStatus("unauthenticated");
    }
  }, []);

  useEffect(() => {
    void refreshUser();
    const unsubscribe = onUnauthorized(() => {
      setUser(null);
      setStatus("unauthenticated");
    });
    return unsubscribe;
  }, [refreshUser]);

  const login = useCallback(
    async (input: LoginPayload): Promise<LoginResult> => {
      const data = await api.post<LoginApiResponse>("/auth/login", input);
      if ("twoFactorRequired" in data) {
        return { twoFactorRequired: true, challengeToken: data.challengeToken };
      }
      setUser(data.user);
      setStatus("authenticated");
      router.refresh();
      return data.tokens;
    },
    [router],
  );

  const register = useCallback(
    async (input: RegisterPayload): Promise<SessionUser> => {
      const data = await api.post<RegisterApiResponse>("/auth/register", input);
      setUser(data.user);
      setStatus("authenticated");
      router.refresh();
      return data.user;
    },
    [router],
  );

  const completeTwoFactor = useCallback(
    async (challengeToken: string | undefined, code: string): Promise<SessionUser> => {
      const data = await api.post<{ user: SessionUser; tokens: TokenPair }>("/auth/two-factor", {
        ...(challengeToken ? { challengeToken } : {}),
        code,
      });
      setUser(data.user);
      setStatus("authenticated");
      router.refresh();
      return data.user;
    },
    [router],
  );

  const requestEmailCode = useCallback(
    async (challengeToken?: string): Promise<{ sent: boolean; maskedEmail: string }> => {
      const data = await api.post<{ sent: boolean; maskedEmail: string }>("/auth/two-factor", {
        ...(challengeToken ? { challengeToken } : {}),
        sendEmailCode: true,
      });
      return { sent: true, maskedEmail: data.maskedEmail };
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await api.post("/auth/logout", {});
    } catch {
      // clearing client state regardless
    }
    setUser(null);
    setStatus("unauthenticated");
    router.push("/login");
    router.refresh();
  }, [router]);

  const logoutAll = useCallback(async () => {
    await api.post("/auth/logout-all", {});
    setUser(null);
    setStatus("unauthenticated");
    router.push("/login");
    router.refresh();
  }, [router]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      login,
      register,
      completeTwoFactor,
      requestEmailCode,
      logout,
      logoutAll,
      refreshUser,
    }),
    [
      user,
      status,
      login,
      register,
      completeTwoFactor,
      requestEmailCode,
      logout,
      logoutAll,
      refreshUser,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuthContext(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within <AuthProvider>");
  return ctx;
}
