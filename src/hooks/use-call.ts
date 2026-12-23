"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Pusher, { type Channel } from "pusher-js";
import { api } from "@/lib/api-client";
import { useAuth } from "@/hooks/use-auth";
import { loadMicGain, saveMicGain, sound } from "@/lib/sound-engine";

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
  const [isStarting, setIsStarting] = useState(false);

  // CHANGE (call-audio): mic boost (0–200%) applied via Web Audio GainNode on
  // the track SENT to the peer. Local preview/mute keep using the raw track;
  // disabling the raw track silences the processed chain too.
  const [micGain, setMicGainState] = useState(1);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pusherRef = useRef<Pusher | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const startInFlightRef = useRef(false);
  const acceptInFlightRef = useRef(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const micGainNodeRef = useRef<GainNode | null>(null);
  const processedTrackRef = useRef<MediaStreamTrack | null>(null);
  const micGainRef = useRef(1);
  const hadCallRef = useRef(false);

  useEffect(() => {
    const v = loadMicGain();
    micGainRef.current = v;
    setMicGainState(v);
  }, []);

  const setMicGain = useCallback((v: number) => {
    const clamped = Math.min(2, Math.max(0, v));
    micGainRef.current = clamped;
    setMicGainState(clamped);
    saveMicGain(clamped);
    const ctx = audioCtxRef.current;
    if (ctx && micGainNodeRef.current) {
      micGainNodeRef.current.gain.setTargetAtTime(clamped, ctx.currentTime, 0.03);
    }
  }, []);

  const cleanup = useCallback(() => {
    // CHANGE (messaging-sounds): silence rings + play the end chime only when
    // a call actually existed (navigation without a call stays silent).
    sound.stopAll();
    if (hadCallRef.current) {
      sound.playEnd();
      hadCallRef.current = false;
    }
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    processedTrackRef.current?.stop();
    processedTrackRef.current = null;
    micGainNodeRef.current = null;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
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
   * CHANGE (call-audio): route the mic through GainNode → MediaStreamDestination
   * so the boost slider affects what the PEER hears, live. Degrades gracefully
   * to the raw track if AudioContext is unavailable.
   */
  const prepareMicTrack = useCallback((stream: MediaStream): MediaStreamTrack => {
    const raw = stream.getAudioTracks()[0];
    if (!raw) return raw!;
    try {
      const AC =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AC) return raw;
      const ctx = new AC();
      const src = ctx.createMediaStreamSource(stream);
      const gain = ctx.createGain();
      gain.gain.value = micGainRef.current;
      const dest = ctx.createMediaStreamDestination();
      src.connect(gain);
      gain.connect(dest);
      const track = dest.stream.getAudioTracks()[0];
      if (!track) {
        void ctx.close().catch(() => undefined);
        return raw;
      }
      audioCtxRef.current = ctx;
      micGainNodeRef.current = gain;
      processedTrackRef.current = track;
      return track;
    } catch {
      return raw;
    }
  }, []);

  const addLocalTracks = useCallback(
    (pc: RTCPeerConnection, stream: MediaStream) => {
      const audio = stream.getAudioTracks()[0];
      if (audio) {
        // Associated stream stays the ORIGINAL so the remote ontrack groups
        // audio+video into one MediaStream for rendering.
        pc.addTrack(prepareMicTrack(stream), stream);
      }
      stream.getVideoTracks().forEach((t) => pc.addTrack(t, stream));
    },
    [prepareMicTrack],
  );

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
      // TURN unavailable — STUN only.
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

  // CHANGE (messaging-sounds): drive all call audio from the state machine.
  // ringing → incoming ring (per type); calling → ringback; connected → chime.
  useEffect(() => {
    if (!call) {
      sound.stopRing();
      sound.stopRingback();
      return;
    }
    if (call.status === "ringing") sound.startRing(call.callType);
    else sound.stopRing();
    if (call.status === "calling") sound.startRingback();
    else sound.stopRingback();
    if (call.status === "connected") sound.playConnect();
  }, [call?.id, call?.status, call?.callType]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pusher subscription
  useEffect(() => {
    if (!user?.id || !conversationId) return;

    const key = process.env.NEXT_PUBLIC_PUSHER_KEY;
    const cluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER;
    if (!key || !cluster) {
      console.warn("[useCall] Pusher env vars missing — calls disabled");
      return;
    }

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
        setCall((prev) => {
          if (prev) return prev;
          hadCallRef.current = true;
          return {
            id: data.callId,
            conversationId,
            callType: data.callType,
            callerId: data.callerId,
            calleeId: user.id,
            status: "ringing",
          };
        });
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

  // CHANGE (messaging-sounds): leaving the thread must stop mic + rings even
  // if no call-end event arrived (navigation / conversation switch).
  useEffect(() => () => cleanup(), [cleanup]);

  const startCall = useCallback(
    async (callType: "VOICE" | "VIDEO") => {
      if (!user?.id) return;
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
        hadCallRef.current = true;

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
        if (createdId) {
          await api
            .patch(`/calls/${createdId}`, { action: "end" })
            .catch(() => undefined);
        }
        cleanup();
        throw error;
      } finally {
        startInFlightRef.current = false;
        setIsStarting(false);
      }
    },
    [conversationId, user?.id, call, cleanup],
  );

  const acceptCall = useCallback(async () => {
    if (!call || call.status !== "ringing") return;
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
      addLocalTracks(pc, stream);
    } catch (error) {
      cleanup();
      throw error;
    } finally {
      acceptInFlightRef.current = false;
    }
  }, [call, createPeerConnection, addLocalTracks, cleanup]);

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
        addLocalTracks(pc, localStreamRef.current!);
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
  }, [call, user?.id, conversationId, createPeerConnection, addLocalTracks]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    stream.getAudioTracks().forEach((t) => (t.enabled = !t.enabled));
    setIsMuted((v) => !v);
  }, []);

  const toggleVideo = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    stream.getVideoTracks().forEach((t) => (t.enabled = !t.enabled));
    setIsVideoOff((v) => !v);
  }, []);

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
    micGain,
    setMicGain,
    startCall,
    acceptCall,
    rejectCall,
    endCall,
    toggleMute,
    toggleVideo,
  };
}