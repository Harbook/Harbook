import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams } from "@/server/core/validation";
import { attachAssetSchema } from "@/server/collaboration/collaboration-application.schemas";
import { attachAsset } from "@/server/collaboration/application.service";

type Params = { id: string };

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, attachAssetSchema);
    return created({ attachment: await attachAsset(auth!.userId, id, input.assetId, input.label) });
  },
  { auth: true, rateLimit: { limit: 20, windowSeconds: 300, name: "collab:application-attach" } },
);
