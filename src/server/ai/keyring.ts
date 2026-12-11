import "server-only";
import { decryptKey, encryptKey, parseKeyring } from "../../../db/ai-keyring.js";

export type Keyring = { current: string; keys: ReadonlyMap<string, Buffer> };
export type StoredKey = { ciphertext: Buffer; iv: Buffer; version: string };

export const encryptWith = encryptKey as (
  keyring: Keyring,
  orgId: string,
  plaintext: string,
) => StoredKey;
export const decryptWith = decryptKey as (
  keyring: Keyring | null | undefined,
  orgId: string,
  stored: StoredKey,
) => string | null;

let memo: { raw: string | undefined; keyring: Keyring | null } | undefined;

/**
 * The keyring from SIMAP_AI_KEYRING (LAY-08, D117), read lazily and memoized per raw value. Unset or malformed = null
 * (never throws). A malformed value logs one `{event, code}` line per raw value; nothing else is ever logged.
 */
export function loadKeyring(env: NodeJS.ProcessEnv = process.env): Keyring | null {
  const raw = env.SIMAP_AI_KEYRING;
  if (memo && memo.raw === raw) return memo.keyring;
  const parsed = parseKeyring(raw);
  if (!parsed.ok && parsed.reason === "malformed") {
    console.error(JSON.stringify({ event: "ai_keyring", code: "malformed" }));
  }
  memo = { raw, keyring: parsed.ok ? (parsed.keyring as Keyring) : null };
  return memo.keyring;
}
