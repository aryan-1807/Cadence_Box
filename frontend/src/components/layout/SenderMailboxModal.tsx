"use client";

import React, { useState } from "react";
import { Plus, Trash2, Mail, Server } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { SenderMailbox } from "@/types/api";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { useToast } from "../ui/ToastProvider";

interface SenderMailboxModalProps {
  open: boolean;
  onClose: () => void;
  mailboxes: SenderMailbox[];
  onUpdated: () => Promise<void> | void;
}

export function SenderMailboxModal({
  open,
  onClose,
  mailboxes,
  onUpdated,
}: SenderMailboxModalProps) {
  const { pushToast } = useToast();
  const [displayName, setDisplayName] = useState("");
  const [hourlyLimitOverride, setHourlyLimitOverride] = useState("");
  const [creating, setCreating] = useState(false);

  const handleProvisionEthereal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      pushToast("Enter a sender display name", "error");
      return;
    }

    setCreating(true);
    try {
      await apiClient.post("/api/mailboxes", {
        displayName: displayName.trim(),
        autoProvisionEthereal: true,
        hourlyLimitOverride: hourlyLimitOverride
          ? Number(hourlyLimitOverride)
          : null,
      });
      setDisplayName("");
      setHourlyLimitOverride("");
      pushToast("Ethereal sender mailbox provisioned", "success");
      await onUpdated();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Failed to create mailbox",
        "error"
      );
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiClient.del(`/api/mailboxes/${id}`);
      pushToast("Sender mailbox removed", "info");
      await onUpdated();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Cannot remove mailbox",
        "error"
      );
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Manage Sender Mailboxes (Ethereal SMTP)"
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-5">
        <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
          {mailboxes.map((mb) => (
            <div
              key={mb.id}
              className="flex items-center justify-between rounded-xl border border-gray-200 px-3.5 py-2.5"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Mail className="h-3.5 w-3.5 text-[#00A651]" />
                  <span className="text-sm font-medium text-gray-900 truncate">
                    {mb.displayName}
                  </span>
                  {mb.isDefault && <Badge tone="emerald">Default</Badge>}
                </div>
                <p className="text-xs text-gray-500 truncate mt-0.5">
                  {mb.emailAddress} · {mb.smtpHost}:{mb.smtpPort}
                  {mb.hourlyLimitOverride
                    ? ` · Cap ${mb.hourlyLimitOverride}/hr`
                    : ""}
                </p>
              </div>
              {mailboxes.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleDelete(mb.id)}
                  className="rounded-lg p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600"
                  title="Remove sender"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>

        <form
          onSubmit={handleProvisionEthereal}
          className="rounded-xl border border-dashed border-gray-300 bg-gray-50/70 p-4 space-y-3"
        >
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-gray-600">
            <Server className="h-3.5 w-3.5" />
            Auto-Provision New Ethereal Sender
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              placeholder="Display name (e.g. Sales Team)"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="sm:col-span-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:border-[#00A651] focus:outline-none"
            />
            <input
              type="number"
              min={1}
              placeholder="Hourly cap (opt)"
              value={hourlyLimitOverride}
              onChange={(e) => setHourlyLimitOverride(e.target.value)}
              className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:border-[#00A651] focus:outline-none"
            />
          </div>
          <Button type="submit" isLoading={creating} className="w-full">
            <Plus className="h-4 w-4" />
            Create Ethereal Account
          </Button>
        </form>
      </div>
    </Modal>
  );
}
