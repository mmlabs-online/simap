// The browser entry of `pnpm demo:tug`: the same demo as `/dev/tug`, with the art inside the file.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { TugPlayground } from "@/app/dev/tug/TugDemo";
import { withArtFallbacks } from "@/lib/sprites/art-fallback";
import { validateSpriteManifest } from "@/lib/validate/sprite-manifest";
import { loadImage, type Atlas } from "@/ui/roomlayout/loadAtlas";
import manifest from "../../public/sprites/office.json?raw";
import atlasUrl from "../../public/sprites/office.png?inline";
import sheetUrl from "../../public/sprites/tug.png?inline";

async function atlasOf(): Promise<Atlas | null> {
  const image = await loadImage({ createImage: () => new Image() }, atlasUrl);
  if (!image) return null;
  const size = { w: image.naturalWidth, h: image.naturalHeight };
  const checked = validateSpriteManifest(JSON.parse(manifest), size);
  return checked.ok ? { manifest: withArtFallbacks(checked.value), image } : null;
}

function App() {
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  useEffect(() => void atlasOf().then(setAtlas), []);
  const state = new URLSearchParams(window.location.search).get("state") ?? undefined;
  return <TugPlayground atlas={atlas} sheetUrl={sheetUrl} state={state} />;
}

createRoot(document.getElementById("root")!).render(<App />);
