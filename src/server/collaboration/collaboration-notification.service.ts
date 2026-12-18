import { prisma } from "@/server/database/prisma";
import { createNotification } from "@/server/notifications/notification.service";
import { createLogger } from "@/server/core/logger";
import type { OutboxHandler } from "@/server/jobs/outbox.service";
import type { CollaborationEventPayload } from "./collaboration.events";

const logger = createLogger("collaboration:notifications");

/** English titles match the platform convention (moderation/follow emails). */
const EVENT_TITLES: Record<string, string> = {
  "invitation.created": "{actor} invited you to collaborate on “{project}”",
  "member.joined": "{actor} joined “{project}”",
  "invitation.declined": "{actor} declined your invitation to “{project}”",
  "membership.requested": "{actor} requested to join “{project}”",
  "membership.approved": "Your request to join “{project}” was approved",
  "membership.rejected": "Your request to join “{project}” was reviewed",
  "member.role_changed": "Your role in “{project}” was updated",
  "member.removed": "You were removed from “{project}”",
  "member.left": "{actor} left “{project}”",
  "ownership.transferred": "You are now the owner of “{project}”",
};

/**
 * Outbox handler for collaboration.event.
 * Per-target failures are logged, never rethrown: a retry must not
 * re-notify users who already received the notification (PRD §8.2).
 * The workspace activity log remains the source of truth.
 */
export const collaborationEventHandler: OutboxHandler<CollaborationEventPayload> = async ({
  payload,
}) => {
  const workspace = await prisma.collaborationWorkspace.findUnique({
    where: { id: payload.workspaceId },
    select: { id: true, book: { select: { title: true } }, article: { select: { title: true } } },
  });
  const project = workspace?.book?.title ?? workspace?.article?.title ?? "a collaborative project";

  const actor = await prisma.user.findUnique({
    where: { id: payload.actorId },
    select: { name: true, username: true },
  });
  const actorName = actor?.name ?? actor?.username ?? "Someone";

  // Invitees manage invitations from their collaboration list (no token in notifications).
  const path =
    payload.event === "invitation.created"
      ? "/collaboration"
      : `/collaboration/${payload.workspaceId}`;

  const title = (EVENT_TITLES[payload.event] ?? "Collaboration update on “{project}”")
    .replace("{actor}", actorName)
    .replace("{project}", project);

  for (const target of new Set(payload.targets)) {
    if (target === payload.actorId) continue;
    try {
      await createNotification({
        userId: target,
        type: "collaboration",
        title,
        body: null,
        data: {
          kind: "collaboration",
          event: payload.event,
          workspaceId: payload.workspaceId,
          path,
          ...(payload.data ?? {}),
        },
      });
    } catch (error) {
      logger.warn(
        { err: error, target, event: payload.event },
        "Collaboration notification failed",
      );
    }
  }
};
