"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { apiClient } from "@/lib/api-client";
import { useAuthSession } from "@/hooks/useAuthSession";
import {
  MessageCounts,
  MessageListResponse,
  OutboundMessageItem,
  SenderMailbox,
  SlackStatus,
} from "@/types/api";
import { WorkspaceSidebar } from "@/components/layout/WorkspaceSidebar";
import { SenderMailboxModal } from "@/components/layout/SenderMailboxModal";
import { MessageSearchBar } from "@/components/dashboard/MessageSearchBar";
import { MessageList } from "@/components/dashboard/MessageList";
import { useToast } from "@/components/ui/ToastProvider";

function DashboardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { pushToast } = useToast();
  const { user, loading: authLoading, logout } = useAuthSession({
    redirectToLogin: true,
  });

  const initialFolder =
    searchParams.get("folder") === "sent" ? "sent" : "scheduled";

  const [folder, setFolder] = useState<"scheduled" | "sent">(initialFolder);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [starredOnly, setStarredOnly] = useState(false);
  const [selectedMailboxId, setSelectedMailboxId] = useState("");

  const [messages, setMessages] = useState<OutboundMessageItem[]>([]);
  const [counts, setCounts] = useState<MessageCounts>({ scheduled: 0, sent: 0 });
  const [mailboxes, setMailboxes] = useState<SenderMailbox[]>([]);
  const [slackStatus, setSlackStatus] = useState<SlackStatus>({
    connected: false,
    workspaceName: null,
    channelName: null,
    connectedAt: null,
  });
  const [searchEngine, setSearchEngine] = useState<"elasticsearch" | "postgres">();
  const [listLoading, setListLoading] = useState(true);
  const [mailboxModalOpen, setMailboxModalOpen] = useState(false);

  // Handle Slack OAuth callback query notices
  useEffect(() => {
    const slackFlag = searchParams.get("slack");
    const slackError = searchParams.get("slack_error");
    if (slackFlag === "connected") {
      pushToast("Slack workspace connected for rate-limit alerts", "success");
      router.replace("/dashboard");
    } else if (slackError) {
      pushToast(slackError, "error");
      router.replace("/dashboard");
    }
  }, [searchParams, pushToast, router]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchQuery), 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadMetadata = useCallback(async () => {
    if (!user) return;
    try {
      const [countsRes, mailboxRes, slackRes] = await Promise.all([
        apiClient.get<MessageCounts>("/api/messages/counts"),
        apiClient.get<{ mailboxes: SenderMailbox[] }>("/api/mailboxes"),
        apiClient.get<SlackStatus>("/api/slack/status"),
      ]);
      setCounts(countsRes);
      setMailboxes(mailboxRes.mailboxes);
      setSlackStatus(slackRes);
    } catch {
      // handled silently on background refresh
    }
  }, [user]);

  const loadMessages = useCallback(async () => {
    if (!user) return;
    setListLoading(true);
    try {
      const params = new URLSearchParams({
        folder,
        limit: "50",
      });
      if (debouncedQuery.trim()) params.set("q", debouncedQuery.trim());
      if (starredOnly) params.set("starred", "true");
      if (selectedMailboxId) params.set("senderMailboxId", selectedMailboxId);

      const res = await apiClient.get<MessageListResponse>(
        `/api/messages?${params.toString()}`
      );
      setMessages(res.items);
      setSearchEngine(res.searchEngine);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Failed to load emails",
        "error"
      );
    } finally {
      setListLoading(false);
    }
  }, [user, folder, debouncedQuery, starredOnly, selectedMailboxId, pushToast]);

  useEffect(() => {
    if (user) {
      void loadMetadata();
    }
  }, [user, loadMetadata]);

  useEffect(() => {
    if (user) {
      void loadMessages();
    }
  }, [user, loadMessages]);

  const handleToggleStar = async (id: string, nextValue: boolean) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, isStarred: nextValue } : m))
    );
    try {
      await apiClient.patch(`/api/messages/${id}/star`, {
        isStarred: nextValue,
      });
    } catch {
      void loadMessages();
    }
  };

  if (authLoading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#00A651] border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-white">
      <WorkspaceSidebar
        user={user}
        activeFolder={folder}
        onSelectFolder={(nextFolder) => setFolder(nextFolder)}
        counts={counts}
        slackStatus={slackStatus}
        onRefreshSlack={loadMetadata}
        onOpenMailboxes={() => setMailboxModalOpen(true)}
        onLogout={logout}
      />

      <main className="flex-1 min-w-0 flex flex-col bg-white">
        {/* Top User Header bar (matches requirement + clean minimal strip) */}
        <div className="flex items-center justify-between px-6 py-2.5 border-b border-gray-100 bg-gray-50/40 text-xs text-gray-500">
          <span className="font-medium text-gray-700 capitalize">
            {folder} Emails
          </span>
          <div className="flex items-center gap-3">
            <span>
              Signed in as <strong className="text-gray-800">{user.name}</strong> ({user.email})
            </span>
            <button
              type="button"
              onClick={() => void logout()}
              className="text-gray-500 hover:text-red-600 font-medium"
            >
              Logout
            </button>
          </div>
        </div>

        <MessageSearchBar
          query={searchQuery}
          onQueryChange={setSearchQuery}
          starredOnly={starredOnly}
          onToggleStarredOnly={() => setStarredOnly((v) => !v)}
          selectedMailboxId={selectedMailboxId}
          onMailboxFilterChange={setSelectedMailboxId}
          mailboxes={mailboxes}
          onRefresh={() => {
            void loadMetadata();
            void loadMessages();
          }}
          isRefreshing={listLoading}
          searchEngine={searchEngine}
        />

        <div className="flex-1 overflow-y-auto">
          <MessageList
            items={messages}
            folder={folder}
            loading={listLoading}
            onToggleStar={handleToggleStar}
            searchQuery={debouncedQuery}
          />
        </div>
      </main>

      <SenderMailboxModal
        open={mailboxModalOpen}
        onClose={() => setMailboxModalOpen(false)}
        mailboxes={mailboxes}
        onUpdated={loadMetadata}
      />
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-white">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#00A651] border-t-transparent" />
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
