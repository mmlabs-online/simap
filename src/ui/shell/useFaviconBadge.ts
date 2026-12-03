"use client";

import { useEffect } from "react";
import { applyFaviconBadge } from "./favicon-badge";

/** Shows the red dot favicon while `on`; restores the plain icon when it turns off or the shell unmounts (D131). */
export function useFaviconBadge(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    applyFaviconBadge(document.head, true);
    // Next may replace the icon link on navigation; childList only, so our own href writes do not loop.
    const observer = new MutationObserver(() => applyFaviconBadge(document.head, true));
    observer.observe(document.head, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      applyFaviconBadge(document.head, false);
    };
  }, [on]);
}
