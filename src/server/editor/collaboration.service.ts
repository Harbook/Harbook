import { createLogger } from "@/server/core/logger";

const logger = createLogger("editor:collaboration");

/**
 * Placeholder for real-time collaborative editing.
 *
 * The editor already supports single-writer autosave + conflict detection via
 * expectedUpdatedAt. True multi-cursor collaboration needs a CRDT library
 * (Yjs or Automerge) + a WebSocket server — out of scope for a serverless
 * deployment on Vercel.
 *
 * This service exposes the hooks a future integration would call:
 *   - joinSession / leaveSession
 *   - broadcastUpdate
 *   - resolveConflict
 */

export interface CollaborationSession {
  draftId: string;
  participants: Set<string>;
  startedAt: Date;
}

const sessions = new Map<string, CollaborationSession>();

export function joinSession(draftId: string, userId: string): void {
  let session = sessions.get(draftId);
  if (!session) {
    session = { draftId, participants: new Set(), startedAt: new Date() };
    sessions.set(draftId, session);
  }
  session.participants.add(userId);
  logger.debug(
    { draftId, userId, count: session.participants.size },
    "User joined collaboration session",
  );
}

export function leaveSession(draftId: string, userId: string): void {
  const session = sessions.get(draftId);
  if (!session) return;
  session.participants.delete(userId);
  if (session.participants.size === 0) {
    sessions.delete(draftId);
    logger.debug({ draftId }, "Collaboration session closed");
  }
}

export function getSessionParticipants(draftId: string): string[] {
  const session = sessions.get(draftId);
  return session ? Array.from(session.participants) : [];
}

/**
 * Future: broadcast a document delta to every other participant via WebSocket.
 * For now, we rely on the polling-based autosave + conflict detection.
 */
export function broadcastUpdate(draftId: string, senderId: string, _delta: unknown): void {
  const participants = getSessionParticipants(draftId).filter((id) => id !== senderId);
  if (participants.length === 0) return;
  logger.debug({ draftId, senderId, recipients: participants.length }, "Broadcast update (no-op)");
}
