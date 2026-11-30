"use client";

import { useState } from "react";
import type { Zoom } from "@/lib/sprites/layout";
import { ZOOM_MIN } from "@/lib/sprites/zoom";
import { RoomMap } from "@/ui/roomlayout";
import { DEMO_DEVICES, DEMO_FIXTURE_MARKER, DEMO_LAYOUT, DEMO_VIEWS } from "./fixture";

/** Dev-only room map demo (SIM-024.1): fixture data, no API. */
export function RoomMapDemo() {
  const [zoom, setZoom] = useState<Zoom>(ZOOM_MIN);
  return (
    <main className="space-y-4 p-4" data-demo-fixture={DEMO_FIXTURE_MARKER}>
      <RoomMap
        layout={DEMO_LAYOUT}
        seatViews={DEMO_VIEWS}
        seatDevices={DEMO_DEVICES}
        zoom={zoom}
        onZoom={setZoom}
      />
    </main>
  );
}
