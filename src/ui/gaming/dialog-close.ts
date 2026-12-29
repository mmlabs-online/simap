/** The native `close` event of a dialog that is meant to be open. */
export function handleDialogClose<
  D extends Pick<HTMLDialogElement, "isConnected" | "open" | "showModal">,
>(dialog: D, onClose: () => void, onForcedClose?: (dialog: D) => void): void {
  // The close and reopen of an effect re-run leaves it open, and a removed dialog is no longer connected.
  if (!dialog.isConnected || dialog.open) return;
  if (!onForcedClose) return onClose();
  dialog.showModal();
  onForcedClose(dialog);
}
