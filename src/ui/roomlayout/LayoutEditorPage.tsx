"use client";

import { Suspense, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { aiRunParam, roomDetailHref, roomEditorHref } from "@/lib/nav";
import type { ArtImageEntry } from "@/lib/sprites/item-art";
import type { MapView } from "@/lib/sprites/map-view";
import { useList } from "../groups/useList";
import { createMapItemsApi } from "../mapItems/map-items-api";
import { createSeatSetsApi } from "../mapItems/seat-sets-api";
import { createAiSettingsApi } from "../ai-settings/ai-settings-api";
import { useMapItems } from "../mapItems/useMapItems";
import { useApiFetch } from "../auth/api-fetch-context";
import { roomlayoutCopy } from "../copy/roomlayout";
import { createRoomsApi } from "../rooms/rooms-api";
import { useRooms } from "../rooms/useRooms";
import { resolveRoom } from "../seats/seat-view";
import { createSeatsApi } from "../seats/seats-api";
import { useRoomLayout } from "../seats/useRoomLayout";
import { useSession } from "../session";
import { useIsDesktop } from "../useIsDesktop";
import { editorGate } from "./editor-page";
import { EditorGateView } from "./EditorViews";
import { LayoutEditor } from "./LayoutEditor";
import { createPlanImageApi } from "../plan-image/plan-image-api";
import { createLayoutAiApi } from "./layout-ai-api";
import { useAiSetting } from "./useAiSetting";
import { useCatalogImages } from "./useCatalogImages";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="page-library flex flex-col gap-4">
      <h1 className="text-display text-text-primary">{roomlayoutCopy.editor.title}</h1>
      {children}
    </div>
  );
}

/** Mounted for admins on a wide screen only, so nobody else fetches rooms or a layout. */
function AdminEditor({
  roomCode,
  backHref,
  aiRunId,
  onAiHandoverUsed,
}: {
  roomCode: string;
  backHref: string;
  aiRunId: string | null;
  onAiHandoverUsed: () => void;
}) {
  const apiFetch = useApiFetch();
  const roomsApi = useMemo(() => createRoomsApi(apiFetch), [apiFetch]);
  const seatsApi = useMemo(() => createSeatsApi(apiFetch), [apiFetch]);
  const mapItemsApi = useMemo(() => createMapItemsApi(apiFetch), [apiFetch]);
  const palette = useMapItems(mapItemsApi);
  const aiApi = useMemo(() => createLayoutAiApi(apiFetch), [apiFetch]);
  const planImageApi = useMemo(() => createPlanImageApi(apiFetch), [apiFetch]);
  const aiSettingsApi = useMemo(() => createAiSettingsApi(apiFetch), [apiFetch]);
  const aiSetting = useAiSetting(aiSettingsApi);
  const seatSetsApi = useMemo(() => createSeatSetsApi(apiFetch), [apiFetch]);
  const seatSets = useList(seatSetsApi.list);
  const rooms = useRooms(roomsApi);
  const resolution = resolveRoom(rooms, roomCode);
  const roomId = resolution.kind === "found" ? resolution.room.id : null;
  const map = useRoomLayout(seatsApi, roomId);
  const [editorArt, setEditorArt] = useState<readonly ArtImageEntry[]>([]);
  const catalogImages = useCatalogImages(map.state.view?.seatDevices, editorArt);
  const gate = editorGate({
    tier: "admin",
    isDesktop: true,
    resolution,
    load: roomId === null ? null : map.state,
  });

  // A new view object (first load, Reload) remounts the editor so the draft is rebuilt.
  const seen = useRef<{ view: MapView | null; n: number }>({ view: null, n: 0 });
  if (seen.current.view !== map.state.view) {
    seen.current = { view: map.state.view, n: seen.current.n + 1 };
  }

  if (gate === "ready" && map.state.view !== null && roomId !== null) {
    return (
      <LayoutEditor
        key={seen.current.n}
        view={map.state.view}
        roomId={roomId}
        roomCode={roomCode}
        lobby={resolution.kind === "found" && resolution.room.lobby}
        seatsApi={seatsApi}
        aiApi={aiApi}
        planImageApi={planImageApi}
        aiSetting={aiSetting}
        palette={palette}
        seatSets={seatSets}
        catalogImages={catalogImages}
        onReload={() => map.reload()}
        onArtEntries={setEditorArt}
        aiRunId={aiRunId}
        onAiHandoverUsed={onAiHandoverUsed}
      />
    );
  }
  if (gate === "ready") return null;
  return (
    <EditorGateView
      gate={gate}
      backHref={gate === "missing" ? "/rooms" : backHref}
      onRetry={() => {
        if (resolution.kind === "error") void rooms.reload();
        else void map.reload();
      }}
    />
  );
}

/** The floor plan run handed over by "New room from floor plan" (`?ai=`), read once and removed from the URL. */
function AdminEditorWithHandover({ roomCode, backHref }: { roomCode: string; backHref: string }) {
  const router = useRouter();
  const aiRunId = aiRunParam(useSearchParams().get("ai"));
  return (
    <AdminEditor
      roomCode={roomCode}
      backHref={backHref}
      aiRunId={aiRunId}
      onAiHandoverUsed={() => {
        if (aiRunId) router.replace(roomEditorHref(roomCode), { scroll: false });
      }}
    />
  );
}

/** `/rooms/<code>/edit`: the layout editor for admins; every other case shows a short state. */
export function LayoutEditorPage({ roomCode }: { roomCode: string }) {
  const tier = useSession()?.tier;
  const isDesktop = useIsDesktop();
  const backHref = roomDetailHref(roomCode) ?? "/rooms";
  const early = editorGate({ tier, isDesktop, resolution: null, load: null });
  return (
    <Shell>
      {early === "loading" ? (
        <Suspense fallback={null}>
          <AdminEditorWithHandover roomCode={roomCode} backHref={backHref} />
        </Suspense>
      ) : (
        <EditorGateView gate={early as Exclude<typeof early, "ready">} backHref={backHref} />
      )}
    </Shell>
  );
}
