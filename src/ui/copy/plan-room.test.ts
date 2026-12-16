import { describe, expect, it } from "vitest";
import { AI_ERROR_KEYS } from "@/lib/layout-editor/ai-dialog";
import type { PlanErrorKey } from "@/lib/rooms/plan-dialog";
import { planRoomCopy, planRoomErrorMessage } from "./plan-room";
import { roomsCopy } from "./rooms";

const PLAN_KEYS: PlanErrorKey[] = [
  ...AI_ERROR_KEYS,
  "image_invalid",
  "image_too_large",
  "analysis_expired",
  "image_changed",
  "code_taken",
  "invalid_field",
];

describe("planRoomCopy", () => {
  it("every error key has copy", () => {
    for (const key of PLAN_KEYS) {
      expect(planRoomErrorMessage({ key }).length, key).toBeGreaterThan(0);
    }
  });
  it("an invalid field uses the ROO-01 message of that field", () => {
    expect(planRoomErrorMessage({ key: "invalid_field", field: "code" })).toBe(
      roomsCopy.fieldErrors.code,
    );
    expect(planRoomErrorMessage({ key: "invalid_field", field: "w" })).toBe(
      roomsCopy.fieldErrors.body,
    );
  });
  it("the PDF hint and the taken text are present", () => {
    expect(planRoomCopy.image.helper).toContain("PDF");
    expect(planRoomCopy.review.codeTaken).toBe("Already used");
  });
});
