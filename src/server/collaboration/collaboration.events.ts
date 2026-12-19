import type { Prisma } from "@prisma/client";
import { outboxRepository } from "@/server/jobs/outbox.repository";

export const COLLABORATION_TOPIC = "collaboration.event";

export interface CollaborationEventPayload {
  event: string;
  workspaceId: string;
  actorId: string;
  /** Users to notify. The actor is always skipped by the handler. */
  targets: string[];
  data?: Record<string, unknown>;
}

/**
 * Enqueued INSIDE the same transaction as the mutation, keyed by the
 * activity id — exactly-once delivery per recorded event.
 *
 * `availableAt` schedules future delivery (deadline reminders) using the
 * existing outbox dispatcher, so no extra cron endpoint is required.
 */
export async function queueCollaborationEvent(
  tx: Prisma.TransactionClient,
  activityId: string,
  payload: CollaborationEventPayload,
  options: { availableAt?: Date; idempotencyKey?: string } = {},
): Promise<void> {
  if (payload.targets.length === 0) return;
  await outboxRepository.enqueue(tx, {
    topic: COLLABORATION_TOPIC,
    payload,
    availableAt: options.availableAt,
    idempotencyKey: options.idempotencyKey ?? `collab:${activityId}`,
  });
}
