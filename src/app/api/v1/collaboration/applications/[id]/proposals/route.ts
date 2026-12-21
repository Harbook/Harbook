import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, parseQuery, z } from "@/server/core/validation";
import { addProposalSchema } from "@/server/collaboration/collaboration-application.schemas";
import { addProposalVersion, getProposalVersion } from "@/server/collaboration/application.service";

type Params = { id: string };
const versionQuery = z.object({ version: z.coerce.number().int().min(1).max(1000) });

export const GET = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const { version } = parseQuery(req, versionQuery);
    return ok({ proposal: await getProposalVersion(auth!.userId, id, version) });
  },
  { auth: true },
);

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, addProposalSchema, { maxBytes: 4_000_000 });
    return created({ proposal: await addProposalVersion(auth!.userId, id, input) });
  },
  { auth: true, rateLimit: { limit: 30, windowSeconds: 300, name: "collab:proposal-version" } },
);
