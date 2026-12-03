/** LAY-07 phase 2: a set is desk and chair, desk only or chair only. Mirrors `seat_sets_mode_check`. */
export const SEAT_SET_MODES = ["desk_chair", "desk", "chair"] as const;
export type SeatSetMode = (typeof SEAT_SET_MODES)[number];

export const SEAT_SET_LIMITS = { name: 60, list: 200, bodyBytes: 1024 } as const;

export type SeatSetDto = {
  id: string;
  name: string;
  mode: SeatSetMode;
  deskKey: string | null;
  chairKey: string | null;
  hidden: boolean;
  isDefault: boolean;
};

export type SeatSetState = Omit<SeatSetDto, "id">;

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
