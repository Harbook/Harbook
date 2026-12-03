import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { listActiveCurrencies } from "@/server/marketplace/pricing.service";

/** Public read-only list of admin-enabled currencies. */
export const GET = withApi(async () => ok({ currencies: await listActiveCurrencies() }));
