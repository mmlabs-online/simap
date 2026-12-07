import { describe, expect, it } from "vitest";
import type { SeatView } from "./layout";
import type { SeatBox } from "./placement";
import { exportFileName, exportZoom, seatLabels } from "./export";

describe("exportFileName", () => {
  it("appends .png and keeps diacritics", () => {
    expect(exportFileName("A-101")).toBe("A-101.png");
    expect(exportFileName("Phòng Họp")).toBe("Phòng Họp.png");
  });
  it("replaces unsafe characters", () => {
    expect(exportFileName('a/b\\c:d*e?f"g<h>i|j\u0001k')).toBe("a_b_c_d_e_f_g_h_i_j_k.png");
  });
  it("falls back to room", () => {
    expect(exportFileName("")).toBe("room.png");
    expect(exportFileName("   ")).toBe("room.png");
  });
  it("truncates a long code", () => {
    expect(exportFileName("x".repeat(300)).length).toBe(84);
  });
});

describe("exportZoom", () => {
  it("is 2 for a small room", () => {
    expect(exportZoom({ w: 640, h: 480 })).toBe(2);
  });
  it("is the largest allowed below 2 when 2 does not fit", () => {
    const z = exportZoom({ w: 5000, h: 3000 });
    expect(z).not.toBeNull();
    expect(z!).toBeLessThan(2);
    expect(z!).toBeGreaterThanOrEqual(1);
  });
  it("is null when nothing fits", () => {
    expect(exportZoom({ w: 20000, h: 20000 })).toBeNull();
  });
});

describe("seatLabels", () => {
  const bounds = { x: 0, y: 0, w: 200, h: 100 };
  const seat = (id: string, code: string, x: number, y: number): SeatBox =>
    ({ id, code, x, y, w: 20, h: 20 }) as SeatBox;
  const view = (name: string | null): SeatView => ({
    state: name ? "occupied" : "empty",
    avatarSeed: null,
    name,
    look: null,
  });

  it("code only for an empty seat, centred under the box", () => {
    const [l] = seatLabels([seat("a", "A1", 90, 10)], { a: view(null) }, bounds, 1);
    expect(l).toMatchObject({ code: "A1", name: null });
    expect(l!.left + l!.w / 2).toBeCloseTo(100, 0);
    expect(l!.top).toBe(32);
  });
  it("code and Vietnamese name when occupied; empty name is none", () => {
    const [a] = seatLabels([seat("a", "A1", 90, 10)], { a: view("Nguyễn Văn") }, bounds, 1);
    expect(a!.name).toBe("Nguyễn Văn");
    const [b] = seatLabels([seat("a", "A1", 90, 10)], { a: view("  ") }, bounds, 1);
    expect(b!.name).toBeNull();
  });
  it("clamps to the canvas at the edges", () => {
    const [l, r, b] = seatLabels(
      [seat("l", "LEFT-LONG", 0, 10), seat("r", "RIGHT-LONG", 180, 10), seat("b", "B", 90, 90)],
      {},
      bounds,
      1,
    );
    expect(l!.left).toBe(0);
    expect(r!.left + r!.w).toBe(200);
    expect(b!.top + b!.h).toBeLessThanOrEqual(100);
  });
});
