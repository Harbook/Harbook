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
}

export interface MessageView {
  id: string;
  conversationId: string;
  body: string;
  createdAt: string;
  senderId: string;
  mine: boolean;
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
