// "use client";

// import { useEffect, useRef } from "react";
// import { useQuery } from "@tanstack/react-query";
// import { useTranslations } from "next-intl";
// import { api } from "@/lib/api-client";
// import { ErrorState } from "../shared/error-state";
// import { MessageBubble } from "./message-bubble";
// import { Skeleton } from "../ui/skeleton";

// interface ConversationMessage {
//   id: string;
//   body: string;
//   createdAt: string;
//   sender: {
//     id: string;
//     username: string;
//     name: string | null;
//     avatarUrl: string | null;
//   };
//   mine: boolean;
// }

// interface ConversationViewProps {
//   conversationId: string;
//   currentUserId: string;
// }

// export function ConversationView({ conversationId, currentUserId }: ConversationViewProps) {
//   const t = useTranslations("messages");
//   const bottomRef = useRef<HTMLDivElement>(null);

//   const { data, isLoading, isError, refetch } = useQuery({
//     queryKey: ["messages", "conversation", conversationId],
//     queryFn: () =>
//       api
//         .getPage<ConversationMessage>(`/messages/${conversationId}`, {
//           query: { page: 1, pageSize: 100 },
//         })
//         .then((result) => result.items),
//     refetchInterval: 10_000,
//   });

//   const messageCount = data?.length ?? 0;

//   useEffect(() => {
//     if (messageCount > 0) {
//       bottomRef.current?.scrollIntoView({ behavior: "smooth" });
//     }
//   }, [messageCount]);

//   if (isLoading) {
//     return (
//       <div className="flex flex-col gap-3 p-4">
//         {Array.from({ length: 4 }).map((_, index) => (
//           <Skeleton key={index} className="h-16 w-3/4" />
//         ))}
//       </div>
//     );
//   }

//   if (isError) {
//     return <ErrorState onRetry={() => void refetch()} />;
//   }

//   if (!data || data.length === 0) {
//     return (
//       <div className="flex h-full items-center justify-center p-8 text-center text-sm text-muted-foreground">
//         {t("emptyConversation")}
//       </div>
//     );
//   }

//   return (
//     <div className="flex flex-col gap-3 overflow-y-auto p-4">
//       {data.map((message) => (
//         <MessageBubble
//           key={message.id}
//           message={message}
//           currentUserId={currentUserId}
//         />
//       ))}
//       <div ref={bottomRef} />
//     </div>
//   );
// }
