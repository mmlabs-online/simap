import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { withArtFallbacks } from "@/lib/sprites/art-fallback";
import { avatarFor } from "@/lib/sprites/avatar";
import { fromAvatarLook, type CharacterLook } from "@/lib/sprites/character";
import type { SpriteManifest } from "@/lib/sprites/types";
import { MEMBER_GROUND, memberFigure, type MemberPose } from "./member-figure";

const manifest = withArtFallbacks(
  JSON.parse(readFileSync("public/sprites/office.json", "utf8")) as SpriteManifest,
);
const look: CharacterLook = fromAvatarLook(avatarFor("member"));
const ALL: MemberPose[] = ["pull0", "pull1", "brace", "stand", "win0", "win1", "lose"];

describe("member figure", () => {
  it("draws all poses in one box", () => {
    const { box, poses } = memberFigure(manifest, look);
    expect(Object.keys(poses).sort()).toEqual([...ALL].sort());
    for (const name of ALL) {
      expect(poses[name].length).toBeGreaterThan(2);
      for (const op of poses[name]) {
        expect(op.dx).toBeGreaterThanOrEqual(0);
        expect(op.dy).toBeGreaterThanOrEqual(0);
        expect(op.dx + op.w).toBeLessThanOrEqual(box.w);
        expect(op.dy + op.h).toBeLessThanOrEqual(box.h);
      }
    }
  });

  it("sits on the ground: the seated body ends where a standing one does", () => {
    const { box, poses } = memberFigure(manifest, look);
    const end = (name: MemberPose) => {
      const body = poses[name].find((o) => o.slot === "body")!;
      return body.dy + box.y + body.h;
    };
    for (const name of ALL) expect(Math.abs(end(name) - MEMBER_GROUND)).toBeLessThanOrEqual(1);
  });

  it("steps between two walk frames and braces in the seated one", () => {
    const { poses } = memberFigure(manifest, look);
    const body = (name: MemberPose) => poses[name].find((o) => o.slot === "body")!.key;
    expect(body("pull0")).toBe("avatar.body.walk.e.0");
    expect(body("pull1")).toBe("avatar.body.walk.e.1");
    expect(body("brace")).toBe("avatar.body.sit.e");
    expect(body("lose")).toBe("avatar.body.sit.s");
    expect(body("win1")).toBe("avatar.body.wave.s.1");
  });

  it("falls back for pants without art and draws no hand item", () => {
    const worn = memberFigure(manifest, {
      ...look,
      pants: { item: "no-such-pants", colour: "#3a7bd5" },
      hand: "no-such-thing",
    });
    // The body's own legs stand in: the figure is the one without them.
    expect(worn).toEqual(memberFigure(manifest, look));
  });
});
