import { describe, expect, it } from "vitest";
import { classifyDrop, classifyPaste, dragDepth, isFileDrag } from "./image-input";

const png = { kind: "file", type: "image/png" };
const text = { kind: "string", type: "text/plain" };
const html = { kind: "string", type: "text/html" };

describe("classifyPaste", () => {
  it("an image item alone is an image paste", () => {
    expect(classifyPaste({ itemKinds: [png], fileTypes: ["image/png"] })).toEqual({
      kind: "image",
      source: "items",
      index: 0,
      several: false,
    });
  });
  it("an image next to text/plain pastes as text", () => {
    expect(classifyPaste({ itemKinds: [text, png], fileTypes: ["image/png"] })).toEqual({
      kind: "text",
    });
  });
  it("text/html next to an image still counts as an image paste", () => {
    expect(classifyPaste({ itemKinds: [html, png], fileTypes: [] })).toMatchObject({
      kind: "image",
      index: 1,
    });
  });
  it("several images attach the first and flag several", () => {
    expect(classifyPaste({ itemKinds: [png, png], fileTypes: [] })).toMatchObject({
      index: 0,
      several: true,
    });
  });
  it("an image only in files (Safari) is an image paste", () => {
    expect(classifyPaste({ itemKinds: [], fileTypes: ["text/csv", "image/jpeg"] })).toEqual({
      kind: "image",
      source: "files",
      index: 1,
      several: false,
    });
  });
  it("text only or a non-image file is a text paste", () => {
    expect(classifyPaste({ itemKinds: [text], fileTypes: [] })).toEqual({ kind: "text" });
    expect(
      classifyPaste({ itemKinds: [{ kind: "file", type: "application/pdf" }], fileTypes: [] }),
    ).toEqual({ kind: "text" });
  });
});

describe("classifyDrop", () => {
  it("covers one image, one PDF, several files and none", () => {
    expect(classifyDrop(["image/png"])).toBe("attach");
    expect(classifyDrop(["application/pdf"])).toBe("non_image");
    expect(classifyDrop(["image/png", "image/png"])).toBe("many");
    expect(classifyDrop(["image/png", "application/pdf"])).toBe("many");
    expect(classifyDrop([])).toBe("none");
  });
});

describe("isFileDrag", () => {
  it("is true for Files and false for text or link drags", () => {
    expect(isFileDrag(["Files"])).toBe(true);
    expect(isFileDrag(["text/plain", "text/uri-list"])).toBe(false);
  });
});

describe("dragDepth", () => {
  it("counts nested enter and leave, never below 0", () => {
    let d = dragDepth(0, "enter");
    d = dragDepth(d, "enter");
    d = dragDepth(d, "leave");
    expect(d).toBe(1);
    expect(dragDepth(d, "leave")).toBe(0);
    expect(dragDepth(0, "leave")).toBe(0);
  });
  it("drop, end and reset clear it", () => {
    for (const e of ["drop", "end", "reset"] as const) expect(dragDepth(3, e)).toBe(0);
  });
});
