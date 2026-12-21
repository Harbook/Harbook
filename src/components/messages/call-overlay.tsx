"use client";

import { useEffect, useRef } from "react";
import { Phone, PhoneOff, Video, VideoOff, Mic, MicOff } from "lucide-react";
import { Button } from "@/components/ui/button";

interface CallOverlayProps {
  state: "calling" | "ringing" | "connected";
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  isVideo: boolean;
  onEnd(): void;
  onToggleVideo?(): void;
  onToggleAudio?(): void;
}

export function CallOverlay({
  state,
  localStream,
  remoteStream,
  isVideo,
  onEnd,
  onToggleVideo,
  onToggleAudio,
}: CallOverlayProps) {
  const localRef = useRef<HTMLVideoElement>(null);
  const remoteRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (localRef.current && localStream) localRef.current.srcObject = localStream;
    if (remoteRef.current && remoteStream) remoteRef.current.srcObject = remoteStream;
  }, [localStream, remoteStream]);

  return (
    <div className="fixed inset-0 z-[9999] flex flex-col bg-black/95">
      {/* Remote video */}
      <div className="relative flex-1">
        {isVideo ? (
          <video
            ref={remoteRef}
            autoPlay
            playsInline
            className="h-full w-full object-contain"
          />
        ) : (
          <div className="flex h-full items-center justify-center">
            <div className="h-32 w-32 animate-pulse rounded-full bg-white/10" />
          </div>
        )}

        {/* Local PiP */}
        {isVideo && localStream && (
          <video
            ref={localRef}
            autoPlay
            muted
            playsInline
            className="absolute end-4 top-4 h-32 w-24 rounded-lg object-cover shadow-lg sm:h-40 sm:w-30"
          />
        )}

        {/* Status */}
        {state === "calling" && (
          <div className="absolute inset-0 flex items-center justify-center">
            <p className="text-lg text-white">Calling...</p>
          </div>
        )}
        {state === "ringing" && (
          <div className="absolute inset-0 flex items-center justify-center">
            <p className="text-lg text-white">Incoming call...</p>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="flex shrink-0 items-center justify-center gap-4 p-6">
        <Button
          size="icon"
          variant="secondary"
          onClick={onToggleAudio}
          className="h-12 w-12 rounded-full"
        >
          <Mic className="h-5 w-5" />
        </Button>
        {isVideo && (
          <Button
            size="icon"
            variant="secondary"
            onClick={onToggleVideo}
            className="h-12 w-12 rounded-full"
          >
            <Video className="h-5 w-5" />
          </Button>
        )}
        <Button
          size="icon"
          variant="destructive"
          onClick={onEnd}
          className="h-14 w-14 rounded-full"
        >
          <PhoneOff className="h-6 w-6" />
        </Button>
      </div>
    </div>
  );
}