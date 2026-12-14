import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aiFailureStatus } from "@/lib/ai/failure";
import type { LayoutAi } from "@/server/ai/layout-ai";
import type { AiCredential, AiCredentialResult } from "@/server/ai/settings";
import type { OrgScope } from "@/server/http/org-scope";
import { loadAiCatalogContext } from "./context";
import { acquireLease, releaseLease } from "./lease";
import { suggestNewRoom } from "./plan-suggest";
import { recordRun } from "./runs";

vi.mock("./context", () => ({ loadAiCatalogContext: vi.fn() }));
vi.mock("./lease", () => ({ acquireLease: vi.fn(), releaseLease: vi.fn() }));
vi.mock("./runs", () => ({ recordRun: vi.fn() }));

const RUN = "0b3f2c1e-5d4a-4b8e-9c7a-1f2e3d4c5b6a";
const ROOM = "7a1d9e2f-3c4b-4a5d-8e6f-0a1b2c3d4e5f";
const PROMPT = "PROMPT-SENTINEL phòng họp";
const BYTES = Buffer.from("IMAGE-BYTES-SENTINEL");
const scope = { orgId: "o1" } as unknown as OrgScope;
const image = {
  mediaType: "image/png" as const,
  bytes: BYTES,
  width: 40,
  height: 30,
  sha256: Buffer.alloc(32, 0xab),
};
const cred = (): AiCredential => ({ provider: "anthropic", model: "m" }) as unknown as AiCredential;
const okCred = (): AiCredentialResult => ({ status: "ok", credential: cred() });

type Res = Awaited<ReturnType<LayoutAi["suggestSize"]>>;
const good: Res = {
  ok: true,
  value: {
    valid: true,
    reason: "A room",
    w: 12,
    h: 9,
    sizeReason: "Fits",
    code: "c-1",
    name: "Room",
  },
};
let queries: { text: string; values: unknown[] }[];
let taken: boolean;
const pool = {
  async connect() {
    return { query: async () => ({ rows: [] }), release: () => {} };
  },
  async query(text: string, values: unknown[]) {
    queries.push({ text, values });
    return { rows: taken ? [{ "?column?": 1 }] : [] };
  },
};
const setup = (res: Res, over: Record<string, unknown> = {}) => {
  const suggestSize = vi.fn(async () => res);
  const takeCall = vi.fn(async () => ({ ok: true as const }));
  return {
    suggestSize,
    takeCall,
    deps: {
      readCredential: async () => okCred(),
      takeCall,
      layoutAi: () => ({ suggestSize }),
      randomId: () => ROOM,
      ...over,
    } as never,
  };
};
const run = (d: ReturnType<typeof setup>) =>
  suggestNewRoom(pool as never, scope, { sub: "s1" }, { prompt: PROMPT, image }, undefined, d.deps);

let logs: unknown[][];
beforeEach(() => {
  queries = [];
  taken = false;
  logs = [];
  for (const m of ["log", "error", "warn", "info"] as const) {
    vi.spyOn(console, m).mockImplementation((...a) => void logs.push(a));
  }
  vi.mocked(loadAiCatalogContext).mockResolvedValue({ items: [], seatSets: [] });
  vi.mocked(acquireLease).mockResolvedValue("lease-1");
  vi.mocked(recordRun).mockResolvedValue(RUN);
});
afterEach(() => vi.restoreAllMocks());

describe("suggestNewRoom", () => {
  it("credential missing -> 409 and the limiter is not called", async () => {
    const d = setup(good, { readCredential: async () => ({ status: "not_configured" }) });
    expect(await run(d)).toEqual({ ok: false, status: 409, code: "ai_not_configured" });
    expect(d.takeCall).not.toHaveBeenCalled();
    expect(loadAiCatalogContext).not.toHaveBeenCalled();
  });

  it("limit refused -> 429 with retryAfterS; no catalog read, lease or provider call", async () => {
    const d = setup(good);
    d.takeCall.mockResolvedValue({ ok: false, retryAfterS: 42 } as never);
    expect(await run(d)).toEqual({
      ok: false,
      status: 429,
      code: "ai_rate_limited",
      retryAfterS: 42,
    });
    expect((d.takeCall.mock.calls as unknown[][])[0]![2]).toBe("size");
    expect(loadAiCatalogContext).not.toHaveBeenCalled();
    expect(acquireLease).not.toHaveBeenCalled();
    expect(d.suggestSize).not.toHaveBeenCalled();
  });

  it("ok: the injected id is the lease and run room id; response shape; codeTaken from the query", async () => {
    taken = true;
    const d = setup(good);
    const r = await run(d);
    expect(r).toEqual({
      ok: true,
      value: {
        runId: RUN,
        roomId: ROOM,
        imageSha256: "ab".repeat(32),
        code: "C-1",
        name: "Room",
        codeTaken: true,
        w: 12,
        h: 9,
        adjusted: false,
        reason: "A room",
        sizeReason: "Fits",
      },
    });
    expect(vi.mocked(acquireLease).mock.calls[0]![2]).toBe(ROOM);
    expect(vi.mocked(recordRun).mock.calls[0]![2]).toMatchObject({ roomId: ROOM, roomCode: null });
    expect(releaseLease).toHaveBeenCalledTimes(1);
    expect(queries[0]!.values).toEqual(["o1", "C-1"]);
  });

  it("codeTaken query is skipped when the code is empty", async () => {
    const d = setup({ ok: true, value: { ...(good as any).value, code: "bad code" } });
    const r = await run(d);
    expect(r).toMatchObject({ ok: true, value: { code: "", codeTaken: false } });
    expect(queries).toHaveLength(0);
  });

  it("valid:false -> 422 ai_prompt_invalid with reason and runId, no roomId", async () => {
    const r = await run(setup({ ok: true, value: { valid: false, reason: "poem" } }));
    expect(r).toEqual({
      ok: false,
      status: 422,
      code: "ai_prompt_invalid",
      reason: "poem",
      runId: RUN,
    });
  });

  it("provider refusals map to aiFailureStatus", async () => {
    for (const code of ["ai_image_unsupported", "ai_quota", "ai_unavailable"] as const) {
      const r = await run(setup({ ok: false, code }));
      expect(r).toEqual({ ok: false, status: aiFailureStatus(code), code });
    }
  });

  it("the prompt and the image bytes never reach console or the response, on any branch", async () => {
    const outs = [
      await run(setup(good)),
      await run(setup({ ok: true, value: { valid: false, reason: "no" } })),
      await run(setup({ ok: false, code: "ai_image_unsupported" })),
    ];
    await run(
      setup(good, {
        layoutAi: () => ({
          suggestSize: async () => {
            throw new Error("boom");
          },
        }),
      }),
    ).catch(() => {});
    const all = JSON.stringify([outs, logs]);
    expect(all).not.toContain("IMAGE-BYTES-SENTINEL");
    expect(all).not.toContain("PROMPT-SENTINEL");
    expect(all).not.toContain(BYTES.toString("base64"));
  });
});
