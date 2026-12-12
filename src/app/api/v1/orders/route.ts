import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { listOrders } from "@/server/marketplace/order.service";
import type { PaginationQuery } from "@/types/api.types";

const querySchema = paginationQuerySchema.extend({
  role: z.enum(["buyer", "seller"]).optional(),
  status: z.enum(["PENDING", "PAID", "FAILED", "CANCELED", "REFUNDED"]).optional(),
});

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, querySchema);

    // Explicitly construct the PaginationQuery so TypeScript knows page/pageSize
    // are not undefined (the zod defaults guarantee they have values).
    const pagination: PaginationQuery = {
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
      sort: query.sort,
      order: query.order,
    };

    const result = await listOrders(
      { ...pagination, role: query.role, status: query.status },
      {
        userId: auth!.userId,
        permissions: auth!.permissions,
      },
    );
    return paginated(result.items, result.meta);
  },
  { auth: true },
);
