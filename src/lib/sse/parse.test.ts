import { describe, expect, it } from "vitest";
import { createSseParser, type SseEvent } from "./parse";

const run = (chunks: string[]) => {
  const out: SseEvent[] = [];
  let bytes = 0;
  const p = createSseParser(
    (e) => out.push(e),
    () => bytes++,
  );
  for (const c of chunks) p.push(c);
  return { out, bytes };
};

describe("createSseParser", () => {
  it("parses event and data", () => {
    expect(run(['event: signal\ndata: {"kind":"chat"}\n\n']).out).toEqual([
      { event: "signal", data: '{"kind":"chat"}' },
    ]);
  });

  it.each([["\n"], ["\r\n"], ["\r"]])("accepts line ending %j", (nl) => {
    const text = `retry: 5000${nl}event: ready${nl}data: {}${nl}${nl}`;
    expect(run([text, "x"]).out).toEqual([{ event: "ready", data: "{}" }]);
  });

  it("handles chunks split mid-line and mid-CRLF", () => {
    const text = "event: signal\r\ndata: a\r\n\r\n";
    for (let i = 1; i < text.length; i++) {
      expect(run([text.slice(0, i), text.slice(i)]).out, `split at ${i}`).toEqual([
        { event: "signal", data: "a" },
      ]);
    }
    expect(run([...text]).out).toEqual([{ event: "signal", data: "a" }]);
  });

  it("ignores comments and unknown fields", () => {
    expect(run([": ping\n\nid: 7\nfoo: bar\nevent: x\ndata: 1\n\n"]).out).toEqual([
      { event: "x", data: "1" },
    ]);
  });

  it("joins multi-line data", () => {
    expect(run(["data: a\ndata: b\n\n"]).out).toEqual([{ event: "message", data: "a\nb" }]);
  });

  it("does not dispatch without a blank line", () => {
    expect(run(["event: x\ndata: 1\n"]).out).toEqual([]);
    expect(run(["event: x\ndata: 1\n\n"]).out).toHaveLength(1);
  });

  it("reports every chunk to onBytes, comments included", () => {
    expect(run([": ping\n\n", ": ping\n\n"]).bytes).toBe(2);
  });

  it("the event name resets between events", () => {
    expect(run(["event: a\ndata: 1\n\ndata: 2\n\n"]).out).toEqual([
      { event: "a", data: "1" },
      { event: "message", data: "2" },
    ]);
  });
});
