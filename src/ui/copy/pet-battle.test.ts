import { describe, expect, it } from "vitest";
import { chatCopy } from "./chat";
import { lotteryCopy } from "./lottery";
import { battleRefusals, battleRefusalText, petBattleCopy } from "./pet-battle";
import { apiErrorMessage } from "./api";

describe("pet battle copy", () => {
  it("every refusal has its own message", () => {
    const texts = Object.keys(battleRefusals).map((code) =>
      battleRefusalText({ code, cap: 20, remaining: 5 }),
    );
    expect(new Set(texts).size).toBe(texts.length);
  });

  it("too_far and not_checked_in_here differ from the kiosk and chat texts", () => {
    const far = battleRefusalText({ code: "too_far" });
    const here = battleRefusalText({ code: "not_checked_in_here" });
    expect(far).not.toBe(apiErrorMessage("too_far"));
    expect(JSON.stringify(lotteryCopy)).not.toContain(far);
    expect(here).not.toBe(apiErrorMessage("not_checked_in_here"));
    expect(JSON.stringify(chatCopy)).not.toContain(here);
  });

  it("another code falls back to the API message", () => {
    expect(battleRefusalText({ code: "unavailable" })).toBe(apiErrorMessage("unavailable"));
  });

  it("amounts use the cookie plural rule", () => {
    expect(petBattleCopy.sheet.balance(1)).toBe("Balance: 1 cookie");
    expect(petBattleCopy.sheet.balance(2)).toBe("Balance: 2 cookies");
    expect(battleRefusalText({ code: "daily_stake_limit", remaining: 0 })).toBe(
      "You've reached today's stake limit.",
    );
  });
});
