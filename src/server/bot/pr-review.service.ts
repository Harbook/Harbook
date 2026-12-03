import { createLogger } from "@/server/core/logger";
import { githubApi } from "./github-api.service";
import { getBotConfig } from "./bot-config.service";
import { prisma } from "@/server/database/prisma";

const logger = createLogger("bot:pr-review");

/**
 * Aggregates check results produced by GitHub Actions for the PR head commit.
 * Static analysis never runs inside the application process: executing build
 * tooling in a serverless runtime is unsafe and would inspect deployed code
 * rather than the pull request contents.
 */

const REVIEW_MARKER = "<!-- harbook-bot-review -->";
const SELF_CHECK_PATTERN = /harbook bot/i;

export interface ReviewResult {
  passed: boolean;
  pending: boolean;
  totalChecks: number;
  failedChecks: string[];
  pendingChecks: string[];
  lintErrors: number;
  typeErrors: number;
  testResults: { passed: number; failed: number };
  coverage: number;
  securityIssues: number;
}

function classify(name: string): "lint" | "type" | "test" | "security" | "other" {
  const n = name.toLowerCase();
  if (n.includes("lint") || n.includes("eslint") || n.includes("quality")) return "lint";
  if (n.includes("type") || n.includes("tsc")) return "type";
  if (n.includes("test") || n.includes("vitest") || n.includes("e2e")) return "test";
  if (n.includes("security") || n.includes("trivy") || n.includes("audit") || n.includes("codeql"))
    return "security";
  return "other";
}

export async function reviewPullRequest(prNumber: number): Promise<ReviewResult> {
  const startedAt = Date.now();
  const botConfig = await getBotConfig();
  const pr = await githubApi.getPullRequest(prNumber);

  logger.info({ prNumber, sha: pr.head.sha }, "Aggregating PR check results");

  const { check_runs } = await githubApi.getCheckRuns(pr.head.sha);

  // Ignore the bot's own checks to avoid self-referential conclusions.
  const relevant = check_runs.filter((run) => !SELF_CHECK_PATTERN.test(run.name));

  const failedChecks = relevant
    .filter(
      (r) =>
        r.status === "completed" &&
        r.conclusion !== "success" &&
        r.conclusion !== "skipped" &&
        r.conclusion !== "neutral",
    )
    .map((r) => r.name);

  const pendingChecks = relevant.filter((r) => r.status !== "completed").map((r) => r.name);

  const countFailed = (kind: ReturnType<typeof classify>) =>
    failedChecks.filter((name) => classify(name) === kind).length;

  const result: ReviewResult = {
    passed: relevant.length > 0 && failedChecks.length === 0 && pendingChecks.length === 0,
    pending: pendingChecks.length > 0,
    totalChecks: relevant.length,
    failedChecks,
    pendingChecks,
    lintErrors: countFailed("lint"),
    typeErrors: countFailed("type"),
    testResults: {
      passed: relevant.filter((r) => classify(r.name) === "test" && r.conclusion === "success")
        .length,
      failed: countFailed("test"),
    },
    coverage: extractCoverage(relevant),
    securityIssues: countFailed("security"),
  };

  const body = generateReviewBody(result, botConfig, pr.head.sha);
  await githubApi.upsertStickyComment(prNumber, REVIEW_MARKER, body);

  // Never approve while checks are still running, and never approve bot PRs.
  const isBotAuthor = pr.user.login.endsWith("[bot]");
  if (!result.pending && relevant.length > 0 && !isBotAuthor) {
    const event = result.passed ? "APPROVE" : "REQUEST_CHANGES";
    try {
      await githubApi.createReview(prNumber, body, event);
      if (result.passed) await githubApi.addLabels(prNumber, ["ready-to-merge"]);
    } catch (error) {
      logger.warn({ err: error, prNumber }, "Review submission fell back to comment only");
    }
  }

  await prisma.botLog.create({
    data: {
      action: "PR_REVIEW",
      prNumber,
      status: result.pending ? "PROCESSING" : result.passed ? "COMPLETED" : "FAILED",
      metadata: {
        sha: pr.head.sha,
        totalChecks: result.totalChecks,
        failedChecks: result.failedChecks,
        duration: Date.now() - startedAt,
      },
    },
  });

  return result;
}

/** Reads a coverage percentage from a check run summary when one is published. */
function extractCoverage(
  runs: Array<{ name: string; output?: { summary?: string | null } }>,
): number {
  for (const run of runs) {
    const summary = run.output?.summary;
    if (!summary) continue;
    const match = /coverage[^0-9]{0,20}(\d{1,3}(?:\.\d+)?)\s*%/i.exec(summary);
    if (match) return Number(match[1]);
  }
  return 0;
}

function generateReviewBody(
  result: ReviewResult,
  botConfig: Awaited<ReturnType<typeof getBotConfig>>,
  sha: string,
): string {
  const icon = (n: number) => (n === 0 ? "✅" : "❌");
  let body = `## 🤖 ${botConfig.name} Review Report\n\n`;
  body += `Commit: \`${sha.slice(0, 7)}\`\n\n`;

  if (result.pending) {
    body += `⏳ **Checks still running** (${result.pendingChecks.length} pending)\n\n`;
  } else if (result.totalChecks === 0) {
    body += `⚠️ **No check runs found for this commit yet.**\n\n`;
  } else if (result.passed) {
    body += `✅ **All ${result.totalChecks} checks passed.**\n\n`;
  } else {
    body += `❌ **${result.failedChecks.length} of ${result.totalChecks} checks failed.**\n\n`;
  }

  body += `| Area | Result |\n|---|---|\n`;
  body += `| Code quality | ${icon(result.lintErrors)} ${result.lintErrors} failing |\n`;
  body += `| Type safety | ${icon(result.typeErrors)} ${result.typeErrors} failing |\n`;
  body += `| Tests | ${icon(result.testResults.failed)} ${result.testResults.failed} failing |\n`;
  body += `| Security | ${icon(result.securityIssues)} ${result.securityIssues} failing |\n\n`;

  if (result.coverage > 0) {
    const ok = result.coverage >= botConfig.coverageThreshold;
    body += `Coverage: ${result.coverage.toFixed(1)}% (threshold ${botConfig.coverageThreshold}%) ${ok ? "✅" : "❌"}\n\n`;
  }

  if (result.failedChecks.length > 0) {
    body += `<details><summary>Failing checks</summary>\n\n`;
    body += result.failedChecks.map((n) => `- ${n}`).join("\n");
    body += `\n</details>\n\n`;
  }

  body += `---\n*Automated review by ${botConfig.name}*`;
  return body;
}
