import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { notFound } from "@/server/core/errors";
import { processDocument } from "@/server/editor/document.service";
import {
  buildMergedDocument,
  threeWayMerge,
  type ConflictDescriptor,
  type MergePlan,
  type TiptapNode,
} from "./merge-diff";

export interface BranchTarget {
  kind: "CHAPTER" | "ARTICLE";
  id: string;
  title: string;
  content: Prisma.JsonValue;
  updatedAt: Date;
  bookId: string | null;
}

/** Resolves the live main-version document a branch proposes changes to. */
export async function loadBranchTarget(branch: {
  chapterId: string | null;
  articleId: string | null;
}): Promise<BranchTarget> {
  if (branch.chapterId) {
    const chapter = await prisma.chapter.findUnique({
      where: { id: branch.chapterId },
      select: { id: true, title: true, content: true, updatedAt: true, bookId: true },
    });
    if (!chapter) throw notFound("Chapter not found");
    return { kind: "CHAPTER", ...chapter, bookId: chapter.bookId };
  }
  const article = await prisma.article.findUnique({
    where: { id: branch.articleId! },
    select: { id: true, title: true, content: true, updatedAt: true },
  });
  if (!article) throw notFound("Article not found");
  return { kind: "ARTICLE", ...article, bookId: null };
}

export async function computeMergePlan(branch: {
  chapterId: string | null;
  articleId: string | null;
  baseContent: Prisma.JsonValue;
  content: Prisma.JsonValue;
}): Promise<{
  plan: MergePlan;
  target: BranchTarget;
  targetChanged: (baseUpdatedAt: Date) => boolean;
}> {
  const target = await loadBranchTarget(branch);
  const plan = threeWayMerge(branch.baseContent, target.content, branch.content);
  return {
    plan,
    target,
    targetChanged: (baseUpdatedAt) => target.updatedAt.getTime() !== baseUpdatedAt.getTime(),
  };
}

/** Sanitizes a manually combined block before it can reach the database. */
export function sanitizeSingleNode(node: unknown): TiptapNode {
  const processed = processDocument({ type: "doc", content: [node] });
  const first = (processed.content.content ?? [])[0];
  return (first ?? { type: "paragraph" }) as TiptapNode;
}

export function resolvePlan(
  plan: MergePlan,
  resolutions: Array<{
    blockKey: string;
    resolution: "UNRESOLVED" | "TAKE_OURS" | "TAKE_THEIRS" | "MANUAL";
    resolvedNode: Prisma.JsonValue | null;
  }>,
): { content: TiptapNode; unresolved: string[] } {
  const map = new Map(resolutions.map((row) => [row.blockKey, row]));
  return buildMergedDocument(plan, (conflict: ConflictDescriptor) => {
    const row = map.get(conflict.blockKey);
    if (!row) return null;
    if (row.resolution === "TAKE_OURS") return conflict.oursNode;
    if (row.resolution === "TAKE_THEIRS") return conflict.theirsNode;
    if (row.resolution === "MANUAL" && row.resolvedNode) {
      return sanitizeSingleNode(row.resolvedNode);
    }
    return null;
  });
}
