import React from "react";

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-20 px-6 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 text-gray-400">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
      <p className="mt-1 max-w-sm text-xs text-gray-500">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function SkeletonRows({ count = 6 }: { count?: number }) {
  return (
    <div className="divide-y divide-gray-100">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="flex items-center gap-4 px-5 py-3.5 animate-pulse">
          <div className="h-4 w-36 rounded bg-gray-100 shrink-0" />
          <div className="h-5 w-28 rounded-full bg-gray-100 shrink-0" />
          <div className="h-4 flex-1 rounded bg-gray-100" />
          <div className="h-4 w-4 rounded bg-gray-100 shrink-0" />
        </div>
      ))}
    </div>
  );
}
