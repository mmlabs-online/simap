import "server-only";
import type { AiModelOption } from "@/lib/ai/models";
import { eligibleAnthropicModels, providerModelId } from "@/lib/ai/models";
import type { AiFailureReason } from "@/lib/ai/failure";
import {
  resolveTimeoutMs,
  TEST_SCHEMA,
  assertGenerateRequest,
  asRecord,
  callProvider,
  failure,
  imageAwareClassify,
  type Classified,
} from "./request";
import type { AiDeps, AiImage, AiOp, AiProviderPort, AiResult } from "./types";

const BASE = "https://api.anthropic.com";
const VERSION = "2026-10-21";
const MAX_PAGES = 5;
const MAX_MODELS = 50;

export function classifyAnthropic(status: number, body: unknown, op: AiOp): Classified {
  const err = asRecord(asRecord(body)?.error);
  if (status === 401 || status === 403) return { code: "ai_key_invalid" };
  if (status === 402) return { code: "ai_quota" };
  if (status === 429) {
    const spend = asRecord(err?.details)?.error_code === "enforced_spend_limit_reached";
    return { code: "ai_quota", reason: spend ? "spend_limit" : "rate_limit" };
  }
  if (status === 404) {
    return op === "list" ? { code: "ai_unavailable", reason: "other" } : { code: "invalid_model" };
  }
  if (status === 400) return { code: "ai_unavailable", reason: "bad_request" };
  if (status === 413) return { code: "ai_unavailable", reason: "too_large" };
  if (status === 529 || err?.type === "overloaded_error") {
    return { code: "ai_unavailable", reason: "overloaded" };
  }
  if (status >= 500) return { code: "ai_unavailable", reason: "server" };
  return { code: "ai_unavailable", reason: "other" };
}

export function createAnthropicPort(apiKey: string, deps: AiDeps = {}): AiProviderPort {
  const headers = () => ({
    "x-api-key": apiKey,
    "anthropic-version": VERSION,
    "content-type": "application/json",
  });

  const message = (
    model: string,
    system: string | undefined,
    user: string,
    max: number,
    schema: unknown,
    image?: AiImage,
  ) =>
    JSON.stringify({
      model,
      max_tokens: max,
      ...(system === undefined ? {} : { system }),
      messages: [
        {
          role: "user",
          content:
            image === undefined
              ? user
              : [
                  {
                    type: "image",
                    source: {
                      type: "base64",
                      media_type: image.mediaType,
                      data: Buffer.from(image.bytes).toString("base64"),
                    },
                  },
                  { type: "text", text: user },
                ],
        },
      ],
      output_config: { format: { type: "json_schema", schema } },
    });

  return {
    provider: "anthropic",

    async generateJson(req) {
      assertGenerateRequest(req);
      const model = providerModelId("anthropic", req.model);
      if (!model) return failure(deps, "anthropic", "generate", "invalid_model");
      return callProvider<unknown>({
        deps,
        provider: "anthropic",
        op: "generate",
        url: `${BASE}/v1/messages`,
        init: {
          method: "POST",
          headers: headers(),
          body: message(model, req.system, req.user, req.maxOutputTokens, req.schema, req.image),
        },
        timeoutMs: req.timeoutMs,
        signal: req.signal,
        classify: imageAwareClassify(req, classifyAnthropic),
        onOk(json) {
          const b = asRecord(json);
          const stop = b?.stop_reason;
          if (stop !== "end_turn") {
            const reason: AiFailureReason =
              stop === "refusal" ? "refusal" : stop === "max_tokens" ? "max_tokens" : "stop_other";
            return { ok: false, code: "ai_bad_output", reason };
          }
          const blocks = Array.isArray(b?.content) ? b.content : [];
          const text = blocks
            .map(asRecord)
            .filter((x) => x?.type === "text" && typeof x.text === "string")
            .map((x) => x!.text as string)
            .join("");
          if (text === "") return { ok: false, code: "ai_bad_output", reason: "no_text" };
          try {
            return { ok: true, value: JSON.parse(text) as unknown };
          } catch {
            return { ok: false, code: "ai_bad_output", reason: "not_json" };
          }
        },
      });
    },

    async listModels(o) {
      const timeoutMs = resolveTimeoutMs(deps, "list");
      const signal = AbortSignal.any([
        AbortSignal.timeout(timeoutMs),
        ...(o?.signal ? [o.signal] : []),
      ]);
      const models: AiModelOption[] = [];
      let after: string | null = null;
      for (let page = 0; page < MAX_PAGES; page++) {
        const q = new URLSearchParams({ limit: "100" });
        if (after) q.set("after_id", after);
        const url = `${BASE}/v1/models?${q}`;
        const r: AiResult<{ items: AiModelOption[]; next: string | null }> = await callProvider({
          deps,
          provider: "anthropic",
          op: "list",
          url,
          init: { method: "GET", headers: headers() },
          timeoutMs,
          signal,
          classify: classifyAnthropic,
          onOk(json) {
            const b = asRecord(json);
            if (!b) return { ok: false, code: "ai_bad_output", reason: "not_json" };
            const last = typeof b.last_id === "string" ? b.last_id : null;
            return {
              ok: true,
              value: { items: eligibleAnthropicModels(b), next: b.has_more === true ? last : null },
            };
          },
        });
        if (!r.ok) return r;
        for (const m of r.value.items) {
          if (!models.some((x) => x.id === m.id)) models.push(m);
        }
        after = r.value.next;
        if (!after) break;
      }
      return { ok: true, value: models.slice(0, MAX_MODELS) };
    },

    async testConnection(model, o) {
      const id = providerModelId("anthropic", model);
      if (!id) return failure(deps, "anthropic", "test", "invalid_model");
      const r = await callProvider<null>({
        deps,
        provider: "anthropic",
        op: "test",
        url: `${BASE}/v1/messages`,
        init: {
          method: "POST",
          headers: headers(),
          body: message(id, undefined, "ping", 1, TEST_SCHEMA),
        },
        signal: o?.signal,
        classify: classifyAnthropic,
        onOk: () => ({ ok: true, value: null }),
      });
      return r;
    },
  };
}
