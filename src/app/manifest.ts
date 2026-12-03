import type { MetadataRoute } from "next";
import { shellCopy } from "@/ui/copy/shell";

/** Web app manifest (`/manifest.webmanifest`): lets iOS and Android add simap to the Home Screen (needed for push on iOS). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: shellCopy.brand,
    short_name: shellCopy.brand,
    start_url: "/",
    scope: "/",
    display: "standalone",
    theme_color: "#A56540",
    background_color: "#ffffff",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
