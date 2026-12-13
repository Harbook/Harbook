import { createPrivateKey, createSign } from "crypto";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("bot:github-app-auth");

/**
 * GitHub App authentication.
 *
 * Exchanges the App private key (RS256 JWT) for a short-lived installation
 * access token. Any GitHub API call made with that token is attributed to
 * the App identity (harbook-bot[bot]) including its logo.
 *
 * Required environment variables:
 *   GITHUB_APP_ID
 *   GITHUB_APP_PRIVATE_KEY       - full PEM contents (literal \n accepted)
 *   GITHUB_APP_INSTALLATION_ID   - optional; auto-discovered when absent
 */

const API_BASE = "https://api.github.com";
const API_VERSION = "2022-11-28";

// Refresh five minutes before actual expiry to avoid mid-request expiration.
const REFRESH_MARGIN_MS = 5 * 60 * 1000;

interface CachedToken {
  token: string;
  expiresAt: number;
}

let cachedToken: CachedToken | null = null;
let cachedInstallationId: string | null = null;
let cachedBotLogin: string | null = null;
let cachedBotUserId: number | null = null;

function readAppId(): string | undefined {
  return process.env.GITHUB_APP_ID?.trim() || undefined;
}

function readPrivateKey(): string | undefined {
  const raw = process.env.GITHUB_APP_PRIVATE_KEY;
  if (!raw) return undefined;
  // Secrets are often stored with escaped newlines.
  return raw.replace(/\\n/g, "\n").trim();
}

export function isAppAuthConfigured(): boolean {
  return Boolean(readAppId() && readPrivateKey());
}

function base64url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

/** Builds a signed RS256 JWT valid for GitHub App authentication. */
function createAppJwt(appId: string, pem: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64url(
    JSON.stringify({
      iat: now - 60, // tolerate clock drift
      exp: now + 540, // GitHub allows a maximum of 10 minutes
      iss: appId,
    }),
  );

  const signingInput = `${header}.${payload}`;
  const signer = createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();

  // createPrivateKey accepts both PKCS#1 and PKCS#8 PEM formats.
  const signature = signer.sign(createPrivateKey(pem)).toString("base64url");
  return `${signingInput}.${signature}`;
}

/**
 * CHANGE (security/ssrf): whitelist the shape of repository-scoped paths.
 *
 * The webhook payload (owner/repo) flows through this function before being
 * concatenated into the fetch URL. Without validation an attacker could
 * inject `@evil.com/` or `/../` and redirect the request to an arbitrary
 * host. We only accept paths that:
 *   1. start with `/`,
 *   2. contain only URL-safe characters,
 *   3. have no `..` segments,
 *   4. have no `@` (prevents `https://api.github.com@evil`),
 *   5. have no double slashes.
 */
const SAFE_PATH_PATTERN = /^\/[A-Za-z0-9._~:/?#\[\]@!$&'()*+,;=\-]+$/;

function validateApiPath(path: string): string {
  if (typeof path !== "string" || path.length === 0) {
    throw new Error("GitHub API path must be a non-empty string");
  }
  if (!path.startsWith("/")) {
    throw new Error(`GitHub API path must start with "/": ${path}`);
  }
  if (path.includes("..")) {
    throw new Error(`GitHub API path must not contain "..": ${path}`);
  }
  if (path.includes("//")) {
    throw new Error(`GitHub API path must not contain "//": ${path}`);
  }
  if (!SAFE_PATH_PATTERN.test(path)) {
    throw new Error(`GitHub API path contains unsafe characters: ${path}`);
  }
  return path;
}

/**
 * CHANGE (security/ssrf): `encodeURIComponent` the owner/repo segments so
 * webhook payloads can never break out of their path position.
 */
export function repoPath(
  owner: string,
  repo: string,
  suffix: string,
): string {
  const safeOwner = encodeURIComponent(owner.trim());
  const safeRepo = encodeURIComponent(repo.trim());
  if (!safeOwner || !safeRepo) {
    throw new Error("Repository owner and name are required");
  }
  const safeSuffix = suffix.startsWith("/") ? suffix : `/${suffix}`;
  return validateApiPath(`/repos/${safeOwner}/${safeRepo}${safeSuffix}`);
}

export async function appRequest<T>(path: string, jwt: string, init?: RequestInit): Promise<T> {
  const safePath = validateApiPath(path);
  const response = await fetch(`${API_BASE}${safePath}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${jwt}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": API_VERSION,
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`GitHub App auth failed (${response.status}): ${detail}`);
  }

  return response.json() as Promise<T>;
}

/** Resolves the installation ID, discovering it from the repository when needed. */
async function resolveInstallationId(jwt: string): Promise<string> {
  const explicit = process.env.GITHUB_APP_INSTALLATION_ID?.trim();
  if (explicit) return explicit;
  if (cachedInstallationId) return cachedInstallationId;

  const owner = process.env.GITHUB_REPO_OWNER;
  const repo = process.env.GITHUB_REPO_NAME;
  if (!owner || !repo) {
    throw new Error(
      "Set GITHUB_APP_INSTALLATION_ID, or GITHUB_REPO_OWNER and GITHUB_REPO_NAME for auto-discovery",
    );
  }

  const installation = await appRequest<{ id: number }>(
    repoPath(owner, repo, "/installation"),
    jwt,
  );
  cachedInstallationId = String(installation.id);
  logger.info({ installationId: cachedInstallationId }, "Resolved App installation");
  return cachedInstallationId;
}

/**
 * Returns a valid installation token, or null when App auth is not configured.
 * Callers should fall back to a static token only when null is returned.
 */
export async function getInstallationToken(): Promise<string | null> {
  if (!isAppAuthConfigured()) return null;

  if (cachedToken && cachedToken.expiresAt - REFRESH_MARGIN_MS > Date.now()) {
    return cachedToken.token;
  }

  const appId = readAppId()!;
  const pem = readPrivateKey()!;

  try {
    const jwt = createAppJwt(appId, pem);
    const installationId = await resolveInstallationId(jwt);
    const result = await appRequest<{ token: string; expires_at: string }>(
      validateApiPath(`/app/installations/${encodeURIComponent(installationId)}/access_token`),
      jwt,
      { method: "POST" },
    );

    cachedToken = {
      token: result.token,
      expiresAt: new Date(result.expires_at).getTime(),
    };

    logger.debug({ expiresAt: result.expires_at }, "Issued installation token");
    return cachedToken.token;
  } catch (error) {
    logger.error({ err: error }, "Failed to mint installation token");
    cachedToken = null;
    throw error;
  }
}

/** Resolves the bot account login and numeric user ID from GitHub. */
export async function getBotIdentity(): Promise<{ login: string; userId: number } | null> {
  if (!isAppAuthConfigured()) return null;
  if (cachedBotLogin && cachedBotUserId) {
    return { login: cachedBotLogin, userId: cachedBotUserId };
  }

  const slug = process.env.GITHUB_APP_SLUG?.trim() || "harbook-bot";
  const token = await getInstallationToken();
  if (!token) return null;

  const response = await fetch(
    `${API_BASE}${validateApiPath(`/users/${encodeURIComponent(`${slug}[bot]`)}`)}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": API_VERSION,
      },
    },
  );

  if (!response.ok) return null;

  const user = (await response.json()) as { login: string; id: number };
  cachedBotLogin = user.login;
  cachedBotUserId = user.id;
  return { login: user.login, userId: user.id };
}

/**
 * Commit author string that links commits to the bot avatar.
 * Format required by GitHub: {userId}+{login}@users.noreply.github.com
 */
export async function getBotCommitIdentity(): Promise<{ name: string; email: string }> {
  const identity = await getBotIdentity();
  const name = process.env.GITHUB_APP_SLUG?.trim() || "harbook-bot";

  if (!identity) {
    return { name: "Harbook Bot", email: "harbook-bot@users.noreply.github.com" };
  }

  return {
    name: "Harbook Bot",
    email: `${identity.userId}+${identity.login}@users.noreply.github.com`,
  };
}

/**
 * Performs a repository-scoped GitHub API call using the installation token.
 * Use this for repo endpoints (check runs, comments, reviews, labels).
 * The JWT-based appRequest above is only valid for /app/* endpoints.
 */
export async function appApiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await getInstallationToken();
  if (!token) {
    throw new Error("GitHub App auth is not configured; cannot call repository endpoints");
  }

  const safePath = validateApiPath(path);

  const response = await fetch(`${API_BASE}${safePath}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": API_VERSION,
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`GitHub App API error (${response.status}): ${detail}`);
  }

  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function invalidateAppTokenCache(): void {
  cachedToken = null;
  cachedInstallationId = null;
  cachedBotLogin = null;
  cachedBotUserId = null;
}