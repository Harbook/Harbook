"use client";

/**
 * CHANGE (messaging-sounds): fully synthesized sound engine (Web Audio API).
 * No audio assets — every tone is generated with oscillators + gain envelopes.
 *
 * Autoplay policy: AudioContext starts locked until a user gesture. We install
 * one-time global unlock listeners; until unlocked, play calls degrade to
 * silent no-ops (never throw). Ring loops keep their interval alive so the
 * first interaction mid-ring becomes audible on the next cycle.
 *
 * Master mute is persisted, observable (useSyncExternalStore-compatible), and
 * silences EVERYTHING including active ring loops in a single action.
 */

const MUTE_KEY = "hb:sound-muted";
const MIC_GAIN_KEY = "hb:mic-gain";
const SPEAKER_KEY = "hb:speaker-volume";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted =
  typeof window !== "undefined" ? localStorage.getItem(MUTE_KEY) === "1" : true;
let ringTimer: number | null = null;
let ringbackTimer: number | null = null;
let unlockInstalled = false;

const muteListeners = new Set<() => void>();

function ensureCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
  return ctx;
}

/** One enveloped oscillator note. Click-free attack/release. */
function tone(
  freq: number,
  start: number,
  dur: number,
  opts: { type?: OscillatorType; gain?: number; slideTo?: number } = {},
): void {
  if (!ctx || !master) return;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = opts.type ?? "sine";
  osc.frequency.setValueAtTime(freq, start);
  if (opts.slideTo) {
    osc.frequency.exponentialRampToValueAtTime(opts.slideTo, start + dur);
  }
  const peak = opts.gain ?? 0.12;
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(peak, start + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(g);
  g.connect(master);
  osc.start(start);
  osc.stop(start + dur + 0.05);
}

function ready(): number | null {
  if (muted) return null;
  const c = ensureCtx();
  if (!c || c.state !== "running") return null;
  return c.currentTime + 0.01;
}

function stopRing(): void {
  if (ringTimer !== null) {
    clearInterval(ringTimer);
    ringTimer = null;
  }
}
function stopRingback(): void {
  if (ringbackTimer !== null) {
    clearInterval(ringbackTimer);
    ringbackTimer = null;
  }
}

export const sound = {
  getMuted(): boolean {
    return muted;
  },
  subscribeMuted(cb: () => void): () => void {
    muteListeners.add(cb);
    return () => muteListeners.delete(cb);
  },
  setMuted(v: boolean): void {
    muted = v;
    try {
      localStorage.setItem(MUTE_KEY, v ? "1" : "0");
    } catch {
      /* storage unavailable — in-memory mute still applies */
    }
    if (v) {
      stopRing();
      stopRingback();
    }
    muteListeners.forEach((cb) => cb());
  },

  /** Idempotent one-time gesture listeners that unlock the AudioContext. */
  installUnlock(): void {
    if (unlockInstalled || typeof window === "undefined") return;
    unlockInstalled = true;
    const unlock = () => {
      ensureCtx();
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("touchstart", unlock);
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    window.addEventListener("touchstart", unlock, { once: true });
  },

  playSent(): void {
    const t = ready();
    if (t === null) return;
    tone(987, t, 0.08, { type: "triangle", gain: 0.1, slideTo: 1318 });
  },
  playReceived(): void {
    const t = ready();
    if (t === null) return;
    tone(659, t, 0.09, { gain: 0.12 });
    tone(880, t + 0.09, 0.12, { gain: 0.12 });
  },
  playConnect(): void {
    const t = ready();
    if (t === null) return;
    tone(523.25, t, 0.12, { gain: 0.12 });
    tone(659.25, t + 0.08, 0.12, { gain: 0.12 });
    tone(783.99, t + 0.16, 0.16, { gain: 0.12 });
  },
  playEnd(): void {
    const t = ready();
    if (t === null) return;
    tone(493.88, t, 0.12, { gain: 0.1 });
    tone(329.63, t + 0.12, 0.2, { gain: 0.1 });
  },

  /** Incoming ring — voice: classic double trill; video: bright arpeggio. */
  startRing(type: "VOICE" | "VIDEO"): void {
    stopRing();
    if (muted) return;
    const fire = () => {
      const t = ready();
      if (t === null) return;
      if (type === "VOICE") {
        for (let burst = 0; burst < 2; burst++) {
          const base = t + burst * 0.9;
          for (let i = 0; i < 6; i++) {
            tone(i % 2 ? 1318.5 : 1046.5, base + i * 0.08, 0.07, {
              type: "triangle",
              gain: 0.16,
            });
          }
        }
      } else {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          tone(f, t + i * 0.13, 0.12, { gain: 0.15 }),
        );
        tone(1567.98, t + 0.55, 0.1, { gain: 0.08 });
      }
    };
    fire();
    ringTimer = window.setInterval(fire, type === "VIDEO" ? 3200 : 3000);
  },
  stopRing,

  /** Caller-side ringback (dual 440+480 Hz, 1s on / 2s off). */
  startRingback(): void {
    stopRingback();
    if (muted) return;
    const fire = () => {
      const t = ready();
      if (t === null) return;
      tone(440, t, 0.9, { gain: 0.07 });
      tone(480, t, 0.9, { gain: 0.07 });
    };
    fire();
    ringbackTimer = window.setInterval(fire, 3000);
  },
  stopRingback,

  stopAll(): void {
    stopRing();
    stopRingback();
  },
};

/** Persisted audio preferences shared by use-call and CallOverlay. */
export function loadMicGain(): number {
  if (typeof window === "undefined") return 1;
  const v = Number(localStorage.getItem(MIC_GAIN_KEY));
  return Number.isFinite(v) && v >= 0 && v <= 2 ? v : 1;
}
export function saveMicGain(v: number): void {
  try {
    localStorage.setItem(MIC_GAIN_KEY, String(v));
  } catch {
    /* ignore */
  }
}
export function loadSpeakerVolume(): number {
  if (typeof window === "undefined") return 1;
  const v = Number(localStorage.getItem(SPEAKER_KEY));
  return Number.isFinite(v) && v >= 0 && v <= 1 ? v : 1;
}
export function saveSpeakerVolume(v: number): void {
  try {
    localStorage.setItem(SPEAKER_KEY, String(v));
  } catch {
    /* ignore */
  }
}