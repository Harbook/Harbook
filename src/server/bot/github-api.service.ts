import { createLogger } from "@/server/core/logger";
import { getInstallationToken, isAppAuthConfigured } from "./github-app-auth.service";

const logger = createLogger("bot:github-api");

export interface GitHubUser {
  login: string;
  id: number;
  avatar_url: string;
  type: string;
}

export interface GitHubPullRequest {
  number: number;
  title: string;
  body: string;
  state: string;
  user: GitHubUser;
  head: { sha: string; ref: string };
  base: { ref: string };
  labels: Array<{ name: string }>;
  created_at: string;
  updated_at: string;
}

export interface GitHubReview {
  id: number;
  user: GitHubUser;
  body: string;
  state: string;
  submitted_at: string;
}

export interface GitHubComment {
  id: number;
  user: GitHubUser;
  body: string;
  created_at: string;
}

export interface GitHubCheckRun {
  name: string;
  status: string;
  conclusion: string | null;
  output?: { title?: string | null; summary?: string | null };
}

export class GitHubAPIService {
  private readonly baseUrl = "https://api.github.com";

  // Configuration is resolved lazily so importing this module never throws
  // during `next build` when environment variables are absent.
  private get owner(): string {
    return process.env.GITHUB_REPO_OWNER ?? "";
  }

  private get repo(): string {
    return process.env.GITHUB_REPO_NAME ?? "";
  }

  private assertConfigured(): void {
    if (!this.owner || !this.repo) {
      throw new Error(
        "GitHub bot is not configured: set GITHUB_REPO_OWNER and GITHUB_REPO_NAME",
      );
    }
  }

  /** Prefers the App installation token so actions carry the bot identity. */
  private async resolveAuth(): Promise<string> {
    if (isAppAuthConfigured()) {
      const installationToken = await getInstallationToken();
      if (installationToken) return `Bearer ${installationToken}`;
    }

    const staticToken = process.env.GITHUB_TOKEN;
    if (!staticToken) {
      throw new Error(
        "No GitHub credentials: configure GITHUB_APP_ID + GITHUB_APP_PRIVATE_KEY, or GITHUB_TOKEN",
      );
    }

    logger.warn("Using static GITHUB_TOKEN; actions will not show the bot identity");
    return `Bearer ${staticToken}`;
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    this.assertConfigured();
    const authorization = await this.resolveAuth();
    const url = `${this.baseUrl}${endpoint}`;

    try {
      const response = await fetch(url, {
        ...options,
        headers: {
          Authorization: authorization,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "Content-Type": "application/json",
          ...options.headers,
        },
      });

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`GitHub API error: ${response.status} - ${error}`);
      }

      if (response.status === 204) return undefined as T;
      return response.json() as Promise<T>;
    } catch (error) {
      logger.error({ err: error, endpoint }, "GitHub API request failed");
      throw error;
    }
  }

  async getPullRequest(prNumber: number): Promise<GitHubPullRequest> {
    return this.request<GitHubPullRequest>(
      `/repos/${this.owner}/${this.repo}/pulls/${prNumber}`,
    );
  }

  async createComment(prNumber: number, body: string): Promise<GitHubComment> {
    return this.request<GitHubComment>(
      `/repos/${this.owner}/${this.repo}/issues/${prNumber}/comments`,
      { method: "POST", body: JSON.stringify({ body }) },
    );
  }

  /** Creates or updates a single marked comment instead of posting duplicates. */
  async upsertStickyComment(
    prNumber: number,
    marker: string,
    body: string,
  ): Promise<GitHubComment> {
    const marked = body.includes(marker) ? body : `${marker}\n${body}`;

    const comments = await this.request<GitHubComment[]>(
      `/repos/${this.owner}/${this.repo}/issues/${prNumber}/comments?per_page=100`,
    );

    const existing = comments.find((c) => c.body?.includes(marker));
    if (!existing) return this.createComment(prNumber, marked);

    return this.request<GitHubComment>(
      `/repos/${this.owner}/${this.repo}/issues/comments/${existing.id}`,
      { method: "PATCH", body: JSON.stringify({ body: marked }) },
    );
  }

  async createReview(
    prNumber: number,
    body: string,
    event: "APPROVE" | "REQUEST_CHANGES" | "COMMENT",
  ): Promise<GitHubReview> {
    return this.request<GitHubReview>(
      `/repos/${this.owner}/${this.repo}/pulls/${prNumber}/reviews`,
      { method: "POST", body: JSON.stringify({ body, event }) },
    );
  }

  async mergePullRequest(
    prNumber: number,
    commitTitle: string,
    commitMessage: string,
    mergeMethod: "merge" | "squash" | "rebase" = "squash",
  ): Promise<void> {
    await this.request(
      `/repos/${this.owner}/${this.repo}/pulls/${prNumber}/merge`,
      {
        method: "PUT",
        body: JSON.stringify({
          commit_title: commitTitle,
          commit_message: commitMessage,
          merge_method: mergeMethod,
        }),
      },
    );
  }

  async addLabels(prNumber: number, labels: string[]): Promise<void> {
    await this.request(`/repos/${this.owner}/${this.repo}/issues/${prNumber}/labels`, {
      method: "POST",
      body: JSON.stringify({ labels }),
    });
  }

  async removeLabel(prNumber: number, label: string): Promise<void> {
    await this.request(
      `/repos/${this.owner}/${this.repo}/issues/${prNumber}/labels/${encodeURIComponent(label)}`,
      { method: "DELETE" },
    );
  }

  async getCheckRuns(sha: string): Promise<{ check_runs: GitHubCheckRun[] }> {
    return this.request(`/repos/${this.owner}/${this.repo}/commits/${sha}/check-runs`);
  }

  async getReviews(prNumber: number): Promise<GitHubReview[]> {
    return this.request<GitHubReview[]>(
      `/repos/${this.owner}/${this.repo}/pulls/${prNumber}/reviews`,
    );
  }
}

export const githubApi = new GitHubAPIService();