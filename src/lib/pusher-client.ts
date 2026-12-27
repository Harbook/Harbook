"use client";

import Pusher, { type Channel } from "pusher-js";

/**
 * CHANGE (db-load): ONE Pusher connection per browser tab, with reference-
 * counted channel subscriptions.
 *
 * Every hook used to call `new Pusher(...)` and `pusher.disconnect()` on
 * unmount: several parallel sockets per tab, each burning a slot against the
 * Pusher concurrent-connection quota, and any unmount could tear down a socket
 * another hook still needed.
 *
 * Reference counting matters because TWO consumers now share the same
 * `private-user-{id}` channel (the notification bell and the messenger list).
 * A plain `unsubscribe()` or `unbind_all()` from one of them would silently
 * kill the other. `subscribeShared` only tears the channel down when the LAST
 * consumer releases it.
 *
 * Per-channel auth: pusher-js supports a single global authEndpoint, so a
 * custom `authorizer` routes by channel-name prefix and posts the form-encoded
 * body pusher-js expects (socket_id + channel_name).
 */

let client: Pusher | null = null;
let warnedMissingEnv = false;

interface SharedChannel {
  channel: Channel;
  refs: number;
}
const sharedChannels = new Map<string, SharedChannel>();

function endpointForChannel(channelName: string): string | null {
  if (channelName.startsWith("private-user-")) return "/api/v1/notifications/auth";
  if (channelName.startsWith("private-call-")) return "/api/v1/calls/auth";
  if (channelName.startsWith("private-conversation-")) return "/api/v1/messages/auth";
  return null;
}

export function getPusherClient(): Pusher | null {
  if (typeof window === "undefined") return null;

  const key = process.env.NEXT_PUBLIC_PUSHER_KEY;
  const cluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER;
  if (!key || !cluster) {
    if (!warnedMissingEnv) {
      warnedMissingEnv = true;
      console.warn("[pusher] env vars missing — realtime disabled");
    }
    return null;
  }

  if (!client) {
    client = new Pusher(key, {
      cluster,
      authorizer: (channel: Channel) => ({
        authorize: (socketId, callback) => {
          const endpoint = endpointForChannel(channel.name);
          if (!endpoint) {
            callback(new Error(`No auth endpoint for channel ${channel.name}`), null);
            return;
          }

          void fetch(endpoint, {
            method: "POST",
            credentials: "include",
            headers: { "content-type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              socket_id: socketId,
              channel_name: channel.name,
            }).toString(),
          })
            .then(async (res) => {
              if (!res.ok) throw new Error(`Pusher auth failed (${res.status})`);
              return (await res.json()) as { auth: string; channel_data?: string };
            })
            .then((data) => callback(null, data))
            .catch((error: unknown) =>
              callback(
                error instanceof Error ? error : new Error("Pusher auth failed"),
                null,
              ),
            );
        },
      }),
    });
  }

  return client;
}

/**
 * Subscribe to a channel on the shared connection.
 *
 * Returns the channel plus a `release()` that MUST be called on unmount.
 * Callers must unbind their own handlers with `channel.unbind(event, fn)` —
 * never `unbind_all()` — because other consumers may share the channel.
 * The channel itself is only unsubscribed when the last consumer releases.
 */
export function subscribeShared(
  channelName: string,
): { channel: Channel; release: () => void } | null {
  const pusher = getPusherClient();
  if (!pusher) return null;

  let entry = sharedChannels.get(channelName);
  if (!entry) {
    entry = { channel: pusher.subscribe(channelName), refs: 0 };
    sharedChannels.set(channelName, entry);
  }
  entry.refs += 1;

  const owned = entry;
  let released = false;

  return {
    channel: owned.channel,
    release: () => {
      if (released) return;
      released = true;
      owned.refs -= 1;
      if (owned.refs <= 0) {
        sharedChannels.delete(channelName);
        owned.channel.unbind_all();
        pusher.unsubscribe(channelName);
      }
    },
  };
}