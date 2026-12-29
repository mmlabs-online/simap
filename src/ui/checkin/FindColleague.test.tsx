import { fromAvatarLook } from "@/lib/sprites/character";
import { derivedChoice, lookFromChoice } from "@/lib/sprites/pixel-look";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MentionableMember } from "@/lib/chat/types";
import { seatRows } from "@/lib/find-colleague";
import { findColleagueCopy as copy } from "../copy/find-colleague";
import { FindColleagueView, FindList } from "./FindColleague";

const member = (id: string, displayName: string): MentionableMember => ({
  id,
  displayName,
  character: fromAvatarLook(lookFromChoice(derivedChoice("t"))),
  hasPhoto: false,
  photoVersion: 0,
});
const nguyen = member("m1", "Nguyễn Văn A");
const bao = member("m2", "Bảo");
const rows = seatRows({
  members: [nguyen, bao],
  seatHits: [
    {
      id: "s1",
      code: "A1",
      roomId: "r1",
      roomCode: "R1",
      occupant: { id: "m1", displayName: "x" },
    },
    {
      id: "s2",
      code: "A2",
      roomId: "r1",
      roomCode: "R1",
      occupant: { id: "m1", displayName: "x" },
    },
  ],
  presence: [{ memberId: "m1", seatId: "s2", roomId: "r1" }],
});

const render = (over: Partial<Parameters<typeof FindColleagueView>[0]> = {}) =>
  renderToStaticMarkup(
    <FindColleagueView
      query="n"
      onQuery={() => {}}
      rows={rows}
      status="ready"
      atlas={null}
      onFind={() => {}}
      announcement=""
      {...over}
    />,
  );

describe("FindColleagueView", () => {
  it("is a combobox with a label, aria-controls and no open list when idle", () => {
    const html = render({ status: "idle", rows: [] });
    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain(`>${copy.label}</label>`);
    expect(html).not.toContain('role="listbox"');
  });

  it("opens only on focus; the server render has the list closed", () => {
    expect(render()).not.toContain('role="option"');
  });

  it("V2 has a status live region that is empty while the list is closed", () => {
    expect(render({ incomplete: true })).toContain('<p role="status" class="sr-only"></p>');
  });

  it("has a polite live region for the announcement", () => {
    expect(render({ announcement: copy.announce("A1", "R1") })).toContain(
      `aria-live="polite" class="sr-only">Showing seat A1 in room R1`,
    );
  });
});

describe("FindList lobby row", () => {
  const lobbyRows = seatRows({
    members: [bao],
    seatHits: [],
    presence: [{ memberId: "m2", seatId: null, roomId: "rl" }],
    lobbies: [{ roomId: "rl", roomCode: "L1", name: "Sảnh" }],
  });
  it("a lobby row names the lobby and is pickable; pick sends a lobby target", () => {
    const html = renderToStaticMarkup(
      <FindList
        listId="L"
        rows={lobbyRows}
        status="ready"
        active={0}
        atlas={null}
        onPick={() => {}}
      />,
    );
    expect(html).toContain(copy.lobbyOf("Sảnh"));
    expect(html).toContain(copy.checkedIn);
    expect(html).not.toContain("aria-disabled");
    expect(html).toContain("cursor-pointer");
    expect(html).not.toContain(copy.noSeat);
    expect(copy.announceLobby("Sảnh")).toBe("Showing Sảnh (Lobby)");
  });
});

describe("FindList", () => {
  const list = (over: Partial<Parameters<typeof FindList>[0]> = {}) =>
    renderToStaticMarkup(
      <FindList
        listId="L"
        rows={rows}
        status="ready"
        active={0}
        atlas={null}
        onPick={() => {}}
        {...over}
      />,
    );
  it("renders one option per seat with room and seat code, checked-in first", () => {
    const html = list();
    expect(html).toContain('role="listbox"');
    expect(html.match(/role="option"/g)).toHaveLength(3);
    expect(html).toMatch(/id="L-0" role="option" aria-selected="true"/);
    expect(html.indexOf("R1 · A2")).toBeLessThan(html.indexOf("R1 · A1"));
    expect(html).toContain("Nguyễn Văn A");
  });
  it("shows Checked in today / Not in today as text and No seat for a member without a seat", () => {
    const html = list();
    expect(html).toContain(copy.checkedIn);
    expect(html).toContain(copy.notIn);
    expect(html).toContain(copy.noSeat);
    expect(html).toMatch(/aria-disabled="true"[^>]*>[\s\S]*Bảo/);
  });
  it("V1 an incomplete result shows the notice, not the empty line, and unknown check-ins", () => {
    const html = list({
      incomplete: true,
      rows: rows.map((r) => ({ ...r, checkedIn: null })),
    });
    expect(html.indexOf(copy.partial)).toBeGreaterThan(-1);
    expect(html.indexOf(copy.partial)).toBeLessThan(html.indexOf('role="option"'));
    expect(html).toContain(copy.checkInUnknown);
    expect(html).not.toContain(copy.notIn);

    const none = list({ incomplete: true, rows: [] });
    expect(none).toContain(copy.partial);
    expect(none).not.toContain(copy.empty);
    expect(list()).not.toContain(copy.partial);
  });
  it("shows the error line and the empty line", () => {
    expect(list({ status: "error", rows: [] })).toContain(copy.error);
    const empty = list({ status: "ready", rows: [] });
    expect(empty).toContain(copy.empty);
    expect(empty).not.toContain('role="option"');
  });
});
