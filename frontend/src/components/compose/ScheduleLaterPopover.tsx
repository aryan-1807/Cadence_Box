"use client";

import React, { useState } from "react";
import { Calendar } from "lucide-react";
import { toLocalDateTimeInputValue } from "@/lib/date-formatters";

interface ScheduleLaterPopoverProps {
  open: boolean;
  initialDate: Date | null;
  onCancel: () => void;
  onDone: (pickedDate: Date | null) => void;
}

function buildTomorrowAt(hour: number, minute = 0): Date {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(hour, minute, 0, 0);
  return d;
}

export function ScheduleLaterPopover({
  open,
  initialDate,
  onCancel,
  onDone,
}: ScheduleLaterPopoverProps) {
  const [dateInput, setDateInput] = useState<string>(() =>
    toLocalDateTimeInputValue(initialDate ?? buildTomorrowAt(10, 0))
  );

  if (!open) return null;

  const presets = [
    { label: "Tomorrow", date: buildTomorrowAt(9, 0) },
    { label: "Tomorrow, 10:00 AM", date: buildTomorrowAt(10, 0) },
    { label: "Tomorrow, 11:00 AM", date: buildTomorrowAt(11, 0) },
    { label: "Tomorrow, 3:00 PM", date: buildTomorrowAt(15, 0) },
  ];

  const handleApply = () => {
    const parsed = new Date(dateInput);
    if (!Number.isNaN(parsed.getTime())) {
      onDone(parsed);
    } else {
      onDone(null);
    }
  };

  return (
    <div className="absolute right-0 top-12 z-40 w-72 rounded-2xl border border-gray-200 bg-white p-4 shadow-xl">
      <p className="text-sm font-semibold text-gray-900">Send Later</p>

      <div className="mt-3 relative">
        <label className="block text-[11px] font-medium text-gray-400 mb-1">
          Pick date & time
        </label>
        <div className="relative">
          <input
            type="datetime-local"
            value={dateInput}
            onChange={(e) => setDateInput(e.target.value)}
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-xs text-gray-800 focus:border-[#00A651] focus:outline-none"
          />
          <Calendar className="pointer-events-none h-3.5 w-3.5 text-gray-400 absolute right-3 top-1/2 -translate-y-1/2 hidden" />
        </div>
      </div>

      <div className="mt-3 divide-y divide-gray-50 border-t border-gray-100">
        {presets.map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => setDateInput(toLocalDateTimeInputValue(preset.date))}
            className="w-full py-2 text-left text-xs text-gray-700 hover:text-[#00A651] transition-colors"
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="mt-4 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => {
            onDone(null);
            onCancel();
          }}
          className="rounded-lg px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-100"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={handleApply}
          className="rounded-full border border-[#00A651] px-4 py-1.5 text-xs font-medium text-[#00A651] hover:bg-[#EBF7F0]"
        >
          Done
        </button>
      </div>
    </div>
  );
}
