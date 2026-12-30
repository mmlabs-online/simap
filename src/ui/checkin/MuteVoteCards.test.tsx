import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MuteView } from "@/lib/chat/mute-view";
import { apiErrorMessage } from "../copy/api";
import { MuteVoteCards } from "./MuteVoteCards";
import type { RoomChatMute } from "./useChatMute";

const vote = (over: Partial<MuteView["votes"][number]> = {}) => ({
  id: "v1",
  target: { memberId: "lan", displayName: "Lan" },
  count: 2,
  voted: false,
  declines: 1,
  declined: false,
  until: Date.now() + 41_500,
  ...over,
});
const render = (view: Partial<MuteView> = {}, over: Partial<RoomChatMute> = {}) =>
  renderToStaticMarkup(
    <MuteVoteCards
      list={{ current: null }}
      mute={{
        view: { votes: [], declinedVotes: [], muted: [], mine: null, ...view },
        ownId: "me",
        dialog: null,
        onAsk: () => {},
        onClose: () => {},
        onStart: () => {},
        voting: null,
        voteError: null,
        onVote: () => {},
        announce: null,
        ...over,
      }}
    />,
  );

describe("MuteVoteCards", () => {
  it("keeps the status region when there is no card", () => {
    const html = render();
    expect(html).toContain('role="status"');
    expect(html).not.toContain('role="region"');
  });

  it("shows the person, both counts, the seconds (not read out), Agree then Decline, never who", () => {
    const html = render({ votes: [vote()] });
    expect(html).toContain('Vote to mute <bdi class="font-semibold">Lan</bdi> for 15 minutes');
    expect(html).toContain("2 of 3 agree");
    expect(html).toContain("1 of 3 decline");
    expect(html).toMatch(/<span aria-hidden="true">42 s left<\/span>/);
    expect(html).toMatch(/<button[^>]*>Agree<\/button><button[^>]*>Decline<\/button>/);
    expect(html).not.toContain("aria-disabled");
  });

  it.each([
    ["voted", "You agreed"],
    ["declined", "You declined"],
  ] as const)("%s: one button that says it and does nothing", (side, label) => {
    const html = render({ votes: [vote({ [side]: true })] });
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toMatch(new RegExp(`<button[^>]*aria-disabled="true"[^>]*>${label}</button>`));
  });

  it.each(["agree", "decline"] as const)(
    "sending %s: the pressed button is busy, both are unavailable",
    (side) => {
      const html = render({ votes: [vote()] }, { voting: { id: "v1", side } });
      const buttons = html.match(/<button[^>]*>/g)!;
      expect(buttons).toHaveLength(2);
      for (const b of buttons) expect(b).toContain('aria-disabled="true"');
      expect(buttons.map((b) => b.includes("aria-busy"))).toEqual(
        side === "agree" ? [true, false] : [false, true],
      );
    },
  );

  it("while one choice is sent, the other cards' buttons are unavailable but not busy", () => {
    const html = render(
      { votes: [vote(), vote({ id: "v2" })] },
      { voting: { id: "v1", side: "agree" } },
    );
    const others = html.match(/<button[^>]*>/g)!.slice(2);
    expect(others).toHaveLength(2);
    for (const b of others) {
      expect(b).toContain('aria-disabled="true"');
      expect(b).toContain("opacity-50");
      expect(b).not.toContain("aria-busy");
    }
  });

  it("stacks by the card's width, not the window's", () => {
    const html = render({ votes: [vote()] });
    expect(html).toContain("@container");
    expect(html).toContain("flex-col gap-2 @md:flex-row");
    expect(html).not.toContain("sm:flex-row");
  });

  it("a vote that declines ended is one line, without a button", () => {
    const line = (memberId: string) => ({
      id: "v1",
      target: { memberId, displayName: "Lan" },
      until: Date.now() + 1000,
    });
    const other = render({ declinedVotes: [line("lan")] });
    expect(other).toContain('role="region"');
    expect(other).toContain(
      'Vote to mute <bdi class="font-semibold">Lan</bdi> ended: 3 people declined',
    );
    expect(other).not.toContain("<button");
    expect(render({ declinedVotes: [line("me")] })).toContain(
      "The vote to mute you ended: 3 people declined",
    );
  });

  it("each button is described by its own card's line", () => {
    const minh = { memberId: "minh", displayName: "Minh" };
    const html = render({ votes: [vote(), vote({ id: "v2", target: minh })] });
    const ids = [...html.matchAll(/<button[^>]*aria-describedby="([^"]+)"/g)].map((m) => m[1]!);
    expect(ids).toHaveLength(4);
    expect(new Set(ids).size).toBe(2);
    expect(ids[0]).toBe(ids[1]);
    const line = (id: string) => html.split(`<p id="${id}"`)[1]!.split("</p>")[0];
    expect(line(ids[0]!)).toContain("Lan");
    expect(line(ids[2]!)).toContain("Minh");
  });

  it("the person voted on, a muted viewer and a super-admin have no buttons", () => {
    const own = render({
      votes: [vote({ target: { memberId: "me", displayName: "Me" } })],
    });
    expect(own).toContain("People are voting to mute you in chat");
    expect(own).not.toContain("<button");
    const muted = render({
      votes: [vote()],
      mine: { endsAt: "2026-12-30T07:32:10.000Z", until: Date.now() + 1000 },
    });
    expect(muted).toContain("You cannot vote while you are muted");
    expect(muted).not.toContain("<button");
    const superAdmin = render({ votes: [vote()] }, { ownId: null });
    expect(superAdmin).toContain("2 of 3 agree");
    expect(superAdmin).not.toContain("<button");
  });

  it("an error shows under its card only", () => {
    const html = render(
      { votes: [vote(), vote({ id: "v2" })] },
      { voteError: { voteId: "v2", code: "too_many_mute_requests" } },
    );
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    expect(html.indexOf(apiErrorMessage("too_many_mute_requests"))).toBeGreaterThan(
      html.lastIndexOf("2 of 3 agree"),
    );
  });

  it("lists muted people without the viewer, and names an empty name", () => {
    const until = { endsAt: "2026-12-30T07:32:10.000Z", until: Date.now() + 1000 };
    const html = render({
      muted: [
        { memberId: "lan", displayName: "  ", ...until },
        { memberId: "me", displayName: "Me", ...until },
      ],
    });
    expect(html).toContain("Unnamed");
    expect(html.match(/is muted in chat until 14:33/g)).toHaveLength(1);
  });
});

describe("MuteVoteCards End mute (SIM-309.2)", () => {
  const until = () => ({ endsAt: "2026-12-30T07:32:10.000Z", until: Date.now() + 1000 });
  const people = () => [
    { memberId: "lan", displayName: "Lan", ...until() },
    { memberId: "me", displayName: "Me", ...until() },
  ];
  const end = (over: Partial<NonNullable<RoomChatMute["end"]>> = {}) => ({
    busyId: null,
    error: null,
    onEnd: () => {},
    ...over,
  });

  it("without `end`: no button and no own row", () => {
    const html = render({ muted: people() });
    expect(html).not.toContain("End mute");
    expect(html).not.toContain("You are muted");
  });

  it("with `end`: a button per row named after the person, the own row included", () => {
    const html = render({ muted: people() }, { end: end() });
    expect(html).toContain('aria-label="End mute: Lan"');
    expect(html).toContain('aria-label="End mute: you"');
    expect(html).toContain("You are muted in chat until 14:33<");
    expect(html.match(/>End mute<\/button>/g)).toHaveLength(2);
    expect(html).not.toContain("aria-disabled");
  });

  it("the own row alone still shows the box", () => {
    const html = render({ muted: people().slice(1) }, { end: end() });
    expect(html).toContain('role="region"');
  });

  it("while one is ending: it is busy, the others, Agree and Decline are unavailable", () => {
    const html = render({ votes: [vote()], muted: people() }, { end: end({ busyId: "lan" }) });
    const buttons = html.match(/<button[^>]*>/g)!;
    expect(buttons).toHaveLength(4);
    for (const b of buttons) expect(b).toContain('aria-disabled="true"');
    expect(buttons.filter((b) => b.includes("aria-busy"))).toHaveLength(1);
    expect(buttons[2]).toContain('aria-busy="true"');
  });

  it("End mute is unavailable while a choice is sent", () => {
    const html = render({ muted: people() }, { end: end(), voting: { id: "v1", side: "decline" } });
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(2);
    expect(html).not.toContain("aria-busy");
  });

  it("an error shows under its row only", () => {
    const html = render(
      { muted: people() },
      { end: end({ error: { memberId: "me", code: "unavailable" } }) },
    );
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    expect(html.indexOf(apiErrorMessage("unavailable"))).toBeGreaterThan(
      html.indexOf("You are muted"),
    );
  });
});
