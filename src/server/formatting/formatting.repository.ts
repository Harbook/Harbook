import type { FormattingFormat, FormattingStatus, Prisma, TargetType } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import type { Paginated, PaginationQuery } from "@/types/api.types";

export interface FormattingJobView {
  id: string;
  sourceType: TargetType;
  sourceId: string;
  format: FormattingFormat;
  status: FormattingStatus;
  options: Record<string, unknown>;
  fileUrl: string | null;
  fileSizeBytes: number | null;
  error: string | null;
  attempts: number;
  createdAt: string;
  completedAt: string | null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function map(row: {
  id: string;
  sourceType: TargetType;
  sourceId: string;
  format: FormattingFormat;
  status: FormattingStatus;
  options: unknown;
  fileUrl: string | null;
  fileSizeBytes: number | null;
  error: string | null;
  attempts: number;
  createdAt: Date;
  completedAt: Date | null;
}): FormattingJobView {
  return {
    id: row.id,
    sourceType: row.sourceType,
    sourceId: row.sourceId,
    format: row.format,
    status: row.status,
    options: asRecord(row.options),
    fileUrl: row.fileUrl,
    fileSizeBytes: row.fileSizeBytes,
    error: row.error,
    attempts: row.attempts,
    createdAt: row.createdAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
  };
}

export const MAX_ATTEMPTS = 3;

export const formattingRepository = {
  create(data: {
    userId: string;
    sourceType: TargetType;
    sourceId: string;
    format: FormattingFormat;
    options: Record<string, unknown>;
  }) {
    return prisma.formattingJob.create({
      data: {
        userId: data.userId,
        sourceType: data.sourceType,
        sourceId: data.sourceId,
        format: data.format,
        options: data.options as Prisma.InputJsonValue,
        status: "QUEUED",
      },
    });
  },

  findById(id: string) {
    return prisma.formattingJob.findUnique({ where: { id } });
  },

  /** Reuses a finished job when the same source/format/options were requested. */
  findReusable(
    userId: string,
    sourceType: TargetType,
    sourceId: string,
    format: FormattingFormat,
    optionsHash: string,
  ) {
    return prisma.formattingJob.findFirst({
      where: {
        userId,
        sourceType,
        sourceId,
        format,
        status: "COMPLETED",
        options: { path: ["optionsHash"], equals: optionsHash },
      },
      orderBy: { completedAt: "desc" },
    });
  },

  list(
    userId: string,
    query: PaginationQuery & { status?: FormattingStatus },
  ): Promise<Paginated<FormattingJobView>> {
    return (async () => {
      const { page, pageSize, skip, take } = getPagination(query);
      const where = { userId, ...(query.status ? { status: query.status } : {}) };
      const [rows, total] = await Promise.all([
        prisma.formattingJob.findMany({ where, skip, take, orderBy: { createdAt: "desc" } }),
        prisma.formattingJob.count({ where }),
      ]);
      return paginatedResult(rows.map(map), total, page, pageSize);
    })();
  },

  claimQueue(limit: number) {
    return prisma.formattingJob.findMany({
      where: { status: "QUEUED", attempts: { lt: MAX_ATTEMPTS } },
      orderBy: { createdAt: "asc" },
      take: limit,
    });
  },

  markProcessing(id: string) {
    return prisma.formattingJob.update({
      where: { id },
      data: { status: "PROCESSING", attempts: { increment: 1 }, error: null },
    });
  },

  markCompleted(id: string, data: { fileUrl: string; fileSizeBytes: number }) {
    return prisma.formattingJob.update({
      where: { id },
      data: {
        status: "COMPLETED",
        fileUrl: data.fileUrl,
        fileSizeBytes: data.fileSizeBytes,
        completedAt: new Date(),
        error: null,
      },
    });
  },

  markFailed(id: string, error: string, requeue: boolean) {
    return prisma.formattingJob.update({
      where: { id },
      data: {
        status: requeue ? "QUEUED" : "FAILED",
        error: error.slice(0, 1000),
        ...(requeue ? {} : { completedAt: new Date() }),
      },
    });
  },

  remove(id: string) {
    return prisma.formattingJob.delete({ where: { id } });
  },
};

export { map as mapFormattingJob };
