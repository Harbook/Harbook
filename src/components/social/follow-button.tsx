"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { UserPlus, UserMinus } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { Button } from "@/components/ui";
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
  const { user } = useAuth();

  const { data } = useQuery({
    queryKey: ["follows", userId],
    queryFn: () => api.get<{ following: boolean }>(`/follows/${userId}`).then((d) => d.following),
    initialData: initialFollowing,
    enabled: !!user,
  });

  const following = data ?? false;
  const isSelf = user?.id === userId;

  const followMutation = useMutation({
    mutationFn: () => api.post(`/follows/${userId}`, {}),
    onSuccess: () => {
      queryClient.setQueryData(["follows", userId], true);
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  const unfollowMutation = useMutation({
    mutationFn: () => api.del(`/follows/${userId}`),
    onSuccess: () => {
      queryClient.setQueryData(["follows", userId], false);
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  if (!user || isSelf) return null;

  const handleClick = () => {
    if (following) {
      unfollowMutation.mutate();
    } else {
      followMutation.mutate();
    }
  };

  const Icon = following ? UserMinus : UserPlus;
  const label = following ? t("unfollowAuthor") : t("followAuthor");

  return (
    <Button
      size={size}
      variant={following ? "outline" : variant}
      onClick={handleClick}
      loading={followMutation.isPending || unfollowMutation.isPending}
    >
      {showIcon && <Icon className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />}
      {label}
    </Button>
  );
}
