"use client";

import React, { useRef, useState } from "react";
import { FileSpreadsheet, CheckCircle2, AlertTriangle } from "lucide-react";
import { parseLeadFileContent } from "@/lib/csv-lead-parser";
import { LeadParseResponse, ParsedLead } from "@/types/api";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";

interface LeadCsvModalProps {
  open: boolean;
  onClose: () => void;
  onImportLeads: (leads: ParsedLead[]) => void;
}

export function LeadCsvModal({ open, onClose, onImportLeads }: LeadCsvModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<LeadParseResponse | null>(null);

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    const text = await file.text();
    const result = parseLeadFileContent(text);
    setParsed(result);
  };

  const handleConfirm = () => {
    if (!parsed || parsed.validLeads.length === 0) return;
    onImportLeads(parsed.validLeads);
    setParsed(null);
    setFileName("");
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Upload Email Lead List (CSV / TXT)">
      <div className="space-y-4">
        <div
          onClick={() => fileInputRef.current?.click()}
          className="cursor-pointer rounded-xl border-2 border-dashed border-gray-200 hover:border-[#00A651] bg-gray-50/70 px-6 py-8 text-center transition-colors"
        >
          <FileSpreadsheet className="mx-auto h-8 w-8 text-[#00A651]" />
          <p className="mt-2 text-sm font-medium text-gray-800">
            {fileName || "Click to choose a .csv or .txt file"}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            Supports comma-separated columns (e.g. email,name) or one email per line.
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.txt,text/csv,text/plain"
            onChange={(e) => void handleFileSelected(e.target.files?.[0])}
            className="hidden"
          />
        </div>

        {parsed && (
          <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-gray-900">
                <CheckCircle2 className="h-4 w-4 text-[#00A651]" />
                {parsed.totalDetected} valid email address
                {parsed.totalDetected === 1 ? "" : "es"} detected
              </span>
              {parsed.invalidEntries.length > 0 && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-600">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {parsed.invalidEntries.length} skipped
                </span>
              )}
            </div>

            {parsed.validLeads.length > 0 && (
              <div className="max-h-32 overflow-y-auto rounded-lg bg-gray-50 p-2.5 text-xs text-gray-600 space-y-1">
                {parsed.validLeads.slice(0, 20).map((lead) => (
                  <div key={lead.email} className="flex justify-between">
                    <span>{lead.email}</span>
                    {lead.name && <span className="text-gray-400">{lead.name}</span>}
                  </div>
                ))}
                {parsed.validLeads.length > 20 && (
                  <p className="text-gray-400 pt-1">
                    ...and {parsed.validLeads.length - 20} more
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!parsed || parsed.totalDetected === 0}
            onClick={handleConfirm}
          >
            Add {parsed?.totalDetected ?? 0} Recipients
          </Button>
        </div>
      </div>
    </Modal>
  );
}
