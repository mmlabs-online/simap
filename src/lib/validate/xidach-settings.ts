export type XidachSettingsResult = { ok: true; enabled: boolean } | { ok: false };

/** GAM-13: exactly `{ enabled: boolean }`. */
export function validateXidachSettingsPut(input: unknown): XidachSettingsResult {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return { ok: false };
  const { enabled } = input as Record<string, unknown>;
  if (Object.keys(input).length !== 1 || typeof enabled !== "boolean") return { ok: false };
  return { ok: true, enabled };
}
