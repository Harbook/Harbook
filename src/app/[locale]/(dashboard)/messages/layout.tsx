import { MessagesAppShell } from "@/components/messages/messages-app-shell";

export default function MessagesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <MessagesAppShell>{children}</MessagesAppShell>;
}