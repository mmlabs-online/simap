import { afterEach, describe, expect, it, vi } from "vitest";
import { classifyAnthropic, createAnthropicPort } from "./anthropic";
import type { AiLogEntry } from "./types";

const KEY = "sk-test-SENTINEL-0123456789abcdef";
const SCHEMA = {
  type: "object",
  properties: { a: { type: "string" } },
  required: ["a"],
  additionalProperties: false,
} as const;
const REQ = {
  model: "claude-opus-5-5",
  system: "sys",
  user: "usr",
  schema: SCHEMA,
  maxOutputTokens: 100,
};
const j = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const msg = (text: string, stop = "end_turn") => ({
  stop_reason: stop,
  content: [
    { type: "thinking", thinking: "hmm" },
    { type: "text", text },
  ],
});

function setup(res: () => Response | Promise<Response>) {
  const f = vi.fn<typeof fetch>(async () => res());
  const logs: AiLogEntry[] = [];
  const port = createAnthropicPort(KEY, { fetch: f, log: (e) => logs.push(e) });
  return { f, logs, port };
}
const spies = () =>
  (["log", "error", "warn", "info"] as const).map((m) =>
    vi.spyOn(console, m).mockImplementation(() => {}),
  );
afterEach(() => vi.restoreAllMocks());

describe("anthropic generateJson", () => {
  it("sends the verified request shape", async () => {
    const { f, port } = setup(() => j(msg('{"a":"x"}')));
    const r = await port.generateJson(REQ);
    expect(r).toEqual({ ok: true, value: { a: "x" } });
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(init!.method).toBe("POST");
    expect(init!.headers).toEqual({
      "x-api-key": KEY,
      "anthropic-version": "2026-10-21",
      "content-type": "application/json",
    });
    const body = JSON.parse(init!.body as string);
    expect(body).toEqual({
      model: "claude-opus-5-5",
      max_tokens: 100,
      system: "sys",
      messages: [{ role: "user", content: "usr" }],
      output_config: { format: { type: "json_schema", schema: SCHEMA } },
    });
    for (const k of [
      "temperature",
      "top_p",
      "top_k",
      "thinking",
      "tools",
      "tool_choice",
      "output_format",
    ]) {
      expect(body).not.toHaveProperty(k);
    }
  });
  it("invalid model: no fetch", async () => {
    const { f, port, logs } = setup(() => j({}));
    expect(await port.generateJson({ ...REQ, model: "a/../../x" })).toEqual({
      ok: false,
      code: "invalid_model",
    });
    expect(f).not.toHaveBeenCalled();
    expect(logs).toHaveLength(1);
  });
  it.each([
    [msg("{}", "refusal"), "refusal"],
    [msg("{}", "max_tokens"), "max_tokens"],
    [msg("{}", "pause_turn"), "stop_other"],
    [{ stop_reason: "end_turn", content: [{ type: "thinking" }] }, "no_text"],
    [msg("not json"), "not_json"],
    [null, "stop_other"],
  ])("bad output %#", async (body, reason) => {
    const { port } = setup(() => j(body));
    expect(await port.generateJson(REQ)).toEqual({ ok: false, code: "ai_bad_output", reason });
  });
  it("refusal explanation text reaches no result or log", async () => {
    const { port, logs } = setup(() =>
      j({ ...msg("{}", "refusal"), stop_details: { explanation: "EXPLAIN-SENTINEL" } }),
    );
    const r = await port.generateJson(REQ);
    expect(JSON.stringify([r, logs])).not.toContain("EXPLAIN-SENTINEL");
  });
  it("timeout and network failures", async () => {
    const slow = createAnthropicPort(KEY, {
      fetch: (_u, i) =>
        new Promise((_r, rej) =>
          i!.signal!.addEventListener("abort", () => rej(i!.signal!.reason)),
        ),
      log: () => {},
    });
    expect(await slow.generateJson({ ...REQ, timeoutMs: 5 })).toEqual({
      ok: false,
      code: "ai_unavailable",
      reason: "timeout",
    });
    const n = setup(() => {
      throw new TypeError("boom");
    });
    expect(await n.port.generateJson(REQ)).toEqual({
      ok: false,
      code: "ai_unavailable",
      reason: "network",
    });
  });
  it("over-cap 200 body is ai_bad_output", async () => {
    const { port } = setup(() => new Response("x", { headers: { "content-length": "2000000" } }));
    expect(await port.generateJson(REQ)).toEqual({
      ok: false,
      code: "ai_bad_output",
      reason: "too_large",
    });
  });
  it.each([429, 529, 500])("no retry on %i", async (status) => {
    const { f, port } = setup(() => j({ error: { type: "x" } }, status));
    await port.generateJson(REQ);
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("classifyAnthropic", () => {
  const e = (type: string, details?: unknown) => ({ error: { type, message: "MSG", details } });
  it.each([
    [401, e("authentication_error"), "generate", "ai_key_invalid", undefined],
    [403, e("permission_error"), "generate", "ai_key_invalid", undefined],
    [402, e("billing_error"), "generate", "ai_quota", undefined],
    [429, e("rate_limit_error"), "generate", "ai_quota", "rate_limit"],
    [
      429,
      e("rate_limit_error", { error_code: "enforced_spend_limit_reached" }),
      "test",
      "ai_quota",
      "spend_limit",
    ],
    [404, e("not_found_error"), "generate", "invalid_model", undefined],
    [404, e("not_found_error"), "test", "invalid_model", undefined],
    [404, e("not_found_error"), "list", "ai_unavailable", "other"],
    [400, e("invalid_request_error"), "generate", "ai_unavailable", "bad_request"],
    [413, e("request_too_large"), "generate", "ai_unavailable", "too_large"],
    [500, e("api_error"), "generate", "ai_unavailable", "server"],
    [503, undefined, "generate", "ai_unavailable", "server"],
    [529, e("overloaded_error"), "generate", "ai_unavailable", "overloaded"],
    [302, undefined, "generate", "ai_unavailable", "other"],
  ] as const)("%i %j %s", (status, body, op, code, reason) => {
    const c = classifyAnthropic(status, body, op);
    expect(c.code).toBe(code);
    expect(c.reason).toBe(reason);
  });
});

describe("anthropic listModels", () => {
  const m = (id: string, ok = true) => ({
    id,
    display_name: id.toUpperCase(),
    capabilities: { structured_outputs: { supported: ok } },
  });
  it("lists eligible models and follows has_more with after_id", async () => {
    const pages = [
      { data: [m("claude-a-1"), m("claude-b-1", false)], has_more: true, last_id: "claude-b-1" },
      { data: [m("claude-c-1")], has_more: false, last_id: "claude-c-1" },
    ];
    const { f, port } = setup(() => j(pages.shift()));
    expect(await port.listModels()).toEqual({
      ok: true,
      value: [
        { id: "claude-a-1", label: "CLAUDE-A-1" },
        { id: "claude-c-1", label: "CLAUDE-C-1" },
      ],
    });
    expect(f.mock.calls[0]![0]).toBe("https://api.anthropic.com/v1/models?limit=100");
    expect(f.mock.calls[1]![0]).toBe(
      "https://api.anthropic.com/v1/models?limit=100&after_id=claude-b-1",
    );
    expect((f.mock.calls[0]![1]!.headers as Record<string, string>)["x-api-key"]).toBe(KEY);
  });
  it("stops after 5 pages", async () => {
    const { f, port } = setup(() => j({ data: [], has_more: true, last_id: "claude-z" }));
    await port.listModels();
    expect(f).toHaveBeenCalledTimes(5);
  });
  it("401 gives ai_key_invalid", async () => {
    const { port } = setup(() => j({}, 401));
    expect(await port.listModels()).toEqual({ ok: false, code: "ai_key_invalid" });
  });
});

describe("anthropic testConnection", () => {
  it("minimal request; any 200 is ok", async () => {
    const { f, port } = setup(() => j(msg("", "max_tokens")));
    expect(await port.testConnection("claude-opus-5-5")).toEqual({ ok: true, value: null });
    const body = JSON.parse(f.mock.calls[0]![1]!.body as string);
    expect(body.max_tokens).toBe(1);
    expect(body.model).toBe("claude-opus-5-5");
    expect(body.output_config.format.schema.properties).toEqual({ ok: { type: "boolean" } });
  });
  it.each([
    [401, "ai_key_invalid"],
    [402, "ai_quota"],
    [529, "ai_unavailable"],
  ])("%i", async (status, code) => {
    const { port } = setup(() => j({}, status));
    const r = await port.testConnection("claude-opus-5-5");
    expect(r).toMatchObject({ ok: false, code });
  });
  it("invalid model: no fetch", async () => {
    const { f, port } = setup(() => j({}));
    expect(await port.testConnection("gpt-4")).toEqual({ ok: false, code: "invalid_model" });
    expect(f).not.toHaveBeenCalled();
  });
});

describe("anthropic key hygiene", () => {
  it("an error body echoing the key never reaches results, logs or console", async () => {
    const sp = spies();
    const f = vi.fn<typeof fetch>(async () =>
      j({ error: { type: "authentication_error", message: `bad ${KEY}` } }, 401),
    );
    const logs: AiLogEntry[] = [];
    const port = createAnthropicPort(KEY, { fetch: f, log: (e) => logs.push(e) });
    const rs = [
      await port.generateJson(REQ),
      await port.listModels(),
      await port.testConnection("claude-opus-5-5"),
    ];
    expect(rs[0]).toEqual({ ok: false, code: "ai_key_invalid" });
    expect(JSON.stringify([rs, logs])).not.toContain("SENTINEL");
    for (const s of sp) expect(JSON.stringify(s.mock.calls)).not.toContain("SENTINEL");
    for (const [url] of f.mock.calls) expect(String(url)).not.toContain("SENTINEL");
    expect(logs.length).toBe(3);
    for (const l of logs) {
      expect(
        Object.keys(l).every((k) =>
          ["event", "provider", "op", "code", "status", "reason"].includes(k),
        ),
      ).toBe(true);
    }
  });
  it("default log sink writes only the allowed entry", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const port = createAnthropicPort(KEY, { fetch: async () => j({}, 401) });
    await port.testConnection("claude-opus-5-5");
    expect(JSON.parse(err.mock.calls[0]![0] as string)).toEqual({
      event: "ai_provider",
      provider: "anthropic",
      op: "test",
      code: "ai_key_invalid",
      status: 401,
    });
  });
});

describe("anthropic image input", () => {
  const BYTES = new Uint8Array([250, 251, 252, 253, 254, 255, 1, 2, 3]);
  const B64 = Buffer.from(BYTES).toString("base64");
  const withImg = (mediaType: "image/png" | "image/jpeg" = "image/png") => ({
    ...REQ,
    image: { mediaType, bytes: BYTES },
  });

  it("sends an image block before the text", async () => {
    const plain = setup(() => j(msg('{"a":"x"}')));
    await plain.port.generateJson(REQ);
    const base = JSON.parse(plain.f.mock.calls[0]![1]!.body as string);
    for (const t of ["image/png", "image/jpeg"] as const) {
      const { f, port } = setup(() => j(msg('{"a":"x"}')));
      expect(await port.generateJson(withImg(t))).toEqual({ ok: true, value: { a: "x" } });
      const body = JSON.parse(f.mock.calls[0]![1]!.body as string);
      expect(body.messages[0].content).toEqual([
        { type: "image", source: { type: "base64", media_type: t, data: B64 } },
        { type: "text", text: "usr" },
      ]);
      expect({ ...body, messages: base.messages }).toEqual(base);
    }
  });

  it("image refusal maps to ai_image_unsupported", async () => {
    const { port, logs } = setup(() =>
      j(
        {
          error: {
            type: "invalid_request_error",
            message: "This model does not support image input.",
          },
        },
        400,
      ),
    );
    const r = await port.generateJson(withImg());
    expect(r).toEqual({ ok: false, code: "ai_image_unsupported", reason: "image_unsupported" });
    expect(logs).toEqual([
      {
        event: "ai_provider",
        provider: "anthropic",
        op: "generate",
        code: "ai_image_unsupported",
        status: 400,
        reason: "image_unsupported",
      },
    ]);
  });

  it("the same 400 without an image, or an unrelated 400, stays bad_request", async () => {
    const a = setup(() =>
      j(
        {
          error: {
            type: "invalid_request_error",
            message: "This model does not support image input.",
          },
        },
        400,
      ),
    );
    expect(await a.port.generateJson(REQ)).toEqual({
      ok: false,
      code: "ai_unavailable",
      reason: "bad_request",
    });
    const b = setup(() =>
      j({ error: { message: "invalid image data", status: "INVALID_ARGUMENT" } }, 400),
    );
    expect(await b.port.generateJson(withImg())).toEqual({
      ok: false,
      code: "ai_unavailable",
      reason: "bad_request",
    });
  });

  it("image bytes never reach logs, results or console", async () => {
    const con = (["log", "error", "warn", "info"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    const echo = { error: { message: "bad " + B64, status: "INVALID_ARGUMENT" } };
    const runs = [
      setup(() => j(echo, 400)),
      setup(() => {
        throw new Error(B64);
      }),
    ];
    const out: unknown[] = [];
    for (const s of runs) out.push(await s.port.generateJson(withImg()), s.logs);
    await expect(
      setup(() => j({})).port.generateJson({
        ...withImg(),
        image: { mediaType: "image/gif" as never, bytes: BYTES },
      }),
    ).rejects.toThrow(/mediaType/);
    const text = JSON.stringify(out) + JSON.stringify(con.map((c) => c.mock.calls));
    expect(text).not.toContain(B64);
    expect(text).not.toContain(BYTES.join(","));
  });
});
