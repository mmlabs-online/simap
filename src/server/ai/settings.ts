import "server-only";
import { EMPTY_AI_SETTING, type AiProvider, type AiSettingView } from "@/lib/ai-settings";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { decryptWith, encryptWith, loadKeyring, type Keyring } from "./keyring";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type AiCredential = {
  readonly provider: AiProvider;
  readonly model: string;
  readonly apiKey: string;
};
export type AiCredentialResult =
  | { status: "ok"; credential: AiCredential }
  | { status: "not_configured" }
  | { status: "needs_reentry" };

type Row = {
  provider: AiProvider;
  model: string;
  key_last4: string;
  key_ciphertext: Buffer;
  key_iv: Buffer;
  key_version: string;
};

/** The one read and trial decrypt; `plain` is null when the stored key cannot be decrypted (D117). */
async function readRow(
  db: Db,
  scope: OrgScope,
  keyring: Keyring | null | undefined,
): Promise<{ row: Row; plain: string | null } | null> {
  const r = await orgQuery<Row>(
    db,
    scope,
    `select provider, model, key_last4, key_ciphertext, key_iv, key_version
     from org_ai_settings where org_id = $1`,
  );
  const row = r.rows[0];
  if (!row) return null;
  const plain = decryptWith(keyring === undefined ? loadKeyring() : keyring, scope.orgId, {
    ciphertext: row.key_ciphertext,
    iv: row.key_iv,
    version: row.key_version,
  });
  return { row, plain };
}

/** The one "is AI on for this org" answer. Never throws on keyring or crypto problems; DB errors propagate. */
export async function readAiCredential(
  db: Db,
  scope: OrgScope,
  keyring?: Keyring | null,
): Promise<AiCredentialResult> {
  const found = await readRow(db, scope, keyring);
  if (!found) return { status: "not_configured" };
  if (found.plain === null) return { status: "needs_reentry" };
  const credential = { provider: found.row.provider, model: found.row.model } as {
    provider: AiProvider;
    model: string;
    apiKey: string;
  };
  Object.defineProperty(credential, "apiKey", { value: found.plain, enumerable: false });
  return { status: "ok", credential };
}

/** GET body; same decrypt path as `readAiCredential`, plaintext discarded. */
export async function getAiSettingView(
  db: Db,
  scope: OrgScope,
  keyring?: Keyring | null,
): Promise<AiSettingView> {
  const found = await readRow(db, scope, keyring);
  if (!found) return EMPTY_AI_SETTING;
  const ok = found.plain !== null;
  return {
    provider: found.row.provider,
    model: found.row.model,
    configured: ok,
    last4: found.row.key_last4,
    needs_reentry: !ok,
  };
}

/**
 * Encrypts with the current keyring entry and stores the setting plus one audit row (set or replace) in one
 * transaction. No keyring: refused before any connection or write. The audit meta never holds the key or its last 4.
 */
export async function saveAiSetting(
  pool: TxPool,
  scope: OrgScope,
  actorSub: string,
  input: { provider: AiProvider; model: string; apiKey: string },
  keyring?: Keyring | null,
): Promise<{ ok: true; value: AiSettingView } | { ok: false; code: "ai_keyring_unavailable" }> {
  const ring = keyring === undefined ? loadKeyring() : keyring;
  if (!ring) return { ok: false, code: "ai_keyring_unavailable" };
  const enc = encryptWith(ring, scope.orgId, input.apiKey);
  const last4 = input.apiKey.slice(-4);
  return withTx(pool, async (c) => {
    await orgQuery(
      c,
      scope,
      `select pg_advisory_xact_lock(hashtextextended('simap.ai_settings:' || o.org_id::text, 0))
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
    );
    const old = await orgQuery<{ provider: string; model: string }>(
      c,
      scope,
      "select provider, model from org_ai_settings where org_id = $1",
    );
    await orgQuery(
      c,
      scope,
      `insert into org_ai_settings
         (org_id, provider, model, key_ciphertext, key_iv, key_version, key_last4, updated_by, updated_at)
       select o.org_id, $2, $3, $4, $5, $6, $7, $8::uuid, now()
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid
       on conflict (org_id) do update set provider = excluded.provider, model = excluded.model,
         key_ciphertext = excluded.key_ciphertext, key_iv = excluded.key_iv,
         key_version = excluded.key_version, key_last4 = excluded.key_last4,
         updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      [input.provider, input.model, enc.ciphertext, enc.iv, enc.version, last4, actorSub],
    );
    const prev = old.rows[0];
    await writeAudit(c, scope, {
      actorSub,
      action: prev ? "org_ai_settings.replace" : "org_ai_settings.set",
      entity: "org_ai_settings",
      entityId: null,
      meta: prev
        ? {
            from_provider: prev.provider,
            from_model: prev.model,
            provider: input.provider,
            model: input.model,
          }
        : { provider: input.provider, model: input.model },
    });
    return {
      ok: true as const,
      value: {
        provider: input.provider,
        model: input.model,
        configured: true,
        last4,
        needs_reentry: false,
      },
    };
  });
}

/** Removes the org's key (idempotent) and audits it when a row existed. Never needs the keyring. */
export async function removeAiSetting(
  pool: TxPool,
  scope: OrgScope,
  actorSub: string,
): Promise<AiSettingView> {
  return withTx(pool, async (c) => {
    const r = await orgQuery<{ provider: string; model: string }>(
      c,
      scope,
      "delete from org_ai_settings where org_id = $1 returning provider, model",
    );
    const gone = r.rows[0];
    if (gone) {
      await writeAudit(c, scope, {
        actorSub,
        action: "org_ai_settings.remove",
        entity: "org_ai_settings",
        entityId: null,
        meta: { provider: gone.provider, model: gone.model },
      });
    }
    return EMPTY_AI_SETTING;
  });
}
