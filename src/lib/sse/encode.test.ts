import { describe, expect, it } from "vitest";
import { encodeComment, encodeEvent, encodeRetry } from "./encode";

describe("sse encode", () => {
  it("retry line", () => {
    expect(encodeRetry(5000)).toBe("retry: 5000\n");
  });

  it("event frame", () => {
    expect(encodeEvent("signal", '{"kind":"chat"}')).toBe(
      'event: signal\ndata: {"kind":"chat"}\n\n',
    );
  });

  it("splits multi-line data into one data line each", () => {
    expect(encodeEvent("x", "a\nb\r\nc")).toBe("event: x\ndata: a\ndata: b\ndata: c\n\n");
  });

  it("rejects a newline or empty event name", () => {
    expect(() => encodeEvent("a\nb", "x")).toThrow(RangeError);
    expect(() => encodeEvent("a\rb", "x")).toThrow(RangeError);
    expect(() => encodeEvent("", "x")).toThrow(RangeError);
  });

  it("comment frame, newlines cannot inject fields", () => {
    expect(encodeComment("ping")).toBe(": ping\n\n");
    expect(encodeComment("a\nevent: x")).toBe(": a\n: event: x\n\n");
  });
});
