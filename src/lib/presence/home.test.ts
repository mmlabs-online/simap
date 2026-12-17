import { describe, expect, it } from "vitest";
import { registrySpecs } from "@/lib/sprites/item-spec";
import { walkGrid } from "@/lib/sprites/walk-path";
import { derivedCharacter } from "@/lib/character-look/resolve";
import type { LookOptions } from "@/lib/character-look/types";
import { bubbleMembers } from "@/lib/chat/bubbles";
import { emoteMembers } from "@/lib/realtime/emotes";
import { ownPosition } from "@/lib/realtime/own-entry";
import { lobbyHome, lobbyRoster, lobbyWho } from "./home";
import { spawnTile } from "./spawn";
import type { RoomPresenceMember } from "./types";

const grid = walkGrid(
  {
    w: 8,
    h: 5,
    floors: [],
    seats: [],
    fixtures: [
      { id: "d", sprite: "door", x: 0, y: 0, rotation: 0 },
      { id: "e", sprite: "door", x: 7, y: 3, rotation: 0 },
    ],
  },
  registrySpecs,
);
const ids = Array.from({ length: 40 }, (_, i) => `Nguyễn Thị ${i}`);
const member = (p: Partial<RoomPresenceMember> = {}): RoomPresenceMember => ({
  memberId: "m1",
  displayName: "Nguyễn Thị Hằng",
  seatId: null,
  seatCode: null,
  checkedInAt: "2026-03-06T01:30:00Z",
  source: "self",
  status: null,
  ...p,
});

describe("lobbyHome", () => {
  it("H1 equals spawnTile on the same grid; null without a grid or with no free tile", () => {
    for (const id of ids.slice(0, 6)) expect(lobbyHome(grid, id)).toEqual(spawnTile(grid, id));
    expect(lobbyHome(null, "m1")).toBeNull();
    expect(lobbyHome({ ...grid, free: new Uint8Array(grid.w * grid.h) }, "m1")).toBeNull();
  });

  it("H2 two ids that hash to different entries get different tiles", () => {
    expect(grid.entries.length).toBeGreaterThanOrEqual(2);
    const tiles = new Set(ids.map((id) => JSON.stringify(lobbyHome(grid, id))));
    expect(tiles.size).toBeGreaterThanOrEqual(2);
    const a = ids[0];
    const b = ids.find(
      (id) => JSON.stringify(lobbyHome(grid, id)) !== JSON.stringify(lobbyHome(grid, a)),
    )!;
    expect(lobbyHome(grid, a)).not.toEqual(lobbyHome(grid, b));
  });

  it("H3 two ids that collide share the tile (accepted)", () => {
    const seen = new Map<string, string>();
    let pair: [string, string] | null = null;
    for (const id of ids) {
      const k = JSON.stringify(lobbyHome(grid, id));
      if (seen.has(k)) {
        pair = [seen.get(k)!, id];
        break;
      }
      seen.set(k, id);
    }
    expect(pair).not.toBeNull();
    expect(lobbyHome(grid, pair![0])).toEqual(lobbyHome(grid, pair![1]));
  });
});

describe("lobbyWho", () => {
  const opts: LookOptions = {
    colours: { skin: [], hair: [], shirt: [], pants: [] },
    hairStyles: [],
    items: [],
  };
  it("H4 a valid character is kept; a missing or invalid one leaves the seed look; no pet without one", () => {
    const character = derivedCharacter("m1", opts);
    expect(lobbyWho(member({ character }))).toEqual({ seed: "m1", look: null, character });
    expect(lobbyWho(member())).toEqual({ seed: "m1", look: null });
    expect(lobbyWho(member({ character: { skin: 1 } as never }))).toEqual({
      seed: "m1",
      look: null,
    });
    expect("pet" in lobbyWho(member({ character }))).toBe(false);
  });
  it("H6 a valid pet is kept; an absent or malformed one is dropped", () => {
    expect(lobbyWho(member({ pet: "pet.cat_orange" }))).toEqual({
      seed: "m1",
      look: null,
      pet: "pet.cat_orange",
    });
    const up = "pet.u-3f2b8c1e-1111-4222-8333-444455556666-3";
    expect(lobbyWho(member({ pet: up })).pet).toBe(up);
    expect("pet" in lobbyWho(member())).toBe(false);
    for (const bad of ["cat", "pet.", "pet.Cat", "item.cat", 42, null])
      expect("pet" in lobbyWho(member({ pet: bad as never }))).toBe(false);
    expect(lobbyRoster([member({ pet: "pet.shiba" })])[0]!.who.pet).toBe("pet.shiba");
  });
});

describe("lobbyRoster", () => {
  it("H5 room move: the same member id, seated before and seatless now, is listed and keeps emote, bubble and position", () => {
    const seated = member({ seatId: "s1", seatCode: "A1" });
    expect(lobbyRoster([seated])).toEqual([]);
    const members = [member(), member({ memberId: "m2", seatId: "s2", seatCode: "A2" })];
    const roster = lobbyRoster(members);
    expect(roster).toEqual([
      { memberId: "m1", name: "Nguyễn Thị Hằng", who: { seed: "m1", look: null }, status: null },
    ]);
    const drawn = new Set(roster.map((r) => r.memberId));
    const now = 1000;
    expect(
      Object.keys(
        bubbleMembers(
          { m1: { text: "Chào cả nhà", image: false, expiresAt: now + 5 } },
          drawn,
          now,
        ),
      ),
    ).toEqual(["m1"]);
    expect(
      Object.keys(
        emoteMembers({ m1: { emote: "wave", seq: 1, expiresAt: now + 5 } as never }, drawn, now),
      ),
    ).toEqual(["m1"]);
    expect(
      ownPosition([{ memberId: "m1", x: 2, y: 3, sit: false } as never], members, "m1"),
    ).toEqual({
      x: 2,
      y: 3,
      sit: false,
    });
    expect(ownPosition([], members, "m1")).toBeNull();
  });
});
