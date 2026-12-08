import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { emptySetArt } from "@/lib/seat-sets/art";
import { mapItemsCopy } from "../copy/mapItems";
import { SeatSetArtDialogView, type SeatSetArtDialogViewProps } from "./SeatSetArtDialog";
import { setArtDirOptions, setArtSections } from "./seat-set-art";
import { seatSet } from "./test-items";

const copy = mapItemsCopy.seatSets.art;
const noop = () => {};
const render = (
  over: Partial<SeatSetArtDialogViewProps> & { set?: ReturnType<typeof seatSet> } = {},
) => {
  const set = over.set ?? seatSet();
  const sections = setArtSections(set);
  return renderToStaticMarkup(
    <SeatSetArtDialogView
      set={set}
      dir="s"
      dirOptions={setArtDirOptions(sections)}
      sections={sections}
      imageUrl={() => null}
      busy={false}
      errors={{}}
      status={null}
      onDir={noop}
      onChoose={noop}
      onRemove={noop}
      onClose={noop}
      {...over}
    />,
  );
};
const button = (html: string, label: string) =>
  html.match(new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`))![0];
const withImage = () => {
  const art = emptySetArt();
  art.desk.s = { hasImage: true, imageVersion: 1 };
  return seatSet({ art });
};

describe("SeatSetArtDialogView", () => {
  it("title names the set; direction radiogroup with 4 dirs, current checked", () => {
    const html = render({ set: seatSet({ name: "Bàn đứng" }) });
    expect(html).toContain(copy.title("Bàn đứng"));
    expect(html).toContain('role="radiogroup"');
    expect(html.match(/role="radio"/g)).toHaveLength(4);
    expect(html.match(/aria-checked="true"/g)).toHaveLength(1);
  });

  it("desk_chair shows both sections; desk only no Chair; chair only no Desk", () => {
    const html = render();
    expect(html).toContain(`>${copy.roles.desk}</h3>`);
    expect(html).toContain(`>${copy.roles.chair}</h3>`);
    expect(html).toContain(`aria-label="${copy.chooseLabel("desk", "South")}"`);
    expect(html).toContain('accept="image/png"');
    const desk = render({ set: seatSet({ mode: "desk", chairKey: null }) });
    expect(desk).not.toContain(`>${copy.roles.chair}</h3>`);
    const chair = render({ set: seatSet({ mode: "chair", deskKey: null }) });
    expect(chair).not.toContain(`>${copy.roles.desk}</h3>`);
  });

  it("Remove is disabled without an image and enabled with one", () => {
    const html = render({ set: withImage() });
    expect(button(html, copy.removeLabel("desk", "South"))).not.toContain('disabled=""');
    expect(button(html, copy.removeLabel("chair", "South"))).toContain('disabled=""');
  });

  it("stored image renders 2x and 1x pixelated imgs; no URL shows previewNA; no image shows the note", () => {
    const html = render({ set: withImage(), imageUrl: (r) => (r === "desk" ? "blob:x" : null) });
    expect(html.match(/<img /g)).toHaveLength(2);
    expect(html).toContain("image-rendering:pixelated");
    expect(html).toContain('src="blob:x"');
    expect(html).toContain("width:128px");
    expect(render({ set: withImage() })).toContain(mapItemsCopy.art.previewNA);
    expect(render()).toContain(copy.noImage.replace("'", "&#x27;"));
  });

  it("busy disables Choose, Remove and radios; error is an alert; status is a status", () => {
    const html = render({
      set: withImage(),
      busy: true,
      errors: { chair: "Bad chair" },
      status: "Saved it",
    });
    expect(button(html, copy.chooseLabel("desk", "South"))).toContain('disabled=""');
    expect(button(html, copy.removeLabel("desk", "South"))).toContain('disabled=""');
    expect(html).toMatch(/<button[^>]*role="radio"[^>]*disabled/);
    expect(html).toMatch(/role="alert"[^>]*>Bad chair/);
    expect(html).toMatch(/role="status"[^>]*>Saved it/);
  });

  it("a set with no roles shows noRoles", () => {
    expect(render({ set: seatSet({ deskKey: "nope", chairKey: "nope" }) })).toContain(copy.noRoles);
  });
});
