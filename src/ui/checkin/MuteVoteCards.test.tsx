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
  until: Date.now() + 41_500,
  ...over,
});
const render = (view: Partial<MuteView> = {}, over: Partial<RoomChatMute> = {}) =>
  renderToStaticMarkup(
    <MuteVoteCards
      list={{ current: null }}
      mute={{
        view: { votes: [], muted: [], mine: null, ...view },
        ownId: "me",
        dialog: null,
        onAsk: () => {},
        onClose: () => {},
        onStart: () => {},
        agreeingId: null,
        agreeError: null,
        onAgree: () => {},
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

  it("shows the person, the count, the seconds (not read out) and Agree, never who agreed", () => {
    const html = render({ votes: [vote()] });
    expect(html).toContain('Vote to mute <bdi class="font-semibold">Lan</bdi> for 15 minutes');
    expect(html).toContain("2 of 3 agree");
    expect(html).toMatch(/<span aria-hidden="true">42 s left<\/span>/);
    expect(html).toMatch(/<button[^>]*>Agree<\/button>/);
    expect(html).not.toContain("aria-disabled");
  });

  it("agreed stays a button that does nothing", () => {
    const html = render({ votes: [vote({ voted: true })] });
    expect(html).toMatch(/<button[^>]*aria-disabled="true"[^>]*>You agreed<\/button>/);
  });

  it("a request under way marks the same button busy", () => {
    const html = render({ votes: [vote()] }, { agreeingId: "v1" });
    expect(html).toMatch(/<button[^>]*aria-busy="true"[^>]*>Agree<\/button>/);
  });

  it("while one agreement is sent, the other cards' buttons are unavailable but not busy", () => {
    const html = render({ votes: [vote(), vote({ id: "v2" })] }, { agreeingId: "v1" });
    const [first, second] = html.match(/<button[^>]*>/g)!;
    expect(first).toContain('aria-busy="true"');
    expect(second).toContain('aria-disabled="true"');
    expect(second).toContain("opacity-50");
    expect(second).not.toContain("aria-busy");
  });

  it("each Agree is described by its own card's line", () => {
    const minh = { memberId: "minh", displayName: "Minh" };
    const html = render({ votes: [vote(), vote({ id: "v2", target: minh })] });
    const ids = [...html.matchAll(/<button[^>]*aria-describedby="([^"]+)"/g)].map((m) => m[1]!);
    expect(new Set(ids).size).toBe(2);
    const line = (id: string) => html.split(`<p id="${id}"`)[1]!.split("</p>")[0];
    expect(line(ids[0]!)).toContain("Lan");
    expect(line(ids[1]!)).toContain("Minh");
  });

  it("the person voted on, a muted viewer and a super-admin have no Agree", () => {
    const own = render({
      votes: [vote({ target: { memberId: "me", displayName: "Me" } })],
    });
    expect(own).toContain("People are voting to mute you in chat");
    expect(own).not.toContain("<button");
    const muted = render({
      votes: [vote()],
      mine: { endsAt: "2026-12-30T07:32:10.000Z", until: Date.now() + 1000 },
    });
    expect(muted).toContain("You cannot agree while you are muted");
    expect(muted).not.toContain("<button");
    const superAdmin = render({ votes: [vote()] }, { ownId: null });
    expect(superAdmin).toContain("2 of 3 agree");
    expect(superAdmin).not.toContain("<button");
  });

  it("an error shows under its card only", () => {
    const html = render(
      { votes: [vote(), vote({ id: "v2" })] },
      { agreeError: { voteId: "v2", code: "too_many_mute_requests" } },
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
