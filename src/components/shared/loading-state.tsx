import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Spinner } from "../ui/spinner";
// import { Spinner } from "@/components/ui";

export interface LoadingStateProps {
  label?: string;
  className?: string;
}

export function LoadingState({ label, className }: LoadingStateProps) {
  const t = useTranslations("common");

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex flex-col items-center justify-center gap-3 py-12 text-muted-foreground",
        className,
      )}
    >
      <Spinner size="lg" />
      <p className="text-sm">{label ?? t("loading")}</p>
    </div>
  );
}
