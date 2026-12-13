import { describe, expect, it } from "vitest";
import { AI_ERROR_KEYS, aiErrorFor } from "@/lib/layout-editor/ai-dialog";
import { layoutAiCopy } from "./layout-ai";

/** Every code the SIM-119.4 / 119.4b routes can return, plus the codes the client and the draft builder add. */
const ROUTE_CODES = [
  "invalid_request",
  "not_found",
  "ai_not_configured",
  "room_occupied",
  "ai_run_in_progress",
  "ai_rate_limited",
  "layout_stale",
  "layout_out_of_bounds",
  "ai_prompt_invalid",
  "ai_key_invalid",
  "ai_quota",
  "invalid_model",
  "ai_unavailable",
  "ai_bad_output",
  "unavailable",
  "network",
  "timeout",
  "size_unknown",
  "forbidden",
];

describe("layout AI copy", () => {
  it("every route code maps to a key other than unknown", () => {
    for (const phase of ["size", "confirm", "generate"] as const) {
      for (const code of ROUTE_CODES) {
        expect(aiErrorFor(phase, { code }).key, `${phase} ${code}`).not.toBe("unknown");
      }
    }
  });

  it("every error key has non-empty copy", () => {
    for (const key of AI_ERROR_KEYS) expect(layoutAiCopy.errors[key].trim(), key).not.toBe("");
    expect(Object.keys(layoutAiCopy.errors).sort()).toEqual([...AI_ERROR_KEYS].sort());
  });

  it("every disabled reason has copy", () => {
    for (const r of [
      "read_only",
      "checking",
      "setting_error",
      "setting_off",
      "setting_reentry",
      "occupied",
      "running",
      "saving",
      "unsaved",
    ] as const) {
      expect(layoutAiCopy.button.reasons[r]).toBeTruthy();
    }
  });

  it("counters and plurals", () => {
    expect(layoutAiCopy.prompt.counter(1234)).toBe("1,234 / 2,000");
    expect(layoutAiCopy.result.tray(1)).toBe("1 seat is in the tray. Place it before you save.");
    expect(layoutAiCopy.result.tray(2)).toBe(
      "2 seats are in the tray. Place them before you save.",
    );
    expect(layoutAiCopy.result.removed(1)).toBe("1 unused seat will be deleted when you save.");
    expect(layoutAiCopy.result.newSeats(2)).toBe("2 new desks");
    expect(layoutAiCopy.result.option(2, 5)).toBe("Option 2 of 5");
    expect(layoutAiCopy.result.dropped(1, [])).toBe("1 item was left out.");
    expect(layoutAiCopy.result.dropped(7, ["a", "b"])).toBe(
      "7 items were left out: a, b, and 5 more.",
    );
    expect(layoutAiCopy.useMin(10, 7)).toBe("Use 10 × 7");
  });
});
