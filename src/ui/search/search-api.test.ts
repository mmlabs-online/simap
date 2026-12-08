import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createSearchApi } from "./search-api";

function fake(respond: () => Response | Promise<Response>) {
  const calls: string[] = [];
  const fetcher = (async (path: string) => {
    calls.push(path);
    return respond();
  }) as unknown as ApiFetch;
  return { api: createSearchApi(fetcher), calls };
}
const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const empty = { items: [], nextCursor: null };
const three = { seats: empty, devices: empty, members: empty };

describe("search-api", () => {
  it("searchAll sends q and kind=all only", async () => {
    const a = fake(() => jsonRes(three));
    await a.api.searchAll("Nguyễn Văn");
    const url = new URL(a.calls[0], "http://x");
    expect(url.pathname).toBe("/api/search");
    expect(Object.fromEntries(url.searchParams)).toEqual({ q: "Nguyễn Văn", kind: "all" });
  });

  it("searchAll: ok body with three groups -> value; a null or malformed group -> internal", async () => {
    const ok = await fake(() => jsonRes(three)).api.searchAll("a");
    expect(ok).toEqual({ ok: true, value: three });
    for (const bad of [
      { ...three, members: null },
      { ...three, seats: { items: "x", nextCursor: null } },
      { ...three, devices: { items: [], nextCursor: 5 } },
    ]) {
      expect(await fake(() => jsonRes(bad)).api.searchAll("a")).toEqual({
        ok: false,
        code: "internal",
      });
    }
  });

  it("searchMore sends kind=<x> and cursor, reads one group", async () => {
    const kinds = { seats: "seat", devices: "device", members: "member" } as const;
    for (const group of ["seats", "devices", "members"] as const) {
      const page = { items: [{ id: "1" }], nextCursor: "n" };
      const a = fake(() => jsonRes({ seats: null, devices: null, members: null, [group]: page }));
      const r = await a.api.searchMore(group, "an", "cur");
      const url = new URL(a.calls[0], "http://x");
      expect(Object.fromEntries(url.searchParams)).toEqual({
        q: "an",
        kind: kinds[group],
        cursor: "cur",
      });
      expect(r).toEqual({ ok: true, value: page });
    }
  });

  it("non-ok -> error code; no code -> internal; signed_out -> unauthenticated; fetch throws -> unavailable", async () => {
    expect(
      await fake(() => jsonRes({ error: { code: "forbidden" } }, 403)).api.searchAll("a"),
    ).toEqual({ ok: false, code: "forbidden" });
    expect(await fake(() => jsonRes({}, 500)).api.searchAll("a")).toEqual({
      ok: false,
      code: "internal",
    });
    expect(
      await fake(() => {
        throw new ApiAccessError("signed_out");
      }).api.searchAll("a"),
    ).toEqual({ ok: false, code: "unauthenticated" });
    expect(
      await fake(() => {
        throw new Error("net");
      }).api.searchAll("a"),
    ).toEqual({ ok: false, code: "unavailable" });
  });

  it("searchSeats sends kind=seat and reads the seats group", async () => {
    const a = fake(() => jsonRes({ seats: empty, devices: null, members: null }));
    expect(await a.api.searchSeats("An")).toEqual({ ok: true, value: empty });
    expect(Object.fromEntries(new URL(a.calls[0], "http://x").searchParams)).toEqual({
      q: "An",
      kind: "seat",
      limit: "50",
    });
    expect(await fake(() => jsonRes({ seats: null }, 200)).api.searchSeats("a")).toEqual({
      ok: false,
      code: "internal",
    });
    expect(await fake(() => jsonRes({}, 403)).api.searchSeats("a")).toEqual({
      ok: false,
      code: "internal",
    });
  });

  it("searchSeats follows nextCursor so a seat on page 2 is found", async () => {
    const pages = [
      { seats: { items: [{ id: "s1" }], nextCursor: "c1" } },
      { seats: { items: [{ id: "s2" }], nextCursor: null } },
    ];
    let n = 0;
    const a = fake(() => jsonRes(pages[n++]));
    expect(await a.api.searchSeats("An")).toEqual({
      ok: true,
      value: { items: [{ id: "s1" }, { id: "s2" }], nextCursor: null },
    });
    expect(a.calls).toHaveLength(2);
    expect(new URL(a.calls[1], "http://x").searchParams.get("cursor")).toBe("c1");
  });

  it("searchSeats fails when the page cap is hit or a later page fails", async () => {
    const endless = fake(() => jsonRes({ seats: { items: [], nextCursor: "c" } }));
    expect(await endless.api.searchSeats("a")).toEqual({ ok: false, code: "too_many" });
    expect(endless.calls).toHaveLength(10);
    let n = 0;
    const flaky = fake(() =>
      n++ === 0 ? jsonRes({ seats: { items: [], nextCursor: "c" } }) : jsonRes({}, 500),
    );
    expect((await flaky.api.searchSeats("a")).ok).toBe(false);
  });
});
