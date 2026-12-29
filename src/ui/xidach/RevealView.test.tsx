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
      {v.body}
      {v.footer}
    </>,
  ).replaceAll("&#x27;", "'");
}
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
    expect(html).toContain('<span lang="vi">Ngũ linh</span> · Won');
    expect(html).toContain('<span lang="vi">Quắc</span> · Lost');
    expect(html).toContain("18 points · Tie");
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
    expect(html).toContain("Won · +40");
    expect(html).toContain("Lost · −15");
    const player = minh({ players: 6 });
    expect(player).not.toContain("bet ");
    expect(player).not.toMatch(/[+−]\d/);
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
    // Close stays last in its row, and the countdown keeps its line, unseen.
    expect(free.indexOf(">Open a new round<")).toBeLessThan(free.indexOf(">Close<"));
    expect(free).toMatch(/role="timer" class="[^"]*invisible"/);
    expect(minh()).not.toContain("invisible");
  });
});
