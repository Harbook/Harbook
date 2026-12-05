import { ImageResponse } from "next/og";
import { getPublicProfile } from "@/server/users/profile.service";
import { getBranding } from "@/server/branding/branding.service";

export const alt = "Author profile";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/**
 * Generated social card for an author profile.
 *
 * Text is intentionally Latin-only: ImageResponse renders with an embedded
 * default font that has no Arabic glyphs. Usernames are always ASCII, and the
 * counters use Latin digits, so the card renders correctly for every author.
 * Add an Arabic TTF to the repository to localise the card later.
 */
export default async function AuthorOpenGraphImage({
  params,
}: {
  params: Promise<{ locale: string; username: string }>;
}) {
  const { username } = await params;

  const profile = await getPublicProfile(username).catch(() => null);
  const branding = await getBranding().catch(() => null);

  const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
  const counters = [
    { label: "Articles", value: profile?.stats.articles ?? 0 },
    { label: "Books", value: profile?.stats.books ?? 0 },
    { label: "Posts", value: profile?.stats.posts ?? 0 },
    { label: "Followers", value: profile?.stats.followers ?? 0 },
  ];

  // Only render the brand name when it is Latin-safe for the embedded font.
  const brand = branding?.appName && /^[\x20-\x7E]+$/.test(branding.appName) ? branding.appName : null;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "linear-gradient(135deg, #1c1917 0%, #292524 55%, #0f766e 100%)",
          color: "#fafaf9",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 32 }}>
          {profile?.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders through satori, which only supports a plain <img>; next/image cannot run here.
            <img
              src={profile.avatarUrl}
              alt=""
              width={148}
              height={148}
              style={{ width: 148, height: 148, borderRadius: 999, objectFit: "cover" }}
            />
          ) : (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 148,
                height: 148,
                borderRadius: 999,
                background: "rgba(250,250,249,0.14)",
                fontSize: 64,
                fontWeight: 700,
              }}
            >
              {username.slice(0, 1).toUpperCase()}
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 68, fontWeight: 700, letterSpacing: -1 }}>
              {`@${username}`}
            </div>
            <div style={{ display: "flex", fontSize: 30, opacity: 0.75, marginTop: 8 }}>
              {profile ? "Author profile" : "Profile not found"}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", gap: 24 }}>
          {counters.map((counter) => (
            <div
              key={counter.label}
              style={{
                display: "flex",
                flexDirection: "column",
                flex: 1,
                padding: "28px 32px",
                borderRadius: 24,
                background: "rgba(250,250,249,0.10)",
              }}
            >
              <div style={{ display: "flex", fontSize: 56, fontWeight: 700 }}>
                {compact.format(counter.value)}
              </div>
              <div style={{ display: "flex", fontSize: 24, opacity: 0.8, marginTop: 6 }}>
                {counter.label}
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 26, opacity: 0.7 }}>
          <div style={{ display: "flex" }}>{brand ?? ""}</div>
          <div style={{ display: "flex" }}>{`/authors/${username}`}</div>
        </div>
      </div>
    ),
    size,
  );
}