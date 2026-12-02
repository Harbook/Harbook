import { createLogger } from "@/server/core/logger";
import { createHmac, timingSafeEqual } from "crypto";
import { env } from "@/config/env";
import { githubApi, type GitHubPullRequest } from "./github-api.service";
import { prisma } from "@/server/database/prisma";
import { getBotConfig } from "./bot-config.service";

const logger = createLogger("bot:github-webhook");

export interface WebhookEvent {
  action: string;
  pull_request?: {
    number: number;
    title: string;
    body: string;
    user: { login: string };
    head: { sha: string };
    labels: Array<{ name: string }>;
  };
  check_suite?: {
    head_sha: string;
    conclusion: string;
  };
  repository: {
    name: string;
    owner: { login: string };
  };
}

export function verifyWebhookSignature(
  payload: string,
  signature: string,
): boolean {
  const secret = env.GITHUB_WEBHOOK_SECRET;
  if (!secret) return false;

  const hmac = createHmac("sha256", secret);
  const digest = `sha256=${hmac.update(payload).digest("hex")}`;
  
  try {
    return timingSafeEqual(
      Buffer.from(signature),
      Buffer.from(digest),
    );
  } catch {
    return false;
  }
}

export async function handleWebhookEvent(event: WebhookEvent): Promise<void> {
  const botConfig = await getBotConfig();
  
  if (!botConfig.enabled) {
    logger.info("Bot is disabled, skipping webhook");
    return;
  }

  try {
    if (event.action === "opened" || event.action === "synchronize") {
      await handlePullRequestEvent(event, botConfig);
    } else if (event.action === "completed") {
      await handleCheckSuiteEvent(event, botConfig);
    }
  } catch (error) {
    logger.error({ err: error, event }, "Failed to handle webhook event");
  }
}

async function handlePullRequestEvent(
  event: WebhookEvent,
  botConfig: Awaited<ReturnType<typeof getBotConfig>>,
): Promise<void> {
  if (!event.pull_request || !botConfig.autoReviewEnabled) return;

  const prNumber = event.pull_request.number;
  const pr = await githubApi.getPullRequest(prNumber);

  logger.info({ prNumber, title: pr.title }, "Processing PR");

  // Save PR to DB for tracking
  await prisma.pullRequest.upsert({
    where: { number: prNumber },
    update: {
      title: pr.title,
      headSha: pr.head.sha,
      status: "OPEN",
      labels: pr.labels.map((l) => l.name),
    },
    create: {
      number: prNumber,
      title: pr.title,
      author: pr.user.login,
      headSha: pr.head.sha,
      baseRef: pr.base.ref,
      headRef: pr.head.ref,
      status: "OPEN",
      labels: pr.labels.map((l) => l.name),
    },
  });

  await prisma.botLog.create({
    data: {
      action: "PR_REVIEW",
      prNumber,
      status: "PROCESSING",
      metadata: { title: pr.title, author: pr.user.login },
    },
  });

  const reviewBody = generateReviewComment(pr, botConfig);
  await githubApi.createComment(prNumber, reviewBody);

  await prisma.botLog.updateMany({
    where: { prNumber, status: "PROCESSING" },
    data: { status: "COMPLETED" },
  });
}

async function handleCheckSuiteEvent(
  event: WebhookEvent,
  botConfig: Awaited<ReturnType<typeof getBotConfig>>,
): Promise<void> {
  if (!event.check_suite || !botConfig.autoMergeEnabled) return;

  const sha = event.check_suite.head_sha;
  const conclusion = event.check_suite.conclusion;

  if (conclusion !== "success") {
    logger.info({ sha, conclusion }, "Check suite not successful, skipping merge");
    return;
  }

  const checkRuns = await githubApi.getCheckRuns(sha);
  const allPassed = checkRuns.check_runs.every(
    (run) => run.conclusion === "success",
  );

  if (!allPassed) {
    logger.info({ sha }, "Not all checks passed, skipping merge");
    return;
  }

  const prs = await prisma.pullRequest.findMany({
    where: { headSha: sha, status: "OPEN" },
  });

  for (const pr of prs) {
    const hasAutoMergeLabel = pr.labels.includes("auto-merge");
    const isBotPR = pr.author === "harbook-bot[bot]" || pr.author === "dependabot[bot]";

    if (hasAutoMergeLabel || isBotPR) {
      await githubApi.mergePullRequest(
        pr.number,
        `[AUTO-MERGE] ${pr.title}`,
        `Auto-merged by Harbook Bot\n\nPR #${pr.number}`,
        "squash",
      );

      await prisma.botLog.create({
        data: {
          action: "AUTO_MERGE",
          prNumber: pr.number,
          status: "COMPLETED",
          metadata: { sha, conclusion },
        },
      });

      // Update PR status
      await prisma.pullRequest.update({
        where: { number: pr.number },
        data: { status: "MERGED" },
      });

      logger.info({ prNumber: pr.number }, "PR auto-merged");
    }
  }
}

function generateReviewComment(
  pr: GitHubPullRequest,
  botConfig: Awaited<ReturnType<typeof getBotConfig>>,
): string {
  const template = botConfig.reviewTemplate
    .replace("{{botName}}", botConfig.name)
    .replace("{{results}}", "All checks passed ✅");

  return template;
}