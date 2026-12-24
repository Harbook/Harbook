import { createLogger } from "@/server/core/logger";

const logger = createLogger("feed:ranking");

/**
 * Lightweight feed-ranking function used by the hybrid feed service.
 *
 * Score = recency + engagement + affinity + novelty
 *
 * Recency decays with a half-life of ~6 hours; engagement is logarithmic so a
 * post with 1000 likes isn't 1000× heavier than one with 1 like; affinity
 * rewards authors the reader interacts with frequently; novelty boosts new
 * authors the reader hasn't seen before.
 */

const RECENCY_HALF_LIFE_HOURS = 6;
// const LOG_BASE = 10;
const DEFAULT_AFFINITY = 1.0;
const DEFAULT_NOVELTY = 0.0;

export interface RankInput {
  publishedAt: Date | string;
  likes: number;
  comments: number;
  shares: number;
  /** Higher = reader has interacted with this author more often. */
  affinity?: number;
  /** Higher = reader has not seen this author's content recently. */
  novelty?: number;
}

export function rankScore(input: RankInput): number {
  const published =
    typeof input.publishedAt === "string" ? new Date(input.publishedAt) : input.publishedAt;
  const ageHours = Math.max(0, (Date.now() - published.getTime()) / 3_600_000);

  const recency = Math.pow(0.5, ageHours / RECENCY_HALF_LIFE_HOURS);

  const engagement =
    Math.log10(1 + input.likes) +
    1.6 * Math.log10(1 + input.comments) +
    2.4 * Math.log10(1 + input.shares);

  const affinity = input.affinity ?? DEFAULT_AFFINITY;
  const novelty = input.novelty ?? DEFAULT_NOVELTY;

  const score = recency * (1 + engagement) * affinity + novelty;

  if (Number.isNaN(score) || !Number.isFinite(score)) {
    logger.warn({ input }, "Rank score is not finite — returning 0");
    return 0;
  }
  return score;
}

/**
 * Pre-sorts a list of posts for a specific reader. Uses the author affinity
 * map (authorId → weight) and the novelty set (authorId) passed in by the
 * caller.
 */
export function rankPosts<
  T extends {
    publishedAt: Date | string;
    likeCount: number;
    commentCount: number;
    shareCount: number;
    authorId: string;
  },
>(posts: T[], context: { affinityByAuthor: Map<string, number>; novelAuthors?: Set<string> }): T[] {
  const ranked = posts.map((post) => ({
    post,
    score: rankScore({
      publishedAt: post.publishedAt,
      likes: post.likeCount,
      comments: post.commentCount,
      shares: post.shareCount,
      affinity: context.affinityByAuthor.get(post.authorId),
      novelty: context.novelAuthors?.has(post.authorId) ? 1.5 : 0,
    }),
  }));

  ranked.sort((a, b) => b.score - a.score);
  return ranked.map((entry) => entry.post);
}
