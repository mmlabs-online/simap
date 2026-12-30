import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { revealView } from "./RevealView";
import * as fx from "./xidach-fixtures";

type Fixture = Parameters<typeof fx.dealtFixture>[0];

function render(
  viewer: string,
  o: Fixture = {},
  p: Partial<Parameters<typeof revealView>[0]> = {},
) {
  const v = revealView({
    round: fx.viewFixture(viewer, fx.dealtFixture({ status: "finished", ...o })),
    seconds: 6,
    button: null,
    timedOut: false,
    onNext: () => {},
    onClose: () => {},
    ...p,
  });
  return renderToStaticMarkup(
    <>
      {v.lead}
      {v.header}
      {v.body}
      {v.footer}
    </>,
  ).replaceAll("&#x27;", "'");
}
type Part = "lead" | "header" | "body" | "footer";
function part(name: Part, o: Fixture = {}, viewer: string = fx.MINH.memberId) {
  const v = revealView({
    round: fx.viewFixture(viewer, fx.dealtFixture({ status: "finished", ...o })),
    seconds: 6,
    button: null,
    timedOut: false,
    onNext: () => {},
    onClose: () => {},
  });
  return renderToStaticMarkup(<>{v[name]}</>).replaceAll("&#x27;", "'");
}
/** Each other person's row, by name. */
const rows = (html: string) =>
  new Map(
    [...html.matchAll(/<li class="flex flex-col[^"]*">(.*?)<\/li>/g)].map((m) => [
      /break-words">([^<]+)</.exec(m[1]!)![1]!,
      m[1]!,
    ]),
  );
const minh = (o?: Fixture, p?: Partial<Parameters<typeof revealView>[0]>) =>
  render(fx.MINH.memberId, o, p);
const lan = (o?: Fixture) => render(fx.LAN.memberId, o);

describe("reveal", () => {
  it("shows all seven hands with names and results", () => {
    const html = minh({ players: 6, mine: ["2S", "3H", "4D", "5C", "AS"] });
    expect(html.match(/data-card="/g)).toHaveLength(5 + 2 + 5 + 2 + 2 + 3 + 2);
    for (const name of ["Lan", "Bình", "Đặng Thị Phương Thảo", "An", "Khôi", "Nguyễn Hoàng Yến"]) {
      expect(html).toContain(`>${name}</span>`);
    }
    expect(html).toMatch(/>Won<\/span>.*?<span lang="vi">Ngũ linh<\/span>/);
    expect(html).toMatch(/>Lost<\/span>.*?<span lang="vi">Quắc<\/span>/);
    expect(html).toMatch(/>Tie<\/span>.*?18 points/);
    expect(html).toContain('aria-label="ten of clubs, eight of diamonds"');
  });

  it.each<[Fixture, string, string | null]>([
    [{ mine: ["10S", "KH"] }, "You won 10 cookies", "30 returned to your balance"],
    [{ mine: ["9S", "7H"] }, "You lost 10 cookies", "10 returned to your balance"],
    [{ mine: ["10S", "8H"] }, "Tie. You keep your cookies.", "20 returned to your balance"],
    [{ mine: ["9S", "7H"], banker: ["AD", "KC"] }, "You lost 20 cookies", null],
  ])("says the player's own cookies (%#)", (o, title, returned) => {
    const html = minh(o);
    expect(html).toContain(`>${title}</h3>`);
    if (returned) expect(html).toContain(returned);
    else expect(html).not.toContain("returned to your balance");
  });

  it("says the banker's own cookies, and each player's bet and amount to them only", () => {
    const html = lan({ players: 6 });
    expect(html).toContain("You lost 40 cookies overall");
    expect(html).toContain("160 returned to your balance");
    expect(html).toContain("bet 20");
    expect(html).toContain('>Won</span><span class="tabular-nums">+40</span>');
    expect(html).toContain('>Lost</span><span class="tabular-nums">−15</span>');
    expect(minh({ players: 6 })).not.toContain("bet ");
    // The viewer's own amount is on the felt; no one else's is anywhere.
    expect(part("body", { players: 6 })).not.toMatch(/[+−]\d/);
  });

  it("explains a special hand of the banker", () => {
    expect(minh({ banker: ["AD", "KC"] })).toContain(
      'Lan had <span lang="vi">Xì dách</span>, so nobody drew.',
    );
    expect(minh()).not.toContain("nobody drew");
  });

  it("counts down to a free table, then offers what the member may do", () => {
    expect(minh()).toContain("Table free in 6 s");
    expect(minh()).toContain(">Close</button>");
    expect(minh()).not.toContain("Open a new round");
    const free = minh({}, { seconds: 0, button: "open" });
    expect(free).toContain(">Open a new round</button>");
    expect(minh({}, { seconds: 0, button: "join" })).toContain(">Join the round</button>");
  });

  it("keeps Close where it was when the next button comes", () => {
    const free = minh({}, { seconds: 0, button: "open" });
    // Close stays last in its row. The spent countdown keeps its line until the button takes its place.
    expect(free.indexOf(">Open a new round<")).toBeLessThan(free.indexOf(">Close<"));
    expect(free).not.toContain('role="timer"');
    expect(minh({}, { seconds: 0 })).toMatch(/role="timer" class="[^"]*invisible"/);
    expect(minh()).not.toContain("invisible");
  });

  it("marks and words: each player's row has both, the banker's neither", () => {
    const all = rows(part("body", { players: 6 }));
    for (const [name, word, colour] of [
      ["Bình", "Won", "text-success"],
      ["Khôi", "Lost", "text-danger"],
      ["An", "Tie", "text-text-secondary"],
    ] as const) {
      expect(all.get(name)).toContain(colour);
      expect(all.get(name)).toContain(`<span>${word}</span>`);
      expect(all.get(name)).toMatch(/<svg aria-hidden="true"[^>]*><circle/);
    }
    // A banker over 21 is a hand, not a result.
    const lanRow = rows(part("body", { banker: ["10C", "8D", "KS"] })).get("Lan")!;
    expect(lanRow).toContain("Quắc");
    expect(lanRow).not.toContain("<circle");
    expect(lanRow).not.toMatch(/>(Won|Lost|Tie)</);
  });

  it("own result is on the felt, not in the body", () => {
    const o: Fixture = { players: 6, mine: ["10S", "KH"] };
    expect(part("lead", o)).toMatch(/data-xidach-tape="" class="[^"]*bg-tape-win[^"]*">You won</);
    const header = part("header", o);
    expect(header).toMatch(/data-xidach-amount=""[^>]*>\+10<img/);
    expect(header).toContain('data-card="10S"');
    const body = part("body", o);
    expect(body).not.toContain('data-card="10S"');
    expect(body).not.toContain("data-xidach-amount");
    expect([...rows(body).keys()]).not.toContain("Minh");
  });

  it.each<[Fixture, string, string]>([
    [{ mine: ["9S", "7H"] }, "You lost", "bg-felt-alert"],
    [{ mine: ["10S", "8H"] }, "Tie", "bg-tape-tie"],
  ])("tapes a loss and a tie (%#)", (o, word, colour) => {
    expect(part("lead", o)).toContain(colour);
    expect(part("lead", o)).toContain(`>${word}</p>`);
  });

  it("a banker at 0 is Even, and theirs says (banker)", () => {
    expect(part("lead", { mine: ["10S", "8H"] }, fx.LAN.memberId)).toContain(">Even</p>");
    expect(part("header", {}, fx.LAN.memberId)).toContain("18 points (banker)");
  });

  it("read once: the heading says it, the tape and the big amount are unseen by a reader", () => {
    const header = part("header", { mine: ["10S", "KH"] });
    expect(header).toMatch(
      /<h3 data-xidach-first="" tabindex="-1" class="[^"]*sr-only">You won 10 cookies<\/h3>/,
    );
    expect(header).toMatch(/<p aria-hidden="true" data-xidach-amount=""/);
    expect(part("lead", { mine: ["10S", "KH"] })).toContain('<p aria-hidden="true"');
  });

  it("quắc against quắc is a tie", () => {
    const o: Fixture = { mine: ["9S", "7H", "KD"], banker: ["10C", "8D", "KS"] };
    expect(part("lead", o)).toContain(">Tie</p>");
    expect(part("header", o)).toContain("Tie. You keep your cookies.");
  });

  it("keeps a long name whole, and a large amount", () => {
    const record = fx.dealtFixture({ status: "finished", players: 6 });
    const big = {
      ...record,
      hands: record.hands.map((h) => ({ ...h, amount: h.amount && h.amount * 100_000 })),
    };
    const v = revealView({
      round: fx.viewFixture(fx.LAN.memberId, big),
      seconds: 6,
      button: null,
      timedOut: false,
      onNext: () => {},
      onClose: () => {},
    });
    const row = rows(renderToStaticMarkup(<>{v.body}</>)).get("Đặng Thị Phương Thảo")!;
    expect(row).not.toContain("truncate");
    expect(row).toContain("+4,000,000");
    expect(row).toMatch(/<p class="flex shrink-0 [^"]*whitespace-nowrap/);
  });
});
