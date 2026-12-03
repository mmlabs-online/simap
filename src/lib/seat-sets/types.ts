import type { Direction } from "@/lib/sprites/types";

/** LAY-07 phase 2: a set is desk and chair, desk only or chair only. Mirrors `seat_sets_mode_check`. */
export const SEAT_SET_MODES = ["desk_chair", "desk", "chair"] as const;
export type SeatSetMode = (typeof SEAT_SET_MODES)[number];

export const SEAT_SET_LIMITS = { name: 60, list: 200, bodyBytes: 1024 } as const;

/** Roles of a set that can carry art. Mirrors `seat_set_art_role_check`. */
export const SEAT_SET_ART_ROLES = ["desk", "chair"] as const;
export type SeatSetArtRole = (typeof SEAT_SET_ART_ROLES)[number];

/** One direction of one role: whether a custom image is stored and its version (the cache key). */
export type SeatSetArtImage = { hasImage: boolean; imageVersion: number };
export type SeatSetArtDto = Record<SeatSetArtRole, Record<Direction, SeatSetArtImage>>;

export type SeatSetDto = {
  id: string;
  name: string;
  mode: SeatSetMode;
  deskKey: string | null;
  chairKey: string | null;
  hidden: boolean;
  isDefault: boolean;
  /** Always sent by the server since SIM-111; absent from a previous-image server (treat as no set art). */
  art?: SeatSetArtDto;
};

export type SeatSetState = Omit<SeatSetDto, "id" | "art">;

/** A create body after validation; absent keys are `null`, absent `hidden` is `false`. */
export type SeatSetCreateValue = {
  name: string;
  mode: SeatSetMode;
  deskKey: string | null;
  chairKey: string | null;
  hidden: boolean;
};

/** A non-empty partial of the editable fields. */
export type SeatSetPatchValue = Partial<SeatSetCreateValue>;
