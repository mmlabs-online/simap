import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MissionCard, type MissionCardProps } from "./MissionCard";
import { item } from "./fixtures";

const render = (over: Partial<MissionCardProps> = {}) =>
  renderToStaticMarkup(
    <MissionCard
      item={item()}
      today="2026-12-09"
      superAdmin={false}
      busy={false}
      errorText={null}
      onDone={() => {}}
      onWithdraw={() => {}}
      {...over}
    />,
  );

describe("MissionCard", () => {
  it("title as h3 with diacritics; reward with icon; due and claimed texts", () => {
    const html = render({ item: item({ dueDate: "2026-12-24", maxClaimants: 5, takenCount: 3 }) });
    expect(html).toContain("<h3");
    expect(html).toContain("Khảo sát văn hóa");
    expect(html).toContain("+50 cookies");
    expect(html).toContain('src="/sprites/cookie.png"');
    expect(html).not.toContain(">star<");
    expect(html).toContain("Due 24 Dec 2026");
    expect(html).toContain("3 of 5 claimed");
  });

  it("link: anchor with target=_blank, rel, host and an sr-only new-tab note; null link -> no anchor", () => {
    const html = render({ item: item({ link: "https://forms.example.com/s/1" }) });
    const a = /<a [^>]*>[\s\S]*?<\/a>/.exec(html)![0];
    expect(a).toContain('href="https://forms.example.com/s/1"');
    expect(a).toContain('target="_blank"');
    expect(a).toContain('rel="noopener noreferrer"');
    expect(a).toContain("Open link");
    expect(a).toContain("on forms.example.com");
    expect(a).toMatch(/<span class="sr-only">\(opens in a new tab\)<\/span>/);
    expect(render()).not.toContain("<a ");
  });

  it("a link that is not https is never rendered, not even as text", () => {
    const html = render({ item: item({ link: "javascript:alert(1)" }) });
    expect(html).not.toContain("<a ");
    expect(html).not.toContain("javascript:");
  });

  it("not claimed: Done button and the hint; busy -> disabled and Sending", () => {
    const html = render();
    expect(html).toContain(">Done<");
    expect(html).toContain("simap does not check the external site");
    const busy = render({ busy: true });
    expect(busy).toContain("Sending…");
    expect(busy).toMatch(/<button[^>]*disabled/);
  });

  it("pending: Pending chip with icon and a Withdraw button", () => {
    const html = render({ item: item({ myClaim: { id: "c", status: "pending" } }) });
    expect(html).toContain("Pending");
    expect(html).toContain("schedule");
    expect(html).toContain("Withdraw");
    expect(html).not.toContain(">Done<");
  });

  it("decided claim: status only, no Done again", () => {
    const html = render({ item: item({ myClaim: { id: "c", status: "withdrawn" } }) });
    expect(html).toContain("Withdrawn");
    expect(html).not.toContain(">Done<");
    expect(html).not.toContain("Withdraw<");
  });

  it("past due, full and closed show the reason as text and no Done button", () => {
    const cases: [Parameters<typeof item>[0], string][] = [
      [{ dueDate: "2026-12-01" }, "Past due"],
      [{ maxClaimants: 2, takenCount: 2 }, "Full"],
      [{ status: "closed", acceptsClaims: false }, "Closed"],
    ];
    for (const [over, text] of cases) {
      const html = render({ item: item(over) });
      expect(html).toContain(text);
      expect(html).not.toContain(">Done<");
    }
  });

  it("isMine: Your mission, no Done", () => {
    const html = render({ item: item({ isMine: true }) });
    expect(html).toContain("Your mission");
    expect(html).not.toContain(">Done<");
  });

  it("super-admin sees no Done", () => {
    expect(render({ superAdmin: true })).not.toContain(">Done<");
  });

  it("empty description -> no paragraph; long description -> Show more with aria-expanded=false", () => {
    expect(render()).not.toContain("whitespace-pre-line");
    const long = render({ item: item({ description: "Mô tả ".repeat(60) }) });
    expect(long).toContain("Show more");
    expect(long).toContain('aria-expanded="false"');
    const short = render({ item: item({ description: "Ngắn" }) });
    expect(short).not.toContain("Show more");
  });

  it("an inline error renders as an alert", () => {
    expect(render({ errorText: "Nope" })).toMatch(/role="alert"[^>]*>Nope</);
  });
});
