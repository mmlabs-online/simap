import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import type { MentionableMember } from "@/lib/chat/types";
import { seatRows } from "@/lib/find-colleague";
import { fromAvatarLook } from "@/lib/sprites/character";
import { derivedChoice, lookFromChoice } from "@/lib/sprites/pixel-look";
import { FindColleagueView } from "./FindColleague";

// There is no DOM in these tests: the hooks are stubbed (list open) so the view can be called as a function.
vi.mock("react", async (importOriginal) => {
  const m = await importOriginal<typeof import("react")>();
  return {
    ...m,
    useId: () => "t",
    useState: (init: unknown) => [typeof init === "boolean" ? true : init, () => {}],
  };
});

const bao: MentionableMember = {
  id: "m2",
  displayName: "Bảo",
  character: fromAvatarLook(lookFromChoice(derivedChoice("t"))),
  hasPhoto: false,
  photoVersion: 0,
};

describe("FindColleagueView lobby pick", () => {
  it("FT1 a lobby pick sends { kind: 'lobby', memberId, roomCode, name }", () => {
    const rows = seatRows({
      members: [bao],
      seatHits: [],
      presence: [{ memberId: "m2", seatId: null, roomId: "rl" }],
      lobbies: [{ roomId: "rl", roomCode: "L1", name: "Sảnh" }],
    });
    const found: unknown[] = [];
    const tree = FindColleagueView({
      query: "",
      onQuery: () => {},
      rows,
      status: "ready",
      atlas: null,
      onFind: (t) => found.push(t),
      announcement: "",
    }) as ReactElement<{ children: ReactElement<{ onPick?: (r: unknown) => void }>[] }>;
    const list = tree.props.children.find((c) => c && typeof c === "object" && c.props?.onPick);
    list!.props.onPick!(rows[0]);
    expect(found).toEqual([{ kind: "lobby", roomCode: "L1", name: "Sảnh", memberId: "m2" }]);
  });
});
