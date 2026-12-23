import {
  PET_BATTLE_RANGES,
  PET_BATTLE_SETTINGS_COLUMNS,
  type PetBattleSettings,
  type PetBattleSettingsField,
} from "@/lib/pet-battle/settings";

export type PetBattleSettingsResult =
  | { ok: true; value: PetBattleSettings }
  | { ok: false; kind: "body" }
  | { ok: false; kind: "field"; field: PetBattleSettingsField };

const KEYS = Object.keys(PET_BATTLE_SETTINGS_COLUMNS);

const inRange = (n: unknown, [min, max]: readonly [number, number]): n is number =>
  typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;

const bad = (field: PetBattleSettingsField): PetBattleSettingsResult => ({
  ok: false,
  kind: "field",
  field,
});

/**
 * GAM-08: exactly the three settings. A wrong shape is a body error; a bad value of a known key, its type included,
 * names its field (checked in the order below).
 */
export function validatePetBattleSettingsPut(input: unknown): PetBattleSettingsResult {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, kind: "body" };
  }
  const o = input as Record<string, unknown>;
  if (Object.keys(o).length !== KEYS.length || !KEYS.every((k) => Object.hasOwn(o, k))) {
    return { ok: false, kind: "body" };
  }
  const { enabled, maxStake, dailyStakeCap } = o;
  if (typeof enabled !== "boolean") return bad("enabled");
  if (!inRange(maxStake, PET_BATTLE_RANGES.maxStake)) return bad("maxStake");
  if (!inRange(dailyStakeCap, PET_BATTLE_RANGES.dailyStakeCap) || dailyStakeCap < maxStake) {
    return bad("dailyStakeCap");
  }
  return { ok: true, value: { enabled, maxStake, dailyStakeCap } };
}
