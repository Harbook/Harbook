export interface ConversationSummary {
  id: string;
  other: {
    id: string;
    username: string;
    name: string | null;
    avatarUrl: string | null;
  } | null;
  participants: Array<{
    id: string;
    username: string;
    name: string | null;
    avatarUrl: string | null;
  }>;
  lastMessage: {
    body: string;
    createdAt: string;
    senderId: string;
  } | null;
  unreadCount: number;
  muted: boolean;
  lastMessageAt: string;
  createdAt: string;
  /** CHANGE (read-receipts): mirrors the server ConversationSummary field. */
  otherLastReadAt?: string | null;
  
}

export interface StoryReplyAttachment {
  type: "story_reply";
  storyId: string;
  storyMediaType: "IMAGE" | "VIDEO";
  storyMediaUrl: string;
  storyBackgroundColor: string | null;
  storyTextOverlay: string | null;
  storyCreatedAt: string;
  storyAuthorUsername: string;
  storyAuthorName: string | null;
  storyAuthorAvatarUrl: string | null;
}

export interface MediaAttachment {
  type: "media";
  url: string;
  mediaType: "IMAGE" | "VIDEO";
}

export interface MessageView {
  id: string;
  conversationId: string;
  body: string;
  createdAt: string;
  senderId: string;
  mine: boolean;
  attachments: unknown[];
  editedAt: string | null;
  replyTo: {
    id: string;
    body: string;
    senderUsername: string;
    senderName: string | null;
  } | null;
  reactions: Array<{ emoji: string; count: number; mine: boolean }>;
  sender: {
    id: string;
    username: string;
    name: string | null;
    avatarUrl: string | null;
  };
}

export interface ConversationDetail extends ConversationSummary {
  messages: MessageView[];
  meta: {
    page: number;
    totalPages: number;
    total: number;
  };
}