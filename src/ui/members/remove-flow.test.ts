import { describe, expect, it } from "vitest";
import { REMOVE_MEMBER_ERROR_CODES } from "@/lib/identity/errors";
import type { RemovalOutcome } from "@/lib/members/removal-flow";
import type { DeactivationImpact } from "@/lib/members/types";
import { membersCopy } from "../copy/members";
import { removalOutcomeMessage, removeStep } from "./remove-flow";

const NAME = "Nguyễn Thị Hạnh";
const idf = (code: string, retryAfterSeconds?: number): RemovalOutcome => ({
  kind: "identityFailed",
  error: { code: code as never, ...(retryAfterSeconds ? { retryAfterSeconds } : {}) },
});
const empty: DeactivationImpact = {
  occupiedSeats: 0,
  placedDevices: 0,
  primaryDevicesToDemote: 0,
  pendingRequests: 0,
};

describe("removalOutcomeMessage", () => {
  it("each of the nine refusal codes maps to its own message; unknown is generic", () => {
    const codes = [
      "session_invalid",
      "org_access_denied",
      ...REMOVE_MEMBER_ERROR_CODES.filter((c) => c !== "member_not_found"),
      "validation_error",
    ];
    expect(codes).toHaveLength(9);
    const texts = codes.map((c) => removalOutcomeMessage(idf(c), NAME));
    expect(new Set(texts).size).toBe(9);
    const generic = removalOutcomeMessage(idf("unknown"), NAME);
    for (const t of texts) expect(t).not.toBe(generic);
    expect(generic).toContain("Something went wrong");
  });

  it("rate_limited with retryAfterSeconds names the wait", () => {
    expect(removalOutcomeMessage(idf("rate_limited", 90), NAME)).toContain("2 minutes");
  });

  it("permanent refusals add the reactivate hint; pending outcomes add the pending note", () => {
    const d = membersCopy.removeDialog;
    const owner = removalOutcomeMessage(idf("last_org_owner"), NAME);
    expect(owner).toContain(d.reactivateHint);
    expect(owner).not.toContain(d.pendingNote);
    expect(removalOutcomeMessage(idf("network"), NAME)).toContain(d.pendingNote);
    expect(removalOutcomeMessage({ kind: "recordFailed", code: "unavailable" }, NAME)).toContain(
      d.pendingNote,
    );
  });

  it("releaseFailed cannot_deactivate_self reads 'You can't remove yourself.'", () => {
    expect(
      removalOutcomeMessage({ kind: "releaseFailed", code: "cannot_deactivate_self" }, NAME),
    ).toBe("You can't remove yourself.");
  });

  it("done message mentions the token lag", () => {
    const t = removalOutcomeMessage({ kind: "done" }, NAME);
    expect(t).toContain(NAME);
    expect(t).toContain("12 hours");
  });
});

describe("removeStep", () => {
  it("removeStep: pending -> retry; impact with seats or devices -> release; else plain", () => {
    expect(removeStep(empty, true)).toBe("retry");
    expect(removeStep({ ...empty, occupiedSeats: 1 }, false)).toBe("release");
    expect(removeStep({ ...empty, placedDevices: 1 }, false)).toBe("release");
    expect(removeStep(empty, false)).toBe("plain");
  });
});
