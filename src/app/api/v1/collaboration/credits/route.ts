import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseQuery } from "@/server/core/validation";
import { publicCreditsSchema } from "@/server/collaboration/collaboration-attribution.schemas";
import { listPublicCredits } from "@/server/collaboration/credit.service";

/** Public credits shown on the published book/article page. */
export const GET = withApi(
  async (req: NextRequest) => {
    const { targetType, targetId } = parseQuery(req, publicCreditsSchema);
    return ok(await listPublicCredits(targetType, targetId));
  },
  { auth: false },
);
