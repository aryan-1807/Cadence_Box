"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiClient } from "@/lib/api-client";
import { UserProfile } from "@/types/api";

export function useAuthSession(options?: { redirectToLogin?: boolean }) {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get<{ user: UserProfile }>("/api/auth/me");
      setUser(res.user);
    } catch {
      setUser(null);
      if (options?.redirectToLogin) {
        router.replace("/login");
      }
    } finally {
      setLoading(false);
    }
  }, [options?.redirectToLogin, router]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const logout = useCallback(async () => {
    await apiClient.post("/api/auth/logout");
    setUser(null);
    router.replace("/login");
  }, [router]);

  return { user, loading, refresh, logout };
}
