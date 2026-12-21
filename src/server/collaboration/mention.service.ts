import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { forbidden } from "@/server/core/errors";
import { MEMBER_USER_SELECT } from "./collaboration.core";

/** Usernames are lowercase 3–30 chars (USERNAME_REGEX). @all is handled apart. */
const MENTION_REGEX = /(^|[^\w@])@([a-z0-9_]{2,30})/gi;

export function parseMentionUsernames(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(MENTION_REGEX)) {
    const name = match[2]?.toLowerCase();
    if (name && name !== "all") found.add(name);
  }
  return [...found].slice(0, 20);
}

export function hasEveryoneMention(text: string): boolean {
  return /(^|[^\w@])@all\b/i.test(text);
}

/**
 * Resolves mentions to ACTIVE workspace members only — a non-member can
 * never be mentioned into a private workspace (PRD §8.1).
 * Returns only the users not already recorded for this comment, so repeated
 * processing cannot produce duplicate notifications.
 */
export async function recordMentions(
  tx: Prisma.TransactionClient,
  input: {
    workspaceId: string;
    commentId: string;
    actorId: string;
    body: string;
    allowEveryone: boolean;
    canUseEveryone: boolean;
  },
): Promise<{ newTargets: string[]; everyoneUsed: boolean }> {
  const everyone = hasEveryoneMention(input.body);
  if (everyone && (!input.allowEveryone || !input.canUseEveryone)) {
    throw forbidden("@all is not available to you in this workspace");
  }

  const usernames = parseMentionUsernames(input.body);
  const members = await tx.workspaceMember.findMany({
    where: {
      workspaceId: input.workspaceId,
      status: "ACTIVE",
      ...(everyone
        ? {}
        : usernames.length
          ? { user: { username: { in: usernames } } }
          : { id: { in: [] } }),
    },
    select: { userId: true },
  });

  const candidates = [...new Set(members.map((m) => m.userId))].filter(
    (id) => id !== input.actorId,
  );
  if (candidates.length === 0) return { newTargets: [], everyoneUsed: everyone };

  const existing = await tx.discussionMention.findMany({
    where: { commentId: input.commentId, userId: { in: candidates } },
    select: { userId: true },
  });
  const already = new Set(existing.map((row) => row.userId));
  const newTargets = candidates.filter((id) => !already.has(id));

  if (newTargets.length > 0) {
    await tx.discussionMention.createMany({
      data: newTargets.map((userId) => ({
        workspaceId: input.workspaceId,
        commentId: input.commentId,
        userId,
      })),
      skipDuplicates: true,
    });
  }
  return { newTargets, everyoneUsed: everyone };
}

/** Autocomplete payload — workspace members only. */
export async function searchMentionables(workspaceId: string, q?: string) {
  const members = await prisma.workspaceMember.findMany({
    where: {
      workspaceId,
      status: "ACTIVE",
      ...(q
        ? {
            user: {
              OR: [
                { username: { contains: q.toLowerCase(), mode: "insensitive" } },
                { name: { contains: q, mode: "insensitive" } },
              ],
            },
          }
        : {}),
    },
    take: 10,
    orderBy: { joinedAt: "asc" },
    select: { builtinRole: true, user: { select: MEMBER_USER_SELECT } },
  });
  return members.map((m) => ({ ...m.user, role: m.builtinRole }));
}
