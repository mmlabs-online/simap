import { describe, expect, it } from "vitest";
import { nextRequestId, submitOutcome } from "./request-id";

describe("submitOutcome", () => {
  it("2xx is success; 4xx is refused; no answer and 5xx are unknown", () => {
    expect(submitOutcome({ ok: true })).toBe("success");
    for (const status of [400, 404, 409, 422]) {
      expect(submitOutcome({ ok: false, status })).toBe("refused");
    }
    for (const status of [null, 500, 503]) {
      expect(submitOutcome({ ok: false, status })).toBe("unknown");
    }
  });
});

describe("nextRequestId", () => {
  it("a new id after success or refusal; the same id after an unknown outcome", () => {
    let n = 0;
    const gen = () => `new-${++n}`;
    expect(nextRequestId("a", "success", gen)).toBe("new-1");
    expect(nextRequestId("a", "refused", gen)).toBe("new-2");
    expect(nextRequestId("a", "unknown", gen)).toBe("a");
    expect(n).toBe(2);
  });
});
