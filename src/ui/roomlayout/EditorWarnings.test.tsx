import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EditorWarnings } from "./EditorWarnings";

describe("EditorWarnings", () => {
  it("renders nothing without warnings", () => {
    expect(renderToStaticMarkup(<EditorWarnings noDoor={false} unreachable={[]} />)).toBe("");
  });

  it("shows no-door and unreachable seat codes", () => {
    const html = renderToStaticMarkup(
      <EditorWarnings
        noDoor
        unreachable={[
          { key: "s:1", code: "Phòng-A-01" },
          { key: "n:1", code: null },
        ]}
      />,
    );
    expect(html).toContain('role="status"');
    expect(html).toContain("no usable door");
    expect(html).toContain("Phòng-A-01");
    expect(html).toContain("new desk");
    expect(html).toContain("bg-warning-tint");
    expect(html).not.toContain("amber-");
  });

  it("hiddenSets renders a role=alert block naming the sets, even without other warnings", () => {
    const html = renderToStaticMarkup(
      <EditorWarnings noDoor={false} unreachable={[]} hiddenSets={["Bàn đứng"]} />,
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain("Bàn đứng");
    expect(html).not.toContain('role="status"');
    const both = renderToStaticMarkup(
      <EditorWarnings noDoor unreachable={[]} hiddenSets={["A"]} />,
    );
    expect(both).toContain('role="alert"');
    expect(both).toContain('role="status"');
    expect(
      renderToStaticMarkup(<EditorWarnings noDoor={false} unreachable={[]} hiddenSets={[]} />),
    ).toBe("");
  });

  it("EW1: noDoorLobby shows a role=status with the lobby text", () => {
    const html = renderToStaticMarkup(
      <EditorWarnings noDoor={false} unreachable={[]} noDoorLobby />,
    );
    expect(html).toContain('role="status"');
    expect(html).toContain("This lobby has no usable door");
  });
  it("EW2: noDoorLobby false and nothing else renders nothing", () => {
    expect(
      renderToStaticMarkup(<EditorWarnings noDoor={false} unreachable={[]} noDoorLobby={false} />),
    ).toBe("");
  });

  it("shows the GAM-13 banker warning, also as the only one", () => {
    const html = renderToStaticMarkup(
      <EditorWarnings noDoor={false} unreachable={[]} bankerBlocked />,
    );
    expect(html).toContain('role="status"');
    expect(html).toContain(
      "<li>The banker cannot reach their chair. Leave a free row above the table.</li>",
    );
  });
});
