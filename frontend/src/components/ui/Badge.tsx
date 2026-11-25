import React from "react";

type BadgeTone = "amber" | "neutral" | "emerald" | "red";

const TONE_CLASSES: Record<BadgeTone, string> = {
  amber: "bg-[#FFF4E5] text-[#D97706]",
  neutral: "bg-gray-100 text-gray-600",
  emerald: "bg-[#EBF7F0] text-[#00A651]",
  red: "bg-red-50 text-red-600",
};

export function Badge({
  tone = "neutral",
  children,
  className = "",
}: {
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
