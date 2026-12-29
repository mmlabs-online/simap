import { describe, expect, it, vi } from "vitest";
import { handleDialogClose } from "./dialog-close";

const dialog = (p: { isConnected?: boolean; open?: boolean } = {}) => ({
  isConnected: p.isConnected ?? true,
  open: p.open ?? false,
  showModal: vi.fn(),
});

describe("native close of a dialog", () => {
  it("closes without the forced handler", () => {
    const d = dialog();
    const onClose = vi.fn();
    handleDialogClose(d, onClose);
    expect(onClose).toHaveBeenCalledOnce();
    expect(d.showModal).not.toHaveBeenCalled();
  });

  it("opens again with the forced handler, and does not close", () => {
    const d = dialog();
    const onClose = vi.fn();
    const forced = vi.fn(() => expect(d.showModal).toHaveBeenCalledOnce());
    handleDialogClose(d, onClose, forced);
    expect(forced).toHaveBeenCalledWith(d);
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each([{ isConnected: false }, { open: true }])("does nothing for %j", (p) => {
    const d = dialog(p);
    const onClose = vi.fn();
    const forced = vi.fn();
    handleDialogClose(d, onClose, forced);
    handleDialogClose(d, onClose);
    expect(onClose).not.toHaveBeenCalled();
    expect(forced).not.toHaveBeenCalled();
    expect(d.showModal).not.toHaveBeenCalled();
  });
});
