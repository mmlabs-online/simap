import { describe, expect, it } from "vitest";
import type { UploadError } from "@/lib/report/errors";
import type { UploadResult } from "./reportClient";
import { needsUpload, toItems, uploadImages } from "./upload-state";

const files = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    key: `k${i}`,
    file: new File(["x"], `f${i}.png`, { type: "image/png" }),
  }));

function fakeUpload(results: Record<string, UploadResult> = {}) {
  const calls: string[] = [];
  const upload = async (id: string, file: File): Promise<UploadResult> => {
    calls.push(`${id}:${file.name}`);
    return results[file.name] ?? { ok: true };
  };
  return { calls, upload };
}
const err = (kind: UploadError["kind"]): UploadResult => ({ ok: false, error: { kind } });

describe("uploadImages", () => {
  it("sequential, once each, in order", async () => {
    const { calls, upload } = fakeUpload();
    const out = await uploadImages({ reportId: "r1", items: toItems(files(3)), upload });
    expect(calls).toEqual(["r1:f0.png", "r1:f1.png", "r1:f2.png"]);
    expect(out.every((i) => i.status.state === "done")).toBe(true);
    expect(needsUpload(out)).toBe(false);
  });
  it("retry only failed, never create", async () => {
    const first = fakeUpload({ "f1.png": err("unknown") });
    const out = await uploadImages({
      reportId: "r1",
      items: toItems(files(3)),
      upload: first.upload,
    });
    expect(out.map((i) => i.status.state)).toEqual(["done", "failed", "done"]);
    expect(needsUpload(out)).toBe(true);
    const retry = fakeUpload();
    const again = await uploadImages({ reportId: "r1", items: out, upload: retry.upload });
    expect(retry.calls).toEqual(["r1:f1.png"]);
    expect(again.every((i) => i.status.state === "done")).toBe(true);
  });
  it("429 stops and marks the rest not_sent", async () => {
    const { calls, upload } = fakeUpload({ "f1.png": err("rate_limited") });
    const out = await uploadImages({ reportId: "r1", items: toItems(files(4)), upload });
    expect(calls).toEqual(["r1:f0.png", "r1:f1.png"]);
    expect(out.map((i) => i.status.state)).toEqual(["done", "failed", "not_sent", "not_sent"]);
    expect(out[3].status).toEqual({ state: "not_sent", error: { kind: "rate_limited" } });
  });
  it("404/409/410 gives window_closed per image and does not stop the run", async () => {
    const { calls, upload } = fakeUpload({ "f0.png": err("window_closed") });
    const out = await uploadImages({ reportId: "r1", items: toItems(files(2)), upload });
    expect(calls).toHaveLength(2);
    expect(out[0].status).toEqual({ state: "failed", error: { kind: "window_closed" } });
  });
  it("a throwing upload is a failed item, not a rejection", async () => {
    const out = await uploadImages({
      reportId: "r1",
      items: toItems(files(1)),
      upload: async () => {
        throw new Error("x");
      },
    });
    expect(out[0].status).toEqual({ state: "failed", error: { kind: "unknown" } });
  });
});
