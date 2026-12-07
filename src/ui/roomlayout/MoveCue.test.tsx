import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { movementCopy } from "../copy/movement";
import { MoveCue } from "./MoveCue";

const rect = { left: 0, top: 0, width: 16, height: 16 };

describe("MoveCue", () => {
  it("says 'Can't reach' by default and the given label for a taken seat", () => {
    expect(renderToStaticMarkup(<MoveCue rect={rect} />)).toContain("reach");
    const taken = renderToStaticMarkup(<MoveCue rect={rect} label={movementCopy.spotTaken} />);
    expect(taken).toContain("Seat taken");
    expect(taken).not.toContain("reach");
  });
});
