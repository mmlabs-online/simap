import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { colourTones } from "@/lib/character-options/tones";
import { charactersCopy } from "../copy/characters";
import { AddColourForm, type AddColourFormProps } from "./AddColourForm";

const noop = () => {};
const render = (over: Partial<AddColourFormProps> = {}) =>
  renderToStaticMarkup(
    <AddColourForm
      kind="skin"
      name=""
      hex="#a1b2c3"
      nameError={null}
      hexError={null}
      busy={false}
      onChange={noop}
      onSubmit={noop}
      onCancel={noop}
      {...over}
    />,
  );

describe("AddColourForm", () => {
  it("renders the name and hex inputs, a synced picker, tone chips with hex text and the fixed note", () => {
    const html = render();
    expect(html).toContain('maxLength="40"');
    expect(html).toContain('value="#a1b2c3"');
    expect(html).toContain('type="color"');
    expect(html).toContain(`aria-label="${charactersCopy.add.pickerLabel}"`);
    const tones = colourTones("#a1b2c3")!;
    for (const t of Object.values(tones)) expect(html).toContain(t);
    expect(html).toContain(charactersCopy.add.fixed);
  });

  it("an invalid hex shows the hex error and no tone chips", () => {
    const html = render({ hex: "zz", hexError: charactersCopy.add.hexError });
    expect(html).toContain(charactersCopy.add.hexError);
    expect(html).toContain('aria-invalid="true"');
    expect(html).not.toContain(charactersCopy.add.tonesLabel);
    expect(html).toContain('type="color"');
  });
});
