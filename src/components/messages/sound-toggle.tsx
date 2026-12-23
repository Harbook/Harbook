"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Volume2, VolumeX } from "lucide-react";
import { sound } from "@/lib/sound-engine";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * CHANGE (messaging-sounds): the single visible master-mute control.
 * Mutes ALL synthesized sounds (rings included) in one click and shows the
 * current state. Mounted in the shell header, thread header and call overlay.
 * The mounted guard keeps SSR/client icons identical (persisted mute state is
 * only read after hydration).
 */
export function SoundToggle({ className }: { className?: string }) {
  const t = useTranslations("messages");
  const muted = useSyncExternalStore(
    sound.subscribeMuted,
    sound.getMuted,
    () => true,
  );
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const showMuted = mounted ? muted : true;

  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn("h-9 w-9 shrink-0", className)}
      aria-label={
        showMuted
          ? t("unmuteSounds", { defaultValue: "Unmute sounds" })
          : t("muteSounds", { defaultValue: "Mute sounds" })
      }
      aria-pressed={showMuted}
      onClick={() => sound.setMuted(!muted)}
    >
      {showMuted ? (
        <VolumeX className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Volume2 className="h-4 w-4" aria-hidden="true" />
      )}
    </Button>
  );
}