/** Hands a blob to the browser as a file download. The only DOM side effect of the export. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.hidden = true;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoked after the browser has started the download, which can be slow on a phone.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
