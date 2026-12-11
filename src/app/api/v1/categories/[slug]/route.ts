import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { slugParamSchema, parseParams } from "@/server/core/validation";
import { notFound } from "@/server/core/errors";

type Params = { slug: string };

export const GET = withApi<Params>(async (req: NextRequest, { params }) => {
  const { slug } = parseParams(params, slugParamSchema);

  const category = await prisma.category.findUnique({
    where: { slug },
    include: {
      parent: { select: { id: true, slug: true, name: true } },
      children: {
        where: { isActive: true },
        orderBy: { sortOrder: "asc" },
        include: {
          _count: {
            select: {
              articles: { where: { status: "PUBLISHED" } },
              books: { where: { status: "PUBLISHED" } },
            },
          },
        },
      },
      _count: {
        select: {
          articles: { where: { status: "PUBLISHED" } },
          books: { where: { status: "PUBLISHED" } },
        },
      },
    },
  });

  if (!category || !category.isActive) throw notFound("Category not found");

  return ok({
    category: {
      id: category.id,
      slug: category.slug,
      name: category.name,
      description: category.description,
      coverImageUrl: category.coverImageUrl,
      parent: category.parent,
      children: category.children.map((child) => ({
        id: child.id,
        slug: child.slug,
        name: child.name,
        articleCount: child._count.articles,
        bookCount: child._count.books,
      })),
      articleCount: category._count.articles,
      bookCount: category._count.books,
    },
  });
});
