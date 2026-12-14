/**
 * Shared Open Graph card renderer.
 *
 * Constraints that shape this design:
 * - satori (the engine behind next/og) has no Arabic shaping or bidi support,
 *   so every string rendered here must be Latin-safe. Arabic titles belong in
 *   og:title / og:description, which social platforms render as text below the
 *   image, and in the cover artwork itself.
 * - Every element with more than one child needs an explicit flex display.
 * - Only plain <img> is supported; next/image cannot run here.
 */

export const OG_SIZE = { width: 1200, height: 630 };

export interface OgStat {
  label: string;
  value: number;
}

export interface OgCardProps {
  /** Content type badge, e.g. "Article", "Book", "Post", "Author". */
  kind: string;
  /** Primary Latin-safe line, usually @username or the platform name. */
  headline: string;
  /** Optional Latin-safe secondary line. */
  subline?: string | null;
  /** Cover artwork or avatar. */
  imageUrl?: string | null;
  imageShape?: "cover" | "avatar";
  stats?: OgStat[];
  brand?: string | null;
  footer?: string | null;
}

/** Returns the value only when the embedded font can render it. */
export function latinSafe(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed && /^[\x20-\x7E]+$/.test(trimmed) ? trimmed : null;
}

const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export function ogCard({
  kind,
  headline,
  subline,
  imageUrl,
  imageShape = "cover",
  stats = [],
  brand,
  footer,
}: OgCardProps) {
  const isAvatar = imageShape === "avatar";

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 64,
        background: "linear-gradient(135deg, #1c1917 0%, #292524 55%, #0f766e 100%)",
        color: "#fafaf9",
        fontFamily: "sans-serif",
      }}
    >
      <div
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 48 }}
      >
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <div
            style={{
              display: "flex",
              alignSelf: "flex-start",
              padding: "8px 20px",
              borderRadius: 999,
              background: "rgba(250,250,249,0.14)",
              fontSize: 24,
              letterSpacing: 2,
            }}
          >
            {kind.toUpperCase()}
          </div>

          <div
            style={{
              display: "flex",
              fontSize: 64,
              fontWeight: 700,
              marginTop: 28,
              letterSpacing: -1,
            }}
          >
            {headline}
          </div>

          {subline ? (
            <div style={{ display: "flex", fontSize: 30, opacity: 0.75, marginTop: 12 }}>
              {subline}
            </div>
          ) : null}
        </div>

        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- satori only supports a plain <img>.
          <img
            src={imageUrl}
            alt=""
            width={isAvatar ? 200 : 330}
            height={isAvatar ? 200 : 440}
            style={{
              width: isAvatar ? 200 : 330,
              height: isAvatar ? 200 : 440,
              borderRadius: isAvatar ? 999 : 20,
              objectFit: "cover",
            }}
          />
        ) : (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: isAvatar ? 200 : 330,
              height: isAvatar ? 200 : 440,
              borderRadius: isAvatar ? 999 : 20,
              background: "rgba(250,250,249,0.10)",
              fontSize: 96,
              fontWeight: 700,
            }}
          >
            {headline.replace("@", "").slice(0, 1).toUpperCase()}
          </div>
        )}
      </div>

      {stats.length > 0 ? (
        <div style={{ display: "flex", gap: 20 }}>
          {stats.map((stat) => (
            <div
              key={stat.label}
              style={{
                display: "flex",
                flexDirection: "column",
                flex: 1,
                padding: "22px 28px",
                borderRadius: 20,
                background: "rgba(250,250,249,0.10)",
              }}
            >
              <div style={{ display: "flex", fontSize: 46, fontWeight: 700 }}>
                {compact.format(stat.value)}
              </div>
              <div style={{ display: "flex", fontSize: 22, opacity: 0.8, marginTop: 4 }}>
                {stat.label}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ display: "flex" }} />
      )}

      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24, opacity: 0.7 }}>
        <div style={{ display: "flex" }}>{brand ?? ""}</div>
        <div style={{ display: "flex" }}>{footer ?? ""}</div>
      </div>
    </div>
  );
}
