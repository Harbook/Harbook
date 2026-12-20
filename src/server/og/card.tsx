/**
 * Shared Open Graph card renderer — v2.
 *
 * Design principles:
 * - No unnecessary badges, paths, or domains
 * - Supports avatar + cover for author cards
 * - Supports single cover for articles/books
 * - All images must be pre-loaded as Data URIs (see image-loader.ts)
 * - Satori constraints: no Arabic shaping, explicit flex everywhere
 */

export const OG_SIZE = { width: 1200, height: 630 };

export interface OgStat {
  label: string;
  value: number;
}

export interface OgCardProps {
  /** Content type badge — only shown when explicitly wanted. */
  kind?: string | null;
  /** Primary headline (Latin-safe). */
  headline: string;
  /** Optional secondary line. */
  subline?: string | null;
  /** Main image (cover for articles/books, avatar for authors/posts). */
  imageUrl?: string | null;
  /** Shape of the main image. */
  imageShape?: "cover" | "avatar";
  /** Background cover image (for author cards). */
  coverImageUrl?: string | null;
  /** Small avatar shown next to the headline. */
  avatarUrl?: string | null;
  /** Stats row. */
  stats?: OgStat[];
  /** Brand name (bottom-left). */
  brand?: string | null;
  /** Footer text (bottom-right) — use sparingly. */
  footer?: string | null;
}

const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** Returns the value only when the embedded font can render it. */
export function latinSafe(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed && /^[\x20-\x7E]+$/.test(trimmed) ? trimmed : null;
}

export function ogCard({
  kind,
  headline,
  subline,
  imageUrl,
  imageShape = "cover",
  coverImageUrl,
  avatarUrl,
  stats = [],
  brand,
  footer,
}: OgCardProps) {
  const isAvatar = imageShape === "avatar";
  const hasCover = Boolean(coverImageUrl);

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        position: "relative",
        overflow: "hidden",
        background: "linear-gradient(135deg, #0f0f0f 0%, #1a1a2e 50%, #16213e 100%)",
        color: "#ffffff",
        fontFamily: "sans-serif",
      }}
    >
      {/* Background cover image (author cards) */}
      {hasCover ? (
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            display: "flex",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- Satori only supports plain <img> */}
          <img
            src={coverImageUrl!}
            alt=""
            width={1200}
            height={630}
            style={{
              width: 1200,
              height: 630,
              objectFit: "cover",
              opacity: 0.3,
            }}
          />
        </div>
      ) : null}

      {/* Dark overlay for readability */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          display: "flex",
          background: hasCover
            ? "linear-gradient(180deg, rgba(0,0,0,0.4) 0%, rgba(0,0,0,0.7) 100%)"
            : "transparent",
        }}
      />

      {/* Main content */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          flex: 1,
          padding: 64,
          position: "relative",
        }}
      >
        {/* Top section: headline + image */}
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 48,
          }}
        >
          {/* Left: text content */}
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            {/* Kind badge — only if explicitly provided */}
            {kind ? (
              <div
                style={{
                  display: "flex",
                  alignSelf: "flex-start",
                  padding: "6px 16px",
                  borderRadius: 999,
                  background: "rgba(255,255,255,0.12)",
                  fontSize: 20,
                  letterSpacing: 1.5,
                  marginBottom: 20,
                }}
              >
                {kind.toUpperCase()}
              </div>
            ) : null}

            {/* Avatar + Headline row */}
            <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- Satori only supports plain <img>
                <img
                  src={avatarUrl}
                  alt=""
                  width={72}
                  height={72}
                  style={{
                    width: 72,
                    height: 72,
                    borderRadius: 999,
                    objectFit: "cover",
                    border: "3px solid rgba(255,255,255,0.3)",
                  }}
                />
              ) : null}
              <div style={{ display: "flex", flexDirection: "column" }}>
                <div
                  style={{
                    display: "flex",
                    fontSize: 56,
                    fontWeight: 700,
                    letterSpacing: -1,
                    lineHeight: 1.1,
                  }}
                >
                  {headline}
                </div>
                {subline ? (
                  <div
                    style={{
                      display: "flex",
                      fontSize: 28,
                      opacity: 0.7,
                      marginTop: 8,
                    }}
                  >
                    {subline}
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          {/* Right: main image (cover/avatar) */}
          {imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- Satori only supports plain <img>
            <img
              src={imageUrl}
              alt=""
              width={isAvatar ? 180 : 300}
              height={isAvatar ? 180 : 400}
              style={{
                width: isAvatar ? 180 : 300,
                height: isAvatar ? 180 : 400,
                borderRadius: isAvatar ? 999 : 16,
                objectFit: "cover",
                border: "2px solid rgba(255,255,255,0.15)",
              }}
            />
          ) : null}
        </div>

        {/* Stats row */}
        {stats.length > 0 ? (
          <div style={{ display: "flex", gap: 16, marginTop: 32 }}>
            {stats.map((stat) => (
              <div
                key={stat.label}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  flex: 1,
                  padding: "18px 24px",
                  borderRadius: 16,
                  background: "rgba(255,255,255,0.08)",
                  backdropFilter: "blur(10px)",
                }}
              >
                <div style={{ display: "flex", fontSize: 40, fontWeight: 700 }}>
                  {compact.format(stat.value)}
                </div>
                <div style={{ display: "flex", fontSize: 20, opacity: 0.7, marginTop: 4 }}>
                  {stat.label}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ display: "flex" }} />
        )}

        {/* Footer: brand only */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginTop: 24,
          }}
        >
          <div style={{ display: "flex", fontSize: 24, opacity: 0.6, fontWeight: 600 }}>
            {brand ?? ""}
          </div>
          {footer ? (
            <div style={{ display: "flex", fontSize: 20, opacity: 0.4 }}>
              {footer}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}