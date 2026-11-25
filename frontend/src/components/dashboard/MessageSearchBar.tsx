"use client";

import React from "react";
import { Filter, RefreshCw, Search } from "lucide-react";
import { SenderMailbox } from "@/types/api";

interface MessageSearchBarProps {
  query: string;
  onQueryChange: (val: string) => void;
  starredOnly: boolean;
  onToggleStarredOnly: () => void;
  selectedMailboxId: string;
  onMailboxFilterChange: (id: string) => void;
  mailboxes: SenderMailbox[];
  onRefresh: () => void;
  isRefreshing: boolean;
  searchEngine?: "elasticsearch" | "postgres";
}

export function MessageSearchBar({
  query,
  onQueryChange,
  starredOnly,
  onToggleStarredOnly,
  selectedMailboxId,
  onMailboxFilterChange,
  mailboxes,
  onRefresh,
  isRefreshing,
  searchEngine,
}: MessageSearchBarProps) {
  return (
    <div className="flex flex-wrap items-center gap-3 px-6 py-4 border-b border-gray-100 bg-white">
      <div className="relative flex-1 min-w-[240px] max-w-2xl">
        <Search className="h-4 w-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search"
          className="w-full rounded-full bg-[#F4F5F7] pl-10 pr-24 py-2 text-sm text-gray-800 placeholder:text-gray-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A651]/30"
        />
        {query.trim() && searchEngine && (
          <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[10px] font-medium uppercase tracking-wide text-gray-400">
            {searchEngine === "elasticsearch" ? "ES" : "DB"}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        {mailboxes.length > 1 && (
          <select
            value={selectedMailboxId}
            onChange={(e) => onMailboxFilterChange(e.target.value)}
            className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs text-gray-600 focus:border-[#00A651] focus:outline-none"
            aria-label="Filter by sender mailbox"
          >
            <option value="">All Senders</option>
            {mailboxes.map((mb) => (
              <option key={mb.id} value={mb.id}>
                {mb.displayName}
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          onClick={onToggleStarredOnly}
          className={`rounded-lg p-2 transition-colors ${
            starredOnly
              ? "bg-[#FFF4E5] text-[#D97706]"
              : "text-gray-400 hover:bg-gray-100 hover:text-gray-600"
          }`}
          title={starredOnly ? "Showing starred only" : "Filter starred emails"}
          aria-label="Filter starred emails"
        >
          <Filter className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onRefresh}
          className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
          title="Refresh list"
          aria-label="Refresh list"
        >
          <RefreshCw
            className={`h-4 w-4 ${isRefreshing ? "animate-spin text-[#00A651]" : ""}`}
          />
        </button>
      </div>
    </div>
  );
}
