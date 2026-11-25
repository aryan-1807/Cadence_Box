"use client";

import React, { useState } from "react";
import { Upload, X } from "lucide-react";
import { isValidEmailAddress } from "@/lib/csv-lead-parser";
import { ParsedLead } from "@/types/api";

interface RecipientChipInputProps {
  recipients: ParsedLead[];
  onChange: (next: ParsedLead[]) => void;
  onOpenCsvModal: () => void;
}

export function RecipientChipInput({
  recipients,
  onChange,
  onOpenCsvModal,
}: RecipientChipInputProps) {
  const [draft, setDraft] = useState("");
  const [expanded, setExpanded] = useState(false);

  const addEmails = (raw: string) => {
    const tokens = raw
      .split(/[\s,;]+/)
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);

    if (tokens.length === 0) return;

    const existing = new Set(recipients.map((r) => r.email));
    const additions: ParsedLead[] = [];

    for (const token of tokens) {
      if (isValidEmailAddress(token) && !existing.has(token)) {
        existing.add(token);
        additions.push({ email: token, name: null });
      }
    }

    if (additions.length > 0) {
      onChange([...recipients, ...additions]);
    }
    setDraft("");
  };

  const removeEmail = (email: string) => {
    onChange(recipients.filter((r) => r.email !== email));
  };

  const visibleChips = expanded ? recipients : recipients.slice(0, 3);
  const overflowCount = expanded ? 0 : Math.max(0, recipients.length - 3);

  return (
    <div className="flex items-center gap-3 border-b border-gray-100 py-2.5">
      <span className="w-16 shrink-0 text-sm text-gray-500">To</span>

      <div className="flex-1 flex flex-wrap items-center gap-1.5 min-w-0">
        {visibleChips.map((r) => (
          <span
            key={r.email}
            className="inline-flex items-center gap-1 rounded-full border border-[#00A651]/70 bg-[#EBF7F0]/40 px-2.5 py-0.5 text-xs font-medium text-gray-800"
          >
            <span className="truncate max-w-[180px]">{r.email}</span>
            <button
              type="button"
              onClick={() => removeEmail(r.email)}
              className="text-gray-400 hover:text-gray-700"
              aria-label={`Remove ${r.email}`}
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}

        {overflowCount > 0 && (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="inline-flex items-center rounded-full border border-[#00A651] bg-white px-2 py-0.5 text-xs font-semibold text-[#00A651] hover:bg-[#EBF7F0]"
          >
            +{overflowCount}
          </button>
        )}

        {expanded && recipients.length > 3 && (
          <button
            type="button"
            onClick={() => setExpanded(false)}
            className="text-[11px] font-medium text-gray-400 hover:text-gray-600 px-1"
          >
            Collapse
          </button>
        )}

        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "," || e.key === "Tab") {
              if (draft.trim()) {
                e.preventDefault();
                addEmails(draft);
              }
            } else if (e.key === "Backspace" && !draft && recipients.length > 0) {
              removeEmail(recipients[recipients.length - 1].email);
            }
          }}
          onBlur={() => {
            if (draft.trim()) addEmails(draft);
          }}
          placeholder={recipients.length === 0 ? "recipient@example.com" : "Add email..."}
          className="flex-1 min-w-[160px] bg-transparent py-1 text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none"
        />
      </div>

      <button
        type="button"
        onClick={onOpenCsvModal}
        className="shrink-0 inline-flex items-center gap-1.5 text-xs font-medium text-[#00A651] hover:text-[#009247] px-2 py-1 rounded-lg hover:bg-[#EBF7F0]"
      >
        <Upload className="h-3.5 w-3.5" />
        Upload List
      </button>
    </div>
  );
}
