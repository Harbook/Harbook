"use client";

/**
 * Re-exports the FollowButton from social so consumers can import it from
 * either location. This keeps the feed module self-contained without
 * duplicating the actual implementation.
 */
export { FollowButton } from "@/components/social";
export type { FollowButtonProps } from "@/components/social";
