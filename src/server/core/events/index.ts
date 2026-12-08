/**
 * Domain event definitions.
 *
 * Producers publish these to the outbox (see jobs/outbox.service); consumers
 * register handlers in jobs/schedules.ts. Centralising the topic names here
 * keeps producers and consumers in sync and makes grep-friendly audit trails.
 */

export const DOMAIN_EVENTS = {
  // Auth
  USER_REGISTERED: "user.registered",
  USER_EMAIL_VERIFIED: "user.email_verified",
  USER_PASSWORD_CHANGED: "user.password_changed",
  USER_DELETED: "user.deleted",
  USER_SESSION_REVOKED: "user.session_revoked",

  // Content
  ARTICLE_PUBLISHED: "article.published",
  ARTICLE_UNPUBLISHED: "article.unpublished",
  ARTICLE_UPDATED: "article.updated",
  BOOK_PUBLISHED: "book.published",
  BOOK_UNPUBLISHED: "book.unpublished",
  CHAPTER_PUBLISHED: "chapter.published",

  // Marketplace
  ORDER_CREATED: "order.created",
  ORDER_PAID: "order.paid",
  ORDER_REFUNDED: "order.refunded",
  CHECKOUT_COMPLETED: "checkout.completed",

  // Wallet
  PAYOUT_REQUESTED: "payout.requested",
  PAYOUT_APPROVED: "payout.approved",
  PAYOUT_PAID: "payout.paid",
  PAYOUT_REJECTED: "payout.rejected",

  // Subscriptions
  SUBSCRIPTION_CREATED: "subscription.created",
  SUBSCRIPTION_RENEWED: "subscription.renewed",
  SUBSCRIPTION_CANCELED: "subscription.canceled",

  // Social
  POST_CREATED: "post.created",
  COMMENT_CREATED: "comment.created",
  FOLLOW_CREATED: "follow.created",

  // Feed
  FEED_FANOUT: "feed.fanout",

  // Notifications
  NOTIFICATION_EMAIL: "notifications.email",
  NOTIFICATION_IN_APP: "notifications.in_app",

  // Moderation
  REPORT_SUBMITTED: "report.submitted",
  REPORT_RESOLVED: "report.resolved",
  DMCA_RECEIVED: "dmca.received",
  DMCA_RESOLVED: "dmca.resolved",

  // System
  SYSTEM_BROADCAST: "system.broadcast",
} as const;

export type DomainEventType = (typeof DOMAIN_EVENTS)[keyof typeof DOMAIN_EVENTS];

/** Type guard for event topic validation. */
export function isDomainEvent(value: string): value is DomainEventType {
  return (Object.values(DOMAIN_EVENTS) as string[]).includes(value);
}
