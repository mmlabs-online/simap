"use client";

import type { SeatBubble } from "@/lib/chat/bubbles";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { focusMapMember, focusMapSeat } from "./focus-map-seat";
import { catalogSpecs, registrySpecs } from "@/lib/sprites/item-spec";
import type { PresenceStatus } from "@/lib/presence/status";
import type { SeatPresence } from "@/lib/presence/seat-presence";
import {
  type LayoutItem,
  type RoomLayout,
  type SeatDevice,
  type SeatView,
  type Zoom,
} from "@/lib/sprites/layout";
import type { SeatShapeRef } from "@/lib/seat-sets/shape";
import type { SeatSetArtDto } from "@/lib/seat-sets/types";
import { seatArtBySeat } from "@/lib/sprites/item-art";
import { ambientOn } from "@/lib/sprites/ambient";
import { hasTransition } from "@/lib/sprites/character";
import { idleOn } from "@/lib/sprites/idle";
import { waveEmotes, wavesFrom, type Wave } from "@/lib/sprites/wave";
import { centreScroll, followScroll } from "@/lib/sprites/camera-follow";
import type { LobbyMember } from "@/lib/presence/home";
import type { SeatEmote } from "@/lib/realtime/emotes";
import type { PositionWrite } from "@/lib/realtime/position-queue";
import { listenerRestTile } from "@/lib/music/falloff";
import { motionFrame, seatLook, type Motion } from "@/lib/sprites/move";
import { remoteWalking, type RemoteTarget } from "@/lib/sprites/remote";
import { followPoints, applyFollow, type ChairSlot, type Follower } from "@/lib/sprites/follow";
import { clickAction, tileAtPoint, type MoveHandle } from "@/lib/sprites/move-input";
import { hiddenPetsOf } from "@/lib/pet-battle/arena-scene";
import { ARENA_HEADROOM, arenaRect, arenaStandTile } from "@/lib/sprites/arena";
import type { Occluder } from "@/lib/sprites/depth";
import { kioskBuyAnchor } from "@/lib/sprites/kiosk";
import { XIDACH_HEADROOM, xidachTableRect } from "@/lib/sprites/xidach";
import { chairClick, chairPeople } from "@/lib/xidach/chairs";
import { chairTags, chairTagSlots, meets, namePlaces } from "@/lib/xidach/name-places";
import { pillWidth } from "@/lib/sprites/tag-layout";
import { presenceCopy } from "../copy/presence";
import { xidachPlaces, type Box } from "@/lib/sprites/xidach-board";
import { cardBoxes, cardOccluders, cardTable } from "@/lib/xidach/table-art";
import type { RoomXidachSnapshot } from "../xidach/useRoomXidach";
import { useXidachScene } from "./useXidachScene";
import {
  tugBoxes,
  tugButtonAt,
  tugFacing,
  tugKeepOut,
  tugPlaces,
  tugScreenKey,
  tugScreensOf,
  type TugPlaces,
} from "@/lib/sprites/tug-board";
import { playMachine, type TugViewer } from "@/lib/tug/map-scene";
import { tugMapCopy } from "../copy/tug";
import type { RoomTugSnapshot } from "../tug/useRoomTug";
import { TugMachines } from "./TugMachines";
import { TugPlayButton } from "./TugPlayButton";
import { useTugScene } from "./useTugScene";
import { XidachAnnouncer, XidachBoard, XidachStateLine } from "./XidachBoard";
import { XidachCards } from "./XidachCards";
import { XidachNames, type ChairName } from "./XidachNames";
import { XidachOverlay } from "./XidachOverlay";
import { ARENA_HEARTS, arenaBoardRect } from "@/lib/sprites/arena-board";
import { buildDrawList, TILE, type Rect } from "@/lib/sprites/placement";
import { tintStyle } from "@/lib/sprites/time-tint";
import { drawPresence, type Who } from "@/lib/sprites/walk";
import {
  offSeatRests,
  petRestOf,
  offSeatSleepers,
  restingPets,
  type PetOwner,
  type PetRests,
} from "@/lib/sprites/pet-follow";
import { uploadedRefsOf } from "@/lib/sprites/worn-sheets";
import { walkGrid, type Tile } from "@/lib/sprites/walk-path";
import {
  ZOOM_MIN,
  allowedZooms,
  canvasSize,
  clampZoom,
  fitZoom,
  screenRect,
  frameInner,
  isZoomLimited,
} from "@/lib/sprites/zoom";
import { Button } from "../Button";
import { roomlayoutCopy } from "../copy/roomlayout";
import { downloadRoomPng } from "./exportPng";
import { useOwnMove, useOwnSync } from "./ownMove";
import { movementCopy } from "../copy/movement";
import { createSceneMove, stageTarget, walkStart, type SceneWorld } from "./sceneMove";
import { useRemoteMoves, useRemoteSync } from "./remoteMove";
import type { CatalogImages } from "./catalog-images";
import { paintRoom } from "./paint";
import { JukeboxOverlay } from "./JukeboxOverlay";
import { ArenaAnnouncer, ArenaBoard, ArenaStateLine } from "./ArenaBoard";
import { ArenaOverlay } from "./ArenaOverlay";
import { useArenaScene, useArenaStage, type ArenaSnapshot } from "./useArenaScene";
import { KioskDisplay, type KioskDisplayData } from "./KioskDisplay";
import { KioskOverlay, kioskBuyLift } from "./KioskOverlay";
import { SeatOverlay } from "./SeatOverlay";
import { SceneOverlay } from "./SceneOverlay";
import { sceneCopy, sceneLabels } from "../copy/scene";
import { scenesOf } from "@/lib/sprites/scene-spots";
import { FollowTags, newFollowStore } from "./FollowTags";
import { applyPetBoxes, newPetStore, PetHearts } from "./PetHearts";
import { petHitBox, staticPetTargets, type PetTarget } from "@/lib/sprites/pet-hit";
import { useAtlas } from "./useAtlas";
import { useReducedMotion } from "./useReducedMotion";
import { useTimeTint } from "./useTimeTint";
import { useWornSheets } from "./useWornSheets";
import { useSceneCast, type SceneCastReader } from "./useSceneCast";
import { useWalks } from "./useWalks";
import { WalkLayer } from "./WalkLayer";
import { MoveCue } from "./MoveCue";
import { MoveMarker } from "./MoveMarker";
import { useKeySteer } from "./useKeySteer";
import { useCameraEase } from "./useCameraEase";
import { useDragPan } from "./useDragPan";
import { useWheelZoom } from "./useWheelZoom";
import { ZoomStepper } from "./ZoomControl";

const CUE_MS = 1200;
/** How long a scene's message (PRE-17) stays. */
const SCENE_MESSAGE_MS = 3000;
/** How long the click-move marker stays (its animation runs 660 ms). */
const MARKER_MS = 700;
const STATUS = "rounded-md border border-divider p-4 text-label font-normal text-text-primary";

/** The loading, error and too-large views of the map. */
export function RoomMapStatus({ status }: { status: "loading" | "error" | "tooLarge" }) {
  if (status === "loading") {
    return (
      <p role="status" className={STATUS}>
        {roomlayoutCopy.loading}
      </p>
    );
  }
  return (
    <p role="alert" className={`${STATUS} border-danger/40`}>
      {status === "tooLarge" ? roomlayoutCopy.tooLarge : roomlayoutCopy.error}
    </p>
  );
}

/** Free movement input of the map (PRE-09); given only while the viewer can steer (checked in to the shown room). */
export type MoveInputProps = {
  /** The own seat; null for a member seatless in a lobby (PRE-16). */
  ownSeatId: string | null;
  /** The own member id: the key of the own lobby character. */
  ownMemberId?: string | null;
  /** Tile keys "x,y" of sit spots others hold (GAME-030); default empty. */
  takenSitSpots?: ReadonlySet<string>;
  /** True while the own character's destination is not its seat ("Sit here" / "Back to my seat" show). */
  onAwayChange: (away: boolean) => void;
  /** One call per walk start of the own character: where it goes now (GAME-032); the page sends it to the server. */
  onDestination?: (w: PositionWrite) => void;
  /** A move that changes nothing (PRE-17): the page drops an ask still waiting. */
  onStay?: (w: PositionWrite) => void;
  /** Asks the server for a scene place (PRE-17); the walk starts with `handle.sceneAccepted`. */
  onAsk?: (tile: Tile, any: boolean) => void;
  /** The member's own xì dách chair in the shown room while they are in its round (GAM-16). */
  ownChair?: Tile | null;
  /** True while there is an own chair and the character is neither on it nor walking to it. */
  onChairAway?: (away: boolean) => void;
  /** The character reached a chair; true: the page announces it (the open sheet), so the map does not. */
  onChairArrival?: () => boolean;
  /** The own entry another tab of the member wrote (OQ-126): the character goes there without a write (GAME-035). */
  ownRemote?: PositionWrite | null;
  /** Place `ownRemote` at once with no walk: the first adoption of a tab that has not written yet (reload, BUG-022). */
  ownRemoteInstant?: boolean;
  /**
   * Where the own character is, for the jukebox volume (PRE-14): per walk frame, and at rest on mount and settle.
   * `null`: steering but no position (no seat spot).
   */
  onListenerTile?: (tile: Tile | null) => void;
  /** The map's controller fills it; null until it mounts, so every intent is a no-op. */
  handle: { current: MoveHandle | null };
};

/** The presence view of the map (PRE-06): present/away, always-visible tags, open tags and a seat to focus. */
/** How long a found seat (PRE-12) stays marked. */

export type PresenceMapProps = {
  /** The room shown; a change of room starts a new baseline for the walk animations (PRE-07). */
  roomId: string;
  /** Undefined until the first room answer: the map draws as today, with tags always on. */
  presence?: Readonly<Record<string, SeatPresence>>;
  /** Seat ids that show an open tag. */
  openTags: readonly string[];
  onOpenTag: (seatId: string) => void;
  busy: boolean;
  /** Seat id to speech bubble (PRE-08); only for members present at their seat. */
  bubbles?: Readonly<Record<string, SeatBubble>>;
  /** Seat id to PRE-10 status (icon in the name tag). */
  statuses?: Readonly<Record<string, PresenceStatus>>;
  /** Seat id to the live emote (PRE-11), over the character; for members present on the map. */
  emotes?: Readonly<Record<string, SeatEmote>>;
  /** Seat id to the winner's confetti (GAM-04); for members present on the map. */
  confetti?: Readonly<Record<string, { drawId: string }>>;
  /** Focus this seat's button and scroll it into view when `n` changes. `flash` (PRE-12) eases the scroll and marks the seat briefly. */
  focusSeat: { code: string; n: number; flash?: boolean } | null;
  /**
   * Other members' characters by member id (GAME-032): drawn walking and standing or sitting away from their seat. Absent
   * until the positions are read; a character first seen away from its seat is placed there with no walk (reload).
   */
  positions?: Readonly<Record<string, RemoteTarget>>;
  /**
   * The seatless members of a lobby (PRE-16), drawn at their spawn tile with a follow tag; absent in a seat room.
   * Drawn only once the layout's catalog `items` are given (the spawn tile needs the same grid as the server's).
   */
  lobby?: readonly (LobbyMember & { bubble?: SeatBubble; emote?: SeatEmote })[];
  /** Centre the map on this lobby member's character and flash its tag when `n` changes (PRE-06). */
  focusMember?: { memberId: string; n: number } | null;
  /** Click and arrow-key movement of the own character; absent for everyone who cannot move (PRE-09). */
  move?: MoveInputProps;
  /** Filled by the map while mounted: reads the scene and who is on it (PRE-17). */
  sceneCast?: { current: SceneCastReader | null };
  /** The key of the place the own character has reached in the scene; null when it has none (PRE-17). */
  onScenePlace?: (key: string | null) => void;
  /** The jukebox button on the map (PRE-14): `playing` switches its drawn state, `onOpen` opens the music panel. */
  jukebox?: { playing: boolean; onOpen: () => void };
  /** The SiLoteri kiosk button on the map (GAM-04): present only in the kiosk's room; `onOpen` opens the panel. */
  kiosk?: {
    onOpen: () => void;
    display?: KioskDisplayData | null;
    /** The Buy button above the kiosk (GAM-04): set only for the near, checked-in member's own screen. */
    buy?: { onBuy: () => void; lifted: boolean };
  };
  /**
   * The pet arena of the shown room (GAM-09): `button` is null when the member's own screen shows none; `lift` keeps
   * the button clear of what floats above the arena.
   */
  arena?: {
    button: "battle" | "accept" | "go" | null;
    onPress: () => void;
    lift?: number;
    /** The read of this room's arena (GAM-11): its challenge or match is shown to every viewer of the map. */
    snapshot?: ArenaSnapshot | null;
  };
  /**
   * The xì dách table of the shown room (GAM-16): `button` is null when the member's own screen shows none. The read
   * shows its round to every viewer of the map.
   */
  xidach?: {
    button: "open" | "join" | null;
    onPress: () => void;
    snapshot: RoomXidachSnapshot | null;
  };
  /**
   * The tug-of-war read of the shown room (GAM-21): who is on its machines and who just won. With a `viewer` near a free
   * machine the **Play** button shows on it; `onPlay` gets that machine's tile.
   */
  tug?: {
    snapshot: RoomTugSnapshot | null;
    viewer?: TugViewer | null;
    onPlay?: (machine: { x: number; y: number }) => void;
  };
};

type Props = {
  layout: RoomLayout;
  seatViews: Record<string, SeatView>;
  seatDevices?: Record<string, SeatDevice[]>;
  zoom: number;
  /** Shows the zoom buttons when given. */
  onZoom?: (zoom: Zoom) => void;
  onSelect?: (seatCode: string) => void;
  /** Catalog device images from `useCatalogImages`; without it every catalog image draws as the placeholder. */
  catalogImages?: CatalogImages;
  /** The layout's catalog rows (`LayoutResponse.items`); without them every item draws its built-in frame. */
  items?: readonly LayoutItem[];
  /** Seat id to its set's shape (`LayoutResponse.seatShapes`); a seat without an entry is Standard. */
  seatShapes?: Readonly<Record<string, SeatShapeRef>>;
  /** Art of the sets the seats use (`LayoutResponse.seatSetArt`); drawn before the item's art. */
  seatSetArt?: Readonly<Record<string, SeatSetArtDto>>;
  /** The check-in presence view; without it the map is as on the room page. */
  presenceView?: PresenceMapProps;
  /** From `lg`: grow to the parent's height (a flex column) and scroll inside, instead of the 70vh cap. */
  fill?: boolean;
  /** Where the `- x1.0 +` stepper sits: above the map, or over its bottom-left corner. */
  zoomPlacement?: "above" | "corner";
  /** The lowest zoom level (default 1.0; the check-in view goes lower, D91). */
  minZoom?: Zoom;
  /**
   * When given, the map is pending its fit: the frame renders an empty stage, is measured once before paint and
   * this is called with the fit zoom (null when it cannot be measured). Never re-measured on resize (D91).
   */
  onFit?: (zoom: Zoom | null) => void;
  /** The room code: shows a "Capture" button under the map that downloads `<exportName>.png` (check-in). */
  exportName?: string;
  /** Extra controls beside the Capture button; they render only where that button does. */
  mapActions?: ReactNode;
  /** Drawn over the map's top-right corner (the mute button, PRE-13), clear of the zoom stepper at the bottom left. */
  topRight?: ReactNode;
  /** Drawn over the map's bottom-right corner, above the cover (the lights button, D211). */
  bottomRight?: ReactNode;
  /** The place of the xì dách panel over the map (GAM-16), after the lightbulb in tab order; gone under the cover. */
  panelSlot?: ReactNode;
  /** Covers the scroll area while set (the fake terminal, D211); the map stays mounted and `inert`. */
  cover?: ReactNode;
};

const NO_OCCLUDERS: readonly Occluder[] = [];
const NO_TUG_PLACES: TugPlaces = { labels: [], wins: [] };

/** Canvas art plus an HTML seat overlay. Loads `/sprites/office.png|json`; a bad atlas shows an error view. */
export function RoomMap({
  layout,
  seatViews,
  seatDevices,
  zoom,
  onZoom,
  onSelect,
  catalogImages,
  items,
  seatShapes,
  seatSetArt,
  presenceView,
  fill = false,
  zoomPlacement = "above",
  minZoom = ZOOM_MIN,
  onFit,
  exportName,
  mapActions,
  topRight,
  bottomRight,
  panelSlot,
  cover,
}: Props) {
  const { atlas: office, failed, setFailed } = useAtlas();
  const lobby = presenceView?.lobby;
  // GAM-11: the challenge or match on this room's arena. A fighter may have no seat or lobby character here, so the
  // sheets of their uploaded pets are asked for too.
  const snapshot = presenceView?.arena?.snapshot ?? null;
  const scene = useArenaScene(snapshot);
  const fighterPets = !scene
    ? ""
    : (scene.kind === "open"
        ? [scene.challenger.pet.key]
        : [scene.fighters.challenger.pet.key, scene.fighters.opponent.pet.key]
      ).join("|");
  const refs = useMemo(
    () =>
      uploadedRefsOf(
        [
          ...Object.values(seatViews).map((v) => v.character),
          ...(lobby ?? []).map((m) => m.who.character),
        ],
        [
          ...Object.values(seatViews).map((v) => v.pet),
          ...(lobby ?? []).map((m) => m.who.pet),
          ...fighterPets.split("|"),
        ],
      ),
    [seatViews, lobby, fighterPets],
  );
  const atlas = useWornSheets(office, refs);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const presence = presenceView?.presence;
  const focusSeat = presenceView?.focusSeat ?? null;

  const reduced = useReducedMotion();
  const tint = useTimeTint();
  // One item spec lookup from the catalog read, for the walk grid and the draw list.
  const specs = useMemo(() => catalogSpecs(items ?? [], registrySpecs), [items]);
  const grid = useMemo(
    () => (presenceView ? walkGrid(layout, specs, seatShapes) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [layout, specs, seatShapes, presenceView !== undefined],
  );
  const move = presenceView?.move;
  // PRE-17: the room's scene items, on the check-in map only.
  const scenes = useMemo(
    () => (presenceView ? scenesOf(layout.fixtures, specs) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [layout, specs, presenceView !== undefined],
  );
  const labels = useMemo(() => sceneLabels(scenes), [scenes]);
  // PRE-16: the lobby members by member id; none before the catalog items are read (no spawn from a different grid).
  const lobbyKey = JSON.stringify((lobby ?? []).map((m) => [m.memberId, m.who]));
  const lobbyMap = useMemo(
    () =>
      lobby && items !== undefined
        ? new Map<string, Who>(lobby.map((m) => [m.memberId, m.who]))
        : undefined,
    // Keyed by value: a new array with the same members and looks changes nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lobbyKey, items !== undefined],
  );
  const lobbyOwnId = lobbyMap ? (move?.ownMemberId ?? null) : null;
  const transition = hasTransition(atlas?.manifest);
  // GAME-041: the pets' rest tiles from the draw list (built below, after the walks), held by value so a presence-driven
  // rebuild that moves no pet changes nothing. The walks and the own and remote movers read it as of their last sync.
  const [petRests, setPetRests] = useState<PetRests | undefined>(undefined);
  // The planners read the rest tiles of the current render through this ref (assigned once the draw list is built), so a
  // seat reassignment and its presence change that arrive in one commit use the new seat's pet rest, not the last sync's.
  const petRestsRef = useRef<PetRests | undefined>(undefined);
  const getPetRests = useCallback(() => petRestsRef.current, []);
  // GAM-16: what a chair told the member, until their next move. `n` counts, so a repeat is announced again.
  const [chairNote, setChairNote] = useState<{ text: string | null; n: number }>({
    text: null,
    n: 0,
  });
  const sayChair = useCallback(
    (text: string | null) => setChairNote((c) => ({ text, n: c.n + 1 })),
    [],
  );
  const own = useOwnMove(
    (away) => presenceView?.move?.onAwayChange(away),
    (w) => {
      sayChair(null);
      presenceView?.move?.onDestination?.(w);
    },
    (w) => presenceView?.move?.onStay?.(w),
    () => presenceView?.move?.onChairArrival?.() ?? false,
  );
  const ownMotion = own.snap.motion;
  const ownChair = move?.ownChair ? `${move.ownChair.x},${move.ownChair.y}` : null;
  const ownChairRef = useRef(ownChair);
  ownChairRef.current = ownChair;
  const chairAway =
    ownChair !== null &&
    ownMotion !== null &&
    !(
      ownMotion.rest.kind === "sit" &&
      `${ownMotion.rest.tile.x},${ownMotion.rest.tile.y}` === ownChair
    );
  const onChairAway = move?.onChairAway;
  useEffect(() => {
    onChairAway?.(chairAway);
    // Only a change is reported.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chairAway]);
  useEffect(() => sayChair(null), [presenceView?.roomId, sayChair]);
  // The own character's rest tile (or seat spot) reaches the jukebox volume on mount, settle and layout revalidation.
  const listenerCb = useRef(move?.onListenerTile);
  listenerCb.current = move?.onListenerTile;
  useLayoutEffect(() => {
    if (!move || !grid || ownMotion?.walk) return;
    listenerCb.current?.(listenerRestTile(ownMotion, grid.spots, move.ownSeatId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownMotion, grid, move?.ownSeatId]);
  const remote = useRemoteMoves();
  const remoteList = useMemo(() => [...remote.motions.values()], [remote.motions]);
  // GAME-041.1: every own and remote character with a pet that rests off its seat takes part in the off-seat allocation.
  const restOwners = [ownMotion, ...remoteList].filter(
    (m): m is Motion => m != null && !!m.who.pet && petRestOf(m).kind !== "seat",
  );
  const petOwnersRef = useRef<readonly PetOwner[]>(restOwners);
  petOwnersRef.current = restOwners;
  const getPetOwners = useCallback(() => petOwnersRef.current, []);
  const ownersKey = JSON.stringify(restOwners.map((m) => [m.who.seed, m.who.pet, petRestOf(m)]));
  const offSeat = useMemo(
    () => (grid ? offSeatRests(restOwners, grid, petRests) : undefined),
    // Keyed by value: a new motion object with the same destinations allocates nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ownersKey, grid, petRests],
  );
  const sleepKey = JSON.stringify(
    restOwners.filter((m) => m.rest.kind === "sit" && m.walk === null).map((m) => m.who.seed),
  );
  const sleepers = useMemo(
    () => (offSeat ? offSeatSleepers(restOwners, offSeat) : []),
    // The sleepers change only with the allocation or the set of owners sitting still.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [offSeat, sleepKey],
  );
  const {
    walks,
    hidden: walkHidden,
    finish,
  } = useWalks({
    roomId: presenceView?.roomId ?? "",
    layout,
    presence,
    seatViews,
    lobby: lobbyMap,
    grid,
    reduced,
    transition,
    own: own.store,
    petRests,
    getPetRests,
    ownWalking: ownMotion?.walk != null,
    remote: remote.store,
    remoteWalking: remoteWalking(remote.motions),
  });
  const codes = useMemo(
    () => Object.fromEntries(layout.seats.map((seat) => [seat.id, seat.code])),
    [layout],
  );
  // After useWalks: its presence intents of the own seat are handled before a reset can drop the motion.
  useOwnSync(own.store, {
    roomId: presenceView?.roomId ?? "",
    ownSeatId: move?.ownSeatId ?? null,
    ownMemberId: lobbyOwnId,
    lobbyWho: (lobbyOwnId !== null && lobbyMap?.get(lobbyOwnId)) || null,
    views: seatViews,
    presence,
    grid,
    takenSitSpots: move?.takenSitSpots,
    ownChair,
    reduced,
    transition,
    codes,
    petRests,
    getPetRests,
    getPetOwners,
  });
  // GAME-035: another tab's move of the own character; keyed by value, so a read with the same answer does nothing.
  const ownRemoteKey = JSON.stringify([move?.ownRemote ?? null, move?.ownRemoteInstant ?? false]);
  useLayoutEffect(() => {
    const w = move?.ownRemote;
    if (w) own.store.adoptRemote(w, { instant: move?.ownRemoteInstant });
    // The write is read as of its key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [own.store, ownRemoteKey]);
  useRemoteSync(remote.store, {
    roomId: presenceView?.roomId ?? "",
    targets: presenceView?.positions ?? null,
    presence,
    views: seatViews,
    lobby: lobbyMap,
    ownMemberId: lobbyOwnId,
    grid,
    reduced,
    transition,
    busy: walks.length,
    petRests,
    getPetRests,
    getPetOwners,
  });
  const [sceneMessage, setSceneMessage] = useState<{
    scene: string;
    text: string;
    n: number;
  } | null>(null);
  const saySceneText = useCallback(
    (scene: string, text: string) => setSceneMessage((m) => ({ scene, text, n: (m?.n ?? 0) + 1 })),
    [],
  );
  useEffect(() => {
    if (!sceneMessage) return;
    const t = setTimeout(() => setSceneMessage(null), SCENE_MESSAGE_MS);
    return () => clearTimeout(t);
  }, [sceneMessage]);
  const handle = move?.handle;
  const [cue, setCue] = useState<{ tile: Tile; n: number; label?: string } | null>(null);
  // The destination marker of an accepted click move; `n` restarts its animation on a repeated click.
  const [marker, setMarker] = useState<{ tile: Tile; n: number } | null>(null);
  // PRE-17: the scene flow reads the latest map through this ref, so the handle is not re-filled on every redraw.
  const sceneWorld = useRef<SceneWorld>({ grid: null, canMove: false, ownSeatId: null });
  sceneWorld.current = {
    grid,
    canMove: move !== undefined,
    ownSeatId: move?.ownSeatId ?? null,
    taken: move?.takenSitSpots,
    onAsk: move?.onAsk,
    onStay: move?.onStay,
    textOf: (id) => {
      const scene = scenes.find((s) => s.id === id);
      return scene && sceneCopy[scene.key];
    },
  };
  const sceneMove = useMemo(
    () =>
      createSceneMove({
        read: () => sceneWorld.current,
        store: own.store,
        now: () => performance.now(),
        cue: (tile, label) => setCue((c) => ({ tile, n: (c?.n ?? 0) + 1, label })),
        say: saySceneText,
      }),
    [own.store, saySceneText],
  );
  const toChair = useCallback(
    (tile: Tile) => {
      sayChair(null);
      const out = own.store.toChair(tile);
      if (!out.ok && out.reason === "unreachable")
        setCue((c) => ({ tile, n: (c?.n ?? 0) + 1, label: movementCopy.cantReachChair }));
      return out;
    },
    [own.store, sayChair],
  );
  useEffect(() => {
    if (!handle) return;
    handle.current = {
      intent: own.store.intent,
      toChair,
      chairRefused: (spot) => {
        sceneMove.chairRefused(spot);
        const mine = ownChairRef.current;
        sayChair(
          mine !== null && mine !== `${spot.x},${spot.y}`
            ? movementCopy.otherChair
            : movementCopy.chairsForPlayers,
        );
      },
      displaced: () => sayChair(movementCopy.chairTaken),
      goNear: (rect, avoid) => {
        const w = sceneWorld.current;
        const from = walkStart(w, own.store);
        if (!w.grid || !from) return { ok: false, reason: "not_ready" };
        const who = { ownSeatId: w.ownSeatId, takenSitSpots: w.taken };
        const tile = arenaStandTile(w.grid, rect, from, avoid, who);
        if (!tile) return { ok: false, reason: "no_spot" };
        return own.store.intent({ kind: "goto", tile }).ok
          ? { ok: true, tile }
          : { ok: false, reason: "not_ready" };
      },
      spotTaken: sceneMove.spotTaken,
      sceneAccepted: sceneMove.sceneAccepted,
      sceneRefused: sceneMove.sceneRefused,
    };
    return () => {
      handle.current = null;
    };
  }, [handle, own.store, sceneMove, toChair, sayChair]);
  // A walk into a seat or out of the room draws the seat away; a character off its seat leaves it vacant (empty chair,
  // monitor on) and its tag and bubble follow the character (PRE-06). Keyed by value so a settled remote walk that
  // changes nothing for the static layer does not rebuild the draw list.
  const ownLook = seatLook(ownMotion);
  const looks = [ownLook, ...[...remote.motions.values()].map(seatLook)].flatMap((l) =>
    l ? [l] : [],
  );
  const awayKey = looks
    .filter((l) => l.look === "away")
    .map((l) => l.seat)
    .sort()
    .join("|");
  const vacantKey = looks
    .filter((l) => l.look === "vacant")
    .map((l) => l.seat)
    .sort()
    .join("|");
  const hidden = useMemo(
    () => new Set([...walkHidden, ...(awayKey ? awayKey.split("|") : [])]),
    [walkHidden, awayKey],
  );
  const vacant = useMemo(
    () =>
      new Set(
        (vacantKey ? vacantKey.split("|") : []).filter(
          (seat) => presence?.[seat] === "present" && !hidden.has(seat),
        ),
      ),
    [vacantKey, presence, hidden],
  );
  // The static layer shows a character walking in as away until it has sat down.
  const drawn = useMemo(() => drawPresence(presence, hidden, vacant), [presence, hidden, vacant]);
  const followStore = useRef(newFollowStore());
  const petStore = useRef(newPetStore());

  const [idleFailed, setIdleFailed] = useState(false);
  const idleEnabled = idleOn({
    presenceView: presenceView !== undefined,
    reduced,
    failed: idleFailed,
  });

  const [ambientFailed, setAmbientFailed] = useState(false);
  const ambientEnabled = ambientOn({
    presenceView: presenceView !== undefined,
    reduced,
    failed: ambientFailed,
  });

  // SIM-090.2: live `wave` emotes by seat id, or member id in a lobby (SIM-249); the start is latched per `seq` so a re-read does not restart the wave.
  const waveRef = useRef<Map<string, Wave>>(new Map());
  const emotes = presenceView?.emotes;
  const waves = useMemo(
    () =>
      (waveRef.current = wavesFrom(
        waveEmotes(emotes, lobby),
        waveRef.current,
        reduced,
        Date.now(),
        performance.now(),
      )),
    [emotes, lobby, reduced],
  );
  // Only the static layer draws a still wave frame (idle overlay off); the key keeps the draw list stable otherwise.
  // Seats only: a lobby character is never in the static layer.
  const wavingKey = idleEnabled
    ? ""
    : [...waves.keys()]
        .filter((k) => emotes?.[k])
        .sort()
        .join("|");
  const waving = useMemo(
    () => (wavingKey === "" ? undefined : new Set(wavingKey.split("|"))),
    [wavingKey],
  );

  const fitting = onFit !== undefined;

  // GAM-11: while a match is on the arena the fighters' normal pets are hidden; they return as soon as it is not.
  const arenaTiles = useMemo(
    () => (presenceView?.arena ? arenaRect(layout.fixtures, specs) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [layout, specs, presenceView?.arena !== undefined],
  );
  const [arenaFailed, setArenaFailed] = useState(false);
  const shownScene = arenaTiles && scene?.roomId === presenceView?.roomId ? scene : null;
  const hiddenPetKey = [
    ...hiddenPetsOf(scene, {
      arena: arenaTiles !== null,
      roomId: presenceView?.roomId,
      failed: arenaFailed,
    }),
  ].join("|");
  const hiddenPets = useMemo(
    () => new Set(hiddenPetKey === "" ? [] : hiddenPetKey.split("|")),
    [hiddenPetKey],
  );
  // Only the static layer draws the pets of seated members while idle animation is off.
  const staticHiddenKey = idleEnabled ? "" : hiddenPetKey;
  const staticHidden = useMemo(
    () => (staticHiddenKey === "" ? undefined : new Set(staticHiddenKey.split("|"))),
    [staticHiddenKey],
  );
  const clock = snapshot?.clock;
  // The arena's footprint in room px.
  const arenaPx = useMemo(
    () =>
      arenaTiles && {
        x: arenaTiles.tileX * TILE,
        y: arenaTiles.tileY * TILE,
        w: arenaTiles.w * TILE,
        h: arenaTiles.h * TILE,
      },
    [arenaTiles],
  );
  // The hearts keep the round's instant even when the canvas cannot paint the pets.
  const stage = useArenaStage(shownScene, arenaPx, clock);
  useSceneCast({
    reader: presenceView?.sceneCast,
    onPlace: presenceView?.onScenePlace,
    roomId: presenceView?.roomId ?? "",
    layout,
    specs,
    items,
    atlas,
    images: catalogImages,
    grid,
    scenes,
    canMove: move !== undefined,
    own: ownMotion,
    others: remoteList,
    offSeat,
    hiddenPets,
    seatViews,
    lobby,
  });

  const seatArt = useMemo(
    () => seatArtBySeat(seatShapes ?? {}, seatSetArt),
    [seatShapes, seatSetArt],
  );
  const jukeboxPlaying = presenceView?.jukebox?.playing;
  const kioskOn = presenceView?.kiosk !== undefined;
  const arenaOn = presenceView?.arena !== undefined;
  // GAM-16: the round at this room's table; a read of another room is never drawn.
  const xidach = presenceView?.xidach;
  const tableRead =
    xidach?.snapshot && xidach.snapshot.roomId === presenceView?.roomId ? xidach.snapshot : null;
  const tableScene = useXidachScene(tableRead);
  const tableOn = xidach !== undefined;
  // GAM-21: the machines of this room; a read of another room is never drawn.
  const tug = presenceView?.tug;
  const tugRead = tug?.snapshot?.roomId === presenceView?.roomId ? (tug?.snapshot ?? null) : null;
  const tugScene = useTugScene(tugRead);
  const tugKey = tugScreenKey(tugScene);
  const tugScreens = useMemo(() => tugScreensOf(tugKey), [tugKey]);
  const tugOn = tug !== undefined;
  const machines = useMemo(
    () => (tugOn ? tugBoxes(layout.fixtures, specs) : []),
    [layout, specs, tugOn],
  );
  const play =
    tug?.viewer && tug.onPlay && tugRead && tugScene
      ? playMachine({ state: tugRead.state, scene: tugScene, machines, viewer: tug.viewer })
      : null;
  const tablePx = useMemo(() => {
    const t = tableOn ? xidachTableRect(layout.fixtures, specs) : null;
    return t && { x: t.tileX * TILE, y: t.tileY * TILE, w: t.w * TILE, h: t.h * TILE };
  }, [layout, specs, tableOn]);
  const list = useMemo(
    () =>
      atlas
        ? buildDrawList(layout, seatViews, atlas.manifest, seatDevices, catalogImages?.ready, {
            items,
            specs,
            image: catalogImages?.itemSize,
            presence: drawn,
            idle: idleEnabled,
            ambient: ambientEnabled,
            pets: presenceView !== undefined,
            depth: presenceView !== undefined,
            jukebox: jukeboxPlaying === undefined ? undefined : { playing: jukeboxPlaying },
            kiosk: kioskOn ? true : undefined,
            arena: arenaOn ? true : undefined,
            hiddenPets: staticHidden,
            shapes: seatShapes,
            seatArt,
            setImage: catalogImages?.sizeOf,
            waving,
            tugScreens,
          })
        : null,
    [
      atlas,
      layout,
      seatViews,
      seatDevices,
      items,
      specs,
      seatShapes,
      seatArt,
      drawn,
      idleEnabled,
      ambientEnabled,
      jukeboxPlaying,
      kioskOn,
      arenaOn,
      staticHidden,
      waving,
      tugScreens,
      catalogImages?.version,
    ],
  );
  petRestsRef.current = list?.petRests;
  const petRestKey = JSON.stringify(list?.petRests ?? null);
  useLayoutEffect(() => {
    setPetRests(list?.petRests);
    // Keyed by value: the same rest tiles from another draw list set nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [petRestKey]);
  const pets = useMemo(() => restingPets(list?.pets, sleepers), [list?.pets, sleepers]);
  // A player near their machine is drawn facing it; the stores keep where and how they stand.
  const ownFaced = useMemo(
    () => ownMotion && tugFacing(ownMotion, tugScene, machines),
    [ownMotion, tugScene, machines],
  );
  const remoteFaced = useMemo(
    () => remoteList.map((m) => tugFacing(m, tugScene, machines)),
    [remoteList, tugScene, machines],
  );
  // A character walking behind the table is cut at the cards too.
  const occluders = useMemo(
    () =>
      tableScene && tablePx
        ? [...(list?.occluders ?? []), ...cardOccluders(tableScene, tablePx)]
        : (list?.occluders ?? NO_OCCLUDERS),
    [list?.occluders, tableScene, tablePx],
  );
  const idle = list?.idle ?? [];
  const ambient = list?.ambient ?? [];

  const allowed = useMemo(() => (list ? allowedZooms(list.bounds, minZoom) : []), [list, minZoom]);
  const effective = clampZoom(zoom, allowed);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!atlas || !list || !canvas || effective === null) return;
    if (!paintRoom(canvas, atlas, list, effective, undefined, catalogImages?.source)) {
      setFailed(true);
    }
  }, [atlas, list, effective, setFailed, catalogImages, fitting]);

  const onFitRef = useRef(onFit);
  onFitRef.current = onFit;
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!fitting || !list || !el) return;
    const frame = frameInner({
      clientWidth: el.clientWidth,
      clientHeight: el.clientHeight,
      offsetHeight: el.offsetHeight,
      maxHeight: getComputedStyle(el).maxHeight,
    });
    el.scrollLeft = 0;
    el.scrollTop = 0;
    onFitRef.current?.(fitZoom(list.bounds, frame));
  }, [fitting, list]);

  const { panning, isPanning } = useDragPan(scrollRef, {
    enabled: list !== null && effective !== null && !failed,
  });
  useWheelZoom(scrollRef, {
    zoom: effective ?? 1,
    allowed,
    onZoom: (z) => onZoom?.(z),
    enabled: onZoom !== undefined && list !== null && effective !== null && !failed,
    canStep: () => !isPanning(),
  });
  useCameraEase(scrollRef, stageRef, {
    zoom: effective ?? 1,
    resetKey: `${fitting}:${JSON.stringify(list?.bounds)}`,
    enabled: list !== null && effective !== null && !failed,
    reduced,
    steering: move !== undefined,
  });
  useKeySteer(scrollRef, {
    enabled: move !== undefined && list !== null && effective !== null && !failed,
    onStep: (dir) => {
      own.store.intent({ kind: "step", dir });
    },
    onRelease: () => own.store.release(),
  });

  useEffect(() => {
    if (!cue) return;
    const t = setTimeout(() => setCue(null), CUE_MS);
    return () => clearTimeout(t);
  }, [cue]);
  useEffect(() => {
    if (!marker) return;
    const t = setTimeout(() => setMarker(null), MARKER_MS);
    return () => clearTimeout(t);
  }, [marker]);

  const [exportFailed, setExportFailed] = useState(false);

  const focusMemberN = presenceView?.focusMember?.n;
  const focusMemberId = presenceView?.focusMember?.memberId;
  const focusN = focusSeat?.n;
  const focusCode = focusSeat?.code;
  const focusFlash = focusSeat?.flash === true;
  const shown = list !== null && effective !== null;
  useEffect(() => {
    if (focusCode === undefined || !shown) return;
    const el = stageRef.current?.querySelector<HTMLElement>(
      `[data-map-seat="${CSS.escape(focusCode)}"]`,
    );
    if (!el) return;
    return focusMapSeat(el, {
      flash: focusFlash,
      reduced,
      setTimer: (fn, ms) => window.setTimeout(fn, ms),
      clearTimer: (t) => window.clearTimeout(t),
    });
    // Only a new request (n) moves focus, not a redraw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusN]);

  // PRE-06 / PRE-16: a lobby character has no seat button; the map centres on it and its tag flashes.
  useEffect(() => {
    const frame = scrollRef.current;
    if (focusMemberId === undefined || !shown || !frame || !list || effective === null) return;
    const m =
      focusMemberId === lobbyOwnId && ownMotion?.seatId === null
        ? ownMotion
        : remote.motions.get(focusMemberId);
    const at = m ? motionFrame(m, performance.now()) : null;
    if (!at) return;
    const to = centreScroll(frame, { x: at.x, y: at.y }, list.bounds, effective);
    const tag = stageRef.current?.querySelector<HTMLElement>(
      `[data-follow-tag="${CSS.escape(focusMemberId)}"]`,
    );
    return focusMapMember(frame, tag ?? null, to, {
      reduced,
      setTimer: (fn, ms) => window.setTimeout(fn, ms),
      clearTimer: (t) => window.clearTimeout(t),
    });
    // Only a new request (n) moves the camera, not a redraw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusMemberN]);

  if (failed) return <RoomMapStatus status="error" />;
  if (!atlas || !list) return <RoomMapStatus status="loading" />;

  if (effective === null) return <RoomMapStatus status="tooLarge" />;

  const { w: width, h: height } = canvasSize(list.bounds, effective);
  // A viewer who can walk here can get the button at any moment (**Battle** returns as a match ends), so a match
  // board keeps room for it from the start and does not move.
  const arenaButton = presenceView?.arena?.button ?? null;
  const buttonRoom =
    arenaButton !== null || (shownScene?.kind === "match" && presenceView?.move !== undefined);
  const board =
    shownScene && arenaPx
      ? arenaBoardRect(arenaPx, list.bounds, effective, {
          kind: shownScene.kind,
          button: buttonRoom,
        })
      : null;
  const boardRects = board && [
    { x: board.left, y: board.top, w: board.width, h: board.height },
    ...(board.hearts ? [board.hearts.challenger, board.hearts.opponent] : []).map((p) => ({
      x: p.left,
      y: p.top,
      ...ARENA_HEARTS,
    })),
  ];
  // GAM-16: the table's label and button give way to the arena, the kiosk's Buy button and the jukebox.
  const table = tablePx && tableRead ? tablePx : null;
  const avoid: Box[] = [];
  const tugShows = tugScene !== null && tugScene.busy.length + tugScene.wins.length > 0;
  // The arena's picture, which is not pressed: **Play** may cover a little of it rather than leave its machine.
  let arenaArtBox: Box | null = null;
  if (table || tugShows || play) {
    avoid.push(...(boardRects ?? []));
    if (arenaPx && list.arena) {
      const art = screenRect(
        { ...arenaPx, y: arenaPx.y - ARENA_HEADROOM, h: arenaPx.h + ARENA_HEADROOM },
        list.bounds,
        effective,
      );
      arenaArtBox = { x: art.left, y: art.top, w: art.width, h: art.height };
      avoid.push(arenaArtBox);
      if (arenaButton !== null || buttonRoom) {
        const at = kioskBuyAnchor(list.arena, list.bounds, effective, {
          width: 72,
          height: 44,
          gap: 4,
          lift: Math.max(presenceView?.arena?.lift ?? 0, board?.lift ?? 0),
          headroom: ARENA_HEADROOM,
        });
        avoid.push({ x: at.left, y: at.top, w: 72, h: 44 });
      }
    }
    if (presenceView?.kiosk?.buy && list.kiosk) {
      const at = kioskBuyAnchor(list.kiosk, list.bounds, effective, {
        width: 64,
        height: 44,
        gap: 4,
        lift: kioskBuyLift(presenceView.kiosk.buy.lifted, effective),
      });
      avoid.push({ x: at.left, y: at.top, w: 64, h: 44 });
    }
    if (presenceView?.jukebox && list.jukebox) {
      const at = screenRect(list.jukebox, list.bounds, effective);
      avoid.push({ x: at.left, y: at.top, w: at.width, h: at.height });
    }
  }
  // **Play** stays off what the other things hold; the machines' words and the table stay off it. Where there is room
  // it also keeps off the press areas of the kiosk and the scene items, which move nothing else.
  const playSoft: Box[] = [];
  if (play) {
    for (const r of [presenceView?.kiosk && list.kiosk, ...scenes]) {
      if (!r) continue;
      const at = screenRect(r, list.bounds, effective);
      playSoft.push({ x: at.left, y: at.top, w: at.width, h: at.height });
    }
  }
  const playAt = play
    ? tugButtonAt({
        machine: play,
        machines,
        bounds: list.bounds,
        zoom: effective,
        avoid: avoid.filter((b) => b !== arenaArtBox),
        soft: playSoft,
      })
    : null;
  const playBoxes = playAt ? [playAt] : [];
  avoid.push(...playBoxes);
  const tugShown = tugShows
    ? tugPlaces({
        machines,
        scene: tugScene,
        bounds: list.bounds,
        zoom: effective,
        labelText: (e) => tugMapCopy.label(e.name),
        winText: (w) => tugMapCopy.won(w.name, w.opponent),
        avoid,
        button: playAt,
      })
    : NO_TUG_PLACES;
  const tugLabels = [...tugShown.labels, ...tugShown.wins].map((p) => p.box);
  avoid.push(...tugLabels);
  const lobbyIds = new Set(lobbyMap ? lobby?.map((m) => m.memberId) : []);
  // The characters that are off their seat, with what follows each (PRE-06, PRE-09).
  const followers = presenceView
    ? [
        ...list.seats
          .filter((seat) => vacant.has(seat.id))
          .map((seat) => ({
            id: seat.id,
            name: seatViews[seat.id]?.name ?? roomlayoutCopy.presence.unnamed,
            bubble: presenceView.bubbles?.[seat.id],
            status: presenceView.statuses?.[seat.id],
            emote: presenceView.emotes?.[seat.id],
            confetti: presenceView.confetti?.[seat.id],
          })),
        ...(lobbyMap ? (lobby ?? []) : []).map((m) => ({
          id: m.memberId,
          name: m.name.trim() === "" ? roomlayoutCopy.presence.unnamed : m.name,
          bubble: m.bubble,
          status: m.status ?? undefined,
          emote: m.emote,
          confetti: undefined,
        })),
      ]
    : [];
  // GAM-16: the 7 x 5 set shows a name at each participant's place until they sit, then their own tag round the chair;
  // the tags need only the placed set. It has seven card places.
  const cards = table && cardTable(table);
  const chairSet = tablePx && cardTable(tablePx).large ? tablePx : null;
  const followerById = new Map(followers.map((f) => [f.id, f]));
  const sitters = chairSet
    ? chairPeople(
        ownMotion ? [ownMotion, ...remoteList] : remoteList,
        tableScene ? (tableRead?.state.round ?? null) : null,
      ).filter((p) => followerById.has(p.key))
    : [];
  // Every participant's place, also of the seated: the label keeps off these, so it does not move as they sit.
  const places = table && tableScene ? namePlaces(tableScene, table, list.bounds, effective) : [];
  const sat = new Set(sitters.filter((p) => p.participant).map((p) => p.chair));
  const emptyPlaces = places.filter((n) => !sat.has(n.seat ?? 0));
  const tags = chairSet
    ? chairTags(
        sitters.map((p) => {
          const f = followerById.get(p.key)!;
          return {
            chair: p.chair,
            name: f.name,
            pillW: f.status ? pillWidth(presenceCopy.status.pill[f.status]) : undefined,
          };
        }),
        chairSet,
        list.bounds,
        effective,
        emptyPlaces.map((n) => n.box),
      )
    : [];
  const pills = tags.flatMap((t) => (t.pill ? [t.pill] : []));
  const sitterAt = new Map(sitters.map((p) => [p.chair, p]));
  const chairNames: ChairName[] = [
    // A place name gives way to someone else's tag on the same spot (an upper chair against the top wall).
    ...emptyPlaces
      // A raised name would lie over the face of someone sitting on that very chair from an earlier round.
      .filter((n) => !(n.raised && sitterAt.has(n.seat!)) && !tags.some((t) => meets(t.box, n.box)))
      .map((n) => ({ chair: n.seat ?? 0, name: n.name, box: n.box, grow: n.grow })),
    ...tags.map((t) => ({
      chair: t.chair,
      name: t.name,
      box: t.box,
      grow: t.grow,
      followKey: sitterAt.get(t.chair)!.key,
    })),
  ].sort((a, b) => a.chair - b.chair);
  for (const [i, n] of chairNames.entries())
    if (i > 0 && chairNames[i - 1]!.chair === n.chair) chairNames[i] = { ...n, guest: true };
  // What `FollowTags` does for a chair sitter: no tag of its own, and these boxes for the rest.
  const chairSlots = new Map<string, ChairSlot>(
    sitters.map((p) => {
      const t = tags.find((t) => t.chair === p.chair);
      return [p.key, { tag: t?.box ?? null, pill: t?.pill ?? null }];
    }),
  );
  const onScreen = (r: Rect): Box => {
    const s = screenRect(r, list.bounds, effective);
    return { x: s.left, y: s.top, w: s.width, h: s.height };
  };
  const cardPlaces = table && tableScene ? cardBoxes(table).map(onScreen) : [];
  let setArt: Box | undefined;
  // Room for the tag of every chair, taken or not: the upper ones raise the set, the others are kept off.
  const slots = table && cards?.large ? chairTagSlots(table, list.bounds, effective) : [];
  if (table && cards?.large) {
    const art = onScreen({ ...table, y: table.y - XIDACH_HEADROOM, h: table.h + XIDACH_HEADROOM });
    const y = Math.min(
      art.y,
      ...[...places, ...tags].flatMap((n) => (n.grow === "up" ? [n.box.y] : [])),
      ...slots.slice(0, 3).map((b) => b.y),
      ...pills.map((b) => b.y),
    );
    setArt = { ...art, y, h: art.y + art.h - y };
  }
  // **Join** and **Open a round** show only while no card lies on the table.
  const dealt = tableScene !== null && tableScene.phase !== "betting";
  const tablePlacesShown = table
    ? xidachPlaces(table, list.bounds, effective, {
        label: tableScene !== null,
        // A viewer who can walk here can get the button at any moment, so the label keeps room for it.
        // On the set the dealt cards need that room, and no button can come while they lie there.
        button:
          xidach!.button !== null || (presenceView?.move !== undefined && !(cards?.large && dealt)),
        avoid: [
          ...avoid,
          ...places.filter((n) => n.grow !== "up").map((n) => n.box),
          ...slots.slice(3),
          ...pills,
        ],
        art: setArt,
        cards: cards?.large ? (dealt ? cardPlaces : []) : undefined,
      })
    : null;
  const tableBoxes = [
    ...(tablePlacesShown?.label ? [tablePlacesShown.label] : []),
    ...(tablePlacesShown?.button && xidach?.button ? [tablePlacesShown.button] : []),
  ];
  // A round's boxes go in their own list: a seat tag may go below its head to leave them free.
  // GAM-21: no name tag over the screen of a busy machine; a seat tag may go below its head for that too.
  const screens = tugShows
    ? tugKeepOut(machines, tugShown.labels, tugScene, list.bounds, effective)
    : [];
  // While a round is on the table, no tag is moved onto its cards.
  const onTable = cardPlaces.length > 0;
  const tableObstacles = [
    ...(onTable ? [...tableBoxes, ...cardPlaces] : []),
    ...screens,
    ...tags.map((t) => t.box),
    ...pills,
  ];
  const obstacles = [
    ...(boardRects ?? []),
    ...(onTable ? [] : tableBoxes),
    ...tugLabels,
    ...playBoxes,
  ];
  followStore.current.avoid = {
    boxes: [...tableBoxes, ...tugShown.wins.map((w) => w.box), ...playBoxes],
    over: cardPlaces,
    screens,
    // On the set someone on an open tile can stand right by the cards: their tag goes below the feet.
    cards: cards?.large ? cardPlaces : undefined,
  };
  const corner = zoomPlacement === "corner";
  const onStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!grid) return;
    const r = e.currentTarget.getBoundingClientRect();
    const tile = tileAtPoint(
      { x: e.clientX - r.left, y: e.clientY - r.top },
      { rectWidth: r.width, layoutWidth: width },
      list.bounds,
      effective,
    );
    const insideControl = (e.target as Element).closest("button, a, [role=button]") !== null;
    const canMove = move !== undefined;
    const target = stageTarget({ insideControl, scenes, grid, tile, canMove });
    if (typeof target === "object") return sceneMove.activate(target.id, tile);
    if (!move || target === "none") return;
    sayChair(null);
    // GAM-16: the chairs come first. The own one is a way back; another's moves nobody, unless they sit on it.
    const rest = own.store.get().motion?.rest;
    const chair = chairClick({
      sitSpots: grid.sitSpots,
      tile,
      ownChair: move.ownChair ?? null,
      on: rest?.kind === "sit" ? rest.tile : null,
    });
    if (chair === "own") {
      if (toChair(tile).ok) setMarker({ tile, n: (marker?.n ?? 0) + 1 });
      return;
    }
    if (chair === "others")
      return sayChair(ownChair ? movementCopy.otherChair : movementCopy.chairsForPlayers);
    const a = clickAction({
      grid,
      tile,
      who: { ownSeatId: move.ownSeatId, takenSitSpots: move.takenSitSpots },
      insideControl,
    });
    if (a.kind === "cue") setCue({ tile: a.tile, n: (cue?.n ?? 0) + 1 });
    else if (a.kind === "intent") {
      const out = own.store.intent(a.intent);
      if (!out.ok) setCue({ tile, n: (cue?.n ?? 0) + 1 });
      else setMarker({ tile, n: (marker?.n ?? 0) + 1 });
    }
  };
  const followOwn = (x: number, y: number) => {
    move?.onListenerTile?.({ x, y });
    const el = scrollRef.current;
    if (!el || isPanning()) return;
    const to = followScroll(el, { x, y }, list.bounds, effective);
    if (to) {
      el.scrollLeft = to.left;
      el.scrollTop = to.top;
    }
  };
  // Positions go straight to the elements (no React state per frame).
  const onFollow = (f: readonly Follower[]) => {
    const store = followStore.current;
    store.points = followPoints(
      f.filter((x) => vacant.has(x.seatId) || lobbyIds.has(x.seatId)),
      atlas.manifest,
      list.bounds,
      effective,
      machines.length > 0 || cards?.large === true,
    );
    applyFollow(store.els, store.points, canvasSize(list.bounds, effective), store.avoid);
  };
  // GAME-042: the clickable pets' boxes go straight to their buttons, like the follow tags.
  // Pets drawn on the static canvas (idle animation off) have no WalkLayer painter, so their boxes come from the
  // draw list and are merged with what WalkLayer reports; neither hides the other.
  const boxesOf = (targets: readonly PetTarget[]) =>
    new Map(
      targets.map(
        (t) =>
          [
            t.seatId,
            petHitBox(t.rect, list.bounds, effective, canvasSize(list.bounds, effective)),
          ] as const,
      ),
    );
  const staticRests =
    presenceView && !idleEnabled
      ? Object.values(list.petRests ?? {}).filter(
          (r) => drawn?.[r.seatId] === "present" && !hiddenPets.has(r.memberId),
        )
      : [];
  petStore.current.statics = boxesOf(
    staticPetTargets(
      staticRests,
      atlas.manifest,
      (id) => list.seats.find((s) => s.id === id)?.headY,
    ),
  );
  const onPets = (targets: readonly PetTarget[]) => {
    petStore.current.live = boxesOf(targets);
    applyPetBoxes(petStore.current);
  };
  const ownShown =
    ownMotion !== null &&
    (ownMotion.walk !== null || ownMotion.rest.kind !== "seat" || ownMotion.seatId === null);
  const scroll = (
    <div
      ref={scrollRef}
      role="region"
      tabIndex={0}
      data-map-frame=""
      aria-label={roomlayoutCopy.regionLabel}
      inert={cover ? true : undefined}
      className={`${fill ? "max-h-[70vh] lg:max-h-none lg:min-h-0 lg:flex-1" : "max-h-[70vh]"} isolate overflow-auto overscroll-contain rounded-md border border-divider ${panning ? "cursor-grabbing select-none" : "cursor-grab"}`}
    >
      {fitting ? (
        <div ref={stageRef} className="relative" style={{ width: 0, height: 0 }} />
      ) : (
        <div
          ref={stageRef}
          className="relative"
          style={{ width, height }}
          onClick={move || scenes.length > 0 ? onStageClick : undefined}
        >
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="block"
            style={{ width, height, imageRendering: "pixelated" }}
          />
          {cards && tableScene && (
            <XidachCards
              scene={tableScene}
              table={cards.area}
              line={cards.line}
              large={cards.large}
              bounds={list.bounds}
              zoom={effective}
              atlas={atlas}
              occluders={list.occluders ?? NO_OCCLUDERS}
              images={catalogImages?.source}
              imagesVersion={catalogImages?.version}
            />
          )}
          {(walks.length > 0 ||
            idle.length > 0 ||
            waves.size > 0 ||
            ambient.length > 0 ||
            ownShown ||
            remoteList.length > 0 ||
            (stage !== null && !arenaFailed)) && (
            <WalkLayer
              atlas={atlas}
              walks={walks}
              own={ownFaced}
              onOwnSettle={(skip) => (skip ? own.store.skip() : own.store.settle())}
              onOwnFrame={followOwn}
              remote={remoteFaced}
              onRemoteSettle={(skip) => (skip ? remote.store.skip() : remote.store.settle())}
              idle={idle}
              pets={pets}
              petGrid={grid}
              offSeat={offSeat}
              waves={waves}
              ambient={ambient}
              occluders={occluders}
              top={list.top ?? []}
              images={catalogImages?.source}
              bounds={list.bounds}
              zoom={effective}
              onDone={finish}
              onFollow={onFollow}
              onPets={presenceView ? onPets : undefined}
              reduced={reduced}
              onIdleFail={() => setIdleFailed(true)}
              onAmbientFail={() => setAmbientFailed(true)}
              arena={arenaFailed ? null : stage}
              hiddenPets={hiddenPets}
              onArenaFail={() => setArenaFailed(true)}
            />
          )}
          {tint && (
            <div
              aria-hidden="true"
              data-time-tint={tint}
              className="pointer-events-none absolute top-0 left-0"
              style={{ width, height, backgroundColor: tintStyle(tint) }}
            />
          )}
          {marker && (
            <MoveMarker
              key={marker.n}
              rect={screenRect(
                { x: marker.tile.x * TILE, y: marker.tile.y * TILE, w: TILE, h: TILE },
                list.bounds,
                effective,
              )}
            />
          )}
          {cue && (
            <MoveCue
              key={cue.n}
              label={cue.label}
              rect={screenRect(
                { x: cue.tile.x * TILE, y: cue.tile.y * TILE, w: TILE, h: TILE },
                list.bounds,
                effective,
              )}
            />
          )}
          {presenceView?.kiosk?.display && (
            <KioskDisplay
              list={list}
              zoom={effective}
              reduced={reduced}
              data={presenceView.kiosk.display}
            />
          )}
          {presenceView && (
            <PetHearts
              seats={Object.entries(seatViews).flatMap(([id, v]) =>
                v.pet && !(v.avatarSeed !== null && hiddenPets.has(v.avatarSeed))
                  ? [{ id, name: v.name ?? roomlayoutCopy.presence.unnamed }]
                  : [],
              )}
              store={petStore.current}
              reduced={reduced}
            />
          )}
          {shownScene && board && (
            <>
              <ArenaStateLine scene={shownScene} />
              <ArenaBoard scene={shownScene} at={board} reveal={stage?.reveal} reduced={reduced} />
            </>
          )}
          {presenceView?.arena && arenaTiles && (
            <ArenaAnnouncer
              key={presenceView.roomId}
              scene={shownScene}
              loaded={snapshot !== null}
            />
          )}
          {tableScene && tableRead && tablePlacesShown?.label && (
            <>
              <XidachStateLine scene={tableScene} />
              <XidachBoard scene={tableScene} at={tablePlacesShown.label} clock={tableRead.clock} />
            </>
          )}
          {xidach && tablePx && (
            <XidachAnnouncer
              // Its own key: the arena's announcer beside it is keyed by the room.
              key={`xidach:${presenceView.roomId}`}
              scene={tableScene}
              loaded={tableRead !== null}
            />
          )}
          {tugScene && tugRead?.state.enabled && (
            <TugMachines key={`tug:${presenceView!.roomId}`} scene={tugScene} places={tugShown} />
          )}
          {/* After the machines' words: the scene's short message stays on top of them. */}
          {scenes.map((scene) => (
            <SceneOverlay
              key={scene.id}
              rect={screenRect(scene, list.bounds, effective)}
              mapWidth={width}
              label={labels[scene.id]!}
              message={sceneMessage?.scene === scene.id ? sceneMessage : null}
              onActivate={() => sceneMove.activate(scene.id, null)}
            />
          ))}
          <SeatOverlay
            obstacles={obstacles.length > 0 ? obstacles : undefined}
            tableObstacles={tableObstacles.length > 0 ? tableObstacles : undefined}
            list={list}
            views={seatViews}
            zoom={effective}
            onSelect={onSelect}
            {...(presenceView
              ? {
                  tags: "always" as const,
                  presence,
                  openTags: presenceView.openTags,
                  onOpenTag: presenceView.onOpenTag,
                  openTagsBusy: presenceView.busy,
                  bubbles: presenceView.bubbles,
                  statuses: presenceView.statuses,
                  emotes: presenceView.emotes,
                  confetti: presenceView.confetti,
                  vacant,
                }
              : {})}
          />
          {presenceView?.jukebox && (
            <JukeboxOverlay
              list={list}
              zoom={effective}
              playing={presenceView.jukebox.playing}
              onOpen={presenceView.jukebox.onOpen}
            />
          )}
          {presenceView?.kiosk && (
            <KioskOverlay
              list={list}
              zoom={effective}
              onOpen={presenceView.kiosk.onOpen}
              buy={presenceView.kiosk.buy}
            />
          )}
          {tug?.onPlay && <TugPlayButton at={playAt} onPress={() => tug.onPlay!(play!)} />}
          {presenceView?.arena && (
            <ArenaOverlay
              list={list}
              zoom={effective}
              button={presenceView.arena.button}
              onPress={presenceView.arena.onPress}
              // The button stays off the board.
              lift={Math.max(presenceView.arena.lift ?? 0, board?.lift ?? 0)}
            />
          )}
          {tablePlacesShown?.button && (
            <XidachOverlay
              at={tablePlacesShown.button}
              button={xidach!.button}
              onPress={xidach!.onPress}
            />
          )}
          <XidachNames
            places={chairNames}
            mapWidth={width}
            own={ownChair ? grid?.sitSpots[ownChair]?.chair : undefined}
          />
          {presenceView && (vacant.size > 0 || lobbyIds.size > 0) && (
            <FollowTags
              seats={followers.map((f) => ({ ...f, chair: chairSlots.get(f.id) }))}
              store={followStore.current}
              area={canvasSize(list.bounds, effective)}
            />
          )}
        </div>
      )}
    </div>
  );
  const exportControl = exportName !== undefined && !fitting && (
    <div className="flex flex-row flex-wrap items-center gap-2">
      <Button
        variant="tonal"
        size="sm"
        onClick={() => {
          setExportFailed(false);
          void downloadRoomPng(exportName, atlas, list, seatViews, catalogImages?.source).then(
            (r) => setExportFailed(r === "failed"),
          );
        }}
      >
        {roomlayoutCopy.capture}
      </Button>
      {mapActions}
      {exportFailed && (
        <p role="alert" className="text-label font-semibold text-danger">
          {roomlayoutCopy.exportFailed}
        </p>
      )}
    </div>
  );
  return (
    <div className={fill ? "flex flex-col gap-2 lg:min-h-0 lg:flex-1" : "space-y-2"}>
      {presenceView && (
        <p role="status" className="sr-only">
          {own.snap.said}
          {own.snap.saidN % 2 === 1 ? "\u00a0" : ""}
        </p>
      )}
      {onZoom && !corner && <ZoomStepper zoom={effective} onZoom={onZoom} allowed={allowed} />}
      {isZoomLimited(allowed) && (
        <p role="status" className="text-label font-normal text-text-secondary">
          {roomlayoutCopy.zoomLimited}
        </p>
      )}
      {(onZoom && corner) || topRight || bottomRight || panelSlot || cover ? (
        <div className={`relative${fill ? " flex min-h-0 flex-col lg:flex-1" : ""}`}>
          {scroll}
          {cover && <div className="absolute inset-0 z-20">{cover}</div>}
          {onZoom && corner && !cover && (
            <div className="absolute bottom-3 left-3 z-10">
              <ZoomStepper zoom={effective} onZoom={onZoom} allowed={allowed} />
            </div>
          )}
          {/* Below `lg` it sits above the map: over it, it would hide the arena's button (SIM-272). */}
          {topRight && (
            <div
              data-map-top-right
              data-covered={cover ? "" : undefined}
              className={
                cover
                  ? "absolute top-3 right-5 z-30 flex flex-col items-end gap-1"
                  : "order-first mb-2 flex flex-col items-end gap-1 empty:mb-0 lg:absolute lg:top-3 lg:right-5 lg:z-10 lg:mb-0"
              }
            >
              {topRight}
            </div>
          )}
          {bottomRight && <div className="absolute bottom-3 right-3 z-30">{bottomRight}</div>}
          {panelSlot && <div hidden={!!cover}>{panelSlot}</div>}
        </div>
      ) : (
        scroll
      )}
      {move && (
        <p
          role="status"
          className={chairNote.text ? "text-label font-semibold text-text-secondary" : "sr-only"}
        >
          {chairNote.text}
          {chairNote.text && chairNote.n % 2 === 1 ? "\u00a0" : ""}
        </p>
      )}
      {exportControl}
    </div>
  );
}
