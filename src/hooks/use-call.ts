"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Pusher, { type Channel } from "pusher-js";
import { api } from "@/lib/api-client";
import { useAuth } from "@/hooks/use-auth";

export type CallState =
  | "idle"
  | "calling"
  | "ringing"
  | "connecting"
  | "connected";

export interface ActiveCall {
  id: string;
  conversationId: string;
  callType: "VOICE" | "VIDEO";
  callerId: string;
  calleeId: string;
  status: CallState;
}

export function useCall(conversationId: string) {
  const { user } = useAuth();
  const [call, setCall] = useState<ActiveCall | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [connectionState, setConnectionState] = useState<RTCPeerConnectionState | null>(null);

  // CHANGE (calls): exposes the "start request in flight" window so the UI
  // can disable the call buttons immediately (before the server responds).
  const [isStarting, setIsStarting] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pusherRef = useRef<Pusher | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);

  // CHANGE (calls): synchronous re-entrancy guards. React state updates are
  // async, so two rapid clicks both observe `call === null` / status
  // "ringing" and fire duplicate requests. Refs flip synchronously and
  // block the second invocation. Production impact of the missing guards:
  //  - startCall x2  → second POST /calls returns 400 ("already an active
  //    call") because the first POST already created a RINGING row.
  //  - acceptCall x2 → second PATCH returns 400 ("no longer ringing"), and
  //    its catch block runs cleanup(), tearing down the just-accepted call.
  const startInFlightRef = useRef(false);
  const acceptInFlightRef = useRef(false);

  const cleanup = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    // CHANGE (calls): never leave the accept guard latched after teardown.
    acceptInFlightRef.current = false;
    setLocalStream(null);
    setRemoteStream(null);
    setCall(null);
    setIsMuted(false);
    setIsVideoOff(false);
    setConnectionState(null);
    pendingCandidatesRef.current = [];
  }, []);

  /**
   * Creates a peer connection with STUN + (optional) short-lived TURN
   * credentials fetched from our backend. The TURN key secret stays on
   * the server; we only receive ephemeral username + credential valid
   * for ~1 hour. Failures fall back to STUN-only so calls still work
   * on the ~85% of networks where STUN alone succeeds.
   */
  const createPeerConnection = useCallback(async (): Promise<RTCPeerConnection> => {
    const iceServers: RTCIceServer[] = [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
    ];

    try {
      const result = await api.post<{ iceServers: RTCIceServer[] }>(
        "/calls/turn-credentials",
        {},
      );
      if (Array.isArray(result.iceServers) && result.iceServers.length > 0) {
        iceServers.push(...result.iceServers);
      }
    } catch {
      // TURN unavailable — proceed with STUN only.
    }

    const pc = new RTCPeerConnection({ iceServers });

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        void api
          .post("/calls/signal", {
            conversationId,
            event: "webrtc:ice-candidate",
            data: { candidate: event.candidate.toJSON() },
          })
          .catch(() => undefined);
      }
    };

    pc.ontrack = (event) => {
      const [stream] = event.streams;
      if (stream) setRemoteStream(stream);
    };

    pc.onconnectionstatechange = () => {
      setConnectionState(pc.connectionState);
      if (pc.connectionState === "connected") {
        setCall((prev) => (prev ? { ...prev, status: "connected" } : null));
      }
      if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
        cleanup();
      }
    };

    return pc;
  }, [conversationId, cleanup]);

  // Pusher subscription
  useEffect(() => {
    if (!user?.id || !conversationId) return;

    const key = process.env.NEXT_PUBLIC_PUSHER_KEY;
    const cluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER;
    if (!key || !cluster) {
      console.warn("[useCall] Pusher env vars missing — calls disabled");
      return;
    }

    // CHANGE (pusher-auth): removed `auth: { headers: { "content-type":
    // "application/json" } }`. pusher-js sends the auth XHR as form-encoded;
    // XMLHttpRequest APPENDS a custom content-type to the default one
    // ("application/x-www-form-urlencoded, application/json"), which made
    // the server parse a form body as JSON and reject every subscription
    // with 400. The default transport works as-is: the endpoint is
    // same-origin, so the session cookie is sent automatically.
    const pusher = new Pusher(key, {
      cluster,
      authEndpoint: "/api/v1/calls/auth",
    });
    pusherRef.current = pusher;

    const channel: Channel = pusher.subscribe(`private-call-${conversationId}`);

    channel.bind(
      "call:incoming",
      (data: { callId: string; callType: "VOICE" | "VIDEO"; callerId: string }) => {
        if (data.callerId === user.id) return;
        setCall((prev) =>
          prev
            ? prev
            : {
                id: data.callId,
                conversationId,
                callType: data.callType,
                callerId: data.callerId,
                calleeId: user.id,
                status: "ringing",
              },
        );
      },
    );

    channel.bind("call:accepted", (data: { callId: string; by: string }) => {
      if (data.by === user.id) return;
      setCall((prev) =>
        prev && prev.id === data.callId ? { ...prev, status: "connecting" } : prev,
      );
    });

    channel.bind("call:rejected", (data: { callId: string; by: string }) => {
      if (data.by === user.id) return;
      setCall((prev) => {
        if (prev && prev.id === data.callId) {
          cleanup();
          return null;
        }
        return prev;
      });
    });

    channel.bind("call:ended", (data: { callId: string; by: string }) => {
      if (data.by === user.id) return;
      setCall((prev) => {
        if (prev && prev.id === data.callId) {
          cleanup();
          return null;
        }
        return prev;
      });
    });

    channel.bind(
      "webrtc:offer",
      async (data: { offer: RTCSessionDescriptionInit; from: string }) => {
        if (data.from === user.id) return;
        const pc = pcRef.current ?? (await createPeerConnection());
        pcRef.current = pc;

        try {
          await pc.setRemoteDescription(data.offer);
          for (const c of pendingCandidatesRef.current) {
            await pc.addIceCandidate(c).catch(() => undefined);
          }
          pendingCandidatesRef.current = [];

          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await api.post("/calls/signal", {
            conversationId,
            event: "webrtc:answer",
            data: { answer },
          });
        } catch (e) {
          console.warn("[useCall] offer handling failed", e);
        }
      },
    );

    channel.bind(
      "webrtc:answer",
      async (data: { answer: RTCSessionDescriptionInit; from: string }) => {
        if (data.from === user.id) return;
        const pc = pcRef.current;
        if (!pc) return;
        try {
          await pc.setRemoteDescription(data.answer);
          for (const c of pendingCandidatesRef.current) {
            await pc.addIceCandidate(c).catch(() => undefined);
          }
          pendingCandidatesRef.current = [];
        } catch (e) {
          console.warn("[useCall] answer handling failed", e);
        }
      },
    );

    channel.bind(
      "webrtc:ice-candidate",
      async (data: { candidate: RTCIceCandidateInit; from: string }) => {
        if (data.from === user.id) return;
        const pc = pcRef.current;
        if (!pc || !pc.remoteDescription) {
          pendingCandidatesRef.current.push(data.candidate);
          return;
        }
        await pc.addIceCandidate(data.candidate).catch(() => undefined);
      },
    );

    return () => {
      channel.unbind_all();
      pusher.unsubscribe(`private-call-${conversationId}`);
      pusher.disconnect();
      pusherRef.current = null;
    };
  }, [user?.id, conversationId, createPeerConnection, cleanup]);

  const startCall = useCallback(
    async (callType: "VOICE" | "VIDEO") => {
      if (!user?.id) return;

      // CHANGE (calls): block duplicate initiations. The ref flips
      // synchronously (unlike state), so a second click within the same
      // tick — or while POST /calls / getUserMedia is still pending — is a
      // no-op instead of a second POST that the server rejects with 400
      // ("There is already an active call in this conversation").
      if (startInFlightRef.current || call) return;
      startInFlightRef.current = true;
      setIsStarting(true);

      let createdId: string | null = null;
      try {
        const { call: created } = await api.post<{
          call: {
            id: string;
            callType: "VOICE" | "VIDEO";
            callerId: string;
            calleeId: string;
          };
        }>("/calls", { conversationId, callType });

        createdId = created.id;

        setCall({
          id: created.id,
          conversationId,
          callType: created.callType,
          callerId: created.callerId,
          calleeId: created.calleeId,
          status: "calling",
        });

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: callType === "VIDEO" ? { width: 1280, height: 720 } : false,
        });
        localStreamRef.current = stream;
        setLocalStream(stream);
      } catch (error) {
        // If we already created the server-side call, cancel it so the
        // conversation isn't left with a dangling RINGING entry. Without
        // this, every future attempt fails with "already an active call".
        if (createdId) {
          await api
            .patch(`/calls/${createdId}`, { action: "end" })
            .catch(() => undefined);
        }
        cleanup();
        throw error;
      } finally {
        // CHANGE (calls): always release the guard, on success AND failure,
        // so a denied mic permission never locks the call button forever.
        startInFlightRef.current = false;
        setIsStarting(false);
      }
    },
    [conversationId, user?.id, call, cleanup],
  );

  const acceptCall = useCallback(async () => {
    if (!call || call.status !== "ringing") return;

    // CHANGE (calls): a second click while getUserMedia is still pending
    // would re-PATCH { action: "accept" }; the server then returns 400
    // ("Call is no longer ringing") and the catch below would cleanup() —
    // killing the call the user just accepted. The ref blocks that path.
    if (acceptInFlightRef.current) return;
    acceptInFlightRef.current = true;

    try {
      await api.patch(`/calls/${call.id}`, { action: "accept" });

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: call.callType === "VIDEO" ? { width: 1280, height: 720 } : false,
      });
      localStreamRef.current = stream;
      setLocalStream(stream);

      setCall((prev) => (prev ? { ...prev, status: "connecting" } : null));

      const pc = await createPeerConnection();
      pcRef.current = pc;
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    } catch (error) {
      cleanup();
      throw error;
    } finally {
      acceptInFlightRef.current = false;
    }
  }, [call, createPeerConnection, cleanup]);

  const rejectCall = useCallback(async () => {
    if (!call) return;
    await api.patch(`/calls/${call.id}`, { action: "reject" }).catch(() => undefined);
    cleanup();
  }, [call, cleanup]);

  const endCall = useCallback(async () => {
    if (!call) return;
    await api.patch(`/calls/${call.id}`, { action: "end" }).catch(() => undefined);
    cleanup();
  }, [call, cleanup]);

  // Caller creates peer connection + offer once callee accepted
  useEffect(() => {
    if (!call || call.status !== "connecting") return;
    if (call.callerId !== user?.id) return;
    if (pcRef.current) return;
    if (!localStreamRef.current) return;

    void (async () => {
      try {
        const pc = await createPeerConnection();
        pcRef.current = pc;

        localStreamRef.current!.getTracks().forEach((track) =>
          pc.addTrack(track, localStreamRef.current!),
        );

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await api.post("/calls/signal", {
          conversationId,
          event: "webrtc:offer",
          data: { offer },
        });
      } catch (e) {
        console.warn("[useCall] offer creation failed", e);
      }
    })();
  }, [call, user?.id, conversationId, createPeerConnection]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const tracks = stream.getAudioTracks();
    tracks.forEach((t) => (t.enabled = !t.enabled));
    setIsMuted((v) => !v);
  }, []);

  const toggleVideo = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const tracks = stream.getVideoTracks();
    tracks.forEach((t) => (t.enabled = !t.enabled));
    setIsVideoOff((v) => !v);
  }, []);

  // Best-effort cleanup when the tab closes so the call isn't left in
  // RINGING/ONGOING on the server. Uses `keepalive: true` so the request
  // survives page unload (modern browsers). If it fails, the server-side
  // auto-expire in initiateCall (90s RINGING / 1h ONGOING) will heal it.
  const callId = call?.id;
  useEffect(() => {
    if (!callId) return;

    const endWithKeepalive = () => {
      void fetch(`/api/v1/calls/${callId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "end" }),
        keepalive: true,
        credentials: "include",
      }).catch(() => undefined);
    };

    window.addEventListener("beforeunload", endWithKeepalive);
    window.addEventListener("pagehide", endWithKeepalive);

    return () => {
      window.removeEventListener("beforeunload", endWithKeepalive);
      window.removeEventListener("pagehide", endWithKeepalive);
    };
  }, [callId]);

  return {
    call,
    localStream,
    remoteStream,
    isMuted,
    isVideoOff,
    connectionState,
    isStarting,
    startCall,
    acceptCall,
    rejectCall,
    endCall,
    toggleMute,
    toggleVideo,
  };
}