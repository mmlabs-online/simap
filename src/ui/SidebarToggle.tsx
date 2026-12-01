"use client";

import { useEffect, useState } from "react";
import {
  parseSidebar,
  resolveSidebar,
  SIDEBAR_EXPAND_MIN_WIDTH,
  writeStoredSidebar,
  type Sidebar,
} from "@/lib/sidebar";
import { IconButton } from "./Button";
import { shellCopy } from "./copy/shell";

/** Collapse/expand switch for the desktop sidebar. SIDEBAR_INIT_SCRIPT and CSS set the first paint; this reads and changes it. */
export function SidebarToggle() {
  const [state, setState] = useState<Sidebar | null>(null);

  useEffect(() => {
    const mq = matchMedia(`(min-width: ${SIDEBAR_EXPAND_MIN_WIDTH}px)`);
    const read = () =>
      setState(
        resolveSidebar(
          parseSidebar(document.documentElement.dataset.nav),
          mq.matches ? SIDEBAR_EXPAND_MIN_WIDTH : 0,
        ),
      );
    read();
    // While no choice is stored the width default applies, so follow viewport changes.
    mq.addEventListener("change", read);
    return () => mq.removeEventListener("change", read);
  }, []);

  const expanded = state !== "collapsed";
  const toggle = () => {
    const next: Sidebar = expanded ? "collapsed" : "expanded";
    document.documentElement.dataset.nav = next;
    writeStoredSidebar(localStorage, next);
    setState(next);
  };

  return (
    <IconButton
      icon={expanded ? "left_panel_close" : "left_panel_open"}
      label={expanded ? shellCopy.sidebar.collapse : shellCopy.sidebar.expand}
      aria-expanded={expanded}
      onClick={toggle}
    />
  );
}
