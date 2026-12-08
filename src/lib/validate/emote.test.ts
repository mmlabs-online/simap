import { describe, expect, it } from "vitest";
import { EMOTES } from "@/lib/realtime/emotes";
import { parseEmoteSend } from "./emote";

describe("parseEmoteSend", () => {
  it("accepts each of the five emotes", () => {
    expect(EMOTES).toHaveLength(5);
    for (const e of EMOTES) expect(parseEmoteSend({ emote: e })).toEqual({ ok: true, value: e });
  });

  it("unknown, missing, non-string, wrong case and spaced names are invalid_emote", () => {
    for (const emote of ["nope", undefined, 1, null, "Wave", "thumbs up", ""]) {
      expect(parseEmoteSend({ emote })).toEqual({ ok: false, code: "invalid_emote" });
    }
    expect(parseEmoteSend({})).toEqual({ ok: false, code: "invalid_emote" });
  });

  it("null, array, string and extra keys are invalid_request", () => {
    for (const j of [null, [], ["wave"], "wave", 3, { emote: "wave", memberId: "x" }]) {
      expect(parseEmoteSend(j)).toEqual({ ok: false, code: "invalid_request" });
    }
  });
});
