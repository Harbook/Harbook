"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff, Volume2 } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { SoundToggle } from "./sound-toggle";
import { loadSpeakerVolume, saveSpeakerVolume } from "@/lib/sound-engine";
import { cn } from "@/lib/utils";

export type CallOverlayStatus = "calling" | "ringing" | "connecting" | "connected";

interface CallOverlayProps {
  callType: "VOICE" | "VIDEO";
  status: CallOverlayStatus;
  other: {
    id: string;
    username: string;
    name: string | null;
    avatarUrl: string | null;
  };
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  isMuted: boolean;
  isVideoOff: boolean;
  /** CHANGE (call-audio): live mic boost (1 = 100%) and its setter. */
  micGain: number;
  onMicGainChange(v: number): void;
  onAccept?(): void;
  onReject?(): void;
  onEnd(): void;
  onToggleMute(): void;
  onToggleVideo(): void;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function CallOverlay({
  callType,
  status,
  other,
  localStream,
  remoteStream,
  isMuted,
  isVideoOff,
  micGain,
  onMicGainChange,
  onAccept,
  onReject,
  onEnd,
  onToggleMute,
  onToggleVideo,
}: CallOverlayProps) {
  const t = useTranslations("calls");
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const localRef = useRef<HTMLVideoElement>(null);
  const [duration, setDuration] = useState(0);

  // CHANGE (call-audio): remote playback volume, persisted, applied live.
  const [speakerVolume, setSpeakerVolume] = useState(1);
  useEffect(() => setSpeakerVolume(loadSpeakerVolume()), []);
  useEffect(() => {
    if (videoRef.current) videoRef.current.volume = speakerVolume;
    if (audioRef.current) audioRef.current.volume = speakerVolume;
  }, [speakerVolume, remoteStream, callType]);

  useEffect(() => {
    if (status !== "connected") {
      setDuration(0);
      return;
    }
    const started = Date.now();
    const id = setInterval(() => {
      setDuration(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [status]);

  useEffect(() => {
    if (localRef.current && localStream) localRef.current.srcObject = localStream;
  }, [localStream]);

  useEffect(() => {
    if (videoRef.current && remoteStream) videoRef.current.srcObject = remoteStream;
    if (audioRef.current && remoteStream) audioRef.current.srcObject = remoteStream;
  }, [remoteStream]);

  const isVideoCall = callType === "VIDEO";

  return (
    <div className="fixed inset-0 z-[9999] flex flex-col bg-black text-white">
      {/* CHANGE (messaging-sounds): master mute always reachable mid-call —
          silences ring loops instantly during an incoming ring too. */}
      <SoundToggle className="absolute start-4 top-4 z-20 rounded-full bg-white/10 text-white hover:bg-white/20 hover:text-white" />

      {/* Remote media area */}
      <div className="relative flex-1 overflow-hidden">
        {isVideoCall ? (
          <video ref={videoRef} autoPlay playsInline className="h-full w-full object-cover" />
        ) : (
          <>
            <audio ref={audioRef} autoPlay />
            <div className="flex h-full items-center justify-center bg-gradient-to-br from-slate-900 to-black">
              <div className="flex flex-col items-center gap-4">
                <div className={cn("rounded-full", status === "ringing" && "hb-ringing")}>
                  <Avatar
                    src={other.avatarUrl}
                    name={other.name ?? other.username}
                    size="xl"
                    className="h-32 w-32 ring-4 ring-white/20"
                  />
                </div>
                <div className="text-center">
                  <p className="text-2xl font-semibold">{other.name ?? other.username}</p>
                  <p className="mt-1 text-sm text-white/70">@{other.username}</p>
                </div>
                <p className="mt-4 text-sm text-white/60">
                  {status === "calling" && t("calling")}
                  {status === "ringing" && t("incomingCall")}
                  {status === "connecting" && t("connecting")}
                  {status === "connected" && formatDuration(duration)}
                </p>
              </div>
            </div>
          </>
        )}

        {/* Local PiP (video) */}
        {isVideoCall && localStream && (
          <video
            ref={localRef}
            autoPlay
            muted
            playsInline
            className={cn(
              "absolute end-4 top-4 h-32 w-24 rounded-xl border-2 border-white/20 object-cover shadow-xl sm:h-40 sm:w-32",
              isVideoOff && "hidden",
            )}
          />
        )}

        {/* Duration (video) — offset below the mute toggle */}
        {isVideoCall && status === "connected" && (
          <div className="absolute start-4 top-16 rounded-full bg-black/60 px-3 py-1 text-sm backdrop-blur">
            {formatDuration(duration)}
          </div>
        )}

        {/* Status (video) — caller card visible until remote media arrives */}
        {isVideoCall && status !== "connected" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/60">
            {!remoteStream && (
              <div className={cn("rounded-full", status === "ringing" && "hb-ringing")}>
                <Avatar
                  src={other.avatarUrl}
                  name={other.name ?? other.username}
                  size="xl"
                  className="h-24 w-24 ring-4 ring-white/20"
                />
              </div>
            )}
            <p className="text-lg font-medium">
              {status === "calling" && t("calling")}
              {status === "ringing" && t("incomingCall")}
              {status === "connecting" && t("connecting")}
            </p>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="flex shrink-0 flex-col items-center gap-3 bg-black p-6">
        {status === "ringing" ? (
          <div className="flex items-center gap-10">
            <Button
              size="icon"
              variant="destructive"
              onClick={onReject}
              className="h-16 w-16 rounded-full"
              aria-label={t("reject")}
            >
              <PhoneOff className="h-6 w-6" />
            </Button>
            <Button
              size="icon"
              onClick={onAccept}
              className="hb-ringing h-16 w-16 rounded-full bg-green-600 hover:bg-green-700"
              aria-label={t("accept")}
            >
              <Phone className="h-6 w-6" />
            </Button>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-4">
              <Button
                size="icon"
                variant="secondary"
                onClick={onToggleMute}
                className="h-12 w-12 rounded-full bg-white/10 hover:bg-white/20"
                aria-label={isMuted ? t("unmute") : t("mute")}
              >
                {isMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              </Button>

              {isVideoCall && (
                <Button
                  size="icon"
                  variant="secondary"
                  onClick={onToggleVideo}
                  className="h-12 w-12 rounded-full bg-white/10 hover:bg-white/20"
                  aria-label={isVideoOff ? t("cameraOn") : t("cameraOff")}
                >
                  {isVideoOff ? <VideoOff className="h-5 w-5" /> : <Video className="h-5 w-5" />}
                </Button>
              )}

              <Button
                size="icon"
                variant="destructive"
                onClick={onEnd}
                className="h-14 w-14 rounded-full"
                aria-label={t("end")}
              >
                <PhoneOff className="h-6 w-6" />
              </Button>
            </div>

            {/* CHANGE (call-audio): permanently visible, live audio controls —
                mic boost affects what the peer hears; speaker affects playback. */}
            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
              <label className="flex items-center gap-2 text-xs text-white/70">
                <Mic className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only">
                  {t("micVolume", { defaultValue: "Microphone volume" })}
                </span>
                <input
                  type="range"
                  min={0}
                  max={200}
                  value={Math.round(micGain * 100)}
                  onChange={(e) => onMicGainChange(Number(e.target.value) / 100)}
                  className="hb-range w-28 sm:w-36"
                  aria-label={t("micVolume", { defaultValue: "Microphone volume" })}
                />
                <span className="w-10 tabular-nums text-white/90">
                  {Math.round(micGain * 100)}%
                </span>
              </label>
              <label className="flex items-center gap-2 text-xs text-white/70">
                <Volume2 className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only">
                  {t("speakerVolume", { defaultValue: "Speaker volume" })}
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(speakerVolume * 100)}
                  onChange={(e) => {
                    const v = Number(e.target.value) / 100;
                    setSpeakerVolume(v);
                    saveSpeakerVolume(v);
                  }}
                  className="hb-range w-28 sm:w-36"
                  aria-label={t("speakerVolume", { defaultValue: "Speaker volume" })}
                />
                <span className="w-10 tabular-nums text-white/90">
                  {Math.round(speakerVolume * 100)}%
                </span>
              </label>
            </div>
          </>
        )}

        <p className="text-center text-xs text-white/60">
          {isVideoCall ? t("videoCall") : t("voiceCall")}
        </p>
      </div>
    </div>
  );
}
