export type NotificationType =
  | "follow"
  | "like"
  | "comment"
  | "story_reply"
  | "story_reaction"
  | "message"
  | "sale"
  | "payout_approved"
  | "payout_rejected"
  | "new_chapter"
  | "collaboration"
  | "contribution_request"
  | "contribution_approved"
  | "contribution_rejected"
  | "system";

export interface NotificationRecord {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  data: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationChannelPrefs {
  email: boolean;
  inApp: boolean;
}

export interface NotificationPreferences {
  channels: Record<string, NotificationChannelPrefs>;
  marketingEmails: boolean;
}

export interface BroadcastRequest {
  title: string;
  body?: string | null;
  audience: "everyone" | "authors" | "subscribers";
  data?: Record<string, unknown>;
}

export interface BroadcastResult {
  audience: string;
  sent: number;
  skipped: number;
}
