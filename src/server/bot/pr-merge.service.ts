import { createLogger } from "@/server/core/logger";
import { githubApi, type GitHubPullRequest } from "./github-api.service";
import { getBotConfig } from "./bot-config.service";
import { prisma } from "@/server/database/prisma";

const logger = createLogger("bot:pr-merge");

export interface MergeResult {
  success: boolean;
  reason?: string;
}

export async function attemptAutoMerge(prNumber: number): Promise<MergeResult> {
  const botConfig = await getBotConfig();

  if (!botConfig.autoMergeEnabled) {
    return { success: false, reason: "Auto-merge is disabled" };
  }

  const pr = await githubApi.getPullRequest(prNumber);

  if (pr.state !== "open") {
    return { success: false, reason: "PR is not open" };
  }

  const hasAutoMergeLabel = pr.labels.some((label) => label.name === "auto-merge");
  const isBotPR = pr.user.login === "harbook-bot[bot]" || pr.user.login === "dependabot[bot]";

  if (!hasAutoMergeLabel && !isBotPR) {
    return { success: false, reason: "PR does not have auto-merge label and is not a bot PR" };
  }

  const reviews = await githubApi.getReviews(prNumber);
  const hasApproval = reviews.some((review) => review.state === "APPROVED");

  if (!hasApproval) {
    return { success: false, reason: "PR does not have required approvals" };
  }

  const checkRuns = await githubApi.getCheckRuns(pr.head.sha);
  const allChecksPassed = checkRuns.check_runs.every(
    (run) => run.status === "completed" && run.conclusion === "success",
  );

  if (!allChecksPassed) {
    return { success: false, reason: "Not all checks have passed" };
  }

  try {
    await githubApi.mergePullRequest(
      prNumber,
      `[AUTO-MERGE] ${pr.title}`,
      `Auto-merged by ${botConfig.name}\n\nPR #${prNumber}`,
      "squash",
    );

    await prisma.botLog.create({
      data: {
        action: "AUTO_MERGE",
        prNumber,
        status: "COMPLETED",
        metadata: { title: pr.title, author: pr.user.login },
      },
    });

    // Update PR status in DB
    await prisma.pullRequest.update({
      where: { number: prNumber },
      data: { status: "MERGED" },
    });

    logger.info({ prNumber, title: pr.title }, "PR auto-merged successfully");
    return { success: true };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Unknown error";
    logger.error({ err: error, prNumber }, "Failed to auto-merge PR");

    await prisma.botLog.create({
      data: {
        action: "AUTO_MERGE",
        prNumber,
        status: "FAILED",
        metadata: { reason },
      },
    });

    return { success: false, reason };
  }
}
