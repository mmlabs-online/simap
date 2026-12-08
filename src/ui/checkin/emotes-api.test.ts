import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createEmotesApi } from "./emotes-api";

type Call = [string, RequestInit | undefined];

function fake(respond: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetcher = (async (path: string, init?: RequestInit) => {
    calls.push([path, init]);
    return respond();
  }) as unknown as ApiFetch;
  return { api: createEmotesApi(fetcher), calls };
}
const jsonRes = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

describe("emotes-api", () => {
  it("read GETs the room's emotes and parses the DTO; a bad body is internal", async () => {
    const body = {
      roomId: "r1",
      emotes: [{ memberId: "m1", emote: "wave", seq: 1, remainingMs: 4000 }],
    };
    const a = fake(() => jsonRes(body));
    expect(await a.api.read("r1")).toEqual({ ok: true, value: body });
    expect(a.calls[0]![0]).toBe("/api/rooms/r1/emotes");
    expect(a.calls[0]![1]?.method).toBe("GET");
    const bad = {
      roomId: "r1",
      emotes: [{ memberId: "m1", emote: "nope", seq: 1, remainingMs: 1 }],
    };
    expect(await fake(() => jsonRes(bad)).api.read("r1")).toEqual({ ok: false, code: "internal" });
  });

  it("send posts {emote} and parses the answer", async () => {
    const own = { memberId: "m1", emote: "heart", seq: 2, remainingMs: 5000 };
    const a = fake(() => jsonRes(own));
    expect(await a.api.send("r1", "heart")).toEqual({ ok: true, value: own });
    expect(a.calls[0]![0]).toBe("/api/rooms/r1/emote");
    expect(a.calls[0]![1]?.method).toBe("POST");
    expect(JSON.parse(a.calls[0]![1]?.body as string)).toEqual({ emote: "heart" });
  });

  it("a 429 carries retryAfterS and the error code", async () => {
    const a = fake(() =>
      jsonRes({ error: { code: "too_many_emotes" } }, 429, { "retry-after": "2" }),
    );
    expect(await a.api.send("r1", "wave")).toEqual({
      ok: false,
      code: "too_many_emotes",
      retryAfterS: 2,
    });
  });

  it("a network error is unavailable and an access error keeps its code; never throws", async () => {
    const down = createEmotesApi((async () => {
      throw new TypeError("offline");
    }) as unknown as ApiFetch);
    expect(await down.send("r1", "wave")).toEqual({ ok: false, code: "unavailable" });
    expect(await down.read("r1")).toEqual({ ok: false, code: "unavailable" });
    const denied = createEmotesApi((async () => {
      throw new ApiAccessError("signed_out");
    }) as unknown as ApiFetch);
    expect(await denied.read("r1")).toEqual({ ok: false, code: "unauthenticated" });
  });
});
