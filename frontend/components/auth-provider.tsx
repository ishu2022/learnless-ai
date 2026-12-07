"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  ApiError,
  fetchCurrentUser,
  loginUser,
  logoutUser,
  refreshAccessToken,
  registerUser,
} from "@/lib/api";
import {
  clearStoredRefreshToken,
  getStoredRefreshToken,
  setStoredRefreshToken,
} from "@/lib/token-storage";
import type { AuthResponse, LoginPayload, RegisterPayload, User } from "@/types/auth";

type AuthStatus = "loading" | "authenticated" | "unauthenticated";

interface AuthContextValue {
  user: User | null;
  accessToken: string | null;
  status: AuthStatus;
  login: (payload: LoginPayload) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  updateLocalUser: (next: User) => void;
  // Runs a request with the current access token. If the server answers 401
  // (token expired), it gets a new access token ONCE and retries the request ONCE.
  authedCall: <T>(call: (accessToken: string) => Promise<T>) => Promise<T>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");

  // The ref always holds the newest access token, so a retry never uses a stale one.
  const accessTokenRef = useRef<string | null>(null);
  // While a refresh is running, everyone who needs one waits for this same request.
  const refreshInFlight = useRef<Promise<string> | null>(null);

  const storeAccessToken = useCallback((token: string | null) => {
    accessTokenRef.current = token;
    setAccessToken(token);
  }, []);

  // Forget the session in this browser (does not contact the server).
  const endSession = useCallback(() => {
    clearStoredRefreshToken();
    setUser(null);
    storeAccessToken(null);
    setStatus("unauthenticated");
  }, [storeAccessToken]);

  // On page load: turn a stored refresh token back into a logged-in session.
  useEffect(() => {
    let cancelled = false;

    async function restoreSession() {
      const refreshToken = getStoredRefreshToken();
      if (!refreshToken) {
        setStatus("unauthenticated");
        return;
      }
      try {
        const { access_token } = await refreshAccessToken(refreshToken);
        const currentUser = await fetchCurrentUser(access_token);
        if (cancelled) return;
        setUser(currentUser);
        storeAccessToken(access_token);
        setStatus("authenticated");
      } catch (error) {
        if (cancelled) return;
        // Only a 401 means the token is truly bad. A network error or server
        // problem must not wipe a token that may still be valid.
        if (error instanceof ApiError && error.status === 401) {
          clearStoredRefreshToken();
        }
        setStatus("unauthenticated");
      }
    }

    restoreSession();
    return () => {
      cancelled = true;
    };
  }, [storeAccessToken]);

  // Get a new access token using the stored refresh token.
  // Only a real 401 from the server ends the session; a network or server
  // problem just fails this one request and leaves the user signed in.
  const refreshSession = useCallback((): Promise<string> => {
    if (refreshInFlight.current) return refreshInFlight.current;

    const refreshToken = getStoredRefreshToken();
    if (!refreshToken) {
      endSession();
      return Promise.reject(
        new ApiError(401, "session_expired", "Your session has expired. Please sign in again."),
      );
    }

    const attempt = refreshAccessToken(refreshToken)
      .then(({ access_token }) => {
        storeAccessToken(access_token);
        return access_token;
      })
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 401) endSession();
        throw error;
      })
      .finally(() => {
        refreshInFlight.current = null;
      });

    refreshInFlight.current = attempt;
    return attempt;
  }, [endSession, storeAccessToken]);

  const authedCall = useCallback(
    async <T,>(call: (accessToken: string) => Promise<T>): Promise<T> => {
      const token = accessTokenRef.current;
      if (token === null) {
        throw new ApiError(401, "not_signed_in", "You are not signed in.");
      }
      try {
        return await call(token);
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) throw error;
        // Token probably expired: refresh once, then retry once. No further retries.
        const freshToken = await refreshSession();
        return call(freshToken);
      }
    },
    [refreshSession],
  );

  const startSession = useCallback(
    (data: AuthResponse) => {
      setStoredRefreshToken(data.tokens.refresh_token);
      setUser(data.user);
      storeAccessToken(data.tokens.access_token);
      setStatus("authenticated");
    },
    [storeAccessToken],
  );

  const login = useCallback(
    async (payload: LoginPayload) => {
      startSession(await loginUser(payload));
    },
    [startSession],
  );

  const register = useCallback(
    async (payload: RegisterPayload) => {
      startSession(await registerUser(payload));
    },
    [startSession],
  );

  const logout = useCallback(async () => {
    const refreshToken = getStoredRefreshToken();
    if (refreshToken) {
      try {
        await logoutUser(refreshToken);
      } catch {
        // Even if the server can't be reached, still log out locally.
      }
    }
    endSession();
  }, [endSession]);

  const updateLocalUser = useCallback((next: User) => {
    setUser(next);
  }, []);

  const value = useMemo(
    () => ({ user, accessToken, status, login, register, logout, updateLocalUser, authedCall }),
    [user, accessToken, status, login, register, logout, updateLocalUser, authedCall],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (context === null) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return context;
}