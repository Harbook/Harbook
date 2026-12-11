import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";

export const GET = withApi(async (req: NextRequest) => {
  const includeInactive = req.nextUrl.searchParams.get("includeInactive") === "true";

  const categories = await prisma.category.findMany({
    where: includeInactive ? {} : { isActive: true },
    orderBy: { sortOrder: "asc" },
    include: {
      _count: {
        select: {
          articles: { where: { status: "PUBLISHED" } },
          books: { where: { status: "PUBLISHED" } },
        },
      },
    },
  });

  const items = categories.map((category) => ({
    id: category.id,
    slug: category.slug,
    name: category.name,
    description: category.description,
    coverImageUrl: category.coverImageUrl,
    parentId: category.parentId,
    sortOrder: category.sortOrder,
    isActive: category.isActive,
    articleCount: category._count.articles,
    bookCount: category._count.books,
  }));

  return ok({ categories: items });
});
