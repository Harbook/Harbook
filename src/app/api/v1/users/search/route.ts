import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseQuery, z } from "@/server/core/validation";
import { prisma } from "@/server/database/prisma";

const querySchema = z.object({
  q: z.string().trim().min(1).max(50),
  limit: z.coerce.number().int().min(1).max(20).default(8),
});

/**
 * GET /api/v1/users/search?q=...
 * Returns lightweight user cards for the "new conversation" autocomplete.
 */
export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const { q, limit } = parseQuery(req, querySchema);
    const term = q.toLowerCase();

    const rows = await prisma.user.findMany({
      where: {
        id: { not: auth!.userId },
        status: "ACTIVE",
        OR: [
          { username: { contains: term, mode: "insensitive" } },
          { name: { contains: term, mode: "insensitive" } },
        ],
      },
      take: limit,
      orderBy: [{ username: "asc" }],
      select: { id: true, username: true, name: true, avatarUrl: true },
    });

    return ok({ users: rows });
  },
  { auth: true },
);
