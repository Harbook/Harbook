import { Prisma, type ModerationActionType, type TargetType } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { badRequest, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { createNotification } from "@/server/notifications/notification.service";
import { createLogger } from "@/server/core/logger";
import type { Paginated, PaginationQuery } from "@/types/api.types";

const logger = createLogger("moderation");

export interface ModerationInput {
  moderatorId: string;
  action: ModerationActionType;
  targetType: TargetType;
  targetId: string;
  reason?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Records every moderation action in the ModerationAction + AuditLog tables,
 * applies the corresponding state change on the target, and notifies the
 * affected user when relevant.
 */
export async function performModeration(input: ModerationInput): Promise<void> {
  await assertTargetExists(input.targetType, input.targetId);

  await prisma.$transaction(async (tx) => {
    await tx.moderationAction.create({
      data: {
        moderatorId: input.moderatorId,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId,
        reason: input.reason ?? null,
        metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: input.moderatorId,
        action: `moderation.${input.action.toLowerCase()}`,
        targetType: input.targetType,
        targetId: input.targetId,
        metadata: {
          ...(input.metadata ?? {}),
          reason: input.reason ?? null,
        } as Prisma.InputJsonValue,
      },
    });

    await applyAction(tx, input);
  });

  await notifyAffectedUser(input).catch((error) =>
    logger.warn({ err: error }, "Moderation notification failed"),
  );

  logger.info(
    {
      moderator: input.moderatorId,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
    },
    "Moderation action performed",
  );
}

async function assertTargetExists(targetType: TargetType, targetId: string): Promise<void> {
  const queries: Record<TargetType, () => Promise<unknown>> = {
    ARTICLE: () => prisma.article.findUnique({ where: { id: targetId }, select: { id: true } }),
    BOOK: () => prisma.book.findUnique({ where: { id: targetId }, select: { id: true } }),
    CHAPTER: () => prisma.chapter.findUnique({ where: { id: targetId }, select: { id: true } }),
    POST: () => prisma.post.findUnique({ where: { id: targetId }, select: { id: true } }),
    COMMENT: () => prisma.comment.findUnique({ where: { id: targetId }, select: { id: true } }),
    USER: () => prisma.user.findUnique({ where: { id: targetId }, select: { id: true } }),
    PRODUCT: () => prisma.product.findUnique({ where: { id: targetId }, select: { id: true } }),
    DRAFT: () => prisma.draft.findUnique({ where: { id: targetId }, select: { id: true } }),
    WORKSPACE: () =>
      prisma.collaborationWorkspace.findUnique({ where: { id: targetId }, select: { id: true } }),
    WORKSPACE_CHAPTER: () =>
      prisma.chapter.findUnique({ where: { id: targetId }, select: { id: true } }),
    MERGE_REQUEST: () =>
      prisma.mergeRequest.findUnique({ where: { id: targetId }, select: { id: true } }),
  };

  const row = await queries[targetType]();
  if (!row) throw notFound(`${targetType} not found.`);
}

async function applyAction(tx: Prisma.TransactionClient, input: ModerationInput): Promise<void> {
  const { action, targetType, targetId } = input;

  if (targetType === "USER") {
    if (action === "SUSPEND_USER") {
      await tx.user.update({ where: { id: targetId }, data: { status: "SUSPENDED" } });
      await tx.session.updateMany({
        where: { userId: targetId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } else if (action === "BAN_USER") {
      await tx.user.update({ where: { id: targetId }, data: { status: "BANNED" } });
      await tx.session.updateMany({
        where: { userId: targetId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } else if (action === "RESTORE") {
      await tx.user.update({ where: { id: targetId }, data: { status: "ACTIVE" } });
    } else if (action === "WARN") {
      // Warning is recorded in the moderation log; no state change.
    } else {
      throw badRequest(`Action ${action} not supported on USER`);
    }
    return;
  }

  if (targetType === "ARTICLE") {
    if (action === "HIDE" || action === "DELETE") {
      await tx.article.update({ where: { id: targetId }, data: { status: "UNPUBLISHED" } });
    } else if (action === "UNHIDE" || action === "RESTORE") {
      await tx.article.update({ where: { id: targetId }, data: { status: "PUBLISHED" } });
    } else if (action === "APPROVE") {
      await tx.article.update({ where: { id: targetId }, data: { status: "PUBLISHED" } });
    } else if (action === "REJECT") {
      await tx.article.update({ where: { id: targetId }, data: { status: "ARCHIVED" } });
    }
    return;
  }

  if (targetType === "BOOK") {
    if (action === "HIDE" || action === "DELETE") {
      await tx.book.update({ where: { id: targetId }, data: { status: "UNPUBLISHED" } });
    } else if (action === "UNHIDE" || action === "RESTORE") {
      await tx.book.update({ where: { id: targetId }, data: { status: "PUBLISHED" } });
    } else if (action === "APPROVE") {
      await tx.book.update({ where: { id: targetId }, data: { status: "PUBLISHED" } });
    } else if (action === "REJECT") {
      await tx.book.update({ where: { id: targetId }, data: { status: "ARCHIVED" } });
    }
    return;
  }

  if (targetType === "CHAPTER") {
    if (action === "HIDE" || action === "DELETE") {
      await tx.chapter.update({ where: { id: targetId }, data: { status: "UNPUBLISHED" } });
    } else if (action === "UNHIDE" || action === "RESTORE") {
      await tx.chapter.update({ where: { id: targetId }, data: { status: "PUBLISHED" } });
    }
    return;
  }

  if (targetType === "POST") {
    if (action === "HIDE" || action === "DELETE") {
      await tx.post.update({ where: { id: targetId }, data: { deletedAt: new Date() } });
      await tx.feedItem.deleteMany({ where: { postId: targetId } });
    } else if (action === "RESTORE" || action === "UNHIDE") {
      await tx.post.update({ where: { id: targetId }, data: { deletedAt: null } });
    }
    return;
  }

  if (targetType === "COMMENT") {
    if (action === "HIDE" || action === "DELETE") {
      await tx.comment.update({
        where: { id: targetId },
        data: { status: "DELETED", deletedAt: new Date() },
      });
    } else if (action === "UNHIDE" || action === "RESTORE") {
      await tx.comment.update({
        where: { id: targetId },
        data: { status: "VISIBLE", deletedAt: null },
      });
    }
    return;
  }

  if (targetType === "PRODUCT") {
    if (action === "HIDE") {
      await tx.product.update({ where: { id: targetId }, data: { status: "PAUSED" } });
    } else if (action === "UNHIDE" || action === "RESTORE") {
      await tx.product.update({ where: { id: targetId }, data: { status: "ACTIVE" } });
    } else if (action === "DELETE") {
      await tx.product.update({ where: { id: targetId }, data: { status: "ARCHIVED" } });
    }
    return;
  }

  if (targetType === "DRAFT") {
    if (action === "DELETE") {
      await tx.draft.update({ where: { id: targetId }, data: { deletedAt: new Date() } });
    }
    return;
  }

  if (targetType === "WORKSPACE") {
    if (action === "HIDE" || action === "DELETE") {
      await tx.collaborationWorkspace.update({
        where: { id: targetId },
        data: { archivedAt: new Date() },
      });
    } else if (action === "UNHIDE" || action === "RESTORE") {
      await tx.collaborationWorkspace.update({
        where: { id: targetId },
        data: { archivedAt: null },
      });
    }
    return;
  }

  if (targetType === "WORKSPACE_CHAPTER") {
    if (action === "HIDE" || action === "DELETE") {
      await tx.chapter.update({ where: { id: targetId }, data: { status: "UNPUBLISHED" } });
    } else if (action === "UNHIDE" || action === "RESTORE") {
      // Never auto-publish: restoring a collaborative chapter returns it to
      // UNPUBLISHED so the normal publication gate still applies.
      await tx.chapter.update({ where: { id: targetId }, data: { status: "UNPUBLISHED" } });
    }
    return;
  }
  if (targetType === "MERGE_REQUEST") {
    const request = await tx.mergeRequest.findUnique({
      where: { id: targetId },
      select: { status: true },
    });
    if (!request) throw notFound("Merge Request not found");

    // A merged request is already part of the live work. Moderation closes
    // proposals, it never rewrites merged content — take down the Book/Article
    // itself for that (PRD rules 14/15).
    if (request.status === "MERGED") {
      throw badRequest(
        "This Merge Request is already merged. Moderate the published work instead.",
      );
    }

    if (action === "HIDE" || action === "DELETE") {
      await tx.mergeRequest.update({
        where: { id: targetId },
        data: { status: "CLOSED", closedAt: new Date() },
      });
    } else if (action === "UNHIDE" || action === "RESTORE") {
      await tx.mergeRequest.update({
        where: { id: targetId },
        data: { status: "OPEN", closedAt: null },
      });
    }
    return;
  }
}

async function notifyAffectedUser(input: ModerationInput): Promise<void> {
  const { action, targetType, targetId, reason } = input;

  let userId: string | null = null;
  if (targetType === "USER") {
    userId = targetId;
  } else if (targetType === "ARTICLE") {
    const row = await prisma.article.findUnique({
      where: { id: targetId },
      select: { authorId: true },
    });
    userId = row?.authorId ?? null;
  } else if (targetType === "BOOK") {
    const row = await prisma.book.findUnique({
      where: { id: targetId },
      select: { authorId: true },
    });
    userId = row?.authorId ?? null;
  } else if (targetType === "CHAPTER") {
    const row = await prisma.chapter.findUnique({
      where: { id: targetId },
      select: { book: { select: { authorId: true } } },
    });
    userId = row?.book.authorId ?? null;
  } else if (targetType === "POST") {
    const row = await prisma.post.findUnique({
      where: { id: targetId },
      select: { authorId: true },
    });
    userId = row?.authorId ?? null;
  } else if (targetType === "COMMENT") {
    const row = await prisma.comment.findUnique({
      where: { id: targetId },
      select: { authorId: true },
    });
    userId = row?.authorId ?? null;
  } else if (targetType === "PRODUCT") {
    const row = await prisma.product.findUnique({
      where: { id: targetId },
      select: { sellerId: true },
    });
    userId = row?.sellerId ?? null;
  } else if (targetType === "WORKSPACE") {
    const row = await prisma.collaborationWorkspace.findUnique({
      where: { id: targetId },
      select: { ownerId: true },
    });
    userId = row?.ownerId ?? null;
  } else if (targetType === "WORKSPACE_CHAPTER") {
    const row = await prisma.chapter.findUnique({
      where: { id: targetId },
      select: { book: { select: { authorId: true } } },
    });
    userId = row?.book.authorId ?? null;
  } else if (targetType === "MERGE_REQUEST") {
    const row = await prisma.mergeRequest.findUnique({
      where: { id: targetId },
      select: { authorId: true },
    });
    userId = row?.authorId ?? null;
  }

  if (!userId || userId === input.moderatorId) return;
  if (action === "APPROVE" || action === "UNHIDE" || action === "RESTORE") return;

  await createNotification({
    userId,
    type: "system",
    title:
      action === "SUSPEND_USER"
        ? "Your account has been suspended"
        : action === "BAN_USER"
          ? "Your account has been banned"
          : `A moderator acted on your ${targetType.toLowerCase()}`,
    body: reason?.slice(0, 140) ?? null,
    data: {
      kind: "moderation",
      action,
      targetType,
      targetId,
    },
  });
}

export interface ModerationLogQuery extends PaginationQuery {
  targetType?: TargetType;
  targetId?: string;
  moderatorId?: string;
  action?: ModerationActionType;
}

export async function listModerationLog(query: ModerationLogQuery): Promise<
  Paginated<{
    id: string;
    action: ModerationActionType;
    targetType: TargetType;
    targetId: string;
    reason: string | null;
    metadata: Record<string, unknown> | null;
    createdAt: string;
    moderator: {
      id: string;
      username: string;
      name: string | null;
      avatarUrl: string | null;
    } | null;
  }>
> {
  const { page, pageSize, skip, take } = getPagination(query);

  const where: Prisma.ModerationActionWhereInput = {
    ...(query.targetType ? { targetType: query.targetType } : {}),
    ...(query.targetId ? { targetId: query.targetId } : {}),
    ...(query.moderatorId ? { moderatorId: query.moderatorId } : {}),
    ...(query.action ? { action: query.action } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.moderationAction.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: "desc" },
      include: {
        moderator: { select: { id: true, username: true, name: true, avatarUrl: true } },
      },
    }),
    prisma.moderationAction.count({ where }),
  ]);

  return paginatedResult(
    rows.map((row) => ({
      id: row.id,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      reason: row.reason,
      metadata: row.metadata as Record<string, unknown> | null,
      createdAt: row.createdAt.toISOString(),
      moderator: row.moderator,
    })),
    total,
    page,
    pageSize,
  );
}
