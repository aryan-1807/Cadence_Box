export type MessageStatus =
  | "SCHEDULED"
  | "PROCESSING"
  | "SENT"
  | "FAILED"
  | "CANCELLED";

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  createdAt?: string;
}

export interface SenderMailbox {
  id: string;
  displayName: string;
  emailAddress: string;
  smtpHost: string;
  smtpPort: number;
  hourlyLimitOverride: number | null;
  isDefault: boolean;
  createdAt: string;
}

export interface SlackStatus {
  connected: boolean;
  workspaceName: string | null;
  channelName: string | null;
  connectedAt: string | null;
}

export interface MessageAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
}

export interface OutboundMessageItem {
  id: string;
  batchId: string;
  senderMailboxId: string;
  recipientEmail: string;
  recipientName: string | null;
  subject: string;
  htmlBody: string;
  textSnippet: string;
  status: MessageStatus;
  scheduledFor: string;
  sentAt: string | null;
  rateLimitDeferredCount: number;
  isStarred: boolean;
  isArchived: boolean;
  providerMessageId: string | null;
  etherealPreviewUrl: string | null;
  errorMessage: string | null;
  trackingCode: string;
  createdAt: string;
  senderMailbox: {
    id: string;
    displayName: string;
    emailAddress: string;
  };
  batch?: {
    delaySeconds: number;
    hourlyLimit: number | null;
    attachments: MessageAttachment[];
  };
}

export interface MessageListResponse {
  items: OutboundMessageItem[];
  total: number;
  page: number;
  limit: number;
  searchEngine: "elasticsearch" | "postgres";
}

export interface MessageCounts {
  scheduled: number;
  sent: number;
}

export interface ParsedLead {
  email: string;
  name: string | null;
}

export interface LeadParseResponse {
  validLeads: ParsedLead[];
  invalidEntries: string[];
  totalDetected: number;
}

export interface ScheduleBatchResponse {
  batchId: string;
  totalScheduled: number;
  scheduledStartAt: string;
  effectiveDelayMs: number;
  effectiveHourlyLimit: number;
}
