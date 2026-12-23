/** The Admin-editable pet battle settings (GAM-08, OQ-344). */
export type PetBattleSettings = {
  enabled: boolean;
  /** Highest stake per match. */
  maxStake: number;
  /** Daily stake cap per member; never below `maxStake`. */
  dailyStakeCap: number;
};

/** API key -> `pet_battle_settings` column. */
export const PET_BATTLE_SETTINGS_COLUMNS: Record<keyof PetBattleSettings, string> = {
  enabled: "enabled",
  maxStake: "max_stake",
  dailyStakeCap: "daily_stake_cap",
};

/** No row = off with these values. */
export const PET_BATTLE_SETTINGS_DEFAULTS: PetBattleSettings = {
  enabled: false,
  maxStake: 20,
  dailyStakeCap: 50,
};

/** Inclusive ranges. */
export const PET_BATTLE_RANGES = {
  maxStake: [1, 1000],
  dailyStakeCap: [1, 10_000],
} as const;

export type PetBattleSettingsField = keyof PetBattleSettings;

/** Maps a `pet_battle_settings` row to settings; no row = defaults. */
export function petBattleSettingsFromRow(
  row: Record<string, unknown> | undefined,
): PetBattleSettings {
  if (!row) return { ...PET_BATTLE_SETTINGS_DEFAULTS };
  const out = { ...PET_BATTLE_SETTINGS_DEFAULTS } as Record<string, unknown>;
  for (const [key, col] of Object.entries(PET_BATTLE_SETTINGS_COLUMNS)) out[key] = row[col];
  return out as PetBattleSettings;
}

export type PetBattleArena = { roomCode: string; roomName: string; roomDisabled: boolean };

/** `GET`/`PUT /api/pet-battles/settings` response (any member may read it). */
export type PetBattleView = {
  settings: PetBattleSettings;
  pointsOn: boolean;
  arenas: PetBattleArena[];
};
