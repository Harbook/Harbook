"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link2, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown";
import { useToast } from "@/hooks/use-toast";

export interface ShareMenuProps {
  /** Text used by the native share sheet and social intents. */
  title: string;
  /** Locale-aware path; resolved against the current origin at click time. */
  path?: string;
  /** Absolute URL, when already known. Takes precedence over `path`. */
  url?: string;
  size?: "sm" | "md" | "icon";
  variant?: "default" | "outline" | "ghost";
  iconOnly?: boolean;
  className?: string;
  onShared?: () => void;
}

/**
 * Share control with a native share sheet when available, plus copy-link and
 * social intents. Works for profiles, articles, books and posts.
 */
export function ShareMenu({
  title,
  path,
  url,
  size = "sm",
  variant = "outline",
  iconOnly = false,
  className,
  onShared,
}: ShareMenuProps) {
  const tCommon = useTranslations("common");
  const toast = useToast();
  const [canNativeShare, setCanNativeShare] = useState(false);

  // Detect after mount so server and client markup stay identical.
  useEffect(() => {
    setCanNativeShare(typeof navigator !== "undefined" && Boolean(navigator.share));
  }, []);

  const resolveUrl = () => url ?? new URL(path ?? "/", window.location.origin).toString();

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(resolveUrl());
      toast.success(tCommon("linkCopied"));
      onShared?.();
    } catch {
      toast.error(tCommon("linkCopied"));
    }
  };

  const nativeShare = async () => {
    try {
      await navigator.share({ title, url: resolveUrl() });
      onShared?.();
    } catch {
      // The visitor dismissed the share sheet.
    }
  };

  const openIntent = (template: (encodedUrl: string, encodedTitle: string) => string) => {
    const shareUrl = resolveUrl();
    const href = template(encodeURIComponent(shareUrl), encodeURIComponent(title));
    window.open(href, "_blank", "noopener,noreferrer");
    onShared?.();
  };

  const networks = [
    {
      key: "x",
      label: "X",
      href: (u: string, t: string) => `https://twitter.com/intent/tweet?url=${u}&text=${t}`,
    },
    {
      key: "facebook",
      label: "Facebook",
      href: (u: string) => `https://www.facebook.com/sharer/sharer.php?u=${u}`,
    },
    {
      key: "linkedin",
      label: "LinkedIn",
      href: (u: string) => `https://www.linkedin.com/sharing/share-offsite/?url=${u}`,
    },
    {
      key: "whatsapp",
      label: "WhatsApp",
      href: (u: string, t: string) => `https://wa.me/?text=${t}%20${u}`,
    },
    {
      key: "telegram",
      label: "Telegram",
      href: (u: string, t: string) => `https://t.me/share/url?url=${u}&text=${t}`,
    },
  ];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size={size}
          variant={variant}
          className={className}
          aria-label={tCommon("share")}
        >
          <Share2 className={iconOnly ? "h-4 w-4" : "me-1.5 h-4 w-4"} aria-hidden="true" />
          {!iconOnly && tCommon("share")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[180px]">
        {canNativeShare && (
          <DropdownMenuItem onClick={() => void nativeShare()}>
            <Share2 className="me-2 h-4 w-4" aria-hidden="true" />
            {tCommon("share")}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => void copyLink()}>
          <Link2 className="me-2 h-4 w-4" aria-hidden="true" />
          {tCommon("copyLink")}
        </DropdownMenuItem>
        {networks.map((network) => (
          <DropdownMenuItem key={network.key} onClick={() => openIntent(network.href)}>
            {network.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
