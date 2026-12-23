import { describe, expect, it, vi } from "vitest";
import { createMaintenanceRecheck } from "./maintenance-recheck";

const flush = () => new Promise((r) => setTimeout(r, 0));

function setup(ready = true) {
  const pending: { resolve: () => void; reject: (e: Error) => void }[] = [];
  const recheck = vi.fn(
    () => new Promise<void>((resolve, reject) => pending.push({ resolve, reject })),
  );
  const state = { ready };
  const refused = createMaintenanceRecheck({ isReady: () => state.ready, recheck });
  return { refused, recheck, pending, state };
}

describe("createMaintenanceRecheck", () => {
  it("not ready -> nothing", () => {
    const s = setup(false);
    s.refused();
    expect(s.recheck).not.toHaveBeenCalled();
  });

  it("many refusals -> one re-check", () => {
    const s = setup();
    s.refused();
    s.refused();
    s.refused();
    expect(s.recheck).toHaveBeenCalledTimes(1);
  });

  it("a refusal during the re-check does not start another", () => {
    let calls = 0;
    const refused: () => void = createMaintenanceRecheck({
      isReady: () => true,
      recheck: async () => {
        calls += 1;
        refused();
      },
    });
    refused();
    expect(calls).toBe(1);
  });

  it("works again after it settles, rejects or throws", async () => {
    const s = setup();
    s.refused();
    s.pending[0]!.resolve();
    await flush();
    s.refused();
    s.pending[1]!.reject(new Error("down"));
    await flush();
    s.refused();
    expect(s.recheck).toHaveBeenCalledTimes(3);

    const boom = vi.fn(() => {
      throw new Error("sync");
    });
    const refused = createMaintenanceRecheck({ isReady: () => true, recheck: boom });
    refused();
    await flush();
    refused();
    expect(boom).toHaveBeenCalledTimes(2);
  });
});
