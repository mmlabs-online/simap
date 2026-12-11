// @ts-check
// `pnpm ai-keys:rotate` (SIM-119.1, LAY-08, D117): re-encrypts every org's stored AI API key with the current
// SIMAP_AI_KEYRING entry (the first one). Safe order: add the new entry FIRST (keep the old one), redeploy, run this,
// check "failed 0" (a second run shows "rotated 0"), then drop the old entry from the env.
// Env: DATABASE_URL, SIMAP_AI_KEYRING. Exit codes: 0 ok, 1 some row failed, 2 configuration error.
// This is the only cross-org pass, an operator job like the migrator: it reads and writes ciphertext only, never
// returns plaintext, writes no audit row and leaves `updated_by` / `updated_at` alone. Never logs a key, a plaintext,
// the keyring text or the connection string.
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import pg from "pg";
import { decryptKey, encryptKey, parseKeyring } from "./ai-keyring.js";

const PAGE = 100;

/**
 * @param {{ client: { query(text: string, values?: unknown[]): Promise<{ rows: any[] }> },
 *   keyring: import("./ai-keyring.js").Keyring, log: (line: string) => void }} a
 * @returns {Promise<{ rotated: number, current: number, failed: number }>}
 */
export async function rotateAiKeys({ client, keyring, log }) {
  const out = { rotated: 0, current: 0, failed: 0 };
  let after = "00000000-0000-0000-0000-000000000000";
  for (;;) {
    const page = await client.query(
      "select org_id from org_ai_settings where org_id > $1 order by org_id limit 100",
      [after],
    );
    for (const { org_id: orgId } of page.rows) {
      after = orgId;
      try {
        await client.query("begin");
        await client.query("set local lock_timeout = '5s'");
        await client.query("set local statement_timeout = '30s'");
        const r = await client.query(
          "select key_ciphertext, key_iv, key_version from org_ai_settings where org_id = $1 for update",
          [orgId],
        );
        const row = r.rows[0];
        if (!row) {
          await client.query("rollback");
          continue;
        }
        const plain = decryptKey(keyring, orgId, {
          ciphertext: row.key_ciphertext,
          iv: row.key_iv,
          version: row.key_version,
        });
        if (plain === null) {
          await client.query("rollback");
          out.failed++;
          log(`cannot decrypt org ${orgId}`);
          continue;
        }
        if (row.key_version === keyring.current) {
          await client.query("rollback");
          out.current++;
          continue;
        }
        const enc = encryptKey(keyring, orgId, plain);
        await client.query(
          "update org_ai_settings set key_ciphertext = $2, key_iv = $3, key_version = $4 where org_id = $1",
          [orgId, enc.ciphertext, enc.iv, enc.version],
        );
        await client.query("commit");
        out.rotated++;
      } catch (err) {
        try {
          await client.query("rollback");
        } catch {
          // the original failure wins
        }
        out.failed++;
        log(`failed to rotate org ${orgId}`);
        void err;
      }
    }
    if (page.rows.length < PAGE) break;
  }
  log(`rotated ${out.rotated}, current ${out.current}, failed ${out.failed}`);
  return out;
}

/**
 * @param {Record<string, string | undefined>} [env]
 * @returns {Promise<number>} the exit code
 */
export async function main(env = process.env, log = (/** @type {string} */ l) => console.log(l)) {
  const parsed = parseKeyring(env.SIMAP_AI_KEYRING);
  if (!parsed.ok) {
    console.error(`SIMAP_AI_KEYRING is ${parsed.reason}`);
    return 2;
  }
  if (!env.DATABASE_URL) {
    console.error("DATABASE_URL is not set");
    return 2;
  }
  const client = new pg.Client({ connectionString: env.DATABASE_URL });
  try {
    await client.connect();
    const r = await rotateAiKeys({ client, keyring: parsed.keyring, log });
    return r.failed > 0 ? 1 : 0;
  } catch {
    console.error("ai-keys:rotate failed: unexpected error");
    return 1;
  } finally {
    await client.end().catch(() => {});
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main();
}
