import { prisma } from "@/server/database/prisma";
import { createLogger } from "@/server/core/logger";
import { sendEmail } from "@/server/notifications/email.service";

const logger = createLogger("cron:notification-dispatch");

/** Shape of the channels JSON stored in NotificationPreference. */
interface ChannelPrefs {
  email: boolean;
  inApp: boolean;
}

interface NotificationChannels {
  [type: string]: ChannelPrefs | undefined;
}

export async function runNotificationDispatch() {
  const startTime = Date.now();

  try {
    // Get unread notifications older than 1 hour
    const notifications = await prisma.notification.findMany({
      where: {
        readAt: null,
        createdAt: {
          lt: new Date(Date.now() - 60 * 60 * 1000),
        },
        emailSent: false,
      },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            notificationPreferences: true,
          },
        },
      },
      take: 100, // Limit batch size
    });

    logger.info({ count: notifications.length }, "Found notifications to dispatch");

    let sentCount = 0;
    let skippedCount = 0;

    for (const notification of notifications) {
      // Properly type the preferences instead of casting to `any`.
      const prefs = notification.user.notificationPreferences;
      const channels = (prefs?.channels ?? {}) as NotificationChannels;

      // FIX: the correct path is channels[type].email, not prefs.email[type].
      const channelPrefs = channels[notification.type];
      if (!channelPrefs?.email) {
        skippedCount++;
        await prisma.notification.update({
          where: { id: notification.id },
          data: { emailSent: true },
        });
        continue;
      }

      try {
        await sendEmail({
          to: notification.user.email,
          subject: notification.title,
          html: `<p>${notification.body ?? ""}</p>`,
        });

        await prisma.notification.update({
          where: { id: notification.id },
          data: { emailSent: true },
        });

        sentCount++;
      } catch (error) {
        logger.error(
          { notificationId: notification.id, error },
          "Failed to send notification email",
        );
      }
    }

    const duration = Date.now() - startTime;
    logger.info({ sentCount, skippedCount, duration }, "Notification dispatch completed");

    return { success: true, sentCount, skippedCount, duration };
  } catch (error) {
    logger.error({ error }, "Notification dispatch failed");
    return { success: false, error: String(error) };
  }
}
