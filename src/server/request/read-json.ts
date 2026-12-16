import "server-only";

export type ReadJson = { ok: true; body: unknown } | { ok: false };
export type ReadJsonBody =
  | { ok: true; body: unknown }
  | { ok: false; reason: "type" | "too_large" | "invalid" };

/**
 * Reads a JSON body: the content type must be application/json, a declared length over the cap is refused without
 * reading, the size is capped again while streaming, parse and UTF-8 errors give `invalid`. The reason lets a caller
 * answer an oversize body differently from a malformed one.
 */
export async function readJsonBody(req: Request, maxBytes: number): Promise<ReadJsonBody> {
  const type = req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (type !== "application/json") return { ok: false, reason: "type" };
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > maxBytes) return { ok: false, reason: "too_large" };
  if (!req.body) return { ok: false, reason: "invalid" };
  const reader = req.body.getReader();
  try {
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, reason: "too_large" };
      }
      chunks.push(value);
    }
    const all = new Uint8Array(total);
    let at = 0;
    for (const c of chunks) {
      all.set(c, at);
      at += c.byteLength;
    }
    const text = new TextDecoder("utf-8", { fatal: true }).decode(all);
    return { ok: true, body: JSON.parse(text) as unknown };
  } catch {
    await reader.cancel().catch(() => {});
    return { ok: false, reason: "invalid" };
  }
}

/** Reads a small JSON body (default cap 16 KiB); every failure is `ok: false`. */
export async function readJson(req: Request, maxBytes = 16_384): Promise<ReadJson> {
  const r = await readJsonBody(req, maxBytes);
  return r.ok ? r : { ok: false };
}
