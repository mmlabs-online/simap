import { afterEach, describe, expect, it, vi } from "vitest";
import { classifyGemini, createGeminiPort } from "./gemini";
import type { AiLogEntry } from "./types";

// All Gemini fixtures below are UNVERIFIED shapes (docs could not be fetched while planning).
const KEY = "AIza-test-SENTINEL-0123456789abcdef";
const SCHEMA = {
  type: "object",
  properties: { a: { type: "string" } },
  required: ["a"],
  additionalProperties: false,
} as const;
const REQ = {
  model: "gemini-2.5-flash",
  system: "sys",
  user: "usr",
  schema: SCHEMA,
  maxOutputTokens: 100,
};
const j = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const ans = (text: string, finishReason = "STOP") => ({
  candidates: [
    {
      finishReason,
      content: {
        parts: [
          { text: "thinking", thought: true },
          { text: text.slice(0, 3) },
          { text: text.slice(3) },
        ],
      },
    },
  ],
});

function setup(res: () => Response | Promise<Response>) {
  const f = vi.fn<typeof fetch>(async () => res());
  const logs: AiLogEntry[] = [];
  return { f, logs, port: createGeminiPort(KEY, { fetch: f, log: (e) => logs.push(e) }) };
}
afterEach(() => vi.restoreAllMocks());

describe("gemini generateJson", () => {
  it("sends the assumed request shape", async () => {
    const { f, port } = setup(() => j(ans('{"a":"x"}')));
    expect(await port.generateJson(REQ)).toEqual({ ok: true, value: { a: "x" } });
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
    );
    expect(String(url)).not.toContain("key=");
    expect(init!.headers).toEqual({ "x-goog-api-key": KEY, "content-type": "application/json" });
    expect(JSON.parse(init!.body as string)).toEqual({
      systemInstruction: { parts: [{ text: "sys" }] },
      contents: [{ role: "user", parts: [{ text: "usr" }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: SCHEMA,
        maxOutputTokens: 100,
      },
    });
  });
  it.each(["a/../../x", "gemini-2.5:flash"])("invalid model %s: no fetch", async (model) => {
    const { f, port } = setup(() => j({}));
    expect(await port.generateJson({ ...REQ, model })).toEqual({
      ok: false,
      code: "invalid_model",
    });
    expect(f).not.toHaveBeenCalled();
  });
  it("strips models/ and encodes the id in the path", async () => {
    const { f, port } = setup(() => j(ans("{}")));
    await port.generateJson({ ...REQ, model: "models/gemini-2.5-pro" });
    expect(f.mock.calls[0]![0]).toContain("/models/gemini-2.5-pro:generateContent");
  });
  it.each([
    [ans("{}", "SAFETY"), "refusal"],
    [ans("{}", "MAX_TOKENS"), "max_tokens"],
    [ans("{}", "RECITATION"), "stop_other"],
    [{ promptFeedback: { blockReason: "OTHER" } }, "refusal"],
    [{ candidates: [] }, "no_text"],
    [ans("not json"), "not_json"],
  ])("bad output %#", async (body, reason) => {
    const { port } = setup(() => j(body));
    expect(await port.generateJson(REQ)).toEqual({ ok: false, code: "ai_bad_output", reason });
  });
});

describe("classifyGemini", () => {
  const e = (status: string, reason?: string) => ({
    error: { status, message: "MSG", details: reason ? [{ reason }] : [] },
  });
  it.each([
    [400, e("INVALID_ARGUMENT", "API_KEY_INVALID"), "generate", "ai_key_invalid", undefined],
    [401, e("UNAUTHENTICATED"), "generate", "ai_key_invalid", undefined],
    [403, e("PERMISSION_DENIED"), "generate", "ai_key_invalid", undefined],
    [429, e("RESOURCE_EXHAUSTED"), "generate", "ai_quota", "rate_limit"],
    [404, e("NOT_FOUND"), "generate", "invalid_model", undefined],
    [404, e("NOT_FOUND"), "list", "ai_unavailable", "other"],
    [400, e("INVALID_ARGUMENT"), "generate", "ai_unavailable", "bad_request"],
    [500, undefined, "generate", "ai_unavailable", "server"],
    [503, undefined, "test", "ai_unavailable", "server"],
    [504, undefined, "test", "ai_unavailable", "server"],
  ] as const)("%i %j %s", (status, body, op, code, reason) => {
    const c = classifyGemini(status, body, op);
    expect(c.code).toBe(code);
    expect(c.reason).toBe(reason);
  });
});

describe("gemini listModels and testConnection", () => {
  const m = (name: string) => ({
    name,
    supportedGenerationMethods: ["generateContent"],
    displayName: name,
  });
  it("follows nextPageToken and filters", async () => {
    const pages = [
      { models: [m("models/gemini-2.5-pro"), m("models/gemini-1.5-pro")], nextPageToken: "t 1" },
      { models: [m("models/gemini-2.5-flash")] },
    ];
    const { f, port } = setup(() => j(pages.shift()));
    const r = await port.listModels();
    expect(r.ok && r.value.map((x) => x.id)).toEqual(["gemini-2.5-pro", "gemini-2.5-flash"]);
    expect(f.mock.calls[0]![0]).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100",
    );
    expect(f.mock.calls[1]![0]).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100&pageToken=t+1",
    );
  });
  it("stops after 5 pages", async () => {
    const { f, port } = setup(() => j({ models: [], nextPageToken: "n" }));
    await port.listModels();
    expect(f).toHaveBeenCalledTimes(5);
  });
  it("testConnection: maxOutputTokens 1; any 200 is ok", async () => {
    const { f, port } = setup(() => j(ans("", "MAX_TOKENS")));
    expect(await port.testConnection("gemini-2.5-flash")).toEqual({ ok: true, value: null });
    expect(JSON.parse(f.mock.calls[0]![1]!.body as string).generationConfig.maxOutputTokens).toBe(
      1,
    );
  });
  it("testConnection: 401 and invalid model", async () => {
    const a = setup(() => j({}, 401));
    expect(await a.port.testConnection("gemini-2.5-flash")).toEqual({
      ok: false,
      code: "ai_key_invalid",
    });
    expect(await a.port.testConnection("x/y")).toEqual({ ok: false, code: "invalid_model" });
    expect(a.f).toHaveBeenCalledTimes(1);
  });
  it("timeout maps to ai_unavailable/timeout", async () => {
    const port = createGeminiPort(KEY, {
      fetch: (_u, i) =>
        new Promise((_r, rej) =>
          i!.signal!.addEventListener("abort", () => rej(i!.signal!.reason)),
        ),
      log: () => {},
    });
    expect(await port.generateJson({ ...REQ, timeoutMs: 5 })).toEqual({
      ok: false,
      code: "ai_unavailable",
      reason: "timeout",
    });
  });
});

describe("gemini key hygiene", () => {
  it("an error body echoing the key never reaches results, logs or console", async () => {
    const spies = (["log", "error", "warn"] as const).map((k) =>
      vi.spyOn(console, k).mockImplementation(() => {}),
    );
    const f = vi.fn<typeof fetch>(async () =>
      j({ error: { status: "X", message: `bad ${KEY}` } }, 400),
    );
    const logs: AiLogEntry[] = [];
    const port = createGeminiPort(KEY, { fetch: f, log: (e) => logs.push(e) });
    const rs = [
      await port.generateJson(REQ),
      await port.listModels(),
      await port.testConnection("gemini-2.5-flash"),
    ];
    expect(JSON.stringify([rs, logs])).not.toContain("SENTINEL");
    for (const s of spies) expect(JSON.stringify(s.mock.calls)).not.toContain("SENTINEL");
    for (const [url] of f.mock.calls) expect(String(url)).not.toContain("SENTINEL");
  });
});
