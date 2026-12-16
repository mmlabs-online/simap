import { afterEach, describe, expect, it, vi } from "vitest";
import type { OrgScope } from "@/server/http/org-scope";
import { settleDueQuietly } from "./settle";

const scope = { orgId: "0a1b2c3d-0000-4000-8000-000000000001" } as unknown as OrgScope;
const SALT = "ab".repeat(32);

afterEach(() => vi.restoreAllMocks());

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("settleDueQuietly", () => {
  it("never throws and never rejects (pool that throws synchronously, rejects, or is {})", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const throwing = {
      query() {
        throw new Error("sync");
      },
    };
    const rejecting = { query: () => Promise.reject(new Error("async")) };
    for (const pool of [throwing, rejecting, {}]) {
      expect(() => settleDueQuietly(pool as never, scope)).not.toThrow();
    }
    await flush();
    await flush();
  });

  it("failures log exactly {event, code} (SQLSTATE only); an error message with a salt-like hex string is not logged", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const err = Object.assign(new Error(`Failing row contains (${SALT})`), {
      code: "23514",
      detail: `Failing row contains (7, ${SALT})`,
    });
    settleDueQuietly({ query: () => Promise.reject(err) } as never, scope);
    await flush();
    await flush();
    expect(log).toHaveBeenCalledTimes(1);
    const line = String(log.mock.calls[0]![0]);
    expect(JSON.parse(line)).toEqual({ event: "lottery_settle_failed", code: "23514" });
    expect(line).not.toContain(SALT);
    log.mockClear();
    settleDueQuietly({ query: () => Promise.reject(new Error("x")) } as never, scope);
    await flush();
    await flush();
    expect(JSON.parse(String(log.mock.calls[0]![0]))).toEqual({
      event: "lottery_settle_failed",
      code: "error",
    });
  });
});
