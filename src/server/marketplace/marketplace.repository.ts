import { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";

const productInclude = {
  seller: { select: { id: true, username: true, name: true, avatarUrl: true } },
  article: { select: { id: true, slug: true, title: true, access: true, status: true } },
  book: { select: { id: true, slug: true, title: true, access: true, status: true } },
} satisfies Prisma.ProductInclude;

export type ProductRecord = Prisma.ProductGetPayload<{ include: typeof productInclude }>;

const orderInclude = {
  buyer: { select: { id: true, username: true, name: true, avatarUrl: true, email: true } },
  seller: { select: { id: true, username: true, name: true, avatarUrl: true, email: true } },
  product: { select: { id: true, title: true, slug: true } },
} satisfies Prisma.OrderInclude;

export type OrderRecord = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

export const marketplaceRepository = {
  // ----------------------------- Products -----------------------------

  findProducts(
    where: Prisma.ProductWhereInput,
    skip: number,
    take: number,
    orderBy: Prisma.ProductOrderByWithRelationInput,
  ) {
    return prisma.product.findMany({ where, skip, take, orderBy, include: productInclude });
  },

  countProducts(where: Prisma.ProductWhereInput) {
    return prisma.product.count({ where });
  },

  findProductById(id: string): Promise<ProductRecord | null> {
    return prisma.product.findUnique({ where: { id }, include: productInclude });
  },

  findProductBySlug(slug: string): Promise<ProductRecord | null> {
    return prisma.product.findUnique({ where: { slug }, include: productInclude });
  },

  findProductByTarget(
    targetType: "ARTICLE" | "BOOK",
    targetId: string,
  ): Promise<ProductRecord | null> {
    return prisma.product.findFirst({
      where: targetType === "ARTICLE" ? { articleId: targetId } : { bookId: targetId },
      include: productInclude,
    });
  },

  createProduct(data: Prisma.ProductUncheckedCreateInput): Promise<ProductRecord> {
    return prisma.product.create({ data, include: productInclude });
  },

  updateProduct(id: string, data: Prisma.ProductUncheckedUpdateInput): Promise<ProductRecord> {
    return prisma.product.update({ where: { id }, data, include: productInclude });
  },

  // ----------------------------- Orders -----------------------------

  findOrders(
    where: Prisma.OrderWhereInput,
    skip: number,
    take: number,
    orderBy: Prisma.OrderOrderByWithRelationInput,
  ) {
    return prisma.order.findMany({ where, skip, take, orderBy, include: orderInclude });
  },

  countOrders(where: Prisma.OrderWhereInput) {
    return prisma.order.count({ where });
  },

  findOrderById(id: string): Promise<OrderRecord | null> {
    return prisma.order.findUnique({ where: { id }, include: orderInclude });
  },

  updateOrder(id: string, data: Prisma.OrderUncheckedUpdateInput): Promise<OrderRecord> {
    return prisma.order.update({ where: { id }, data, include: orderInclude });
  },
};
