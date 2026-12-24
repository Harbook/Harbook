import { MessageThread } from "@/components/messages/message-thread";

/**
 * Conversation page — the list + sidebar come from MessagesLayout.
 * This page only renders the thread for the active conversation.
 */
export default async function ConversationPage({
  params,
}: {
  params: Promise<{ conversationId: string }>;
}) {
  const { conversationId } = await params;
  return <MessageThread conversationId={conversationId} />;
}
