import { Avatar } from "@/components/ui/avatar";
import { ShieldCheck, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";

interface AvatarWithShieldProps {
  src?: string | null;
  name: string;
  size?: "sm" | "md" | "lg";
  isSecure: boolean;
  className?: string;
}

/**
 * Displays the user's avatar with a security shield badge overlay.
 * Green shield when 2FA is enabled, warning shield when disabled.
 */
export function AvatarWithShield({
  src,
  name,
  size = "md",
  isSecure,
  className,
}: AvatarWithShieldProps) {
  const badgeSizeClasses = {
    sm: "h-4 w-4",
    md: "h-5 w-5",
    lg: "h-8 w-8",
  };

  const iconSizeClasses = {
    sm: "h-2.5 w-2.5",
    md: "h-3 w-3",
    lg: "h-4 w-4",
  };

  return (
    <div className={cn("relative inline-block shrink-0", className)}>
      <Avatar src={src} name={name} size={size} />
      <div
        className={cn(
          "absolute -bottom-0.5 -right-0.5 flex items-center justify-center rounded-full shadow-md ring-2 ring-background transition-colors",
          badgeSizeClasses[size],
          isSecure ? "bg-success text-success-foreground" : "bg-warning text-warning-foreground",
        )}
      >
        {isSecure ? (
          <ShieldCheck className={iconSizeClasses[size]} />
        ) : (
          <ShieldAlert className={iconSizeClasses[size]} />
        )}
      </div>
    </div>
  );
}
