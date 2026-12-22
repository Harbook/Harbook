"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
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
    if (localRef.current && localStream) {
      localRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (videoRef.current && remoteStream) videoRef.current.srcObject = remoteStream;
    if (audioRef.current && remoteStream) audioRef.current.srcObject = remoteStream;
  }, [remoteStream]);

  const isVideoCall = callType === "VIDEO";

  return (
    <div className="fixed inset-0 z-[9999] flex flex-col bg-black text-white">
      {/* Remote media area */}
      <div className="relative flex-1 overflow-hidden">
        {isVideoCall ? (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            className="h-full w-full object-cover"
          />
        ) : (
          <>
            <audio ref={audioRef} autoPlay />
            <div className="flex h-full items-center justify-center bg-gradient-to-br from-slate-900 to-black">
              <div className="flex flex-col items-center gap-4">
                <Avatar
                  src={other.avatarUrl}
                  name={other.name ?? other.username}
                  size="xl"
                  className="h-32 w-32 ring-4 ring-white/20"
                />
                <div className="text-center">
                  <p className="text-2xl font-semibold">
                    {other.name ?? other.username}
                  </p>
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
              "absolute end-4 top-4 h-32 w-24 rounded-xl border-2 border-white/20 object-cover shadow-xl sm:h-40 sm:w-30",
              isVideoOff && "hidden",
            )}
          />
        )}

        {/* Duration (video) */}
        {isVideoCall && status === "connected" && (
          <div className="absolute start-4 top-4 rounded-full bg-black/60 px-3 py-1 text-sm backdrop-blur">
            {formatDuration(duration)}
          </div>
        )}

        {/* Status (video) */}
        {isVideoCall && status !== "connected" && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/50">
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
              className="h-16 w-16 rounded-full bg-green-600 hover:bg-green-700"
              aria-label={t("accept")}
            >
              <Phone className="h-6 w-6" />
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-4">
            <Button
              size="icon"
              variant="secondary"
              onClick={onToggleMute}
              className="h-12 w-12 rounded-full bg-white/10 hover:bg-white/20"
              aria-label={isMuted ? t("unmute") : t("mute")}
            >
              {isMuted ? (
                <MicOff className="h-5 w-5" />
              ) : (
                <Mic className="h-5 w-5" />
              )}
            </Button>

            {isVideoCall && (
              <Button
                size="icon"
                variant="secondary"
                onClick={onToggleVideo}
                className="h-12 w-12 rounded-full bg-white/10 hover:bg-white/20"
                aria-label={isVideoOff ? t("cameraOn") : t("cameraOff")}
              >
                {isVideoOff ? (
                  <VideoOff className="h-5 w-5" />
                ) : (
                  <Video className="h-5 w-5" />
                )}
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
        )}

        <p className="text-center text-xs text-white/60">
          {isVideoCall ? t("videoCall") : t("voiceCall")}
        </p>
      </div>
    </div>
  );
}