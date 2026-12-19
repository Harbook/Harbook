import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created } from "@/server/core/response";
import {
  emailSchema,
  parseBody,
  passwordSchema,
  usernameSchema,
  z,
} from "@/server/core/validation";
import { register } from "@/server/auth/auth.service";
import { setAuthCookies } from "@/server/auth/session.service";

const registerSchema = z.object({
  email: emailSchema,
  username: usernameSchema,
  password: passwordSchema,
  name: z.string().trim().min(1).max(100).optional(),
  locale: z.enum(["en", "ar"]).optional(),
});

export const POST = withApi(
  async (req: NextRequest, { ip, userAgent }) => {
    const input = await parseBody(req, registerSchema);
    const { user, tokens } = await register(input, {
      ipAddress: ip,
      userAgent,
      rememberMe: true,
    });
    const response = created({ user, tokens });
    setAuthCookies(response, tokens, true);
    return response;
  },
  { rateLimit: { limit: 5, windowSeconds: 60, name: "auth:register" } },
);
