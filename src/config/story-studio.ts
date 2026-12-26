/**
 * CHANGE (story-studio): single source of truth for every creative preset.
 * Shared by the composer (UI), the viewer (rendering) and the server
 * (validation) — a preset can never exist on one side only.
 * Pure module: safe to import from server code.
 */

export interface StoryFontPreset {
  id: string;
  label: string;
  className: string;
  style?: Record<string, string>;
}

export const STORY_FONTS: StoryFontPreset[] = [
  { id: "classic", label: "Classic", className: "font-sans font-bold" },
  { id: "serif", label: "Serif", className: "font-serif italic" },
  { id: "mono", label: "Mono", className: "font-mono" },
  { id: "headline", label: "Headline", className: "font-sans font-black uppercase tracking-wider" },
  { id: "elegant", label: "Elegant", className: "font-serif", style: { letterSpacing: "0.06em" } },
  {
    id: "handwritten",
    label: "Handwritten",
    className: "",
    style: { fontFamily: '"Segoe Script","Comic Sans MS",cursive' },
  },
  { id: "typewriter", label: "Typewriter", className: "font-mono uppercase tracking-widest" },
  {
    id: "neon",
    label: "Neon",
    className: "font-sans font-bold",
    style: { textShadow: "0 0 8px currentColor, 0 0 26px currentColor" },
  },
  {
    id: "outline",
    label: "Outline",
    className: "font-sans font-black",
    style: { WebkitTextStroke: "1.5px currentColor", WebkitTextFillColor: "transparent" },
  },
  {
    id: "shadow",
    label: "Shadow",
    className: "font-sans font-bold",
    style: { textShadow: "2px 3px 0 rgba(0,0,0,0.45)" },
  },
];

export const STORY_TEXT_COLORS = [
  "#ffffff",
  "#0f172a",
  "#ef4444",
  "#f97316",
  "#f59e0b",
  "#22c55e",
  "#14b8a6",
  "#0ea5e9",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
  "#f43f5e",
] as const;

export const DEFAULT_TEXT_COLOR = "#ffffff";

export interface StoryFilterPreset {
  id: string;
  label: string;
  css: string;
}

export const STORY_FILTERS: StoryFilterPreset[] = [
  { id: "none", label: "Original", css: "none" },
  { id: "vivid", label: "Vivid", css: "saturate(1.5) contrast(1.1)" },
  { id: "warm", label: "Warm", css: "sepia(0.3) saturate(1.3) hue-rotate(-10deg)" },
  { id: "cool", label: "Cool", css: "hue-rotate(15deg) saturate(1.2) brightness(1.05)" },
  { id: "mono", label: "Mono", css: "grayscale(1)" },
  { id: "noir", label: "Noir", css: "grayscale(1) contrast(1.4) brightness(0.9)" },
  { id: "fade", label: "Fade", css: "brightness(1.1) saturate(0.7) contrast(0.9)" },
  { id: "chrome", label: "Chrome", css: "saturate(1.3) contrast(1.15)" },
  {
    id: "dreamy",
    label: "Dreamy",
    css: "brightness(1.05) saturate(1.2) contrast(0.95) sepia(0.12)",
  },
  { id: "dramatic", label: "Dramatic", css: "contrast(1.35) saturate(1.1) brightness(0.95)" },
];

export interface StoryAnimationPreset {
  id: string;
  label: string;
  className: string;
}

export const STORY_ANIMATIONS: StoryAnimationPreset[] = [
  { id: "none", label: "None", className: "" },
  { id: "zoom-in", label: "Zoom In", className: "hb-anim-zoom-in" },
  { id: "zoom-out", label: "Zoom Out", className: "hb-anim-zoom-out" },
  { id: "pan-left", label: "Pan Left", className: "hb-anim-pan-left" },
  { id: "pan-right", label: "Pan Right", className: "hb-anim-pan-right" },
  { id: "float", label: "Float", className: "hb-anim-float" },
];

export interface StoryMusicPreset {
  id: string;
  label: string;
  emoji: string;
}

/** Tracks are synthesized at runtime by lib/story-music.ts — zero audio
 *  assets, zero licensing. Ids here must match the engine's definitions. */
export const STORY_MUSIC_TRACKS: StoryMusicPreset[] = [
  { id: "chill", label: "Chill", emoji: "🌊" },
  { id: "lofi", label: "Lo-Fi", emoji: "🎧" },
  { id: "upbeat", label: "Upbeat", emoji: "⚡" },
  { id: "romantic", label: "Romantic", emoji: "💜" },
  { id: "dreamy", label: "Dreamy", emoji: "✨" },
  { id: "epic", label: "Epic", emoji: "🔥" },
  { id: "oriental", label: "Oriental", emoji: "🪕" },
];

export const STICKER_GROUPS: Array<{ label: string; emojis: string[] }> = [
  { label: "Smileys", emojis: ["😀", "😂", "😍", "🥰", "😎", "🤩", "😭", "😡"] },
  { label: "Hearts", emojis: ["❤️", "🧡", "💛", "💚", "💙", "💜", "🖤", "💖"] },
  { label: "Hands", emojis: ["👍", "👏", "🙌", "🤝", "✌️", "🤞", "💪", "🙏"] },
  { label: "Party", emojis: ["🎉", "🎊", "🥳", "🎁", "🏆", "💯", "⭐", "🔥"] },
  { label: "Nature", emojis: ["🌹", "🌸", "🌈", "☀️", "🌙", "⚡", "🌊", "🍀"] },
  { label: "Food", emojis: ["☕", "🍕", "🍔", "🍰", "🍓", "🍉", "🍫", "🥤"] },
];

export const MAX_STICKERS = 10;
export const STICKER_MIN_SCALE = 0.25;
export const STICKER_MAX_SCALE = 6;
export const TEXT_MIN_SCALE = 0.25;
export const TEXT_MAX_SCALE = 8;

export interface StorySticker {
  emoji: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
}

export const isStoryFontId = (v: string) => STORY_FONTS.some((f) => f.id === v);
export const isStoryFilterId = (v: string) => STORY_FILTERS.some((f) => f.id === v);
export const isStoryAnimationId = (v: string) => STORY_ANIMATIONS.some((a) => a.id === v);
export const isStoryMusicId = (v: string) => STORY_MUSIC_TRACKS.some((m) => m.id === v);
export const isHexColor = (v: string) => /^#[0-9a-fA-F]{6}$/.test(v);

/** Server-safe sanitizer: clamps every numeric field, caps the list. */
export function sanitizeStickers(input: unknown): StorySticker[] {
  if (!Array.isArray(input)) return [];
  const out: StorySticker[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") continue;
    const s = raw as Record<string, unknown>;
    if (typeof s.emoji !== "string" || !s.emoji.trim() || s.emoji.length > 8) continue;
    const num = (v: unknown, fallback: number) =>
      typeof v === "number" && Number.isFinite(v) ? v : fallback;
    out.push({
      emoji: s.emoji,
      x: num(s.x, 50),
      y: num(s.y, 50),
      scale: Math.min(STICKER_MAX_SCALE, Math.max(STICKER_MIN_SCALE, num(s.scale, 1))),
      rotation: num(s.rotation, 0),
    });
    if (out.length >= MAX_STICKERS) break;
  }
  return out;
}
