import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import { notFound } from "@/server/core/errors";
import { hasPermission } from "@/config/permissions";

type Params = { id: string };

/**
 * Public DMCA case lookup.
 * - Anonymous viewers receive a redacted view (no claimant email/phone).
 * - Admins receive the full record plus target details.
 * - The claimant themselves can see their own email/phone (matched by email
 *   against the logged-in user).
 */
export const GET = withApi<Params>(async (_req: NextRequest, { auth, params }) => {
  const { id } = parseParams(params, idParamSchema);

  const dmcaCase = await prisma.dmcaCase.findUnique({
    where: { id },
    include: {
      handledBy: { select: { id: true, username: true, name: true } },
    },
  });

  if (!dmcaCase) throw notFound("DMCA case not found");

  const isAdmin = auth ? hasPermission(auth.permissions, "admin:dmca") : false;
  const user = auth
    ? await prisma.user.findUnique({ where: { id: auth.userId }, select: { email: true } })
    : null;
  const isClaimant = Boolean(
    user && user.email.toLowerCase() === dmcaCase.claimantEmail.toLowerCase(),
  );

  const publicView = {
    id: dmcaCase.id,
    targetType: dmcaCase.targetType,
    targetId: dmcaCase.targetId,
    description: dmcaCase.description,
    status: dmcaCase.status,
    originalWorkUrl: isAdmin || isClaimant ? dmcaCase.originalWorkUrl : null,
    claimantName: isAdmin || isClaimant ? dmcaCase.claimantName : null,
    claimantEmail: isAdmin || isClaimant ? dmcaCase.claimantEmail : null,
    claimantPhone: isAdmin ? dmcaCase.claimantPhone : null,
    adminNotes: isAdmin ? dmcaCase.adminNotes : null,
    handledBy: isAdmin ? dmcaCase.handledBy : null,
    resolvedAt: dmcaCase.resolvedAt?.toISOString() ?? null,
    createdAt: dmcaCase.createdAt.toISOString(),
  };

  return ok({ case: publicView, isAdmin, isClaimant });
});
