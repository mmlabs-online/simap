// @ts-check
// AI key encryption core (SIM-119.1, LAY-08, D111, D117). Plain Node ESM: `node:crypto` only, no `@/` imports, no
// `server-only`, so the server wrapper (src/server/ai/keyring.ts) and `db/ai-keys-rotate.js` share one implementation.
// Never logs and never puts a key, a plaintext or the raw keyring text into a result or an error.
//
// Keyring text (SIMAP_AI_KEYRING): `<id>:<base64 32-byte key>[,<id>:<base64>...]`, first entry = current.
// Storage: AES-256-GCM, 12-byte random IV, AAD = lower-case org id text, the 16-byte GCM tag is appended to the
// ciphertext (ciphertext || tag); the entry id is stored as the row's key version.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** Keyring entry id and `org_ai_settings.key_version` format (same expression in the table check; drift guard). */
export const KEY_VERSION_RE = /^[A-Za-z0-9_-]{1,32}$/;
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const B64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

/** @typedef {{ current: string, keys: ReadonlyMap<string, Buffer> }} Keyring */
/** @typedef {{ ok: true, keyring: Keyring } | { ok: false, reason: "missing" | "malformed" }} ParsedKeyring */

/** @param {string | undefined} raw @returns {ParsedKeyring} */
export function parseKeyring(raw) {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (text === "") return { ok: false, reason: "missing" };
  /** @type {Map<string, Buffer>} */
  const keys = new Map();
  for (const part of text.split(",")) {
    const entry = part.trim();
    const at = entry.indexOf(":");
    if (at < 0) return { ok: false, reason: "malformed" };
    const id = entry.slice(0, at).trim();
    const b64 = entry.slice(at + 1).trim();
    if (!KEY_VERSION_RE.test(id) || keys.has(id) || !B64_RE.test(b64)) {
      return { ok: false, reason: "malformed" };
    }
    const key = Buffer.from(b64, "base64");
    if (key.length !== KEY_BYTES || key.toString("base64") !== b64) {
      return { ok: false, reason: "malformed" };
    }
    keys.set(id, key);
  }
  const current = keys.keys().next().value;
  if (current === undefined) return { ok: false, reason: "malformed" };
  return { ok: true, keyring: { current, keys } };
}

/** @param {string} orgId */
const aad = (orgId) => Buffer.from(orgId.toLowerCase(), "utf8");

/**
 * Encrypts with the current entry.
 * @param {Keyring} keyring @param {string} orgId @param {string} plaintext
 * @returns {{ ciphertext: Buffer, iv: Buffer, version: string }}
 */
export function encryptKey(keyring, orgId, plaintext) {
  const key = /** @type {Buffer} */ (keyring.keys.get(keyring.current));
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(aad(orgId));
  const body = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return { ciphertext: Buffer.concat([body, cipher.getAuthTag()]), iv, version: keyring.current };
}

/**
 * The plaintext, or null for any failure (no keyring, unknown version, bad sizes, wrong key, tampering, wrong org).
 * @param {Keyring | null | undefined} keyring @param {string} orgId
 * @param {{ ciphertext: Buffer, iv: Buffer, version: string }} stored
 * @returns {string | null}
 */
export function decryptKey(keyring, orgId, stored) {
  try {
    const key = keyring?.keys.get(stored.version);
    if (!key || stored.iv.length !== IV_BYTES || stored.ciphertext.length <= TAG_BYTES) return null;
    const split = stored.ciphertext.length - TAG_BYTES;
    const decipher = createDecipheriv("aes-256-gcm", key, stored.iv, {
      authTagLength: TAG_BYTES,
    });
    decipher.setAAD(aad(orgId));
    decipher.setAuthTag(stored.ciphertext.subarray(split));
    return Buffer.concat([
      decipher.update(stored.ciphertext.subarray(0, split)),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}
