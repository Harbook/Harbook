import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("calls:turn-credentials");

interface CloudflareIceServersResponse {
  iceServers?: Array<{
    urls: string | string[];
    username?: string;
    credential?: string;
  }>;
}

/**
 * POST /api/v1/calls/turn-credentials
 *
 * Generates short-lived Cloudflare TURN credentials for the authenticated
 * user. The TURN key secret stays on the server and is never exposed.
 *
 * Returns an array shaped for RTCIceServer (STUN + TURN).
 */
export const POST = withApi(
  async (_req: NextRequest) => {
    const keyId = process.env.CLOUDFLARE_TURN_KEY_ID;
    const keySecret = process.env.CLOUDFLARE_TURN_KEY_SECRET;

    if (!keyId || !keySecret) {
      // No TURN configured — client falls back to STUN only.
      return ok({ iceServers: [] });
    }

    try {
      const response = await fetch(
        `https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${keySecret}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ ttl: 3600 }), // 1 hour
        },
      );

      if (!response.ok) {
        const text = await response.text();
        logger.warn(
          { status: response.status, body: text.slice(0, 300) },
          "Cloudflare TURN credential generation failed",
        );
        return ok({ iceServers: [] });
      }

      const data = (await response.json()) as CloudflareIceServersResponse;

      return ok({ iceServers: data.iceServers ?? [] });
    } catch (error) {
      logger.warn({ err: error }, "TURN credential request failed");
      return ok({ iceServers: [] });
    }
  },
  { auth: true, rateLimit: { limit: 60, windowSeconds: 60, name: "calls:turn-creds" } },
);
