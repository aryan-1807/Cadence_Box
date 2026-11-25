"use client";

import React, { useMemo } from "react";
import { FileText, X } from "lucide-react";
import { formatFileSize } from "@/lib/date-formatters";

interface AttachmentStripProps {
  files: File[];
  onRemove: (index: number) => void;
}

export function AttachmentStrip({ files, onRemove }: AttachmentStripProps) {
  const previews = useMemo(
    () =>
      files.map((file) => ({
        file,
        isImage: file.type.startsWith("image/"),
        url: file.type.startsWith("image/") ? URL.createObjectURL(file) : null,
      })),
    [files]
  );

  if (files.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-3 pt-2">
      {previews.map((item, idx) => (
        <div
          key={`${item.file.name}-${idx}`}
          className="relative group w-40 rounded-xl border border-gray-200 bg-white overflow-hidden shadow-xs"
        >
          {item.isImage && item.url ? (
            <img
              src={item.url}
              alt={item.file.name}
              className="h-24 w-full object-cover"
            />
          ) : (
            <div className="h-24 w-full bg-gray-50 flex items-center justify-center text-gray-400">
              <FileText className="h-8 w-8" />
            </div>
          )}
          <div className="px-2.5 py-1.5">
            <p className="text-xs font-medium text-gray-800 truncate">
              {item.file.name}
            </p>
            <p className="text-[11px] text-gray-400">
              {formatFileSize(item.file.size)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onRemove(idx)}
            className="absolute top-1.5 right-1.5 rounded-full bg-black/60 p-1 text-white opacity-90 hover:bg-black"
            aria-label={`Remove ${item.file.name}`}
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      ))}
    </div>
  );
}
