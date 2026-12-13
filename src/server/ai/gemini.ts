import "server-only";
import type { AiFailureReason } from "@/lib/ai/failure";
import { eligibleGeminiModels, providerModelId, type AiModelOption } from "@/lib/ai/models";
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

// Every Gemini fact in this file is UNVERIFIED against live docs (SIM-119.2 impl-log, "Gemini assumptions").
const BASE = "https://generativelanguage.googleapis.com/v1beta"; // G1
const MAX_PAGES = 5;
const MAX_MODELS = 50;

export function classifyGemini(status: number, body: unknown, op: AiOp): Classified {
  const err = asRecord(asRecord(body)?.error); // G7: { error: { code, status, details[] } }
  const details = Array.isArray(err?.details) ? err.details : [];
  const badKey = details.some((d) => asRecord(d)?.reason === "API_KEY_INVALID");
  if (status === 401 || status === 403 || badKey) return { code: "ai_key_invalid" };
  if (status === 429 || err?.status === "RESOURCE_EXHAUSTED") {
    return { code: "ai_quota", reason: "rate_limit" };
  }
  if (status === 404) {
    return op === "list" ? { code: "ai_unavailable", reason: "other" } : { code: "invalid_model" };
  }
  if (status >= 500) return { code: "ai_unavailable", reason: "server" };
  if (status >= 400) return { code: "ai_unavailable", reason: "bad_request" };
  return { code: "ai_unavailable", reason: "other" };
}

export function createGeminiPort(apiKey: string, deps: AiDeps = {}): AiProviderPort {
  const headers = () => ({ "x-goog-api-key": apiKey, "content-type": "application/json" }); // G1

  const body = (
    system: string | undefined,
    user: string,
    max: number,
    schema: unknown,
    image?: AiImage,
  ): string =>
    JSON.stringify({
      ...(system === undefined ? {} : { systemInstruction: { parts: [{ text: system }] } }),
      contents: [
        {
          role: "user",
          parts:
            image === undefined
              ? [{ text: user }]
              : [
                  {
                    inlineData: {
                      mimeType: image.mediaType,
                      data: Buffer.from(image.bytes).toString("base64"),
                    },
                  },
                  { text: user },
                ],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: schema, // G4
        maxOutputTokens: max,
      },
    });

  const url = (id: string) => `${BASE}/models/${encodeURIComponent(id)}:generateContent`; // G3

  return {
    provider: "gemini",

    async generateJson(req) {
      assertGenerateRequest(req);
      const model = providerModelId("gemini", req.model);
      if (!model) return failure(deps, "gemini", "generate", "invalid_model");
      return callProvider<unknown>({
        deps,
        provider: "gemini",
        op: "generate",
        url: url(model),
        init: {
          method: "POST",
          headers: headers(),
          body: body(req.system, req.user, req.maxOutputTokens, req.schema, req.image),
        },
        timeoutMs: req.timeoutMs,
        signal: req.signal,
        classify: imageAwareClassify(req, classifyGemini),
        onOk(json) {
          // G5: candidates[0].finishReason / content.parts[] / promptFeedback.blockReason
          const b = asRecord(json);
          if (asRecord(b?.promptFeedback)?.blockReason !== undefined) {
            return { ok: false, code: "ai_bad_output", reason: "refusal" };
          }
          const cand = Array.isArray(b?.candidates) ? asRecord(b.candidates[0]) : null;
          if (!cand) return { ok: false, code: "ai_bad_output", reason: "no_text" };
          if (cand.finishReason !== "STOP") {
            const reason: AiFailureReason =
              cand.finishReason === "MAX_TOKENS"
                ? "max_tokens"
                : cand.finishReason === "SAFETY"
                  ? "refusal"
                  : "stop_other";
            return { ok: false, code: "ai_bad_output", reason };
          }
          const parts = asRecord(cand.content)?.parts;
          const text = (Array.isArray(parts) ? parts : [])
            .map(asRecord)
            .filter((p) => typeof p?.text === "string" && p.thought !== true)
            .map((p) => p!.text as string)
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
      let token: string | null = null;
      for (let page = 0; page < MAX_PAGES; page++) {
        const q = new URLSearchParams({ pageSize: "100" }); // G2
        if (token) q.set("pageToken", token);
        const r: AiResult<{ items: AiModelOption[]; next: string | null }> = await callProvider({
          deps,
          provider: "gemini",
          op: "list",
          url: `${BASE}/models?${q}`,
          init: { method: "GET", headers: headers() },
          timeoutMs,
          signal,
          classify: classifyGemini,
          onOk(json) {
            const b = asRecord(json);
            if (!b) return { ok: false, code: "ai_bad_output", reason: "not_json" };
            const next =
              typeof b.nextPageToken === "string" && b.nextPageToken ? b.nextPageToken : null;
            return { ok: true, value: { items: eligibleGeminiModels(b), next } };
          },
        });
        if (!r.ok) return r;
        for (const m of r.value.items) {
          if (!models.some((x) => x.id === m.id)) models.push(m);
        }
        token = r.value.next;
        if (!token) break;
      }
      return { ok: true, value: models.slice(0, MAX_MODELS) };
    },

    async testConnection(model, o) {
      const id = providerModelId("gemini", model);
      if (!id) return failure(deps, "gemini", "test", "invalid_model");
      return callProvider<null>({
        deps,
        provider: "gemini",
        op: "test",
        url: url(id),
        init: { method: "POST", headers: headers(), body: body(undefined, "ping", 1, TEST_SCHEMA) }, // G6
        signal: o?.signal,
        classify: classifyGemini,
        onOk: () => ({ ok: true, value: null }),
      });
    },
  };
}
