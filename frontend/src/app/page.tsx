"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { apiClient } from "@/lib/api-client";

export default function HomePage() {
  const router = useRouter();

  useEffect(() => {
    apiClient
      .get("/api/auth/me")
      .then(() => router.replace("/dashboard"))
      .catch(() => router.replace("/login"));
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-white">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#00A651] border-t-transparent" />
    </div>
  );
}
