"use client";

import React, { useCallback, useEffect, useState } from "react";
import { apiClient } from "@/lib/api-client";
import { useAuthSession } from "@/hooks/useAuthSession";
import { SenderMailbox } from "@/types/api";
import { ComposeWorkspace } from "@/components/compose/ComposeWorkspace";
import { useToast } from "@/components/ui/ToastProvider";

export default function ComposePage() {
  const { user, loading: authLoading } = useAuthSession({
    redirectToLogin: true,
  });
  const { pushToast } = useToast();
  const [mailboxes, setMailboxes] = useState<SenderMailbox[]>([]);
  const [loadingMailboxes, setLoadingMailboxes] = useState(true);

  const loadMailboxes = useCallback(async () => {
    setLoadingMailboxes(true);
    try {
      const res = await apiClient.get<{ mailboxes: SenderMailbox[] }>(
        "/api/mailboxes"
      );
      setMailboxes(res.mailboxes);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Failed to load sender mailboxes",
        "error"
      );
    } finally {
      setLoadingMailboxes(false);
    }
  }, [pushToast]);

  useEffect(() => {
    if (user) {
      void loadMailboxes();
    }
  }, [user, loadMailboxes]);

  const handleProvisionMailbox = async () => {
    try {
      await apiClient.post("/api/mailboxes", {
        displayName: `${user?.name || "Sender"} #${mailboxes.length + 1}`,
        autoProvisionEthereal: true,
      });
      pushToast("New Ethereal sender mailbox added", "success");
      await loadMailboxes();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Failed to provision Ethereal account",
        "error"
      );
    }
  };

  if (authLoading || loadingMailboxes || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#00A651] border-t-transparent" />
      </div>
    );
  }

  return (
    <ComposeWorkspace
      mailboxes={mailboxes}
      onProvisionMailbox={handleProvisionMailbox}
    />
  );
}
