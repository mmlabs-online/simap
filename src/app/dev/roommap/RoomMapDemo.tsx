"use client";

import { useState } from "react";
import type { Zoom } from "@/lib/sprites/layout";
import { ZOOM_MIN } from "@/lib/sprites/zoom";
import { ApiFetchProvider } from "@/ui/auth/api-fetch-context";
import { RoomMap } from "@/ui/roomlayout";
import { DEMO_DEVICES, DEMO_FIXTURE_MARKER, DEMO_LAYOUT, DEMO_VIEWS } from "./fixture";

// The map reads uploaded wardrobe art through `apiFetch`; the demo has no API and no uploaded art.
const noApi = () => Promise.resolve(new Response(null, { status: 404 }));

/** Dev-only room map demo (SIM-024.1): fixture data, no API. */
export function RoomMapDemo() {
  const [zoom, setZoom] = useState<Zoom>(ZOOM_MIN);
  return (
    <main className="space-y-4 p-4" data-demo-fixture={DEMO_FIXTURE_MARKER}>
      <ApiFetchProvider value={noApi}>
        <RoomMap
          layout={DEMO_LAYOUT}
          seatViews={DEMO_VIEWS}
          seatDevices={DEMO_DEVICES}
          zoom={zoom}
          onZoom={setZoom}
        />
      </ApiFetchProvider>
    </main>
  );
}
