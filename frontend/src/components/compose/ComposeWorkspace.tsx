"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Clock, Paperclip, Plus } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { ParsedLead, ScheduleBatchResponse, SenderMailbox } from "@/types/api";
import { Button } from "../ui/Button";
import { useToast } from "../ui/ToastProvider";
import { AttachmentStrip } from "./AttachmentStrip";
import { LeadCsvModal } from "./LeadCsvModal";
import { RecipientChipInput } from "./RecipientChipInput";
import { RichTextEditor } from "./RichTextEditor";
import { ScheduleLaterPopover } from "./ScheduleLaterPopover";

interface ComposeWorkspaceProps {
  mailboxes: SenderMailbox[];
  onProvisionMailbox: () => Promise<void>;
}

export function ComposeWorkspace({
  mailboxes,
  onProvisionMailbox,
}: ComposeWorkspaceProps) {
  const router = useRouter();
  const { pushToast } = useToast();
  const attachmentInputRef = useRef<HTMLInputElement>(null);

  const defaultMailboxId =
    mailboxes.find((m) => m.isDefault)?.id || mailboxes[0]?.id || "";

  const [senderMailboxId, setSenderMailboxId] = useState(defaultMailboxId);
  const [recipients, setRecipients] = useState<ParsedLead[]>([]);
  const [subject, setSubject] = useState("");
  const [htmlBody, setHtmlBody] = useState("");
  const [delaySeconds, setDelaySeconds] = useState("2");
  const [hourlyLimit, setHourlyLimit] = useState("200");
  const [scheduledDate, setScheduledDate] = useState<Date | null>(null);
  const [attachments, setAttachments] = useState<File[]>([]);

  const [showSchedulePopover, setShowSchedulePopover] = useState(false);
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const activeSenderId = senderMailboxId || defaultMailboxId;

  const handleImportLeads = (leads: ParsedLead[]) => {
    const existing = new Set(recipients.map((r) => r.email));
    const merged = [...recipients];
    for (const lead of leads) {
      if (!existing.has(lead.email)) {
        existing.add(lead.email);
        merged.push(lead);
      }
    }
    setRecipients(merged);
    pushToast(`Added ${merged.length - recipients.length} new leads`, "success");
  };

  const handleSubmit = async () => {
    if (!activeSenderId) {
      pushToast("Please create or select a sender mailbox", "error");
      return;
    }
    if (recipients.length === 0) {
      pushToast("Add at least one recipient email or upload a CSV list", "error");
      return;
    }
    if (!subject.trim()) {
      pushToast("Subject is required", "error");
      return;
    }
    const stripped = htmlBody.replace(/<[^>]+>/g, "").trim();
    if (!stripped) {
      pushToast("Email body cannot be empty", "error");
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("senderMailboxId", activeSenderId);
      formData.append("recipients", JSON.stringify(recipients));
      formData.append("subject", subject.trim());
      formData.append("htmlBody", htmlBody);
      formData.append("delaySeconds", delaySeconds || "2");
      if (hourlyLimit.trim()) {
        formData.append("hourlyLimit", hourlyLimit.trim());
      }
      if (scheduledDate) {
        formData.append("scheduledStartAt", scheduledDate.toISOString());
      }
      for (const file of attachments) {
        formData.append("attachments", file);
      }

      const result = await apiClient.post<ScheduleBatchResponse>(
        "/api/dispatches",
        formData
      );

      pushToast(
        `Scheduled ${result.totalScheduled} email${
          result.totalScheduled === 1 ? "" : "s"
        }`,
        "success",
        `Rate limit: ${result.effectiveHourlyLimit}/hr · Delay: ${
          result.effectiveDelayMs / 1000
        }s`
      );
      router.push("/dashboard?folder=scheduled");
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Failed to schedule emails",
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white">
      <div className="mx-auto max-w-5xl px-6 py-6">
        {/* Top Compose Bar */}
        <header className="flex items-center justify-between pb-5 border-b border-gray-100">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-3 text-lg font-semibold text-gray-900 hover:text-gray-700"
          >
            <ArrowLeft className="h-5 w-5" />
            Compose New Email
          </Link>

          <div className="relative flex items-center gap-3">
            <button
              type="button"
              onClick={() => attachmentInputRef.current?.click()}
              className="relative rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-800"
              title="Attach files"
            >
              <Paperclip className="h-4 w-4" />
              {attachments.length > 0 && (
                <span className="absolute -bottom-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#00A651] px-1 text-[10px] font-bold text-white">
                  {attachments.length}
                </span>
              )}
            </button>
            <input
              ref={attachmentInputRef}
              type="file"
              multiple
              onChange={(e) => {
                const picked = Array.from(e.target.files || []);
                if (picked.length > 0) {
                  setAttachments((prev) => {
                    const combined = [...prev, ...picked];
                    if (combined.length > 5) {
                      pushToast("Maximum 5 attachments allowed per dispatch", "info");
                    }
                    return combined.slice(0, 5);
                  });
                }
                e.target.value = "";
              }}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => setShowSchedulePopover((v) => !v)}
              className={`rounded-lg p-2 transition-colors ${
                scheduledDate
                  ? "bg-[#EBF7F0] text-[#00A651]"
                  : "text-gray-500 hover:bg-gray-100 hover:text-gray-800"
              }`}
              title="Schedule send time"
            >
              <Clock className="h-4 w-4" />
            </button>

            <Button
              variant="outlineEmerald"
              isLoading={submitting}
              onClick={() => void handleSubmit()}
              className="rounded-full px-5"
            >
              {scheduledDate ? "Send Later" : "Send"}
            </Button>

            <ScheduleLaterPopover
              open={showSchedulePopover}
              initialDate={scheduledDate}
              onCancel={() => setShowSchedulePopover(false)}
              onDone={(date) => {
                setScheduledDate(date);
                setShowSchedulePopover(false);
              }}
            />
          </div>
        </header>

        {/* Compose Form */}
        <div className="mt-4 space-y-1">
          {/* From */}
          <div className="flex items-center gap-3 border-b border-gray-100 py-2.5">
            <span className="w-16 shrink-0 text-sm text-gray-500">From</span>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={activeSenderId}
                onChange={(e) => setSenderMailboxId(e.target.value)}
                className="rounded-lg bg-[#F4F5F7] px-3 py-1.5 text-sm font-medium text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#00A651]/30"
              >
                {mailboxes.map((mb) => (
                  <option key={mb.id} value={mb.id}>
                    {mb.emailAddress} ({mb.displayName})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void onProvisionMailbox()}
                className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50"
              >
                <Plus className="h-3.5 w-3.5" />
                New Ethereal Sender
              </button>
            </div>
          </div>

          {/* To */}
          <RecipientChipInput
            recipients={recipients}
            onChange={setRecipients}
            onOpenCsvModal={() => setShowCsvModal(true)}
          />

          {/* Subject */}
          <div className="flex items-center gap-3 border-b border-gray-100 py-2.5">
            <span className="w-16 shrink-0 text-sm text-gray-500">Subject</span>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject"
              className="flex-1 bg-transparent py-1 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none"
            />
          </div>

          {/* Delay & Hourly Limit */}
          <div className="flex flex-wrap items-center gap-6 py-3">
            <label className="inline-flex items-center gap-2.5 text-xs font-medium text-gray-700">
              Delay between 2 emails
              <input
                type="number"
                min={0}
                max={3600}
                value={delaySeconds}
                onChange={(e) => setDelaySeconds(e.target.value)}
                placeholder="00"
                className="w-14 rounded-lg border border-gray-200 px-2.5 py-1 text-center text-xs text-gray-800 focus:border-[#00A651] focus:outline-none"
              />
              <span className="text-gray-400">sec</span>
            </label>

            <label className="inline-flex items-center gap-2.5 text-xs font-medium text-gray-700">
              Hourly Limit
              <input
                type="number"
                min={1}
                max={10000}
                value={hourlyLimit}
                onChange={(e) => setHourlyLimit(e.target.value)}
                placeholder="00"
                className="w-16 rounded-lg border border-gray-200 px-2.5 py-1 text-center text-xs text-gray-800 focus:border-[#00A651] focus:outline-none"
              />
            </label>

            {scheduledDate && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF4E5] px-3 py-1 text-xs font-medium text-[#D97706]">
                <Clock className="h-3.5 w-3.5" />
                Starts {scheduledDate.toLocaleString()}
              </span>
            )}
          </div>

          {/* Rich Text Body */}
          <div className="pt-1">
            <RichTextEditor value={htmlBody} onChange={setHtmlBody} />
          </div>

          {/* Attachments */}
          <AttachmentStrip
            files={attachments}
            onRemove={(idx) =>
              setAttachments((prev) => prev.filter((_, i) => i !== idx))
            }
          />
        </div>
      </div>

      <LeadCsvModal
        open={showCsvModal}
        onClose={() => setShowCsvModal(false)}
        onImportLeads={handleImportLeads}
      />
    </div>
  );
}
