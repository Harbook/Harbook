"use client";

/**
 * CHANGE (story-studio): procedural story music. Every track is synthesized
 * with Web Audio oscillators — no audio files, no licensing, no storage.
 * Deterministic seeded patterns so a track sounds the same on every play.
 *
 * Independent from the chat sound-engine (its own context + mute key):
 * muting chat UI sounds must not mute story content audio, and vice versa.
 * Autoplay policy: unlocked by the same first-gesture that opened the story.
 */

const MUTE_KEY = "hb:story-music-muted";

let ctx: AudioContext | null = null;
let musicGain: GainNode | null = null;
let schedulerTimer: number | null = null;
let nextLoopStart = 0;
let activeDef: TrackDef | null = null;
let unlockInstalled = false;
let muted = typeof window !== "undefined" ? localStorage.getItem(MUTE_KEY) === "1" : false;
const muteListeners = new Set<() => void>();

interface TrackDef {
  bpm: number;
  root: number;
  scale: number[];
  wave: OscillatorType;
  density: number;
  seed: number;
  hats?: boolean;
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const PENT = [0, 2, 4, 7, 9];
const HIJAZ = [0, 1, 4, 5, 7, 8, 11];

const TRACK_DEFS: Record<string, TrackDef> = {
  chill: { bpm: 84, root: 220, scale: PENT, wave: "sine", density: 0.55, seed: 11 },
  lofi: { bpm: 72, root: 196, scale: [0, 3, 5, 7, 10], wave: "triangle", density: 0.5, seed: 23 },
  upbeat: {
    bpm: 120,
    root: 262,
    scale: MAJOR,
    wave: "triangle",
    density: 0.8,
    seed: 37,
    hats: true,
  },
  romantic: { bpm: 76, root: 233, scale: MAJOR, wave: "sine", density: 0.6, seed: 41 },
  dreamy: { bpm: 64, root: 247, scale: PENT, wave: "sine", density: 0.4, seed: 53 },
  epic: { bpm: 100, root: 175, scale: MINOR, wave: "square", density: 0.7, seed: 67, hats: true },
  oriental: { bpm: 92, root: 220, scale: HIJAZ, wave: "triangle", density: 0.65, seed: 83 },
};

const LOOP_BEATS = 8;

function ensureCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
  return ctx;
}

/** Deterministic PRNG — the same track always plays the same melody. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function note(freq: number, start: number, dur: number, wave: OscillatorType, gain: number): void {
  if (!ctx || !musicGain) return;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(freq, start);
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(gain, start + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(g);
  g.connect(musicGain);
  osc.start(start);
  osc.stop(start + dur + 0.05);
}

const degFreq = (def: TrackDef, degree: number, octave = 1) =>
  def.root * octave * Math.pow(2, def.scale[degree % def.scale.length]! / 12);

function scheduleLoop(t0: number, def: TrackDef): void {
  const rng = mulberry32(def.seed);
  const beat = 60 / def.bpm;

  // Bass on every other beat, alternating root / fourth.
  for (let b = 0; b < LOOP_BEATS; b += 2) {
    const deg = b % 4 === 0 ? 0 : 3;
    note(degFreq(def, deg, 0.5), t0 + b * beat, beat * 1.6, "sine", 0.16);
  }
  // Soft pad chord twice per loop.
  for (const b of [0, 4]) {
    for (const deg of [0, 2, 4]) {
      note(degFreq(def, deg), t0 + b * beat, beat * 3.5, "sine", 0.045);
    }
  }
  // Seeded melody on 8th notes.
  for (let step = 0; step < LOOP_BEATS * 2; step++) {
    if (rng() < def.density) {
      const deg = Math.floor(rng() * def.scale.length);
      const octave = rng() < 0.25 ? 2 : 1;
      note(
        degFreq(def, deg, octave),
        t0 + (step * beat) / 2,
        beat * 0.45,
        def.wave,
        def.wave === "square" ? 0.05 : 0.08,
      );
    }
    if (def.hats && step % 2 === 1) {
      note(7000, t0 + (step * beat) / 2, 0.02, "square", 0.015);
    }
  }
}

export const storyMusic = {
  getMuted: () => muted,
  subscribeMuted(cb: () => void): () => void {
    muteListeners.add(cb);
    return () => muteListeners.delete(cb);
  },
  setMuted(v: boolean): void {
    muted = v;
    try {
      localStorage.setItem(MUTE_KEY, v ? "1" : "0");
    } catch {
      /* in-memory still applies */
    }
    if (v) storyMusic.stop();
    muteListeners.forEach((cb) => cb());
  },

  installUnlock(): void {
    if (unlockInstalled || typeof window === "undefined") return;
    unlockInstalled = true;
    const unlock = () => {
      ensureCtx();
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
  },

  start(trackId: string): void {
    storyMusic.stop();
    const def = TRACK_DEFS[trackId];
    if (!def || muted) return;
    const c = ensureCtx();
    if (!c) return;
    musicGain = c.createGain();
    musicGain.gain.value = 0.9;
    musicGain.connect(c.destination);
    activeDef = def;
    const loopSec = LOOP_BEATS * (60 / def.bpm);
    nextLoopStart = c.currentTime + 0.06;
    scheduleLoop(nextLoopStart, def);
    nextLoopStart += loopSec;
    // Lookahead scheduler: always keep the next loop queued before it starts.
    schedulerTimer = window.setInterval(() => {
      if (!ctx || !activeDef) return;
      while (nextLoopStart < ctx.currentTime + 0.5) {
        scheduleLoop(nextLoopStart, activeDef);
        nextLoopStart += loopSec;
      }
    }, 250);
  },

  stop(): void {
    if (schedulerTimer !== null) {
      clearInterval(schedulerTimer);
      schedulerTimer = null;
    }
    activeDef = null;
    if (musicGain && ctx) {
      const g = musicGain;
      g.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
      window.setTimeout(() => g.disconnect(), 180);
      musicGain = null;
    }
  },
};
