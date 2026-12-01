import { checkImages, type ImageRefusal } from "@/lib/report/images";

export type ImageRow = { key: string; file: File; url: string };
export type RefusedImage = { name: string; reason: ImageRefusal };

/** Adds the accepted files (one `blob:` URL each) and lists the refused ones. Pure apart from `createUrl`. */
export function addImages(
  list: readonly ImageRow[],
  picked: readonly File[],
  createUrl: (f: File) => string,
  nextKey: () => string,
): { list: ImageRow[]; refused: RefusedImage[] } {
  const { accepted, refused } = checkImages(list.length, picked);
  const rows = accepted.map((file) => ({ key: nextKey(), file, url: createUrl(file) }));
  return { list: [...list, ...rows], refused };
}

/** Drops one row and revokes its URL. */
export function removeImage(
  list: readonly ImageRow[],
  key: string,
  revoke: (url: string) => void,
): ImageRow[] {
  for (const r of list) if (r.key === key) revoke(r.url);
  return list.filter((r) => r.key !== key);
}

export function revokeAll(list: readonly ImageRow[], revoke: (url: string) => void): void {
  for (const r of list) revoke(r.url);
}
