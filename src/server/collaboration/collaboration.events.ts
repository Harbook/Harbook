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
 * activity id — exactly-once delivery per recorded event, reusing the
 * existing outbox + cron dispatcher (no second notification system).
 */
export async function queueCollaborationEvent(
  tx: Prisma.TransactionClient,
  activityId: string,
  payload: CollaborationEventPayload,
): Promise<void> {
  if (payload.targets.length === 0) return;
  await outboxRepository.enqueue(tx, {
    topic: COLLABORATION_TOPIC,
    payload,
    idempotencyKey: `collab:${activityId}`,
  });
}
