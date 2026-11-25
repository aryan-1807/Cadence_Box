"use client";

import React from "react";
import Link from "next/link";
import {
  Archive,
  ArrowLeft,
  Clock,
  ExternalLink,
  FileText,
  Star,
  Trash2,
} from "lucide-react";
import { API_BASE_URL } from "@/lib/api-client";
import { formatDetailTimestamp, formatFileSize } from "@/lib/date-formatters";
import { OutboundMessageItem, UserProfile } from "@/types/api";
import { Badge } from "../ui/Badge";
import { UserAvatar } from "../ui/UserAvatar";

interface MessageDetailViewProps {
  message: OutboundMessageItem;
  user: UserProfile | null;
  onToggleStar: () => void;
  onArchive: () => void;
  onDelete: () => void;
}

export function MessageDetailView({
  message,
  user,
  onToggleStar,
  onArchive,
  onDelete,
}: MessageDetailViewProps) {
  const senderInitial =
    message.senderMailbox.displayName.charAt(0).toUpperCase() || "C";
  const attachments = message.batch?.attachments ?? [];

  return (
    <div className="min-h-screen bg-white">
      <div className="mx-auto max-w-5xl px-6 py-6">
        {/* Top Bar matching Figma Screenshot 7 */}
        <header className="flex items-center justify-between border-b border-gray-100 pb-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/dashboard"
              className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-800"
              aria-label="Back to dashboard"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <h1 className="text-lg font-semibold text-gray-900 truncate">
              {message.subject}{" "}
              <span className="text-gray-400 font-normal">
                | {message.trackingCode}
              </span>
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleStar}
              className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-amber-500"
              title="Toggle Star"
            >
              <Star
                className={`h-4 w-4 ${
                  message.isStarred ? "fill-amber-400 text-amber-400" : ""
                }`}
              />
            </button>
            <button
              type="button"
              onClick={onArchive}
              className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
              title="Archive"
            >
              <Archive className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onDelete}
              className="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600"
              title="Delete / Cancel"
            >
              <Trash2 className="h-4 w-4" />
            </button>
            {user && (
              <UserAvatar
                name={user.name}
                avatarUrl={user.avatarUrl}
                sizeClass="h-7 w-7"
                className="ml-2"
              />
            )}
          </div>
        </header>

        {/* Sender Metadata */}
        <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="h-10 w-10 rounded-full bg-[#00A651] text-white font-semibold flex items-center justify-center shrink-0">
              {senderInitial}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-gray-900">
                  {message.senderMailbox.displayName}
                </span>
                <span className="text-xs text-gray-400">
                  &lt;{message.senderMailbox.emailAddress}&gt;
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                to {message.recipientEmail}
              </p>
            </div>
          </div>

          <div className="flex flex-col items-end gap-1.5">
            <span className="text-xs text-gray-400">
              {formatDetailTimestamp(message.sentAt || message.scheduledFor)}
            </span>
            <div className="flex items-center gap-2">
              {message.status === "SCHEDULED" && (
                <Badge tone="amber">
                  <Clock className="h-3 w-3" />
                  Scheduled
                </Badge>
              )}
              {message.status === "SENT" && <Badge tone="emerald">Sent</Badge>}
              {message.status === "FAILED" && <Badge tone="red">Failed</Badge>}
              {message.etherealPreviewUrl && (
                <a
                  href={message.etherealPreviewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-gray-200 px-2.5 py-0.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                >
                  Ethereal Preview
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Error notice if failed */}
        {message.errorMessage && (
          <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            <strong>Delivery Error:</strong> {message.errorMessage}
          </div>
        )}

        {/* Email HTML Body */}
        <div
          className="mt-8 pl-13 prose prose-sm max-w-none text-gray-800 leading-relaxed"
          dangerouslySetInnerHTML={{ __html: message.htmlBody }}
        />

        {/* Attachment Cards matching Figma */}
        {attachments.length > 0 && (
          <div className="mt-8 flex flex-wrap gap-4 border-t border-gray-100 pt-6">
            {attachments.map((att) => {
              const downloadUrl = `${API_BASE_URL}/api/messages/attachments/${att.id}`;
              return (
                <a
                  key={att.id}
                  href={downloadUrl}
                  className="w-48 rounded-xl border border-gray-200 bg-white overflow-hidden hover:border-[#00A651] transition-colors"
                >
                  <div className="h-24 bg-gray-50 flex items-center justify-center text-gray-400">
                    <FileText className="h-8 w-8" />
                  </div>
                  <div className="px-3 py-2 border-t border-gray-100">
                    <p className="text-xs font-medium text-gray-900 truncate">
                      {att.fileName}
                    </p>
                    <p className="text-[11px] text-gray-400 mt-0.5">
                      {formatFileSize(att.byteSize)}
                    </p>
                  </div>
                </a>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
