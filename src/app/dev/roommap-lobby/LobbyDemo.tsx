"use client";

import { useMemo, useState } from "react";
import type { Zoom } from "@/lib/sprites/layout";
import { ApiFetchProvider } from "@/ui/auth/api-fetch-context";
import { RoomMap } from "@/ui/roomlayout";
import { DEMO_FIXTURE_MARKER } from "../roommap/fixture";
import { LOBBY_LAYOUT, LOBBY_NAMES, lobbyIds } from "./lobby-fixture";

/**
 * Dev-only lobby map (SIM-229.3, PRE-16): the real map with seatless members at their spawn tiles, one chat bubble
 * and one emote, one member standing away from the door, pets on the first three. "Check in" adds a member (a walk-in), "Check out" removes
 * the one standing away (a walk-out from where it stands). Fixture data, no API.
 */
// SIM-248: members 1-3 wear a pet (the second a Butterfly), by index; the fourth has none.
const PETS = ["pet.cat_orange", "pet.butterfly", "pet.shiba"];
// The map reads uploaded wardrobe art through `apiFetch`; the demo has no API and no uploaded art.
const noApi = () => Promise.resolve(new Response(null, { status: 404 }));

export function LobbyDemo() {
  const ids = useMemo(lobbyIds, []);
  const [zoom, setZoom] = useState<Zoom>(2);
  const [count, setCount] = useState(2);
  const [gone, setGone] = useState(0);
  const members = ids.slice(gone, count).map((id) => ({
    memberId: id,
    name: LOBBY_NAMES[ids.indexOf(id)],
    who: { seed: id, look: null, ...(PETS[ids.indexOf(id)] ? { pet: PETS[ids.indexOf(id)] } : {}) },
    status: null,
    ...(id === ids[1] ? { bubble: { text: "Chào buổi sáng!", image: false } } : {}),
    ...(id === ids[0] ? { emote: { emote: "wave" as const, seq: 1, startedAt: Date.now() } } : {}),
  }));
  return (
    <main className="space-y-3 p-4" data-demo-fixture={DEMO_FIXTURE_MARKER}>
      <div className="flex items-center gap-3 font-mono text-sm">
        {[1, 2].map((z) => (
          <button
            key={z}
            type="button"
            aria-pressed={zoom === z}
            className="rounded border px-2 py-1 aria-pressed:bg-slate-200"
            onClick={() => setZoom(z)}
          >
            {z}x
          </button>
        ))}
        <button
          type="button"
          className="rounded border px-2 py-1"
          disabled={count >= ids.length}
          onClick={() => setCount((c) => c + 1)}
        >
          {"Check in one more"}
        </button>
        <button
          type="button"
          className="rounded border px-2 py-1"
          disabled={gone >= count}
          onClick={() => setGone((g) => g + 1)}
        >
          {"Check out"}
        </button>
      </div>
      <ApiFetchProvider value={noApi}>
        <RoomMap
          layout={LOBBY_LAYOUT}
          seatViews={{}}
          items={[]}
          zoom={zoom}
          presenceView={{
            roomId: "lobby-demo",
            presence: {},
            openTags: [],
            onOpenTag: () => {},
            busy: false,
            focusSeat: null,
            lobby: members,
            // The first member stands away from the door; the rest are at their spawn tiles.
            positions: { [ids[0]]: { x: 5, y: 5, sit: false } },
          }}
        />
      </ApiFetchProvider>
    </main>
  );
}
