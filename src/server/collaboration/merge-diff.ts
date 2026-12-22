/**
 * Content-aware block diff + three-way merge for Tiptap documents.
 * Pure functions, no I/O — unit-testable in isolation.
 *
 * Identity: a block is a top-level document node. Its key is
 * `type:hash(normalizedText)`, so untouched paragraphs keep their identity
 * across edits while rewrites are detected as modifications.
 */
export interface TiptapNode {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: unknown[];
  content?: TiptapNode[];
}

export interface Block {
  key: string;
  type: string;
  text: string;
  node: TiptapNode;
}

export type DiffOp = "added" | "removed" | "modified" | "moved" | "unchanged";

export interface BlockChange {
  op: DiffOp;
  blockKey: string;
  before?: Block;
  after?: Block;
}

export interface DocumentDiff {
  changes: BlockChange[];
  stats: { added: number; removed: number; modified: number; moved: number; unchanged: number };
}

export interface ConflictDescriptor {
  blockKey: string;
  baseText: string | null;
  oursText: string | null;
  theirsText: string | null;
  baseNode: TiptapNode | null;
  oursNode: TiptapNode | null;
  theirsNode: TiptapNode | null;
}

export type MergeSegment =
  { kind: "node"; node: TiptapNode } | { kind: "conflict"; conflict: ConflictDescriptor };

export interface MergePlan {
  segments: MergeSegment[];
  conflicts: ConflictDescriptor[];
  clean: boolean;
}

/** Guard against O(n*m) blowups on very large documents. */
const MAX_LCS_CELLS = 4_000_000;

function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

function nodeText(node: TiptapNode): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  const children = (node.content ?? []).map(nodeText);
  return children.join(node.type === "listItem" ? " " : "");
}

export function toBlocks(document: unknown): Block[] {
  const root = document as TiptapNode | null;
  const children = root && root.type === "doc" && Array.isArray(root.content) ? root.content : [];
  return children.map((node) => {
    const text = nodeText(node).replace(/\s+/g, " ").trim();
    return { key: `${node.type}:${fnv1a(text)}`, type: node.type, text, node };
  });
}

function sameBlock(a: Block, b: Block): boolean {
  return a.key === b.key && a.text === b.text;
}

function lcsMatches(a: Block[], b: Block[]): Array<[number, number]> {
  if (a.length === 0 || b.length === 0) return [];

  // Positional fallback keeps huge documents responsive.
  if (a.length * b.length > MAX_LCS_CELLS) {
    const pairs: Array<[number, number]> = [];
    for (let index = 0; index < Math.min(a.length, b.length); index += 1) {
      if (sameBlock(a[index]!, b[index]!)) pairs.push([index, index]);
    }
    return pairs;
  }

  const cols = b.length + 1;
  const table = new Uint32Array((a.length + 1) * cols);
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i * cols + j] = sameBlock(a[i]!, b[j]!)
        ? table[(i + 1) * cols + (j + 1)]! + 1
        : Math.max(table[(i + 1) * cols + j]!, table[i * cols + (j + 1)]!);
    }
  }

  const pairs: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (sameBlock(a[i]!, b[j]!)) {
      pairs.push([i, j]);
      i += 1;
      j += 1;
    } else if (table[(i + 1) * cols + j]! >= table[i * cols + (j + 1)]!) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return pairs;
}

/** Word-set Jaccard — cheap enough to run per replacement pair. */
function similarity(a: string, b: string): number {
  if (!a && !b) return 1;
  const left = new Set(a.split(" ").filter(Boolean));
  const right = new Set(b.split(" ").filter(Boolean));
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return shared / (left.size + right.size - shared);
}

type SideAction = { kind: "keep" } | { kind: "modify"; block: Block } | { kind: "delete" };

interface SideAlignment {
  actions: Map<number, SideAction>;
  inserts: Map<number, Block[]>;
}

function align(base: Block[], next: Block[]): SideAlignment {
  const actions = new Map<number, SideAction>();
  const inserts = new Map<number, Block[]>();
  const pushInsert = (at: number, block: Block) => {
    const list = inserts.get(at) ?? [];
    list.push(block);
    inserts.set(at, list);
  };

  const matches = lcsMatches(base, next);
  const boundaries: Array<[number, number]> = [...matches, [base.length, next.length]];
  let baseCursor = 0;
  let nextCursor = 0;

  for (const [matchBase, matchNext] of boundaries) {
    const removed = base.slice(baseCursor, matchBase);
    const added = next.slice(nextCursor, matchNext);
    const paired = Math.min(removed.length, added.length);

    for (let offset = 0; offset < paired; offset += 1) {
      const before = removed[offset]!;
      const after = added[offset]!;
      if (before.type === after.type || similarity(before.text, after.text) >= 0.2) {
        actions.set(baseCursor + offset, { kind: "modify", block: after });
      } else {
        actions.set(baseCursor + offset, { kind: "delete" });
        pushInsert(matchBase, after);
      }
    }
    for (let offset = paired; offset < removed.length; offset += 1) {
      actions.set(baseCursor + offset, { kind: "delete" });
    }
    for (let offset = paired; offset < added.length; offset += 1) {
      pushInsert(matchBase, added[offset]!);
    }

    if (matchBase < base.length) {
      const before = base[matchBase]!;
      const after = next[matchNext]!;
      actions.set(
        matchBase,
        JSON.stringify(before.node) === JSON.stringify(after.node)
          ? { kind: "keep" }
          : { kind: "modify", block: after },
      );
    }
    baseCursor = matchBase + 1;
    nextCursor = matchNext + 1;
  }

  return { actions, inserts };
}

/** Two-way, content-aware diff used by the review UI. */
export function diffDocuments(targetDocument: unknown, branchDocument: unknown): DocumentDiff {
  const target = toBlocks(targetDocument);
  const branch = toBlocks(branchDocument);
  const alignment = align(target, branch);
  const changes: BlockChange[] = [];

  for (let index = 0; index <= target.length; index += 1) {
    for (const block of alignment.inserts.get(index) ?? []) {
      changes.push({ op: "added", blockKey: block.key, after: block });
    }
    if (index === target.length) break;
    const before = target[index]!;
    const action = alignment.actions.get(index) ?? { kind: "keep" as const };
    if (action.kind === "keep") changes.push({ op: "unchanged", blockKey: before.key, before });
    else if (action.kind === "delete")
      changes.push({ op: "removed", blockKey: before.key, before });
    else changes.push({ op: "modified", blockKey: before.key, before, after: action.block });
  }

  // A block removed here and re-added there is a move, not a rewrite.
  const removedKeys = new Set(changes.filter((c) => c.op === "removed").map((c) => c.blockKey));
  const movedKeys = new Set(
    changes.filter((c) => c.op === "added" && removedKeys.has(c.blockKey)).map((c) => c.blockKey),
  );

  const result = changes
    .filter((change) => !(change.op === "added" && movedKeys.has(change.blockKey)))
    .map((change) =>
      change.op === "removed" && movedKeys.has(change.blockKey)
        ? { ...change, op: "moved" as const }
        : change,
    );

  const stats = { added: 0, removed: 0, modified: 0, moved: 0, unchanged: 0 };
  for (const change of result) stats[change.op] += 1;
  return { changes: result, stats };
}

/**
 * Three-way merge. `ours` = current main version, `theirs` = branch.
 * Overlapping edits become explicit conflicts — nothing is discarded.
 */
export function threeWayMerge(
  baseDocument: unknown,
  oursDocument: unknown,
  theirsDocument: unknown,
): MergePlan {
  const base = toBlocks(baseDocument);
  const oursAlignment = align(base, toBlocks(oursDocument));
  const theirsAlignment = align(base, toBlocks(theirsDocument));

  const segments: MergeSegment[] = [];
  const conflicts: ConflictDescriptor[] = [];

  for (let index = 0; index <= base.length; index += 1) {
    const seen = new Set<string>();
    for (const block of [
      ...(oursAlignment.inserts.get(index) ?? []),
      ...(theirsAlignment.inserts.get(index) ?? []),
    ]) {
      if (seen.has(block.key)) continue;
      seen.add(block.key);
      segments.push({ kind: "node", node: block.node });
    }
    if (index === base.length) break;

    const ancestor = base[index]!;
    const ours = oursAlignment.actions.get(index) ?? { kind: "keep" as const };
    const theirs = theirsAlignment.actions.get(index) ?? { kind: "keep" as const };

    const oursNode =
      ours.kind === "delete" ? null : ours.kind === "modify" ? ours.block.node : ancestor.node;
    const theirsNode =
      theirs.kind === "delete"
        ? null
        : theirs.kind === "modify"
          ? theirs.block.node
          : ancestor.node;

    if (ours.kind === "keep" && theirs.kind === "keep") {
      segments.push({ kind: "node", node: ancestor.node });
      continue;
    }
    if (theirs.kind === "keep") {
      if (oursNode) segments.push({ kind: "node", node: oursNode });
      continue;
    }
    if (ours.kind === "keep") {
      if (theirsNode) segments.push({ kind: "node", node: theirsNode });
      continue;
    }
    if (JSON.stringify(oursNode) === JSON.stringify(theirsNode)) {
      if (oursNode) segments.push({ kind: "node", node: oursNode });
      continue;
    }

    const conflict: ConflictDescriptor = {
      blockKey: ancestor.key,
      baseText: ancestor.text,
      oursText: oursNode ? nodeText(oursNode).replace(/\s+/g, " ").trim() : null,
      theirsText: theirsNode ? nodeText(theirsNode).replace(/\s+/g, " ").trim() : null,
      baseNode: ancestor.node,
      oursNode,
      theirsNode,
    };
    conflicts.push(conflict);
    segments.push({ kind: "conflict", conflict });
  }

  return { segments, conflicts, clean: conflicts.length === 0 };
}

/** Slots resolved blocks back into their original positions. */
export function buildMergedDocument(
  plan: MergePlan,
  resolve: (conflict: ConflictDescriptor) => TiptapNode | null,
): { content: TiptapNode; unresolved: string[] } {
  const nodes: TiptapNode[] = [];
  const unresolved: string[] = [];
  for (const segment of plan.segments) {
    if (segment.kind === "node") {
      nodes.push(segment.node);
      continue;
    }
    const node = resolve(segment.conflict);
    if (node) nodes.push(node);
    else unresolved.push(segment.conflict.blockKey);
  }
  return {
    content: { type: "doc", content: nodes.length > 0 ? nodes : [{ type: "paragraph" }] },
    unresolved,
  };
}

/** Wire projection: the review UI renders text/type only. Dropping the raw
 *  node JSON cuts the MR payload dramatically on long chapters. Conflict
 *  nodes are still sent separately because resolution needs them. */
export interface WireBlock {
  key: string;
  type: string;
  text: string;
}
export interface WireChange {
  op: DiffOp;
  blockKey: string;
  before?: WireBlock;
  after?: WireBlock;
}
export interface WireDiff {
  changes: WireChange[];
  stats: DocumentDiff["stats"];
}

function wire(block: Block): WireBlock {
  return { key: block.key, type: block.type, text: block.text };
}

export function compactDiff(diff: DocumentDiff): WireDiff {
  return {
    stats: diff.stats,
    changes: diff.changes.map((change) => ({
      op: change.op,
      blockKey: change.blockKey,
      ...(change.before ? { before: wire(change.before) } : {}),
      ...(change.after ? { after: wire(change.after) } : {}),
    })),
  };
}
