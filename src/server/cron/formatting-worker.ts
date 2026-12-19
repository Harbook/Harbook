import { prisma } from "@/server/database/prisma";
import { createLogger } from "@/server/core/logger";
import { formattingRepository } from "@/server/formatting/formatting.repository";
import { processJob } from "@/server/formatting/formatting.service";
import { createNotification } from "@/server/notifications/notification.service";

const logger = createLogger("cron:formatting-worker");

const BATCH_SIZE = 5;
const STALE_PROCESSING_MS = 10 * 60 * 1000;

export interface WorkerResult {
  processed: number;
  failed: number;
  requeued: number;
  recovered: number;
}

/**
 * Drains the export queue.
 * Also recovers jobs left PROCESSING by a terminated serverless invocation so
 * a cold shutdown can never strand a writer's file.
 */
export async function runFormattingWorker(): Promise<WorkerResult> {
  const staleCutoff = new Date(Date.now() - STALE_PROCESSING_MS);

  const stale = await prisma.formattingJob.updateMany({
    where: { status: "PROCESSING", updatedAt: { lt: staleCutoff } },
    data: { status: "QUEUED", error: "Recovered after an interrupted run." },
  });

  const queue = await formattingRepository.claimQueue(BATCH_SIZE);
  let processed = 0;
  let failed = 0;
  let requeued = 0;

  for (const job of queue) {
    try {
      await processJob(job.id);
      processed += 1;

      await createNotification({
        userId: job.userId,
        type: "system",
        title: `Your ${job.format} export is ready`,
        body: "Open the export panel to download the file.",
        data: { kind: "export", jobId: job.id, format: job.format },
      }).catch(() => undefined);
    } catch (error) {
      const refreshed = await formattingRepository.findById(job.id);
      if (refreshed?.status === "QUEUED") requeued += 1;
      else failed += 1;

      if (refreshed?.status === "FAILED") {
        await createNotification({
          userId: job.userId,
          type: "system",
          title: `${job.format} export failed`,
          body: refreshed.error?.slice(0, 140) ?? "Open the export panel to try again.",
          data: { kind: "export", jobId: job.id, failed: true },
        }).catch(() => undefined);
      }

      logger.warn({ err: error, jobId: job.id }, "Worker job failed");
    }
  }

  logger.info(
    { processed, failed, requeued, recovered: stale.count },
    "Formatting worker finished",
  );
  return { processed, failed, requeued, recovered: stale.count };
}
