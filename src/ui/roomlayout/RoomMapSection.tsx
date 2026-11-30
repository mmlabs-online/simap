"use client";

import { useState } from "react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Zoom } from "@/lib/sprites/layout";
import type { MapLoadState } from "@/lib/sprites/map-view";
import { LAYOUT_LIMITS } from "@/lib/validate/layout";
import { Button } from "../Button";
import { Card } from "../Card";
import { apiErrorMessage } from "../copy/api";
import { roomlayoutCopy } from "../copy/roomlayout";
import type { CatalogImages } from "./catalog-images";
import { RoomMap, RoomMapStatus, type PresenceMapProps } from "./RoomMap";

type Props = {
  state: MapLoadState;
  onRetry: () => void;
  onSelect: (seatCode: string) => void;
  /** The editor link; given to admins only. */
  editHref?: string;
  catalogImages?: CatalogImages;
  /** The check-in presence view (PRE-06); the room page passes none. */
  presenceView?: PresenceMapProps;
  /** Shown under the map, e.g. a move error. */
  notice?: ReactNode;
  /** From `lg`: the card fills its parent's height and the map scrolls inside (check-in). */
  fill?: boolean;
  /** The zoom the map opens at (the room page: 2x). */
  defaultZoom?: Zoom;
  /** Zoom control variant: the 1x-4x buttons above the map, or the compact stepper over its corner. */
  zoomControl?: "buttons" | "stepper";
  /** No heading and pan hint row: the map takes the whole card (check-in). */
  bare?: boolean;
};

/** The map card of the room page. A layout failure never hides the seat table. */
export function RoomMapSection({
  state,
  onRetry,
  onSelect,
  editHref,
  catalogImages,
  presenceView,
  notice,
  fill = false,
  defaultZoom = 2,
  zoomControl = "buttons",
  bare = false,
}: Props) {
  const [zoom, setZoom] = useState<Zoom>(defaultZoom);
  const { view } = state;
  const failure =
    state.status === "error" ? (
      <div className="flex flex-col items-start gap-3">
        <p role="alert" className="text-label font-semibold text-danger">
          {apiErrorMessage(state.errorCode ?? "internal")}
        </p>
        <Button variant="tonal" size="sm" onClick={onRetry}>
          {roomlayoutCopy.retry}
        </Button>
      </div>
    ) : null;

  let body;
  if (view === null) {
    body = state.status === "error" ? null : <RoomMapStatus status="loading" />;
  } else if (view.empty) {
    body = <p className="text-label text-text-secondary">{roomlayoutCopy.emptyMap}</p>;
  } else {
    body = (
      <RoomMap
        layout={view.layout}
        seatViews={view.seatViews}
        seatDevices={view.seatDevices}
        items={view.items}
        zoom={zoom}
        onZoom={setZoom}
        onSelect={onSelect}
        catalogImages={catalogImages}
        presenceView={presenceView}
        fill={fill}
        zoomControl={zoomControl}
      />
    );
  }

  return (
    <Card
      as="section"
      className={`flex flex-col gap-3 ${bare ? "p-2" : "p-4"}${fill ? " lg:h-full lg:min-h-0" : ""}`}
    >
      {(!bare || editHref) && (
        <div className="flex items-start justify-between gap-3">
          {!bare && (
            <div>
              <h2 className="text-body font-semibold text-text-primary">
                {roomlayoutCopy.heading}
              </h2>
              <p className="text-label text-text-secondary">{roomlayoutCopy.panHint}</p>
            </div>
          )}
          {editHref && !view?.truncated && (
            <Link
              href={editHref}
              className="state-layer inline-flex min-h-control shrink-0 items-center justify-center rounded-lg border border-border bg-surface px-4 text-label text-text-primary hover:border-border-strong transition-[color,background-color,border-color,box-shadow,transform] duration-(--duration-ui) ease-out"
            >
              {roomlayoutCopy.editLayout}
            </Link>
          )}
        </div>
      )}
      {failure}
      {body}
      {notice}
      {view?.truncated && (
        <p role="status" className="text-label font-semibold text-text-secondary">
          {roomlayoutCopy.truncated(LAYOUT_LIMITS.seats)}
        </p>
      )}
      {view && view.unplaced.length > 0 && (
        <p role="status" className="text-label font-semibold text-text-secondary">
          {roomlayoutCopy.unplacedNote(view.unplaced.length)}
        </p>
      )}
    </Card>
  );
}
