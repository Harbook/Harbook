// import type { NextRequest } from "next/server";
import { Prisma, UserStatus, ContentStatus, SubscriptionStatus } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { created, paginated } from "@/server/core/response";
import { paginationQuerySchema, parseBody, parseQuery, z } from "@/server/core/validation";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("admin:broadcast");

const sendSchema = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().max(1000).nullish(),
  audience: z.enum(["everyone", "authors", "subscribers"]),
  data: z.record(z.unknown()).optional(),
});

const querySchema = paginationQuerySchema;

export const GET = withApi(
  async (req) => {
    const query = parseQuery(req, querySchema);
    const { page, pageSize, skip, take } = getPagination(query);

    const where: Prisma.NotificationWhereInput = {
      type: "SYSTEM",
      data: { path: ["broadcast"], equals: true },
    };

    const [rows, total] = await Promise.all([
      prisma.notification.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: "desc" },
        include: { user: { select: { username: true, name: true } } },
      }),
      prisma.notification.count({ where }),
    ]);

    const items = rows.map((row) => ({
      id: row.id,
      title: row.title,
      body: row.body,
      audience: (row.data as { audience?: string })?.audience ?? "unknown",
      createdAt: row.createdAt.toISOString(),
      user: row.user,
    }));

    return paginated(items, paginatedResult(items, total, page, pageSize).meta);
  },
  { auth: true, permissions: ["admin:settings"] },
);

export const POST = withApi(
  async (req, { auth }) => {
    const input = await parseBody(req, sendSchema);

    const userWhere: Prisma.UserWhereInput = (() => {
      switch (input.audience) {
        case "everyone":
          return { status: { not: UserStatus.DELETED } };
        case "authors":
          return {
            status: UserStatus.ACTIVE,
            OR: [
              { articles: { some: { status: ContentStatus.PUBLISHED } } },
              { books: { some: { status: ContentStatus.PUBLISHED } } },
            ],
          };
        case "subscribers":
          return {
            subscriptions: {
              some: {
                status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING] },
              },
            },
          };
      }
    })();

    const recipients = await prisma.user.findMany({
      where: userWhere,
      select: { id: true },
      take: 10_000,
    });

    let sent = 0;
    for (const recipient of recipients) {
      await prisma.notification
        .create({
          data: {
            userId: recipient.id,
            type: "SYSTEM",
            title: input.title,
            body: input.body ?? null,
            data: {
              ...(input.data ?? {}),
              broadcast: true,
              audience: input.audience,
            },
          },
        })
        .catch(() => undefined);
      sent += 1;
    }

    await prisma.auditLog.create({
      data: {
        actorId: auth!.userId,
        action: "broadcast.sent",
        targetType: "NOTIFICATION",
        targetId: input.audience,
        metadata: { audience: input.audience, recipients: sent, title: input.title },
      },
    });

    logger.info({ actor: auth!.userId, audience: input.audience, sent }, "Broadcast sent");
    return created({ broadcast: { audience: input.audience, sent } });
  },
  {
    auth: true,
    permissions: ["admin:settings"],
    rateLimit: { limit: 5, windowSeconds: 60, name: "admin:broadcast" },
  },
);
