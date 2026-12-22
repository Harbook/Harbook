import { prisma } from "@/server/database/prisma";
import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { pusherServer } from "./pusher.server";
import { createLogger } from "@/server/core/logger";
import { createNotification } from "@/server/notifications/notification.service";

const logger = createLogger("calls");

export type CallType = "VOICE" | "VIDEO";
export type CallStatus =
  | "RINGING"
  | "ONGOING"
  | "ENDED"
  | "MISSED"
  | "REJECTED"
  | "CANCELLED"
  | "FAILED";

export interface CallSummary {
  id: string;
  conversationId: string;
  callType: CallType;
  status: CallStatus;
  callerId: string;
  calleeId: string;
  startedAt: string;
  answeredAt: string | null;
  endedAt: string | null;
  durationSec: number;
}

function mapCall(row: {
  id: string;
  conversationId: string;
  callType: string;
  status: string;
  callerId: string;
  calleeId: string;
  startedAt: Date;
  answeredAt: Date | null;
  endedAt: Date | null;
  durationSec: number;
}): CallSummary {
  return {
    id: row.id,
    conversationId: row.conversationId,
    callType: row.callType as CallType,
    status: row.status as CallStatus,
    callerId: row.callerId,
    calleeId: row.calleeId,
    startedAt: row.startedAt.toISOString(),
    answeredAt: row.answeredAt?.toISOString() ?? null,
    endedAt: row.endedAt?.toISOString() ?? null,
    durationSec: row.durationSec,
  };
}

export async function initiateCall(
  conversationId: string,
  callerId: string,
  callType: CallType,
): Promise<CallSummary> {
  const participants = await prisma.conversationParticipant.findMany({
    where: { conversationId },
    select: { userId: true },
  });
  if (!participants.some((p) => p.userId === callerId)) throw forbidden();
  const callee = participants.find((p) => p.userId !== callerId);
  if (!callee) throw badRequest("No other participant");

  // Auto-expire abandoned calls. Without this, a closed tab, denied camera
  // permission, or network drop leaves a RINGING/ONGOING log forever — every
  // future attempt then fails with "There is already an active call".
  const now = new Date();
  const RINGING_STALE_CUTOFF = new Date(now.getTime() - 90_000);       // 1.5 min
  const ONGOING_STALE_CUTOFF = new Date(now.getTime() - 60 * 60_000);  // 1 hour

  await prisma.callLog.updateMany({
    where: {
      conversationId,
      status: "RINGING",
      startedAt: { lt: RINGING_STALE_CUTOFF },
    },
    data: { status: "MISSED", endedAt: now },
  });

  await prisma.callLog.updateMany({
    where: {
      conversationId,
      status: "ONGOING",
      answeredAt: { lt: ONGOING_STALE_CUTOFF },
    },
    data: { status: "ENDED", endedAt: now },
  });

  // Reject if there is still a genuinely active call
  const activeCall = await prisma.callLog.findFirst({
    where: {
      conversationId,
      status: { in: ["RINGING", "ONGOING"] },
    },
    select: { id: true, status: true, startedAt: true },
  });
  if (activeCall) {
    throw badRequest("There is already an active call in this conversation", {
      field: "conversationId",
    });
  }

  const call = await prisma.callLog.create({
    data: {
      conversationId,
      callerId,
      calleeId: callee.userId,
      callType,
      status: "RINGING",
    },
  });

  await pusherServer.trigger(
    `private-call-${conversationId}`,
    "call:incoming",
    {
      callId: call.id,
      callType,
      callerId,
    },
  );

  const caller = await prisma.user.findUnique({
    where: { id: callerId },
    select: { username: true, name: true },
  });
  if (caller) {
    await createNotification({
      userId: callee.userId,
      type: "system",
      title: `${caller.name ?? caller.username} is calling`,
      body: callType === "VIDEO" ? "Video call" : "Voice call",
      data: {
        kind: "incoming_call",
        callId: call.id,
        conversationId,
        callType,
      },
    }).catch(() => undefined);
  }

  logger.info({ callId: call.id, conversationId, callType }, "Call initiated");
  return mapCall(call);
}

export async function acceptCall(callId: string, userId: string): Promise<CallSummary> {
  const call = await prisma.callLog.findUnique({ where: { id: callId } });
  if (!call) throw notFound("Call not found");
  if (call.calleeId !== userId) throw forbidden();
  if (call.status !== "RINGING") throw badRequest("Call is no longer ringing");

  const updated = await prisma.callLog.update({
    where: { id: callId },
    data: { status: "ONGOING", answeredAt: new Date() },
  });

  await pusherServer.trigger(
    `private-call-${call.conversationId}`,
    "call:accepted",
    { callId, by: userId },
  );

  logger.info({ callId }, "Call accepted");
  return mapCall(updated);
}

export async function rejectCall(callId: string, userId: string): Promise<CallSummary> {
  const call = await prisma.callLog.findUnique({ where: { id: callId } });
  if (!call) throw notFound("Call not found");
  if (call.calleeId !== userId) throw forbidden();

  const updated = await prisma.callLog.update({
    where: { id: callId },
    data: { status: "REJECTED", endedAt: new Date() },
  });

  await pusherServer.trigger(
    `private-call-${call.conversationId}`,
    "call:rejected",
    { callId, by: userId },
  );

  logger.info({ callId }, "Call rejected");
  return mapCall(updated);
}

export async function endCall(callId: string, userId: string): Promise<CallSummary> {
  const call = await prisma.callLog.findUnique({ where: { id: callId } });
  if (!call) throw notFound("Call not found");
  if (call.callerId !== userId && call.calleeId !== userId) throw forbidden();

  if (
    call.status === "ENDED" ||
    call.status === "MISSED" ||
    call.status === "REJECTED" ||
    call.status === "CANCELLED" ||
    call.status === "FAILED"
  ) {
    return mapCall(call);
  }

  const durationSec = call.answeredAt
    ? Math.round((Date.now() - call.answeredAt.getTime()) / 1000)
    : 0;

  const nextStatus: CallStatus = call.status === "RINGING" ? "CANCELLED" : "ENDED";

  const updated = await prisma.callLog.update({
    where: { id: callId },
    data: { status: nextStatus, endedAt: new Date(), durationSec },
  });

  await pusherServer.trigger(
    `private-call-${call.conversationId}`,
    "call:ended",
    { callId, by: userId, durationSec },
  );

  logger.info({ callId, durationSec }, "Call ended");
  return mapCall(updated);
}

export async function getCall(callId: string): Promise<CallSummary> {
  const call = await prisma.callLog.findUnique({ where: { id: callId } });
  if (!call) throw notFound("Call not found");
  return mapCall(call);
}

export async function listCallHistory(
  conversationId: string,
  userId: string,
): Promise<CallSummary[]> {
  const participant = await prisma.conversationParticipant.findUnique({
    where: { conversationId_userId: { conversationId, userId } },
    select: { id: true },
  });
  if (!participant) throw forbidden();

  const calls = await prisma.callLog.findMany({
    where: { conversationId },
    orderBy: { startedAt: "desc" },
    take: 30,
  });
  return calls.map(mapCall);
}