import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DeviceDto } from "@/lib/devices/types";
import { DeviceTable, type DeviceSelection } from "./DeviceTable";

const dev = (id: string, name: string, inv: string) =>
  ({
    id,
    name,
    type: "PC",
    inventoryNumber: inv,
    mac: null,
    owner: null,
    placement: null,
  }) as DeviceDto;
const devices = [dev("a", "Máy trạm", "INV-1"), dev("b", "Laptop", "INV-2")];
const noop = () => {};
const sel = (over: Partial<DeviceSelection> = {}): DeviceSelection => ({
  ids: new Set(["a"]),
  header: "some",
  selectAllLabel: "Select all 2 devices",
  disabled: false,
  onToggle: noop,
  onToggleAll: noop,
  ...over,
});

describe("DeviceTable selection", () => {
  it("no selection prop: no checkbox in the markup", () => {
    const html = renderToStaticMarkup(<DeviceTable devices={devices} />);
    expect(html).not.toContain('type="checkbox"');
    expect(html.match(/<th scope="col"/g)).toHaveLength(7);
  });

  it("with selection: a labelled checkbox per row, checked for selected ids, plus header and mobile select-all", () => {
    const html = renderToStaticMarkup(<DeviceTable devices={devices} selection={sel()} />);
    expect(html).toContain('aria-label="Select Máy trạm (INV-1)"');
    expect(html).toContain('aria-label="Select Laptop (INV-2)"');
    // 2 rows x (table + card) + header + mobile select-all
    expect(html.match(/type="checkbox"/g)).toHaveLength(6);
    expect(html.match(/checked=""/g)).toHaveLength(2);
    expect(html.match(/Select all 2 devices/g)).toHaveLength(2);
  });

  it("disabled selection disables every checkbox", () => {
    const html = renderToStaticMarkup(
      <DeviceTable devices={devices} selection={sel({ disabled: true })} />,
    );
    expect(html.match(/disabled=""/g)).toHaveLength(6);
  });
});
