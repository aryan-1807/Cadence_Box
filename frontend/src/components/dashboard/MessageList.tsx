"use client";

import React from "react";
import Link from "next/link";
import { Inbox, Plus } from "lucide-react";
import { OutboundMessageItem } from "@/types/api";
import { EmptyState, SkeletonRows } from "../ui/EmptyState";
import { MessageRow } from "./MessageRow";

interface MessageListProps {
  items: OutboundMessageItem[];
  folder: "scheduled" | "sent";
  loading: boolean;
  onToggleStar: (id: string, nextValue: boolean) => void;
  searchQuery: string;
}

export function MessageList({
  items,
  folder,
  loading,
  onToggleStar,
  searchQuery,
}: MessageListProps) {
  if (loading) {
    return <SkeletonRows count={6} />;
  }

  if (items.length === 0) {
    return (
      <EmptyState
        icon={<Inbox className="h-5 w-5" />}
        title={
          searchQuery.trim()
            ? "No matching emails found"
            : folder === "scheduled"
            ? "No scheduled emails yet"
            : "No sent emails yet"
        }
        description={
          searchQuery.trim()
            ? "Try adjusting your search keywords or clearing active filters."
            : folder === "scheduled"
            ? "Compose a campaign or upload a CSV lead list to schedule outbound emails."
            : "Emails appear here automatically as soon as the BullMQ worker delivers them."
        }
        action={
          !searchQuery.trim() && folder === "scheduled" ? (
            <Link
              href="/compose"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#00A651] px-4 py-2 text-sm font-medium text-white hover:bg-[#009247]"
            >
              <Plus className="h-4 w-4" />
              Compose New Email
            </Link>
          ) : undefined
        }
      />
    );
  }

  return (
    <div className="divide-y divide-gray-100 bg-white">
      {items.map((msg) => (
        <MessageRow
          key={msg.id}
          message={msg}
          folder={folder}
          onToggleStar={onToggleStar}
        />
      ))}
    </div>
  );
}
