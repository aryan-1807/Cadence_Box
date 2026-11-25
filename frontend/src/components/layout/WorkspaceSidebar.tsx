"use client";

import React from "react";
import Link from "next/link";
import { Clock, Send as SendIcon, Hash } from "lucide-react";
import { MessageCounts, SlackStatus, UserProfile } from "@/types/api";
import { AccountMenu } from "./AccountMenu";

interface WorkspaceSidebarProps {
  user: UserProfile;
  activeFolder: "scheduled" | "sent";
  onSelectFolder: (folder: "scheduled" | "sent") => void;
  counts: MessageCounts;
  slackStatus: SlackStatus;
  onRefreshSlack: () => Promise<void> | void;
  onOpenMailboxes: () => void;
  onLogout: () => Promise<void>;
}

export function WorkspaceSidebar({
  user,
  activeFolder,
  onSelectFolder,
  counts,
  slackStatus,
  onRefreshSlack,
  onOpenMailboxes,
  onLogout,
}: WorkspaceSidebarProps) {
  return (
    <aside className="w-64 shrink-0 border-r border-gray-200 bg-white px-4 py-5 flex flex-col justify-between min-h-screen">
      <div className="space-y-4">
        {/* Brand Wordmark */}
        <div className="px-1 flex items-center justify-between">
          <Link href="/dashboard" className="inline-flex items-center gap-2">
            <span className="text-xl font-black tracking-tighter text-gray-900">
              CBX
            </span>
            <span className="text-xs font-semibold text-[#00A651] bg-[#EBF7F0] px-2 py-0.5 rounded-full">
              CadenceBox
            </span>
          </Link>
        </div>

        {/* User Profile Card + Dropdown */}
        <AccountMenu
          user={user}
          slackStatus={slackStatus}
          onRefreshSlack={onRefreshSlack}
          onOpenMailboxes={onOpenMailboxes}
          onLogout={onLogout}
        />

        {/* Compose CTA matching Figma */}
        <Link
          href="/compose"
          className="block w-full rounded-full border border-[#00A651] bg-white py-2 text-center text-sm font-medium text-[#00A651] hover:bg-[#EBF7F0] transition-colors"
        >
          Compose
        </Link>

        {/* CORE Navigation */}
        <div className="pt-2">
          <p className="px-2.5 pb-2 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
            Core
          </p>
          <nav className="space-y-1">
            <button
              type="button"
              onClick={() => onSelectFolder("scheduled")}
              className={`w-full flex items-center justify-between rounded-lg px-3 py-2 text-sm transition-colors ${
                activeFolder === "scheduled"
                  ? "bg-[#EBF7F0] font-semibold text-gray-900"
                  : "text-gray-600 hover:bg-gray-50"
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <Clock className="h-4 w-4 text-gray-600" />
                Scheduled
              </span>
              <span className="text-xs font-medium text-gray-500">
                {counts.scheduled}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onSelectFolder("sent")}
              className={`w-full flex items-center justify-between rounded-lg px-3 py-2 text-sm transition-colors ${
                activeFolder === "sent"
                  ? "bg-[#EBF7F0] font-semibold text-gray-900"
                  : "text-gray-600 hover:bg-gray-50"
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <SendIcon className="h-4 w-4 text-gray-600" />
                Sent
              </span>
              <span className="text-xs font-medium text-gray-500">
                {counts.sent}
              </span>
            </button>
          </nav>
        </div>
      </div>

      {/* Subtle Slack Indicator Footer */}
      <div className="pt-4 border-t border-gray-100 px-2">
        <div className="flex items-center gap-2 text-xs text-gray-500">
          <Hash
            className={`h-3.5 w-3.5 ${
              slackStatus.connected ? "text-[#00A651]" : "text-gray-400"
            }`}
          />
          <span className="truncate">
            {slackStatus.connected
              ? `Slack: ${slackStatus.workspaceName}`
              : "Slack alerts off (menu)"}
          </span>
        </div>
      </div>
    </aside>
  );
}
