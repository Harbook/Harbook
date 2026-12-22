import { prisma } from "@/server/database/prisma";

export interface NotificationChannelPrefs {
  email: boolean;
  inApp: boolean;
}

export interface NotificationPreferences {
  channels: Record<string, NotificationChannelPrefs>;
  marketingEmails: boolean;
}

const DEFAULT_CHANNELS: Record<string, NotificationChannelPrefs> = {
  follow: { email: false, inApp: true },
  like: { email: false, inApp: true },
  comment: { email: true, inApp: true },
  story_reply: { email: false, inApp: true },
  story_reaction: { email: false, inApp: true },
  message: { email: false, inApp: true },
  sale: { email: true, inApp: true },
  payout_approved: { email: true, inApp: true },
  payout_rejected: { email: true, inApp: true },
  new_chapter: { email: false, inApp: true },
  collaboration: { email: true, inApp: true },
  contribution_request: { email: true, inApp: true },
  contribution_approved: { email: true, inApp: true },
  contribution_rejected: { email: true, inApp: true },
  system: { email: true, inApp: true },
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export async function getPreferences(userId: string): Promise<NotificationPreferences> {
  const row = await prisma.notificationPreference.findUnique({ where: { userId } });
  if (!row) {
    return { channels: DEFAULT_CHANNELS, marketingEmails: false };
  }

  const stored = asRecord(row.channels);
  const channels: Record<string, NotificationChannelPrefs> = { ...DEFAULT_CHANNELS };
  for (const [key, value] of Object.entries(stored)) {
    if (value && typeof value === "object") {
      const v = value as { email?: boolean; inApp?: boolean };
      channels[key] = {
        email: typeof v.email === "boolean" ? v.email : DEFAULT_CHANNELS[key]?.email ?? false,
        inApp: typeof v.inApp === "boolean" ? v.inApp : DEFAULT_CHANNELS[key]?.inApp ?? true,
      };
    }
  }

  return { channels, marketingEmails: row.marketingEmails };
}

export async function updatePreferences(
  userId: string,
  input: Partial<NotificationPreferences>,
): Promise<NotificationPreferences> {
  const current = await getPreferences(userId);

  const channels = { ...current.channels };
  if (input.channels) {
    for (const [key, value] of Object.entries(input.channels)) {
      if (value && typeof value === "object") {
        channels[key] = {
          email:
            typeof value.email === "boolean"
              ? value.email
              : current.channels[key]?.email ?? false,
          inApp:
            typeof value.inApp === "boolean"
              ? value.inApp
              : current.channels[key]?.inApp ?? true,
        };
      }
    }
  }

  const marketingEmails =
    typeof input.marketingEmails === "boolean" ? input.marketingEmails : current.marketingEmails;

  await prisma.notificationPreference.upsert({
    where: { userId },
    update: { channels: channels as never, marketingEmails },
    create: { userId, channels: channels as never, marketingEmails },
  });

  return { channels, marketingEmails };
}

/** Check whether a specific notification type should be sent via a given channel. */
export async function shouldNotify(
  userId: string,
  type: string,
  channel: "email" | "inApp",
): Promise<boolean> {
  const prefs = await getPreferences(userId);
  const ch = prefs.channels[type] ?? prefs.channels.system ?? { email: false, inApp: true };
  return ch[channel] ?? false;
}