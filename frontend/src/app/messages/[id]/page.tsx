"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { apiClient } from "@/lib/api-client";
import { useAuthSession } from "@/hooks/useAuthSession";
import { OutboundMessageItem } from "@/types/api";
import { MessageDetailView } from "@/components/detail/MessageDetailView";
import { useToast } from "@/components/ui/ToastProvider";

export default function MessageDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { pushToast } = useToast();
  const { user, loading: authLoading } = useAuthSession({
    redirectToLogin: true,
  });

  const [message, setMessage] = useState<OutboundMessageItem | null>(null);
  const [loading, setLoading] = useState(true);

  const loadMessage = useCallback(async () => {
    if (!params?.id) return;
    setLoading(true);
    try {
      const res = await apiClient.get<{ message: OutboundMessageItem }>(
        `/api/messages/${params.id}`
      );
      setMessage(res.message);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Email not found",
        "error"
      );
      router.replace("/dashboard");
    } finally {
      setLoading(false);
    }
  }, [params?.id, pushToast, router]);

  useEffect(() => {
    if (user) {
      void loadMessage();
    }
  }, [user, loadMessage]);

  const handleToggleStar = async () => {
    if (!message) return;
    const next = !message.isStarred;
    setMessage({ ...message, isStarred: next });
    await apiClient.patch(`/api/messages/${message.id}/star`, {
      isStarred: next,
    });
  };

  const handleArchive = async () => {
    if (!message) return;
    await apiClient.patch(`/api/messages/${message.id}/archive`, {
      isArchived: true,
    });
    pushToast("Email archived", "info");
    router.push("/dashboard");
  };

  const handleDelete = async () => {
    if (!message) return;
    await apiClient.del(`/api/messages/${message.id}`);
    pushToast("Email deleted", "info");
    router.push("/dashboard");
  };

  if (authLoading || loading || !message) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#00A651] border-t-transparent" />
      </div>
    );
  }

  return (
    <MessageDetailView
      message={message}
      user={user}
      onToggleStar={() => void handleToggleStar()}
      onArchive={() => void handleArchive()}
      onDelete={() => void handleDelete()}
    />
  );
}
