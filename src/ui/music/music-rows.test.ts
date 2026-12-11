import { describe, expect, it, vi } from "vitest";
import { runRowAction } from "./useMusicRows";

const base = () => ({
  lock: { current: null as string | null },
  id: "t1",
  reload: vi.fn(async () => {}),
  okMessage: "Track hidden.",
  focusOnOk: { kind: "row", id: "t2" } as const,
});

describe("runRowAction", () => {
  it("ok: reloads once, returns the message and the focus target, releases the lock", async () => {
    const a = base();
    const o = await runRowAction({ ...a, run: async () => ({ ok: true, value: {} }) });
    expect(o).toEqual({ kind: "ok", message: "Track hidden.", focus: { kind: "row", id: "t2" } });
    expect(a.reload).toHaveBeenCalledTimes(1);
    expect(a.lock.current).toBeNull();
  });
  it("not_found: reloads, gives the refreshed message, focus on the list, does not throw", async () => {
    const a = base();
    const o = await runRowAction({ ...a, run: async () => ({ ok: false, code: "not_found" }) });
    expect(o).toEqual({
      kind: "not_found",
      message: "This track no longer exists. The list was refreshed.",
      focus: { kind: "list" },
    });
    expect(a.reload).toHaveBeenCalledTimes(1);
  });
  it("other error: message, no reload, focus stays on the row, lock released", async () => {
    const a = base();
    const o = await runRowAction({ ...a, run: async () => ({ ok: false, code: "unavailable" }) });
    expect(o?.kind).toBe("error");
    expect(o?.message).not.toContain("unavailable");
    expect(o?.focus).toEqual({ kind: "row", id: "t1" });
    expect(a.reload).not.toHaveBeenCalled();
    expect(a.lock.current).toBeNull();
  });
  it("delete: ok reloads once with the deleted message; not_allowed changes nothing", async () => {
    const a = { ...base(), okMessage: "Track deleted." };
    const ok = await runRowAction({ ...a, run: async () => ({ ok: true, value: { id: "t1" } }) });
    expect(ok).toMatchObject({ kind: "ok", message: "Track deleted." });
    expect(a.reload).toHaveBeenCalledTimes(1);
    const b = base();
    const refused = await runRowAction({
      ...b,
      run: async () => ({ ok: false, code: "not_allowed" }),
    });
    expect(refused).toMatchObject({ kind: "error", focus: { kind: "row", id: "t1" } });
    expect(b.reload).not.toHaveBeenCalled();
  });
  it("a second action while one is pending is ignored", async () => {
    const a = base();
    let release: (v: { ok: true; value: unknown }) => void = () => {};
    const first = runRowAction({
      ...a,
      run: () => new Promise((r) => (release = r)),
    });
    const run2 = vi.fn(async () => ({ ok: true as const, value: {} }));
    expect(await runRowAction({ ...a, id: "t2", run: run2 })).toBeNull();
    expect(run2).not.toHaveBeenCalled();
    release({ ok: true, value: {} });
    expect((await first)?.kind).toBe("ok");
  });
});
