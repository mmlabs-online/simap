import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SNOW_Z } from "@/lib/snow";

const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

describe("snow z order", () => {
  it("SNOW_Z sits above header z-5, mobile nav z-10, check-in slot z-20 and the isolated map; below HelpFab z-30, chat pickers z-30, header with panel z-35, RoomSwitcher z-40, nav md:z-45, flyout/banner z-50", () => {
    const below = [
      ["AppShellView.tsx", "z-[5]", 5],
      ["AppShellView.tsx", "z-10 md:z-[45]", 10],
      ["checkin/CheckinView.tsx", "fixed right-4 z-20", 20],
    ] as const;
    const above = [
      ["HelpFab.tsx", "fixed right-4 z-30", 30],
      ["checkin/EmojiPicker.tsx", "bottom-full z-30", 30],
      ["checkin/MentionList.tsx", "bottom-full z-30", 30],
      ["AppShellView.tsx", "has-[[data-slot=notification-panel]]:z-[35]", 35],
      ["RoomSwitcher.tsx", "relative z-40", 40],
      ["AppShellView.tsx", "md:z-[45]", 45],
      ["NavGroup.tsx", "fixed z-50", 50],
    ] as const;
    for (const [f, cls, z] of [...below, ...above]) expect(src(f), `${f}: ${cls}`).toContain(cls);
    for (const [, , z] of below) expect(SNOW_Z).toBeGreaterThan(z);
    for (const [, , z] of above) expect(SNOW_Z).toBeLessThan(z);
    expect(src("roomlayout/RoomMap.tsx")).toContain("isolate overflow-auto");
    expect(src("shell/SeasonEffects.tsx")).toContain(`z-[${SNOW_Z}]`);
  });
});
