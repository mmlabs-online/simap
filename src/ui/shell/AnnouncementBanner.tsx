"use client";

import { useEffect, useId, useRef, useState } from "react";
import { collapseAnnouncementBody, formatAnnouncementBody } from "@/lib/announcements/format-body";
import { AnnouncementBody } from "../announcements/AnnouncementBody";
import { useAnnouncements } from "../announcements/AnnouncementsProvider";
import { announcementsCopy } from "../copy/announcements";
import { IconButton } from "../Button";
import { Icon } from "../Icon";

const copy = announcementsCopy.banner;

/**
 * The "What's new" strip (NTF-02). Presentational: `region={false}` and no `onClose` give the admin preview (no landmark,
 * no close button). No Esc handler, no timer, no live region.
 */
export function AnnouncementBannerView({
  title,
  versionLabel,
  body,
  onClose,
  region = true,
  initialExpanded = false,
}: {
  title: string;
  versionLabel: string | null;
  body: string;
  onClose?: () => void;
  region?: boolean;
  initialExpanded?: boolean;
}) {
  const labelId = useId();
  const bodyId = useId();
  const [expanded, setExpanded] = useState(initialExpanded);
  const [overflowing, setOverflowing] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const collapsed = collapseAnnouncementBody(body);
  const blocks = expanded ? formatAnnouncementBody(body) : collapsed.blocks;

  useEffect(() => {
    const el = bodyRef.current;
    if (!el || expanded) return;
    const measure = () => setOverflowing(el.scrollHeight > el.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [expanded, body]);

  const showToggle = collapsed.truncated || overflowing || expanded;
  const Root = region ? "section" : "div";
  return (
    <Root
      {...(region ? { "aria-labelledby": labelId } : {})}
      data-slot="announcement-banner"
      className="w-full flex-none border-b border-info/30 bg-info-tint px-4 py-3 text-text-primary md:px-6"
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 break-words">
          <div className="flex flex-wrap items-center gap-2">
            <Icon name="auto_awesome" size={18} className="text-info" />
            <span id={labelId} className="text-caption font-semibold">
              {copy.label}
            </span>
            {versionLabel && (
              <span
                title={copy.version(versionLabel)}
                className="rounded-sm border border-info/40 px-2 font-mono text-caption"
              >
                {versionLabel}
              </span>
            )}
          </div>
          <h2 className="mt-1 text-label font-semibold [overflow-wrap:anywhere]">{title}</h2>
          <div ref={bodyRef} className={expanded ? "" : "line-clamp-2"}>
            <AnnouncementBody blocks={blocks} id={bodyId} className="text-label" />
          </div>
          {showToggle && (
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={bodyId}
              onClick={() => setExpanded((e) => !e)}
              className="state-layer mt-1 cursor-pointer rounded-sm text-label font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-info"
            >
              {expanded ? copy.showLess : copy.showMore}
            </button>
          )}
        </div>
        {onClose && <IconButton icon="close" label={copy.close} onClick={onClose} />}
      </div>
    </Root>
  );
}

/** Connected banner: renders the member's current, unclosed announcement, else nothing. */
export function AnnouncementBanner() {
  const { current, visible, close } = useAnnouncements();
  if (!visible || !current) return null;
  return (
    <AnnouncementBannerView
      key={current.id}
      title={current.title}
      versionLabel={current.versionLabel}
      body={current.body}
      onClose={close}
    />
  );
}
