import { describe, expect, it } from "vitest";
import {
  codePoints,
  editIds,
  fieldErrors,
  fieldForCode,
  settleIds,
  startIds,
  toPublishInput,
  type AnnouncementDraft,
} from "./announcement-form";

const ok: AnnouncementDraft = { title: "Release", versionLabel: "", body: "Hello" };
const errs = (patch: Partial<AnnouncementDraft>) => fieldErrors({ ...ok, ...patch });

describe("announcement-form limits", () => {
  it("counts code points after CRLF to LF, NFC and trim", () => {
    expect(codePoints("  a  ")).toBe(1);
    expect(codePoints("é")).toBe(1);
    expect(codePoints("👍")).toBe(1);
    expect(codePoints("a\r\nb")).toBe(3);
  });
  it("title: blank and 81 code points refused, 80 accepted (incl. emoji), newline refused", () => {
    expect(errs({ title: "   " }).title).toBe("invalid_title");
    expect(errs({ title: "a".repeat(81) }).title).toBe("invalid_title");
    expect(errs({ title: "a".repeat(80) }).title).toBeUndefined();
    expect(errs({ title: "👍".repeat(80) }).title).toBeUndefined();
    expect(errs({ title: "a\nb" }).title).toBe("invalid_title");
  });
  it("version label: blank is no error and becomes null; 20 accepted, 21 refused; tab refused", () => {
    expect(errs({ versionLabel: "  " }).versionLabel).toBeUndefined();
    expect(
      toPublishInput({ ...ok, versionLabel: "  " }, "11111111-1111-4111-8111-111111111111")
        ?.versionLabel,
    ).toBeNull();
    expect(errs({ versionLabel: "v".repeat(20) }).versionLabel).toBeUndefined();
    expect(errs({ versionLabel: "v".repeat(21) }).versionLabel).toBe("invalid_version_label");
    expect(errs({ versionLabel: "a\tb" }).versionLabel).toBe("invalid_version_label");
  });
  it("body: blank and 2,001 refused, 2,000 accepted; keeps newline and tab; U+0007 refused", () => {
    expect(errs({ body: " " }).body).toBe("invalid_body");
    expect(errs({ body: "a".repeat(2001) }).body).toBe("invalid_body");
    expect(errs({ body: "a".repeat(2000) }).body).toBeUndefined();
    expect(errs({ body: "a\n\tb" }).body).toBeUndefined();
    expect(errs({ body: "a\u0007" }).body).toBe("invalid_body");
  });
  it("reports every failing field at once", () => {
    expect(fieldErrors({ title: "", versionLabel: "v".repeat(21), body: "" })).toEqual({
      title: "invalid_title",
      versionLabel: "invalid_version_label",
      body: "invalid_body",
    });
  });
  it("toPublishInput returns the validator's trimmed value with versionLabel null for blank", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(toPublishInput({ title: " T ", versionLabel: " ", body: " B " }, id)).toEqual({
      requestId: id,
      title: "T",
      versionLabel: null,
      body: "B",
    });
    expect(toPublishInput({ ...ok, title: "" }, id)).toBeNull();
  });
  it("fieldForCode maps invalid_title/invalid_version_label/invalid_body; other codes are null", () => {
    expect(fieldForCode("invalid_title")).toBe("title");
    expect(fieldForCode("invalid_version_label")).toBe("versionLabel");
    expect(fieldForCode("invalid_body")).toBe("body");
    expect(fieldForCode("not_allowed")).toBeNull();
    expect(fieldForCode("toString")).toBeNull();
  });
});

describe("announcement-form request id", () => {
  const gen = () => {
    let n = 0;
    return () => `id-${++n}`;
  };
  it("same id after a network error and after 500; new id after 201, 200, 409 and 422", () => {
    const g = gen();
    const s = startIds(g);
    expect(settleIds(s, { ok: false, status: null }, g).id).toBe(s.id);
    expect(settleIds(s, { ok: false, status: 500 }, g).id).toBe(s.id);
    for (const r of [
      { ok: true as const },
      { ok: false as const, status: 409 },
      { ok: false as const, status: 422 },
    ])
      expect(settleIds(s, r, g).id).not.toBe(s.id);
  });
  it("an edit after an unknown outcome mints a new id; an edit otherwise keeps it", () => {
    const g = gen();
    const s = startIds(g);
    expect(editIds(s, g)).toBe(s);
    const unknown = settleIds(s, { ok: false, status: 500 }, g);
    expect(unknown.unknown).toBe(true);
    const edited = editIds(unknown, g);
    expect(edited.id).not.toBe(unknown.id);
    expect(edited.unknown).toBe(false);
  });
});
