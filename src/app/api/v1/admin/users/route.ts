import type { NextRequest } from "next/server";
import { Prisma, UserStatus } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { ROLE_KEYS } from "@/config/permissions";

const querySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  status: z.enum(["ACTIVE", "PENDING", "SUSPENDED", "BANNED", "DELETED"]).optional(),
  role: z.enum(ROLE_KEYS).optional(),
  sort: z.enum(["recent", "oldest", "username", "email"]).default("recent"),
});

export const GET = withApi(
  async (req: NextRequest) => {
    const query = parseQuery(req, querySchema);
    const { page, pageSize, skip, take } = getPagination(query);

    const where: Prisma.UserWhereInput = {
      ...(query.status
        ? { status: query.status as UserStatus }
        : { status: { not: UserStatus.DELETED } }),
      ...(query.role ? { role: { key: query.role } } : {}),
      ...(query.q
        ? {
            OR: [
              { email: { contains: query.q, mode: "insensitive" as const } },
              { username: { contains: query.q, mode: "insensitive" as const } },
              { name: { contains: query.q, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const orderBy: Prisma.UserOrderByWithRelationInput = (() => {
      switch (query.sort) {
        case "oldest":
          return { createdAt: "asc" };
        case "username":
          return { username: "asc" };
        case "email":
          return { email: "asc" };
        default:
          return { createdAt: "desc" };
      }
    })();

    const [rows, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take,
        orderBy,
        include: {
          role: { select: { key: true, name: true } },
          _count: {
            select: {
              articles: true,
              books: true,
              followers: true,
              // NOTE: the relation on User is `sellerOrders` (Order @relation("OrderSeller")),
              // not `ordersAsSeller`.
              sellerOrders: true,
            },
          },
        },
      }),
      prisma.user.count({ where }),
    ]);

    const items = rows.map((user) => ({
      id: user.id,
      email: user.email,
      username: user.username,
      name: user.name,
      avatarUrl: user.avatarUrl,
      status: user.status,
      roleKey: user.role.key,
      roleName: user.role.name,
      emailVerified: user.emailVerifiedAt !== null,
      twoFactorEnabled: user.twoFactorEnabled,
      createdAt: user.createdAt.toISOString(),
      lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
      stats: {
        articles: user._count.articles,
        books: user._count.books,
        followers: user._count.followers,
        orders: user._count.sellerOrders,
      },
    }));

    return paginated(items, paginatedResult(items, total, page, pageSize).meta);
  },
  { auth: true, permissions: ["admin:users"] },
);
