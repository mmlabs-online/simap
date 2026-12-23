import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Hearts } from "./Hearts";

describe("Hearts", () => {
  it.each([3, 2, 1, 0])("%i HP: filled count, visible number, accessible name", (hp) => {
    const html = renderToStaticMarkup(<Hearts hp={hp} name="Lan" />);
    expect(html.match(/class="i f /g) ?? []).toHaveLength(hp);
    expect(html.match(/>favorite</g)).toHaveLength(3);
    expect(html).toContain(`>${hp}/3<`);
    expect(html).toContain(`aria-label="Lan: ${hp} of 3 HP"`);
  });
});
