import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { WhosHereRow } from "@/lib/presence/whos-here";
import { fromAvatarLook } from "@/lib/sprites/character";
import { lookFromChoice } from "@/lib/sprites/pixel-look";
import { presenceCopy } from "../copy/presence";
import { WhosHere } from "./WhosHere";

const row = (p: Partial<WhosHereRow> = {}): WhosHereRow => ({
  memberId: "m1",
  name: "Nguyễn Thị Ánh",
  unnamed: false,
  seatCode: "A1",
  lobby: false,
  checkedInAt: "2026-03-06T01:30:00Z",
  time: "08:30",
  source: "self",
  status: null,
  character: fromAvatarLook(lookFromChoice({ skin: 0, hair: 0, style: 1, shirt: 0 })),
  hasPhoto: false,
  photoVersion: 0,
  focusable: true,
  ...p,
});
const render = (p: Partial<Parameters<typeof WhosHere>[0]> = {}) =>
  renderToStaticMarkup(
    <WhosHere
      status="ready"
      rows={[row()]}
      stale={false}
      atlas={null}
      onFocus={() => {}}
      onFocusMember={() => {}}
      onRetry={() => {}}
      {...p}
    />,
  );

describe("WhosHere status (PRE-10)", () => {
  it("a row with a status shows icon + text and the aria-label includes the status; null shows neither", () => {
    const h = render({ rows: [row({ status: "need_help" })] });
    expect(h).toContain("Need help");
    expect(h).toContain('data-status="need_help"');
    expect(h).toContain("<svg");
    expect(h).toContain(`status ${presenceCopy.status.label.need_help}"`);
    const n = render();
    expect(n).not.toContain("data-status=");
    expect(n).not.toContain("Need help");
  });
});

describe("WhosHere", () => {
  it("one button per row with name, seat code, time with dateTime, source; Vietnamese name intact", () => {
    const html = render({
      rows: [row(), row({ memberId: "m2", source: "provider", time: "09:05" })],
    });
    expect((html.match(/<button/g) ?? []).length).toBe(2);
    expect(html).toContain("Nguyễn Thị Ánh");
    expect(html).toContain('<time dateTime="2026-03-06T01:30:00Z">08:30</time>');
    expect(html).toContain("Third-party");
    expect(html).toContain("A1");
  });

  it("each row is a card: the li has border and rounded; the dot is aria-hidden and the present text is sr-only", () => {
    const html = render();
    expect(html).toMatch(/<li[^>]*border border-border/);
    expect(html).toMatch(/<li[^>]*rounded-lg/);
    expect(html).toContain(`<span class="sr-only">${presenceCopy.present}</span>`);
  });

  it("rows are 44 px with the global focus ring and a semibold name", () => {
    const html = render({ rows: [row()] });
    expect(html).toMatch(/<button[^>]*min-h-control/);
    expect(html).not.toContain("focus-visible:");
    expect(html).toMatch(/<span class="[^"]*font-semibold[^"]*">Nguyễn Thị Ánh/);
  });

  it("a row whose seat is not on the map is disabled with the hint", () => {
    const html = render({ rows: [row({ focusable: false })] });
    expect(html).toMatch(/<button[^>]*disabled/);
    expect(html).toContain(presenceCopy.notOnMap);
    expect(html).not.toContain("opacity-");
  });

  it("empty shows the empty text; loading is aria-busy; error has an alert and a retry button; stale shows a notice", () => {
    expect(render({ rows: [] })).toContain(presenceCopy.empty);
    expect(render({ status: "loading" })).toContain('aria-busy="true"');
    const error = render({ status: "error" });
    expect(error).toContain('role="alert"');
    expect(error).toContain(presenceCopy.retry);
    const stale = render({ stale: true });
    expect(stale).toContain('role="status"');
    expect(stale).toContain(presenceCopy.stale);
    expect(render()).not.toContain(presenceCopy.stale);
  });

  it("the head is aria-hidden and the row has no image of a person", () => {
    const html = render();
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain("<img");
  });
});

describe("WhosHere Thanks (PTS-07)", () => {
  const thank = { can: (id: string) => id !== "m1", open: () => {} };
  const two = [row(), row({ memberId: "m2", name: "Lan" })];

  it("a Thank button sits beside the row button, never inside it", () => {
    const html = render({ rows: two, thank });
    expect(html).toContain('aria-label="Send a cookie to Lan"');
    expect((html.match(/<button/g) ?? []).length).toBe(3);
    for (const li of html.match(/<li[\s\S]*?<\/li>/g) ?? []) {
      const open = li.indexOf("<button");
      const close = li.indexOf("</button>");
      expect(li.slice(open + 1, close)).not.toContain("<button");
    }
  });
  it("is hidden on the viewer's own row", () => {
    expect(render({ rows: [row()], thank })).not.toContain("Send a cookie to ");
  });
  it("an unnamed row uses the unnamed text in the label", () => {
    const html = render({ rows: [row({ memberId: "m2", unnamed: true, name: "" })], thank });
    expect(html).toContain(`aria-label="Send a cookie to ${presenceCopy.unnamed}"`);
  });
  it("without thank the markup has no Thank and the row button still fills the card", () => {
    const html = render({ rows: two });
    expect(html).not.toContain("Send a cookie to ");
    expect(html).toMatch(/<button[^>]*\bflex-1\b/);
  });
});

describe("WhosHere layout (BUG-025)", () => {
  const thank = { can: (id: string) => id !== "m1", open: () => {} };
  const rows = [
    row({ seatCode: "THEATER-07" }),
    row({ memberId: "m2", name: "Lan", seatCode: "THEATER-08", source: "provider" }),
  ];
  const visible = (html: string) => html.replace(/<span class="sr-only">[\s\S]*?<\/span>/g, "");

  it("the Thank button is inside the same card as the row button, and every li is the full-width card", () => {
    const html = render({ rows, thank });
    const lis = html.match(/<li[\s\S]*?<\/li>/g) ?? [];
    expect(lis.length).toBe(2);
    for (const li of lis) {
      expect(li).toMatch(/^<li[^>]*\brounded-lg border border-border\b/);
    }
    expect(lis[1]).toContain('aria-label="Send a cookie to Lan"');
    expect(lis[0]).not.toContain("Send a cookie to ");
    for (const m of html.match(/<button[^>]*aria-label="Focus[^"]*"[^>]*>|<button[^>]*>/g) ?? []) {
      if (m.includes("Send a cookie")) continue;
      expect(m).not.toMatch(/[ "]border[ "]/);
    }
  });

  it("the seat code sits in a whitespace-nowrap element", () => {
    const html = render({ rows });
    expect(html).toMatch(/<span class="[^"]*whitespace-nowrap[^"]*">THEATER-07<\/span>/);
  });

  it("no visible Checked-in chip and no Self label; Third-party still shown", () => {
    const v = visible(render({ rows }));
    expect(v).not.toContain(presenceCopy.present);
    expect(v).not.toContain("Self");
    expect(v).toContain("Third-party");
  });

  it("a present marker with screen-reader text stays", () => {
    const html = render({ rows });
    expect(html).toContain(`<span class="sr-only">${presenceCopy.present}</span>`);
    expect(html).toMatch(/<span aria-hidden="true" class="[^"]*rounded-full[^"]*bg-success/);
  });
});

describe("WhosHere lobby row (PRE-16)", () => {
  it("a lobby row shows Lobby, not a seat code, and its label names the lobby", () => {
    const html = render({ rows: [row({ seatCode: null, lobby: true, focusable: false })] });
    expect(html).toContain(`<span class="whitespace-nowrap">${presenceCopy.lobby}</span>`);
    expect(html).toContain(presenceCopy.focusLobbyLabel("Nguyễn Thị Ánh"));
    expect(html).not.toContain("at seat");
  });
});

describe("WhosHere lobby focus", () => {
  // The component has no hooks, so its element tree can be read without a DOM.
  const buttons = (node: unknown): { props: Record<string, unknown> }[] => {
    if (Array.isArray(node)) return node.flatMap(buttons);
    if (typeof node !== "object" || node === null || !("props" in node)) return [];
    const el = node as { type: unknown; props: Record<string, unknown> };
    const here = el.type === "button" ? [el] : [];
    return [...here, ...buttons(el.props.children)];
  };
  it("WT1 a focusable lobby row calls onFocusMember with the member id; a seated row calls onFocus", () => {
    const focused: string[] = [];
    const tree = WhosHere({
      status: "ready",
      rows: [row({ memberId: "m9", seatCode: null, lobby: true }), row({ seatCode: "A1" })],
      stale: false,
      atlas: null,
      onFocus: (code) => focused.push(`seat:${code}`),
      onFocusMember: (id) => focused.push(`member:${id}`),
      onRetry: () => {},
    });
    for (const b of buttons(tree)) (b.props.onClick as () => void)();
    expect(focused).toEqual(["member:m9", "seat:A1"]);
  });
});

describe("WhosHere avatar (D227)", () => {
  it("shows the member's photo when a URL is given, else the pixel head", () => {
    const withPhoto = render({ photoUrl: (id) => (id === "m1" ? "blob:photo-m1" : null) });
    expect(withPhoto).toMatch(/<img src="blob:photo-m1"[^>]*width="32"/);
    expect(render()).not.toContain("<img");
    expect(render({ photoUrl: () => null })).not.toContain("<img");
  });
});

describe("WhosHere Gift cookies (PTS-16)", () => {
  const thank = { can: (id: string) => id !== "m1", open: () => {} };
  const gift = { can: (id: string) => id !== "m1", open: () => {} };
  const two = [row(), row({ memberId: "m2", name: "Lan" })];
  const label = 'aria-label="Gift cookies to Lan"';

  it("shows Gift cookies for another member, next to Send a cookie", () => {
    const html = render({ rows: two, thank, gift });
    expect(html).toContain(label);
    expect(html).toContain('aria-label="Send a cookie to Lan"');
    expect(html.indexOf('aria-label="Send a cookie to Lan"')).toBeLessThan(html.indexOf(label));
  });
  it("is hidden on the viewer's own row, when can is false and without the prop", () => {
    expect(render({ rows: [row()], gift })).not.toContain("Gift cookies to ");
    expect(render({ rows: two, gift: { can: () => false, open: () => {} } })).not.toContain(
      "Gift cookies to ",
    );
    expect(render({ rows: two, thank })).not.toContain("Gift cookies to ");
  });
});
