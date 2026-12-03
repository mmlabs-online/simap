import { describe, expect, it } from "vitest";
import { selectRecipients } from "./recipients";

describe("selectRecipients", () => {
  it("excludes the author and collapses duplicates", () => {
    expect(selectRecipients(["b", "c", "b", "a", "b"], "a")).toEqual(["b", "c"]);
  });
  it("empty and self-only give []", () => {
    expect(selectRecipients([], "a")).toEqual([]);
    expect(selectRecipients(["a", "a"], "a")).toEqual([]);
  });
});
