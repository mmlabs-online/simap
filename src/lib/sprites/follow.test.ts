import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  applyFollow,
  followPoints,
  FOLLOW_GAP,
  type FollowEl,
  type FollowEls,
  type Follower,
} from "./follow";
import { TILE } from "./placement";
import { PILL_H, TAG_H } from "./tag-layout";
import type { SpriteManifest } from "./types";
import { walkerOps, type WalkFrame } from "./walk";

const manifest = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
) as SpriteManifest;

const who = { seed: "m1", look: null };
const frame = (over: Partial<WalkFrame> = {}): WalkFrame => ({
  x: 3,
  y: 4,
  pose: { anim: "stand", dir: "s", frame: 0 },
  alpha: 1,
  bob: 0,
  done: true,
  ...over,
});
const follower = (over: Partial<WalkFrame> = {}): Follower => ({
  seatId: "a",
  who,
  frame: frame(over),
});
const headTop = (f: WalkFrame) =>
  Math.min(...walkerOps(manifest, who, f.pose, f.x, f.y, f.bob).map((o) => o.y));

describe("followPoints", () => {
  it("followPoints: centre x and head top in screen px (bounds offset, zoom 1 and 2)", () => {
    const f = follower();
    const top = headTop(f.frame);
    expect(followPoints([f], manifest, { x: 0, y: 0 }, 1)).toEqual([
      { seatId: "a", x: 3 * TILE + TILE / 2, y: top },
    ]);
    expect(followPoints([f], manifest, { x: 16, y: 8 }, 2)).toEqual([
      { seatId: "a", x: (3 * TILE + TILE / 2 - 16) * 2, y: (top - 8) * 2 },
    ]);
  });

  it("followPoints: the head top follows the pose (stand and sit differ); bob lifts it", () => {
    const y = (f: Follower) => followPoints([f], manifest, { x: 0, y: 0 }, 1)[0].y;
    const stand = y(follower());
    expect(y(follower({ pose: { anim: "sit", dir: "s", frame: 0 } }))).not.toBe(stand);
    expect(y(follower({ bob: 1 }))).toBe(stand - 1);
  });
});

describe("applyFollow", () => {
  const el = (): FollowEl => ({ style: { transform: "", visibility: "" } });

  it("applyFollow writes translate3d and visibility visible; unknown seats ignored; elements without a point hidden; bubble clamped inside the area", () => {
    const a = { tag: el(), bubble: el(), bubbleW: 100, bubbleH: 84, tagW: 60 };
    const bubble = a.bubble;
    const b = { tag: el(), bubble: null, bubbleW: 0, bubbleH: 84, tagW: 60 };
    const els = new Map<string, FollowEls>([
      ["a", a],
      ["b", b],
    ]);
    applyFollow(
      els,
      [
        { seatId: "a", x: 10, y: 200 },
        { seatId: "zz", x: 1, y: 1 },
      ],
      {
        w: 300,
        h: 300,
      },
    );
    const tagY = 200 - FOLLOW_GAP;
    expect(a.tag.style.transform).toBe(
      `translate3d(clamp(50%, 10px, calc(300px - 50%)), ${tagY}px, 0)`,
    );
    expect(a.tag.style.visibility).toBe("visible");
    // Centred on 10 would start at -40: clamped to the left edge.
    expect(bubble.style.transform).toBe(`translate3d(0px, ${tagY - TAG_H - FOLLOW_GAP}px, 0)`);
    expect(b.tag.style.visibility).toBe("hidden");

    applyFollow(els, [{ seatId: "a", x: 290, y: 5 }], { w: 300, h: 300 });
    expect(bubble.style.transform).toBe("translate3d(200px, 0px, 0)");
    expect(a.tag.style.visibility).toBe("visible");
  });

  it("BUG-039: a tag next to the left or right edge is clamped by its own width", () => {
    const tag = el();
    const els = new Map<string, FollowEls>([["a", { tag, bubbleW: 0, bubbleH: 0, tagW: 60 }]]);
    const tagY = 200 - FOLLOW_GAP;
    for (const x of [10, 290]) {
      applyFollow(els, [{ seatId: "a", x, y: 200 }], { w: 300, h: 300 });
      expect(tag.style.transform).toBe(
        `translate3d(clamp(50%, ${x}px, calc(300px - 50%)), ${tagY}px, 0)`,
      );
    }
  });

  it("BUG-039: the pill is centred on the clamped tag", () => {
    const pill = el();
    const els = new Map<string, FollowEls>([
      ["a", { tag: el(), bubbleW: 0, bubbleH: 0, tagW: 60, pill, pillW: 70 }],
    ]);
    const pillBottom = 200 - FOLLOW_GAP - TAG_H - FOLLOW_GAP;
    // [head x, pill centre]: at an edge the pill follows the shifted tag, mid-map it stays at the head.
    for (const [x, centre] of [
      [10, 30],
      [290, 270],
      [150, 150],
    ]) {
      applyFollow(els, [{ seatId: "a", x, y: 200 }], { w: 300, h: 300 });
      expect(pill.style.transform).toBe(
        `translate3d(clamp(50%, ${centre}px, calc(300px - 50%)), ${pillBottom}px, 0)`,
      );
    }
  });

  it("BUG-039: the emote goes beside the clamped tag", () => {
    const emote = el();
    const els = new Map<string, FollowEls>([
      ["a", { tag: el(), bubble: el(), bubbleW: 100, bubbleH: 84, tagW: 60, emote }],
    ]);
    applyFollow(els, [{ seatId: "a", x: 10, y: 200 }], { w: 300, h: 300 });
    const tagY = 200 - FOLLOW_GAP;
    // The tag spans 0..60 after the clamp, not -20..40.
    expect(emote.style.transform).toBe(
      `translate3d(${60 + FOLLOW_GAP}px, ${tagY - TAG_H / 2 - 14}px, 0)`,
    );
  });

  it("puts the confetti at the head point and hides it without a point", () => {
    const confetti = el();
    const els = new Map<string, FollowEls>([
      ["a", { tag: el(), bubbleW: 0, bubbleH: 0, tagW: 60, confetti }],
    ]);
    applyFollow(els, [{ seatId: "a", x: 150, y: 200 }], { w: 300, h: 300 });
    expect(confetti.style.transform).toBe("translate3d(150px, 200px, 0)");
    expect(confetti.style.visibility).toBe("visible");
    applyFollow(els, [], { w: 300, h: 300 });
    expect(confetti.style.visibility).toBe("hidden");
  });

  it("places the emote element beside the tag when a bubble is up, and hides it without a point", () => {
    const emote = el();
    const a = { tag: el(), bubble: el(), bubbleW: 100, bubbleH: 84, tagW: 60, emote };
    const els = new Map<string, FollowEls>([["a", a]]);
    applyFollow(els, [{ seatId: "a", x: 150, y: 200 }], { w: 300, h: 300 });
    const tagY = 200 - FOLLOW_GAP;
    // Bubble up: the emote goes right of the tag (tag spans 120..180), vertically centred on it.
    expect(emote.style.transform).toBe(
      `translate3d(${180 + FOLLOW_GAP}px, ${tagY - TAG_H / 2 - 14}px, 0)`,
    );
    expect(emote.style.visibility).toBe("visible");
    a.bubble = null as never;
    applyFollow(els, [{ seatId: "a", x: 150, y: 200 }], { w: 300, h: 300 });
    // No bubble: centred above the tag.
    expect(emote.style.transform).toBe(
      `translate3d(136px, ${tagY - TAG_H - FOLLOW_GAP - 28}px, 0)`,
    );
    applyFollow(els, [], { w: 300, h: 300 });
    expect(emote.style.visibility).toBe("hidden");
  });

  it("with a pill: pill bottom at tag top - FOLLOW_GAP; bubble bottom above the pill; emote avoids the pill; hidden without a point", () => {
    const pill = el();
    const emote = el();
    const a = {
      tag: el(),
      bubble: el(),
      bubbleW: 100,
      bubbleH: 84,
      tagW: 60,
      pill,
      pillW: 70,
      emote,
    };
    const els = new Map<string, FollowEls>([["a", a]]);
    applyFollow(els, [{ seatId: "a", x: 150, y: 200 }], { w: 300, h: 300 });
    const tagY = 200 - FOLLOW_GAP;
    const pillBottom = tagY - TAG_H - FOLLOW_GAP;
    expect(pill.style.transform).toBe(
      `translate3d(clamp(50%, 150px, calc(300px - 50%)), ${pillBottom}px, 0)`,
    );
    expect(pill.style.visibility).toBe("visible");
    expect(a.bubble.style.transform).toBe(
      `translate3d(100px, ${pillBottom - PILL_H - FOLLOW_GAP}px, 0)`,
    );
    // Bubble up: the emote goes beside the tag, clear of the pill (pill spans x 115..185, above the tag).
    expect(emote.style.transform).toBe(
      `translate3d(${180 + FOLLOW_GAP}px, ${tagY - TAG_H / 2 - 14}px, 0)`,
    );
    a.bubble = null as never;
    applyFollow(els, [{ seatId: "a", x: 150, y: 200 }], { w: 300, h: 300 });
    // No bubble: centred above the pill.
    expect(emote.style.transform).toBe(
      `translate3d(136px, ${pillBottom - PILL_H - FOLLOW_GAP - 28}px, 0)`,
    );
    applyFollow(els, [], { w: 300, h: 300 });
    expect(pill.style.visibility).toBe("hidden");
  });
});

describe("applyFollow and the xì dách table (GAM-16)", () => {
  const area = { w: 600, h: 600 };
  const el = (): FollowEl => ({ style: { transform: "", visibility: "" } });
  const label = { x: 200, y: 200, w: 200, h: 36 };
  const button = { x: 250, y: 152, w: 104, h: 44 };
  const cards = { x: 250, y: 240, w: 96, h: 80 };
  /** The bottom edge the tag of a head at (x, y) gets, with its pill and bubble. */
  const at = (x: number, y: number, boxes = [label, button], pill = false) => {
    const e: FollowEls = {
      tag: el(),
      bubble: el(),
      bubbleW: 80,
      bubbleH: 30,
      tagW: 60,
      pill: pill ? el() : null,
      pillW: 40,
    };
    applyFollow(new Map([["m", e]]), [{ seatId: "m", x, y }], area, { boxes, over: [cards] });
    const bottom = (f: FollowEl) => Number(/, (-?[\d.]+)px, 0\)$/.exec(f.style.transform)![1]);
    return { tag: bottom(e.tag), bubble: bottom(e.bubble!) };
  };

  it("lifts a tag on the label above the button too, its bubble with it", () => {
    const { tag, bubble } = at(300, 232);
    expect(tag).toBe(button.y - FOLLOW_GAP);
    expect(bubble).toBe(tag - TAG_H - FOLLOW_GAP);
  });

  it("lifts for the pill alone", () => {
    const y = label.y + label.h + TAG_H + 8;
    expect(at(300, y).tag).toBe(y - FOLLOW_GAP);
    expect(at(300, y, [label], true).tag).toBeLessThan(label.y);
  });

  it("stays where it is beside the boxes, on the cards alone, or without room above", () => {
    expect(at(100, 232).tag).toBe(232 - FOLLOW_GAP);
    expect(at(300, 300).tag).toBe(300 - FOLLOW_GAP);
    expect(at(300, 40, [{ x: 200, y: 0, w: 200, h: 36 }]).tag).toBe(40 - FOLLOW_GAP);
  });

  it("clears the cards once the label under the table has lifted it", () => {
    const under = { x: 200, y: 324, w: 200, h: 36 };
    expect(at(300, 350, [under]).tag).toBe(cards.y - FOLLOW_GAP);
  });

  it("holds one height while a walk passes under the boxes", () => {
    const along = [100, 220, 260, 300, 340, 380, 500].map((x) => at(x, 232).tag);
    // Off the boxes, up to the label, above the button while it is in the way, and back down: no other change.
    expect(along).toEqual([230, 198, 150, 150, 150, 150, 230]);
  });
});

describe("applyFollow and the card places of the 7 x 5 set (SIM-302.1)", () => {
  const area = { w: 600, h: 600 };
  const el = (): FollowEl => ({ style: { transform: "", visibility: "" } });
  const cards = [
    { x: 250, y: 200, w: 92, h: 40 },
    { x: 250, y: 260, w: 92, h: 40 },
  ];
  const at = (y: number, feet: number | undefined, height = 600) => {
    const e: FollowEls = { tag: el(), bubble: null, bubbleW: 0, bubbleH: 0, tagW: 60 };
    const point = { seatId: "m", x: 296, y, still: y, feet };
    applyFollow(new Map([["m", e]]), [point], { ...area, h: height }, { boxes: [], cards });
    return Number(/, (-?[\d.]+)px, 0\)$/.exec(e.tag.style.transform)![1]);
  };

  it("moves a tag on a card below the feet, past the cards there", () => {
    expect(at(230, 330)).toBe(330 + FOLLOW_GAP + TAG_H);
    expect(at(230, 270)).toBe(cards[1]!.y + cards[1]!.h + FOLLOW_GAP + TAG_H);
  });

  it("lifts it off every card when there is no room below, and leaves the others alone", () => {
    expect(at(230, 330, 340)).toBe(cards[0]!.y - FOLLOW_GAP);
    expect(at(180, 230)).toBe(180 - FOLLOW_GAP);
  });
});

describe("applyFollow for a chair sitter (GAM-16)", () => {
  const el = (): FollowEl => ({ style: { transform: "", visibility: "" } });
  const area = { w: 800, h: 600 };
  const run = (
    chair: FollowEls["chair"],
    over: { avoid?: Parameters<typeof applyFollow>[3] } = {},
  ) => {
    const e = {
      tag: el(),
      pill: el(),
      bubble: el(),
      emote: el(),
      confetti: el(),
      bubbleW: 100,
      bubbleH: 40,
      tagW: 60,
      pillW: 70,
      chair,
    };
    applyFollow(new Map([["a", e]]), [{ seatId: "a", x: 300, y: 200 }], area, over.avoid);
    return e;
  };
  const at = (e: FollowEl) =>
    /translate3d\((-?[\d.]+)px, (-?[\d.]+)px/.exec(e.style.transform)!.slice(1).map(Number);

  it("never shows its own tag, and puts the pill at its box", () => {
    const tag = { x: 240, y: 180, w: 120, h: 16 };
    const e = run(
      { tag, pill: { x: 265, y: 160, w: 70, h: PILL_H } },
      { avoid: { boxes: [], cards: [{ x: 0, y: 0, w: 800, h: 600 }] } },
    );
    expect(e.tag.style).toEqual({ transform: "", visibility: "" });
    expect(at(e.pill)).toEqual([300, 160 + PILL_H]);
    expect(e.pill.style.visibility).toBe("visible");
    expect(at(e.confetti)).toEqual([300, 200]);
  });

  it("hides the pill when there is no box for it", () => {
    const e = run({ tag: null, pill: null });
    expect(e.pill.style.visibility).toBe("hidden");
    expect(at(e.bubble)).toEqual([250, 200 - FOLLOW_GAP]);
  });

  it("puts the bubble above the pill or tag of an upper sitter, the emote beside them", () => {
    const tag = { x: 240, y: 180, w: 120, h: 16 };
    const pill = { x: 265, y: 160, w: 70, h: PILL_H };
    expect(at(run({ tag, pill }).bubble)).toEqual([250, pill.y - FOLLOW_GAP]);
    expect(at(run({ tag, pill: null }).bubble)).toEqual([250, tag.y - FOLLOW_GAP]);
    // With a bubble the badge goes beside the tag.
    expect(at(run({ tag, pill }).emote)).toEqual([tag.x + tag.w + 2, tag.y + tag.h / 2 - 14]);
  });

  it("keeps the bubble and the emote above the head when pill and tag are below it", () => {
    const e = run({
      tag: { x: 240, y: 262, w: 120, h: 16 },
      pill: { x: 265, y: 242, w: 70, h: PILL_H },
    });
    expect(at(e.bubble)).toEqual([250, 200 - FOLLOW_GAP]);
    expect(at(e.emote)[1]!).toBeLessThan(200);
  });

  it("hides everything without a point", () => {
    const e = {
      tag: el(),
      pill: el(),
      bubbleW: 0,
      bubbleH: 0,
      tagW: 0,
      chair: { tag: null, pill: null },
    };
    applyFollow(new Map([["a", e]]), [], area);
    expect(e.pill.style.visibility).toBe("hidden");
  });
});
