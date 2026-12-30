import { hasWave, type CharacterLook, type Pose } from "./character";
import type { SeatEmote } from "@/lib/realtime/emotes";
import type { SpriteManifest } from "./types";

/** SIM-090.2: the `wave` emote plays 4 steps of 300 ms (frames 0, 1, 0, 1) in the first 1.2 s of its life. */
export const WAVE_FRAME_MS = 300;
export const WAVE_MS = 1200;

/** One live wave: `seq` of its emote, `start` on the overlay clock (`performance.now`), `reduced` = static frame 0. */
export type Wave = { seq: number; start: number; reduced: boolean };

/** The wave frame at `now`, or null once the 1.2 s are over. Reduced motion: frame 0 for the whole emote. */
export function waveFrame(w: Wave, now: number): 0 | 1 | null {
  if (w.reduced) return 0;
  const t = Math.max(0, now - w.start);
  if (t >= WAVE_MS) return null;
  return Math.floor(t / WAVE_FRAME_MS) % 2 === 0 ? 0 : 1;
}

/**
 * A standing pose becomes the front-facing wave pose; a seated pose (`sit` or `type`) facing the viewer becomes the
 * seated wave (SIM-090.3, D193). Every other pose or direction, a missing wave, or a look without the matching wave art
 * keeps `base`; after the wave the base pose (typing frame, blink) continues from the shared clock.
 */
export function wavingPose(
  base: Pose,
  look: CharacterLook,
  manifest: SpriteManifest,
  wave: Wave | undefined,
  now: number,
): Pose {
  if (!wave) return base;
  const seated = (base.anim === "sit" || base.anim === "type") && base.dir === "s";
  if (base.anim !== "stand" && !seated) return base;
  const anim = seated ? "sitwave" : "wave";
  if (!hasWave(look, manifest, anim)) return base;
  const frame = waveFrame(wave, now);
  if (frame === null) return base;
  return { anim, dir: "s", frame, ...(base.blink ? { blink: true } : {}) };
}

/** Changes exactly when some wave shows a different frame, so the overlay repaints only then. */
export function waveFrameKey(waves: ReadonlyMap<string, Wave>, now: number): string {
  return [...waves.keys()]
    .sort()
    .map((id) => waveFrame(waves.get(id)!, now) ?? "-")
    .join(",");
}

/**
 * The emotes that may wave, by the character's follow key (`followKey`): the seat emotes by seat id, and each lobby
 * member's emote by member id (PRE-16, a lobby character has no seat). The two kinds of id never collide.
 */
export function waveEmotes(
  seatEmotes: Readonly<Record<string, SeatEmote>> | undefined,
  lobby: readonly { memberId: string; emote?: SeatEmote }[] | undefined,
): Record<string, SeatEmote> {
  const out: Record<string, SeatEmote> = { ...seatEmotes };
  for (const m of lobby ?? []) if (m.emote) out[m.memberId] = m.emote;
  return out;
}

/**
 * The live waves by the same key as `emotes` (seat id, or member id in a lobby). The start is the emote's start converted to the overlay clock, so every viewer shows the
 * same phase; a re-read of the same `seq` keeps the previous start.
 */
export function wavesFrom(
  emotes: Readonly<Record<string, SeatEmote>> | undefined,
  prev: ReadonlyMap<string, Wave>,
  reduced: boolean,
  dateNow: number,
  perfNow: number,
): Map<string, Wave> {
  const out = new Map<string, Wave>();
  for (const [key, e] of Object.entries(emotes ?? {})) {
    if (e.emote !== "wave") continue;
    const old = prev.get(key);
    const start = old?.seq === e.seq ? old.start : perfNow - (dateNow - e.startedAt);
    out.set(key, { seq: e.seq, start, reduced });
  }
  return out;
}
