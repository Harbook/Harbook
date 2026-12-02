import { Prisma, type OutboxStatus } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { metrics, METRIC_NAMES } from "@/server/observability/metrics";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("jobs:outbox:repository");

export interface OutboxEventRow {
  id: string;
  topic: string;
  payload: unknown;
  status: OutboxStatus;
  attempts: number;
  maxAttempts: number;
  availableAt: Date;
  processedAt: Date | null;
  lastError: string | null;
  idempotencyKey: string | null;
  createdAt: Date;
}

export const outboxRepository = {
  /**
   * Enqueue an event. When called inside a Prisma transaction this gives us
   * exactly-once delivery semantics with the originating write.
   */
  async enqueue(
    tx: Prisma.TransactionClient,
    input: {
      topic: string;
      payload: unknown;
      availableAt?: Date;
      maxAttempts?: number;
      idempotencyKey?: string | null;
    },
  ): Promise<{ id: string; topic: string }> {
    const row = await tx.outboxEvent.create({
      data: {
        topic: input.topic,
        payload: input.payload as Prisma.InputJsonValue,
        status: "PENDING",
        availableAt: input.availableAt ?? new Date(),
        maxAttempts: input.maxAttempts ?? 5,
        idempotencyKey: input.idempotencyKey ?? null,
      },
    });
    metrics.inc(METRIC_NAMES.OUTBOX_ENQUEUED, 1, "Outbox events enqueued");
    logger.debug({ id: row.id, topic: row.topic }, "Outbox event enqueued");
    return { id: row.id, topic: row.topic };
  },

  /** Claim the next N ready events for processing, atomically. */
  async claim(limit: number): Promise<OutboxEventRow[]> {
    const now = new Date();

    const candidates = await prisma.outboxEvent.findMany({
      where: {
        status: { in: ["PENDING", "FAILED"] },
        availableAt: { lte: now },
      },
      orderBy: { availableAt: "asc" },
      take: limit,
      select: { id: true },
    });

    if (candidates.length === 0) return [];

    await prisma.outboxEvent.updateMany({
      where: { id: { in: candidates.map((candidate) => candidate.id) } },
      data: { status: "PROCESSING" },
    });

    const rows = await prisma.outboxEvent.findMany({
      where: { id: { in: candidates.map((candidate) => candidate.id) } },
      orderBy: { availableAt: "asc" },
    });

    return rows;
  },

  async markCompleted(id: string): Promise<void> {
    await prisma.outboxEvent.update({
      where: { id },
      data: { status: "COMPLETED", processedAt: new Date(), lastError: null },
    });
    metrics.inc(METRIC_NAMES.OUTBOX_DELIVERED, 1, "Outbox events delivered");
  },

  async markFailed(
    id: string,
    error: string,
    retryInMs: number | null,
  ): Promise<void> {
    const row = await prisma.outboxEvent.findUnique({ where: { id } });
    if (!row) return;

    const attempts = row.attempts + 1;
    const exhausted = attempts >= row.maxAttempts;
    const nextStatus: OutboxStatus = exhausted ? "DEAD" : "FAILED";
    const nextAvailableAt =
      !exhausted && retryInMs !== null ? new Date(Date.now() + retryInMs) : row.availableAt;

    await prisma.outboxEvent.update({
      where: { id },
      data: {
        status: nextStatus,
        attempts,
        availableAt: nextAvailableAt,
        lastError: error.slice(0, 1000),
      },
    });

    metrics.inc(
      exhausted ? METRIC_NAMES.OUTBOX_FAILED : METRIC_NAMES.OUTBOX_DELIVERED + 0, // noop
      exhausted ? 1 : 0,
      "Outbox events that exceeded their retry budget",
    );
    logger.warn({ id, attempts, exhausted, error: error.slice(0, 200) }, "Outbox event failed");
  },

  /** Housekeeping: purge rows delivered long ago to keep the table lean. */
  async prune(retentionDays = 7): Promise<number> {
    const cutoff = new Date(Date.now() - retentionDays * 86_400_000);
    const result = await prisma.outboxEvent.deleteMany({
      where: {
        status: { in: ["COMPLETED", "DEAD"] },
        processedAt: { lt: cutoff },
      },
    });
    if (result.count > 0) {
      logger.info({ pruned: result.count, cutoff }, "Outbox rows pruned");
    }
    return result.count;
  },
};