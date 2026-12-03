import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { mapItemsCopy } from "../copy/mapItems";
import { kitCopy } from "../copy/kit";
import { SeatSetDialogView, type SeatSetDialogViewProps } from "./SeatSetDialog";
import { formFromSet } from "./seat-sets-state";
import { dto, seatSet } from "./test-items";

const copy = mapItemsCopy.seatSets;
const noop = () => {};
const items = [dto("desk.single"), dto("chair.office"), dto("plant.large")];
const render = (p: Partial<SeatSetDialogViewProps> = {}) =>
  renderToStaticMarkup(
    <SeatSetDialogView
      set={null}
      form={formFromSet(seatSet({ name: "" }))}
      items={items}
      fieldError={null}
      error={null}
      submitting={false}
      onChange={noop}
      onClose={noop}
      onSubmit={noop}
      {...p}
    />,
  );

describe("SeatSetDialogView", () => {
  it("create: title, name maxLength 60, mode fieldset with 3 radios, both selects", () => {
    const html = render();
    expect(html).toContain(copy.createTitle);
    expect(html).toContain('maxLength="60"');
    expect(html).toContain(
      `<legend class="text-label text-text-primary">${copy.fields.mode}</legend>`,
    );
    expect(html.match(/type="radio"/g)).toHaveLength(3);
    expect(html.match(/checked=""/g)).toHaveLength(1);
    expect(html).toContain(copy.fields.desk);
    expect(html).toContain(copy.fields.chair);
  });

  it("desk_chair lists only eligible items per select", () => {
    const html = render();
    expect(html.match(/<option/g)).toHaveLength(2);
    expect(html).toContain('value="desk.single"');
    expect(html).toContain('value="chair.office"');
    expect(html).not.toContain("plant.large");
  });

  it("desk mode has no chair select; chair mode no desk select", () => {
    const desk = render({ form: formFromSet(seatSet({ mode: "desk", chairKey: null })) });
    expect(desk).toContain(copy.fields.desk);
    expect(desk).not.toContain(copy.fields.chair);
    const chair = render({ form: formFromSet(seatSet({ mode: "chair", deskKey: null })) });
    expect(chair).toContain(copy.fields.chair);
    expect(chair).not.toContain(copy.fields.desk);
  });

  it("edit: title names the set and the change hint shows", () => {
    const html = render({ set: seatSet(), form: formFromSet(seatSet()) });
    expect(html).toContain(copy.editTitle("Standard"));
    expect(html).toContain("Rename, chair swap");
    expect(render()).not.toContain("Rename, chair swap");
  });

  it("error renders inside an alert", () => {
    const html = render({ error: copy.errors.inUse(3) });
    expect(html).toMatch(/role="alert"[^>]*>[^<]*3 rooms/);
  });

  it("fieldError name sets aria-invalid and aria-describedby to the message id", () => {
    const html = render({ fieldError: { field: "name", message: copy.fieldErrors.name } });
    expect(html).toContain('aria-invalid="true"');
    const id = html.match(/aria-describedby="([^"]+)"/)![1];
    expect(html).toContain(`<p id="${id}"`);
    expect(html).toContain(copy.fieldErrors.name);
  });

  it("submitting shows the saving label and disables Cancel", () => {
    const html = render({ submitting: true });
    expect(html).toContain(kitCopy.saving);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>[^<]*(?:<[^>]*>)*[^<]*Cancel/);
  });
});
