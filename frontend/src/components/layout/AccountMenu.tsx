"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  LogOut,
  Activity,
  Hash,
  Send,
  Unplug,
  Users,
} from "lucide-react";
import { API_BASE_URL, apiClient } from "@/lib/api-client";
import { SlackStatus, UserProfile } from "@/types/api";
import { useToast } from "../ui/ToastProvider";
import { UserAvatar } from "../ui/UserAvatar";

interface AccountMenuProps {
  user: UserProfile;
  slackStatus: SlackStatus;
  onRefreshSlack: () => Promise<void> | void;
  onOpenMailboxes: () => void;
  onLogout: () => Promise<void>;
}

export function AccountMenu({
  user,
  slackStatus,
  onRefreshSlack,
  onOpenMailboxes,
  onLogout,
}: AccountMenuProps) {
  const { pushToast } = useToast();
  const [open, setOpen] = useState(false);
  const [busySlack, setBusySlack] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const handleConnectSlack = async () => {
    setBusySlack(true);
    try {
      const { url } = await apiClient.get<{ url: string }>("/api/slack/connect");
      window.location.href = url;
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Failed to start Slack OAuth",
        "error"
      );
      setBusySlack(false);
    }
  };

  const handleDisconnectSlack = async () => {
    setBusySlack(true);
    try {
      await apiClient.del("/api/slack/disconnect");
      await onRefreshSlack();
      pushToast("Slack notifications disconnected", "info");
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Failed to disconnect Slack",
        "error"
      );
    } finally {
      setBusySlack(false);
    }
  };

  const handleTestSlack = async () => {
    setBusySlack(true);
    try {
      const res = await apiClient.post<{ delivered: boolean }>("/api/slack/test");
      pushToast(
        res.delivered
          ? "Test alert sent to Slack channel"
          : "Slack returned no delivery confirmation",
        res.delivered ? "success" : "error"
      );
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Failed to send test alert",
        "error"
      );
    } finally {
      setBusySlack(false);
    }
  };

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-2.5 rounded-xl bg-[#F7F8FA] hover:bg-gray-100 px-3 py-2 text-left transition-colors"
      >
        <UserAvatar name={user.name} avatarUrl={user.avatarUrl} sizeClass="h-8 w-8" />
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-gray-900 truncate">{user.name}</p>
          <p className="text-[11px] text-gray-500 truncate">{user.email}</p>
        </div>
        <ChevronDown className="h-4 w-4 text-gray-400 shrink-0" />
      </button>

      {open && (
        <div className="absolute left-0 right-0 mt-2 z-40 rounded-xl border border-gray-200 bg-white p-2 shadow-lg space-y-1">
          <div className="px-2.5 py-1.5 border-b border-gray-100">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
              Slack Alerts
            </p>
            {slackStatus.connected ? (
              <div className="mt-1 space-y-1.5">
                <p className="text-xs font-medium text-[#00A651] flex items-center gap-1">
                  <Hash className="h-3.5 w-3.5" />
                  {slackStatus.workspaceName}
                  {slackStatus.channelName ? ` (${slackStatus.channelName})` : ""}
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busySlack}
                    onClick={handleTestSlack}
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-gray-200 px-2 py-1 text-[11px] font-medium text-gray-700 hover:bg-gray-50"
                  >
                    <Send className="h-3 w-3" />
                    Test
                  </button>
                  <button
                    type="button"
                    disabled={busySlack}
                    onClick={handleDisconnectSlack}
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-red-200 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50"
                  >
                    <Unplug className="h-3 w-3" />
                    Disconnect
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={busySlack}
                onClick={handleConnectSlack}
                className="mt-1.5 w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#4A154B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#3b103c]"
              >
                <Hash className="h-3.5 w-3.5" />
                Connect Slack
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenMailboxes();
            }}
            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-gray-700 hover:bg-gray-100"
          >
            <Users className="h-3.5 w-3.5 text-gray-500" />
            Sender Mailboxes
          </button>

          <a
            href={`${API_BASE_URL}/ops/queues`}
            target="_blank"
            rel="noreferrer"
            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-gray-700 hover:bg-gray-100"
          >
            <Activity className="h-3.5 w-3.5 text-gray-500" />
            BullMQ Queue Monitor
          </a>

          <button
            type="button"
            onClick={() => void onLogout()}
            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>
        </div>
      )}
    </div>
  );
}
