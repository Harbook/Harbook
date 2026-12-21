import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { getBranding } from "@/server/branding/branding.service";

/** Public branding used by the shell, metadata and PWA manifest. */
export const GET = withApi(async () => {
  const branding = await getBranding();
  return ok(
    { branding },
    { headers: { "cache-control": "public, max-age=60, stale-while-revalidate=300" } },
  );
});
