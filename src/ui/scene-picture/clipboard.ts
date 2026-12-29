/** Copying a scene picture (PRE-17): only where the browser can copy images. */

export type ClipboardEnv = {
  ClipboardItem?: {
    new (items: Record<string, Blob>): ClipboardItem;
    supports?: (type: string) => boolean;
  };
  navigator?: { clipboard?: { write?: (items: ClipboardItem[]) => Promise<void> } };
};

const PNG = "image/png";

export function canCopyImage(env: ClipboardEnv = globalThis): boolean {
  if (!env.ClipboardItem || !env.navigator?.clipboard?.write) return false;
  return env.ClipboardItem.supports?.(PNG) ?? true;
}

/** Writes during the call, not after an await: Safari only allows it inside the click. */
export async function copyImage(
  blob: Blob,
  env: ClipboardEnv = globalThis,
): Promise<"ok" | "failed"> {
  try {
    await env.navigator!.clipboard!.write!([new env.ClipboardItem!({ [PNG]: blob })]);
    return "ok";
  } catch {
    return "failed";
  }
}
