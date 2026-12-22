import { getTranslations } from "next-intl/server";
import { MessageSquare } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";

/**
 * Root messages page — list is rendered by the layout (MessagesAppShell).
 * This page renders the desktop "select a conversation" state.
 */
export default async function MessagesPage() {
  const t = await getTranslations("messages");
  return (
    <div className="flex h-full items-center justify-center p-8">
      <EmptyState
        icon={MessageSquare}
        title={t("selectConversation")}
        description={t("emptyDesc")}
      />
    </div>
  );
}
