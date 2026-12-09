"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { UserPlus, UserMinus } from "lucide-react";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";

export interface FollowButtonProps {
  userId: string;
  initialFollowing?: boolean;
  size?: "sm" | "md" | "lg";
  variant?: "default" | "outline" | "ghost";
  showIcon?: boolean;
}

export function FollowButton({
  userId,
  initialFollowing,
  size = "sm",
  variant = "default",
  showIcon = true,
}: FollowButtonProps) {
  const t = useTranslations("social");
  const tRoot = useTranslations();
  const toast = useToast();
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();

  const { data } = useQuery({
    queryKey: ["follows", userId],
    queryFn: () => api.get<{ following: boolean }>(`/follows/${userId}`).then((d) => d.following),
    initialData: initialFollowing,
    enabled: Boolean(user),
    staleTime: 30_000,
  });

  const following = data ?? false;
  const isSelf = user?.id === userId;

  const mutation = useMutation({
    mutationFn: () =>
      following ? api.del(`/follows/${userId}`) : api.post(`/follows/${userId}`, {}),
    // Optimistic toggle so the control reacts immediately.
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ["follows", userId] });
      const previous = queryClient.getQueryData<boolean>(["follows", userId]) ?? false;
      queryClient.setQueryData(["follows", userId], !previous);
      return { previous };
    },
    onError: (error, _input, context) => {
      queryClient.setQueryData(["follows", userId], context?.previous ?? false);
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
    onSuccess: () => {
      // Follower counters live in server components: refresh the route data.
      router.refresh();
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["follows", userId] });
    },
  });

  // Guests get a working control that routes to login and returns here after.
  if (!user) {
    return (
      <Button asChild size={size} variant={variant}>
        <Link href={`/login?next=${encodeURIComponent(pathname)}`}>
          {showIcon && <UserPlus className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />}
          {t("followAuthor")}
        </Link>
      </Button>
    );
  }

  if (isSelf) return null;

  const Icon = following ? UserMinus : UserPlus;
  const label = following ? t("unfollowAuthor") : t("followAuthor");

  return (
    <Button
      type="button"
      size={size}
      variant={following ? "outline" : variant}
      onClick={() => mutation.mutate()}
      loading={mutation.isPending}
      aria-pressed={following}
    >
      {showIcon && <Icon className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />}
      {label}
    </Button>
  );
}
