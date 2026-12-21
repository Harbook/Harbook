import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, paginated } from "@/server/core/response";
import { parseBody, parseQuery } from "@/server/core/validation";
import {
  createApplicationSchema,
  listApplicationsSchema,
} from "@/server/collaboration/collaboration-application.schemas";
import { createApplication, listMyApplications } from "@/server/collaboration/application.service";

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, listApplicationsSchema);
    const result = await listMyApplications(auth!.userId, query);
    return paginated(result.items, result.meta);
  },
  { auth: true },
);

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, createApplicationSchema, { maxBytes: 4_000_000 });
    return created({ application: await createApplication(auth!.userId, input) });
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 10, windowSeconds: 300, name: "collab:application-create" },
  },
);
