import { describe, expect, it } from "vitest";
import { EMPTY_AI_SETTING } from "@/lib/ai-settings";
import { aiSettingFrom } from "./useAiSetting";

describe("aiSettingFrom", () => {
  it("maps ok/error", () => {
    expect(aiSettingFrom({ ok: true, value: EMPTY_AI_SETTING })).toEqual({
      status: "ready",
      view: EMPTY_AI_SETTING,
    });
    expect(aiSettingFrom({ ok: false, code: "unavailable" })).toEqual({ status: "error" });
  });
});
