"use client";

import React from "react";
import Link from "next/link";
import { Clock, Star } from "lucide-react";
import { formatSchedulePill } from "@/lib/date-formatters";
import { OutboundMessageItem } from "@/types/api";
import { Badge } from "../ui/Badge";

interface MessageRowProps {
  message: OutboundMessageItem;
  folder: "scheduled" | "sent";
  onToggleStar: (id: string, nextValue: boolean) => void;
}

export function MessageRow({ message, folder, onToggleStar }: MessageRowProps) {
  const recipientDisplay = message.recipientName || message.recipientEmail;

  return (
    <Link
      href={`/messages/${message.id}`}
      className="flex items-center gap-4 px-6 py-3.5 hover:bg-gray-50/80 transition-colors group"
    >
      <div className="w-44 shrink-0 text-sm font-medium text-gray-800 truncate">
        To: {recipientDisplay}
      </div>

      <div className="flex-1 min-w-0 flex items-center gap-3">
        {folder === "scheduled" ? (
          <Badge tone="amber" className="shrink-0">
            <Clock className="h-3 w-3" />
            {formatSchedulePill(message.scheduledFor)}
            {message.rateLimitDeferredCount > 0 && " · Deferred"}
          </Badge>
        ) : message.status === "FAILED" ? (
          <Badge tone="red" className="shrink-0">
            Failed
          </Badge>
        ) : (
          <Badge tone="neutral" className="shrink-0">
            Sent
          </Badge>
        )}

        <p className="text-sm truncate min-w-0">
          <span className="font-semibold text-gray-900">{message.subject}</span>
          {message.textSnippet && (
            <span className="text-gray-400 font-normal">
              {" "}
              - {message.textSnippet}
            </span>
          )}
        </p>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onToggleStar(message.id, !message.isStarred);
        }}
        className="shrink-0 rounded p-1 text-gray-300 hover:text-amber-500 transition-colors"
        aria-label={message.isStarred ? "Unstar email" : "Star email"}
      >
        <Star
          className={`h-4 w-4 ${
            message.isStarred ? "fill-amber-400 text-amber-400" : ""
          }`}
        />
      </button>
    </Link>
  );
}
