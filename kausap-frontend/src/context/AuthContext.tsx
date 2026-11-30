import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, markNewSession } from "../lib/api";
import { queryKeys, usageQueryOptions } from "../lib/queryKeys";
import type { Usage, User } from "../types/api";

interface AuthValue {
  currentUser: User | null;
  usage: Usage | null;
  isStarter: boolean;
  loading: boolean;
  login: (user: User) => void;
  logout: () => void;
  updateUser: (patch: Partial<User>) => void;
  refreshUser: () => Promise<void>;
  /** Marks the plan/usage stale and refetches it (call after anything that spends or changes it). */
  refreshUsage: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const saved = localStorage.getItem("kausap_user");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);

  // A failed fetch is retried by Query and again by the 2-minute refetch interval, so the
  // dashboard cannot stay stuck on "Free" after one network blip.
  const { data: usage = null, isPending: usagePending } = useQuery(usageQueryOptions(!!currentUser));

  const refreshUsage = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.usage }),
    [queryClient],
  );

  const refreshUser = useCallback(async () => {
    try {
      if (!localStorage.getItem("kausap_user")) return;
      const data = await apiFetch<{ user?: User }>("/auth/me");
      if (data?.user) {
        setCurrentUser(data.user);
        localStorage.setItem("kausap_user", JSON.stringify(data.user));
      }
    } catch (err) {
      console.error("Failed to refresh user:", err);
    }
  }, []);

  const updateUser = useCallback((updatedUserData: Partial<User>) => {
    setCurrentUser((prev) => {
      const merged = { ...prev, ...updatedUserData } as User;
      localStorage.setItem("kausap_user", JSON.stringify(merged));
      return merged;
    });
  }, []);

  // The server has already set the HttpOnly session cookie; only the profile is kept here.
  const login = (user: User) => {
    markNewSession();
    localStorage.removeItem("kausap_token"); // legacy
    localStorage.setItem("kausap_user", JSON.stringify(user));
    queryClient.clear(); // never show the previous account's data
    setCurrentUser(user);
  };

  const logout = useCallback(() => {
    localStorage.removeItem("kausap_token");
    localStorage.removeItem("kausap_user");
    localStorage.removeItem("kausap_usage"); // legacy cache from before Query
    apiFetch("/auth/logout", { method: "POST" }).catch(() => {});
    queryClient.clear();
    setCurrentUser(null);
  }, [queryClient]);

  useEffect(() => {
    (async () => {
      if (localStorage.getItem("kausap_user")) await refreshUser();
      setLoading(false);
    })();
  }, [refreshUser]);

  // Any 401 from apiFetch means this session is no longer valid (see lib/api).
  // Force a clean logout; ProtectedRoute sees currentUser become null and redirects to /auth.
  useEffect(() => {
    const handleExpired = () => logout();
    window.addEventListener("kausap_auth_expired", handleExpired);
    return () => window.removeEventListener("kausap_auth_expired", handleExpired);
  }, [logout]);

  // While the plan is still loading, assume Pro so a paying user never sees the locked screens flash.
  const isStarter = usage ? usage.plan === "STARTER" || !usage.isPro : !(loading || (usagePending && !!currentUser));

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        usage,
        isStarter,
        loading,
        login,
        logout,
        updateUser,
        refreshUser,
        refreshUsage,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
