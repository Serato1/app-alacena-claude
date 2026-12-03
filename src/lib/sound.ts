// Sonidos cortos generados con Web Audio y vibración háptica.

const SOUND_KEY = "alacena-sound-on-v1";
let ctx: AudioContext | null = null;
let enabled = true;

export function loadSoundPref(): boolean {
  try {
    const v = localStorage.getItem(SOUND_KEY);
    enabled = v === null || v === "1";
  } catch {
    enabled = true;
  }
  return enabled;
}

export function setSoundPref(on: boolean) {
  enabled = on;
  try {
    localStorage.setItem(SOUND_KEY, on ? "1" : "0");
  } catch {
    /* sin almacenamiento */
  }
  if (on) play("tap");
}

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx ??= new Ctor();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

type Note = { f: number; t: number; d: number; type?: OscillatorType; gain?: number };
const SOUNDS: Record<string, Note[]> = {
  tap: [{ f: 520, t: 0, d: 0.06, gain: 0.05 }],
  add: [
    { f: 587, t: 0, d: 0.09 },
    { f: 880, t: 0.07, d: 0.12 },
  ],
  pop: [
    { f: 740, t: 0, d: 0.07 },
    { f: 1180, t: 0.05, d: 0.1 },
  ],
  feed: [
    { f: 440, t: 0, d: 0.1 },
    { f: 660, t: 0.08, d: 0.1 },
    { f: 880, t: 0.16, d: 0.14 },
  ],
  delete: [{ f: 300, t: 0, d: 0.12, type: "triangle", gain: 0.07 }],
  error: [
    { f: 220, t: 0, d: 0.14, type: "sawtooth", gain: 0.04 },
    { f: 180, t: 0.12, d: 0.16, type: "sawtooth", gain: 0.04 },
  ],
};
export type SoundName = keyof typeof SOUNDS;

export function play(name: SoundName) {
  if (!enabled) return;
  const notes = SOUNDS[name];
  const ac = notes && audio();
  if (!ac) return;
  const now = ac.currentTime;
  for (const n of notes) {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = n.type ?? "sine";
    osc.frequency.value = n.f;
    const peak = n.gain ?? 0.06;
    const start = now + n.t;
    g.gain.setValueAtTime(1e-4, start);
    g.gain.exponentialRampToValueAtTime(peak, start + 0.012);
    g.gain.exponentialRampToValueAtTime(1e-4, start + n.d);
    osc.connect(g).connect(ac.destination);
    osc.start(start);
    osc.stop(start + n.d + 0.02);
  }
}

export function vibrate(ms = 12) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* no soportado */
  }
}
