"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { checkedInToday, firstRoomInputs, hasViewLink } from "@/lib/checkin-popup";
import { firstRoom, shownRoom, type FirstRoom } from "@/lib/checkin-room";
import { chatPhotoRefs } from "@/lib/chat/author-photos";
import { bubbleMembers, bubbleSeats } from "@/lib/chat/bubbles";
import { emoteMembers, emoteSeats } from "@/lib/realtime/emotes";
import { openTagSeats } from "@/lib/presence/open-tags";
import { isSeated } from "@/lib/presence/types";
import { seatPresenceMap } from "@/lib/presence/seat-presence";
import { showStatusPicker, statusBySeat, statusKey } from "@/lib/presence/status";
import { ownMemberIdOf, ownRemoteFor } from "@/lib/realtime/own-entry";
import { lobbyRoster } from "@/lib/presence/home";
import { EMPTY_HOLD, holdCleared, holdKey, type HoldState } from "@/lib/realtime/position-hold";
import { positionsByMember } from "@/lib/sprites/remote";
import { presentCount, whosHereRows } from "@/lib/presence/whos-here";
import {
  checkinViewChoice,
  chooseHref,
  requestCardOpen,
  requestCardRooms,
} from "@/lib/request-card";
import { PUSH_ROOM_PARAM, pushRoomTarget, roomIdFromQuery } from "@/lib/push/open-room";
import { chatOnScreen } from "@/lib/push/presence";
import {
  checkinGoTarget,
  checkinRoomHref,
  keepGoodRooms,
  roomCodeFromQuery,
} from "@/lib/room-switcher";
import { focusPlan, readyToFocus, type FindTarget } from "@/lib/find-colleague";
import { atLeast } from "@/lib/auth/tier";
import { jukeboxRect } from "@/lib/music/falloff";
import { arenaRect } from "@/lib/sprites/arena";
import { xidachTableRect } from "@/lib/sprites/xidach";
import { catalogSpecs, registrySpecs } from "@/lib/sprites/item-spec";
import type { RoomDto } from "@/lib/rooms/types";
import { defaultLobby, offeredRooms } from "@/lib/rooms/visibility";
import { canSteer, showBackToSeat, showSitHere, type MoveHandle } from "@/lib/sprites/move-input";
import { placedArtEntries, seatArtBySeat } from "@/lib/sprites/item-art";
import { uploadedRefsOf } from "@/lib/sprites/worn-sheets";
import { useApiFetch } from "../auth/api-fetch-context";
import { Button } from "../Button";
import { Card } from "../Card";
import { movementCopy } from "../copy/movement";
import { petBattleCopy } from "../copy/pet-battle";
import { presenceCopy } from "../copy/presence";
import { createMembersApi } from "../members/members-api";
import { useMemberPhotos } from "../members/useMemberPhotos";
import { useMySeats } from "../portal/useMySeats";
import { ChatPushHint } from "../push/ChatPushHint";
import { usePushPresence } from "../push/usePushPresence";
import { createRequestsApi } from "../requests/requests-api";
import { createRoomsApi } from "../rooms/rooms-api";
import { useRooms } from "../rooms/useRooms";
import { RoomSwitcherView } from "../RoomSwitcher";
import { findColleagueCopy } from "../copy/find-colleague";
import { FindColleague } from "./FindColleague";
import { RoomMapSection } from "../roomlayout";
import { ScenePictureButton } from "../scene-picture/ScenePictureButton";
import { ScenePictureHost } from "../scene-picture/ScenePictureHost";
import { useScenePicture } from "../scene-picture/useScenePicture";
import { useAtlas } from "../roomlayout/useAtlas";
import { useCatalogImages } from "../roomlayout/useCatalogImages";
import { useWornSheets } from "../roomlayout/useWornSheets";
import { SeatDetailPanel } from "../seats/SeatDetailPanel";
import { panelView, parseSeatParam } from "../seats/seat-view";
import { createSeatsApi } from "../seats/seats-api";
import { useRoomLayout } from "../seats/useRoomLayout";
import { useRoomSeats } from "../seats/useRoomSeats";
import { useSession } from "../session";
import { useShownRoom } from "../shell/ShownRoomProvider";
import { CheckinButton } from "./CheckinButton";
import { CheckinSeatActions } from "./CheckinSeatActions";
import { CheckinWelcome } from "./CheckinWelcome";
import { RequestSeatCardContainer } from "./RequestSeatCardContainer";
import { CheckinSidePanel, type SidePanelTab } from "./CheckinSidePanel";
import { CHECKIN_MAP, CheckinView, type CheckinViewState } from "./CheckinView";
import { ChatComposer } from "./ChatComposer";
import { ChatDropZone } from "./ChatDropZone";
import { LookPreview } from "../portal/LookPreview";
import { checkinPopupCopy } from "../copy/checkin-popup";
import { createPresenceApi } from "./presence-api";
import { RoomChat } from "./RoomChat";
import { useChatBubbles } from "./useChatBubbles";
import { useChatPanel } from "./useChatPanel";
import { quickChat } from "./quick-chat";
import { useCheckinFlow } from "./useCheckinFlow";
import { useCheckinSeatRequest } from "./useCheckinSeatRequest";
import { useMyCharacter } from "./useMyCharacter";
import { useMyPresence } from "./useMyPresence";
import type { PositionWrite } from "@/lib/realtime/position-queue";
import { takenSitKeys } from "@/lib/realtime/sit-spots";
import { EmotePalette } from "./EmotePalette";
import { createEmotesApi } from "./emotes-api";
import { createPositionsApi } from "./positions-api";
import { useEmotes } from "./useEmotes";
import { usePositions } from "./usePositions";
import { positionAnswers } from "./position-answers";
import { createJukeboxApi } from "../music/jukebox-api";
import { createLoungeApi } from "../music/lounge-api";
import { createPointsMemberApi } from "../points/points-member-api";
import { LoungePanel, LoungeQueueButton } from "../music/LoungePanel";
import { MusicPanel } from "../music/MusicPanel";
import { createMusicApi } from "../music/music-api";
import { VolumeControl } from "../music/VolumeControl";
import { NowPlaying } from "../music/NowPlaying";
import { createRoomMusicApi } from "../music/room-music-api";
import { useMusicListening } from "../music/useMusicListening";
import { useRoomMusic } from "../music/useRoomMusic";
import { createBattleApi } from "../pet-battle/battle-api";
import { PetBattleHost } from "../pet-battle/PetBattleHost";
import { usePetBattle, type PetBattle } from "../pet-battle/usePetBattle";
import { useRoomBattle } from "../pet-battle/useRoomBattle";
import { kioskPlaced } from "@/lib/sprites/kiosk";
import { buyGate, kioskFaceDir, kioskNearFor } from "@/lib/lottery/panel";
import { winnerEffects } from "@/lib/lottery/winner-moment";
import { LotteryBuySheet } from "../gaming/LotteryBuySheet";
import { LotteryPanel } from "../gaming/LotteryPanel";
import { createLotteryApi } from "../gaming/lottery-api";
import { useLotteryState } from "../gaming/useLotteryState";
import { useKioskMoment } from "../gaming/useKioskMoment";
import { useWinnerPhase } from "../gaming/useWinnerPhase";
import { lotteryCopy } from "../copy/lottery";
import { useReducedMotion } from "../roomlayout/useReducedMotion";
import { useThanks } from "../kudos/useThanks";
import { createXidachApi } from "../xidach/table-api";
import { useRoomXidach } from "../xidach/useRoomXidach";
import { useXidach } from "../xidach/useXidach";
import { BackToChairButton } from "./BackToChairButton";
import { useXidachChair, type XidachChair } from "./useXidachChair";
import type { QuickChat } from "../xidach/quick-lines";
import { XidachHost } from "../xidach/XidachHost";
import { useIsDesktop } from "../useIsDesktop";
import { XidachTableList } from "./XidachTableList";
import { TUG_MACHINE_KEY } from "@/lib/sprites/tug";
import { TUG_AVAILABLE } from "@/lib/tug/settings";
import { createRoomTugApi } from "../tug/room-api";
import { TugSheet, type TugSheetHandle } from "../tug/TugSheet";
import { useRoomTug } from "../tug/useRoomTug";
import { tugViewer } from "@/lib/tug/map-scene";
import { PresenceStatusPicker } from "./PresenceStatusPicker";
import { usePresenceMove } from "./usePresenceMove";
import { usePresenceStatus } from "./usePresenceStatus";
import { usePresencePoll } from "./usePresencePoll";
import { useRoomEvents } from "./useRoomEvents";
import { useRoomPresence } from "./useRoomPresence";
import { WhosHere } from "./WhosHere";

/** What the walk to the pet arena says (GAM-09); empty = nothing. */
const walkText = (n: PetBattle["notice"]): string =>
  n === null ? "" : n === "gone" ? petBattleCopy.sheet.ended.gone : petBattleCopy.map.walk[n];

/** The page's tug-of-war sheet (GAM-21): how to open it, what to read again after a match, and whether it is open. */
type TugLink = {
  handle: RefObject<TugSheetHandle | null>;
  refresh: RefObject<() => void>;
  open: boolean;
};

function CheckinPageInner({ tug }: { tug: TugLink }) {
  const apiFetch = useApiFetch();
  const thanks = useThanks();
  const roomsApi = useMemo(() => createRoomsApi(apiFetch), [apiFetch]);
  const seatsApi = useMemo(() => createSeatsApi(apiFetch), [apiFetch]);
  const requestsApi = useMemo(() => createRequestsApi(apiFetch), [apiFetch]);
  const membersApi = useMemo(() => createMembersApi(apiFetch), [apiFetch]);
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const searchParams = useSearchParams();
  const requested = roomCodeFromQuery(searchParams.getAll("room"));
  const pushRoomId = roomIdFromQuery(searchParams.getAll(PUSH_ROOM_PARAM));
  const param = parseSeatParam(searchParams.getAll("seat"));
  const openCode = param.kind === "code" ? param.code : null;

  const mySeats = useMySeats(apiFetch, seatsApi);
  const rooms = useRooms(roomsApi);
  const [goodRooms, setGoodRooms] = useState<RoomDto[]>([]);
  // Disabled rooms are not offered in the switcher (ROO-03).
  const offered = useMemo(() => offeredRooms(rooms.rooms), [rooms.rooms]);
  const lobbies = useMemo(
    () =>
      offered.filter((r) => r.lobby).map((r) => ({ roomId: r.id, roomCode: r.code, name: r.name })),
    [offered],
  );
  useEffect(() => {
    setGoodRooms((prev) => keepGoodRooms(prev, rooms.status, offered));
  }, [rooms.status, offered]);

  const presenceApi = useMemo(() => createPresenceApi(apiFetch), [apiFetch]);
  const myPresence = useMyPresence(presenceApi);
  // Wait for presence to settle so the first room is not picked and then changed; on an error the inputs are empty.
  // A member with no seat falls back to the default lobby, so it also waits for the room list (PRE-01, PRE-16).
  const first: FirstRoom | null =
    mySeats.status === "ready" &&
    myPresence.status !== "loading" &&
    (mySeats.seats.length > 0 || rooms.status !== "loading")
      ? firstRoom({
          ...firstRoomInputs(myPresence.data),
          seatRoomCodes: mySeats.seats.map((s) => s.roomCode),
          defaultLobbyCode: defaultLobby(offered)?.code ?? null,
        })
      : null;
  const shown = shownRoom({
    requested,
    roomCodes: rooms.status === "ready" ? offered.map((r) => r.code) : null,
    first,
  });
  const shownCode = shown.kind === "room" ? shown.code : null;

  const { resolution, list, detail, reloadRooms, reloadSeats, retryDetail, refresh } = useRoomSeats(
    roomsApi,
    seatsApi,
    shownCode ?? "",
    openCode,
  );
  const roomId = resolution.kind === "found" ? resolution.room.id : null;
  const map = useRoomLayout(seatsApi, roomId);
  const mapView = map.state.view;
  const art = useMemo(
    () =>
      mapView
        ? placedArtEntries(
            mapView.layout,
            mapView.items,
            mapView.seatShapes,
            seatArtBySeat(mapView.seatShapes ?? {}, mapView.seatSetArt),
          )
        : undefined,
    [mapView],
  );
  const catalogImages = useCatalogImages(mapView?.seatDevices, art);

  // Presence (PRE-06): the room's check-ins, polled; own changes refresh at once.
  const roomPresence = useRoomPresence(presenceApi, roomId);
  // The room turned into a 404 (disabled by an Admin): refetch the room list and seats, so this view leaves it.
  // The seats 404 makes `roomId` null, which closes the event stream and stops the poll.
  const reloadAllRooms = rooms.reload;
  useEffect(() => {
    if (!roomPresence.gone) return;
    void reloadAllRooms();
    void reloadRooms();
    void reloadSeats();
  }, [roomPresence.gone, reloadAllRooms, reloadRooms, reloadSeats]);
  // Room signals (D93): a signal refetches at once; while the stream is live the polls only run as a safety net.
  const refetch = useRef({
    presence: () => {},
    chat: () => {},
    positions: () => {},
    emotes: () => {},
    music: () => {},
    lottery: () => {},
    battle: () => {},
    xidach: () => {},
    tug: () => {},
  });
  const events = useRoomEvents(apiFetch, roomId, {
    onPresence: () => refetch.current.presence(),
    onChat: () => refetch.current.chat(),
    onPositions: () => refetch.current.positions(),
    onEmotes: () => refetch.current.emotes(),
    onMusic: () => refetch.current.music(),
    onLottery: () => refetch.current.lottery(),
    onBattle: () => refetch.current.battle(),
    onXidach: () => refetch.current.xidach(),
    onTug: () => refetch.current.tug(),
    onReady: () => {
      refetch.current.presence();
      refetch.current.chat();
      refetch.current.positions();
      refetch.current.emotes();
      refetch.current.music();
      refetch.current.lottery();
      refetch.current.battle();
      refetch.current.xidach();
      refetch.current.tug();
    },
  });
  const poll = usePresencePoll(roomId, roomPresence, myPresence, events.live);
  const mover = usePresenceMove({
    api: presenceApi,
    apply: myPresence.apply,
    refreshMine: myPresence.refresh,
    reloadLayout: () => void map.reload(),
  });
  const statusSetter = usePresenceStatus({
    api: presenceApi,
    apply: myPresence.apply,
    refreshMine: myPresence.refresh,
    refreshRoom: poll.refreshNow,
  });
  const [tab, setTab] = useState<SidePanelTab>("chat");
  // A push click opens `?roomId=<uuid>`: resolve it against this org's offered rooms, show its chat, then use `?room=`.
  // An id outside the list (other org, disabled, deleted) is dropped and the default room shows.
  useEffect(() => {
    if (pushRoomId === null) return;
    const target = pushRoomTarget(pushRoomId, rooms.status === "ready" ? offered : null);
    if (target.kind === "wait") return;
    if (target.kind === "go") setTab("chat");
    router.replace(checkinRoomHref(pathname, target.kind === "go" ? target.code : null, null));
  }, [pushRoomId, rooms.status, offered, router, pathname]);
  const session = useSession();
  const tier = session?.tier ?? null;
  const chatPanel = useChatPanel(apiFetch, roomId, tab === "chat", tier, events.live);
  // Tab title (PRE-08): tell the shell which room is shown and its unread count (null until the chat is ready).
  const { publish, setCheckinMounted } = useShownRoom();
  const publishedUnread = chatPanel.view.status === "ready" ? (chatPanel.unread ?? 0) : null;
  useEffect(() => {
    publish(roomId, publishedUnread);
  }, [publish, roomId, publishedUnread]);
  useEffect(() => {
    setCheckinMounted(true);
    return () => setCheckinMounted(false);
  }, [setCheckinMounted]);
  useEffect(() => {
    refetch.current = {
      presence: () => void poll.refreshNow(),
      chat: () => void chatPanel.refreshNow(),
      positions: () => positions.refresh(),
      emotes: () => emotes.refresh(),
      music: () => music.refresh(),
      lottery: () => lottery.refresh(),
      battle: () => {
        roomBattle.refresh();
        petBattle.refresh();
      },
      xidach: () => {
        roomXidach.refresh();
        xidach.refresh();
      },
      tug: () => roomTug.refresh(),
    };
    tug.refresh.current = roomTug.refresh;
  });
  const { atlas: office } = useAtlas();
  // PRE-02 (D109): "Choose a seat" starts browse mode, which stays for the page load.
  const [browsing, setBrowsing] = useState(false);
  const [focus, setFocus] = useState<{ code: string; n: number; flash?: boolean } | null>(null);
  // PRE-12: a found colleague's seat waits here until its room's map is shown.
  const [pendingFind, setPendingFind] = useState<FindTarget | null>(null);
  const [foundNote, setFoundNote] = useState("");
  // PRE-16: a lobby member to centre the map on (an Online card or a found colleague).
  const [focusMember, setFocusMember] = useState<{ memberId: string; n: number } | null>(null);
  // The held layout lags the room during a reload: only a layout of the shown room counts.
  const placedCodes = useMemo(
    () => new Set(map.roomId === roomId ? mapView?.layout.seats.map((s) => s.code) : []),
    [map.roomId, roomId, mapView?.layout],
  );
  const focusFound = (t: FindTarget) => {
    if (t.kind === "lobby") {
      // A lobby has no seat button: the map centres on the character and flashes its tag.
      setFocusMember((f) => ({ memberId: t.memberId, n: (f?.n ?? 0) + 1 }));
      setFoundNote(findColleagueCopy.announceLobby(t.name));
      return;
    }
    setFocus((f) => ({ code: t.seatCode, n: (f?.n ?? 0) + 1, flash: true }));
    setFoundNote(findColleagueCopy.announce(t.seatCode, t.roomCode));
  };
  const onFind = (target: FindTarget) => {
    const plan = focusPlan({ shownRoomCode: shownCode, placedCodes, target });
    setPendingFind(null);
    if (plan.focusNow) focusFound(target);
    else if (plan.navigateTo !== null) {
      setPendingFind(target);
      router.push(checkinRoomHref(pathname, plan.navigateTo, null), { scroll: false });
    }
  };
  useEffect(() => {
    if (
      !pendingFind ||
      !readyToFocus({ pending: pendingFind, shownRoomCode: shownCode, placedCodes })
    )
      return;
    setPendingFind(null);
    focusFound(pendingFind);
    // focusFound only sets state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingFind, shownCode, placedCodes]);
  const mySeatId = myPresence.data?.presence?.seatId ?? "none";
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    void poll.refreshNow();
    void chatPanel.refreshNow();
    // Own check-in, check-out or move: show it now, not at the next poll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mySeatId]);
  const roomPresenceData = roomPresence.data;
  // Every member of the room, seatless (lobby) ones included: the Online tab lists them (PRE-16).
  const allMembers = useMemo(
    () =>
      roomPresenceData && roomPresenceData.roomId === roomId ? roomPresenceData.members : null,
    [roomPresenceData, roomId],
  );
  // Seat-keyed uses (tags, bubbles, emotes, the seat map) take the seated members; a lobby member has no seat (PRE-16).
  const members = useMemo(() => allMembers?.filter(isSeated) ?? null, [allMembers]);
  // Keyed by value so a poll with the same answer does not redraw the map. A seatless row carries its look.
  const memberKey =
    allMembers
      ?.map(
        (m) => `${m.seatId}|${m.memberId}${m.seatId === null ? JSON.stringify(m.character) : ""}`,
      )
      .join(",") ?? null;
  // A changed room answer (check-in, check-out, move) re-reads the positions that are joined to it.
  const refreshPositions = useRef(() => {});
  useEffect(() => {
    if (memberKey !== null) refreshPositions.current();
  }, [memberKey]);
  // PRE-10: its own key, so a status change redraws the tags without re-reading the positions.
  const statusesKey = members ? statusKey(members) : null;
  const statuses = useMemo(
    () => (members ? statusBySeat(members) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [statusesKey],
  );
  const presence = useMemo(
    () => (mapView && members ? seatPresenceMap(mapView.seatViews, members) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mapView?.seatViews, memberKey],
  );
  const chatBubbles = useChatBubbles(chatPanel.arrival, roomId, chatPanel.ownArrival);
  const bubbleText = useMemo(
    () =>
      mapView && members
        ? bubbleSeats(
            chatBubbles,
            members,
            new Set(mapView.layout.seats.map((s) => s.id)),
            Date.now(),
          )
        : undefined,
    // Keyed by value so a poll with the same answer does not redraw the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chatBubbles, mapView?.seatViews, memberKey],
  );
  const my = myPresence.data?.presence ?? null;
  const steer = canSteer({ myRoomId: my?.roomId ?? null, shownRoomId: roomId });
  // The walk to the pet arena (GAM-09) hears of the own writes; the battle hook is created further down.
  const battleRef = useRef<PetBattle | null>(null);
  // Shared positions (PRE-09): the own writes go out only while steering; every viewer reads and draws the others.
  const positionsApi = useMemo(() => createPositionsApi(apiFetch), [apiFetch]);
  // GAME-033: a sit write the server refused as taken (the view was stale): stand beside the spot with the cue, no toast.
  // `usePositions` re-reads the positions after any refusal.
  // GAM-16: the own xì dách chair hears of the writes too; its hook is created further down.
  const chairRef = useRef<XidachChair | null>(null);
  const positions = usePositions(positionsApi, roomId, {
    live: events.live,
    layoutVersion: mapView && map.roomId === roomId ? mapView.version : null,
    ...positionAnswers({
      map: () => moveHandle.current,
      battle: () => battleRef.current,
      chair: () => chairRef.current,
    }),
  });
  refreshPositions.current = positions.refresh;
  // Music (PRE-13): the shown room's state, and the listening client (off until the member turns it on).
  const roomMusicApi = useMemo(() => createRoomMusicApi(apiFetch), [apiFetch]);
  const music = useRoomMusic(roomMusicApi, roomId, { live: events.live });
  // The jukebox footprint for the volume falloff; the held layout lags the room, so only the shown room's counts.
  const jukebox = useMemo(
    () =>
      mapView && map.roomId === roomId
        ? jukeboxRect(mapView.layout.fixtures, catalogSpecs(mapView.items ?? [], registrySpecs))
        : null,
    [mapView, map.roomId, roomId],
  );
  const listening = useMusicListening(
    roomMusicApi,
    roomId,
    music.snapshot,
    music.refresh,
    steer,
    jukebox,
  );
  // GAME-035: a position cleared while its member is still in the room list is kept until a presence answer requested
  // after it arrives, so a check-out in between walks out from the tile instead of jumping to the seat first.
  const heldRef = useRef<HoldState>(EMPTY_HOLD);
  const memberIds = useMemo(
    () => (allMembers ? new Set(allMembers.map((m) => m.memberId)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [memberKey],
  );
  const { answered, nextSeq } = roomPresence;
  const hold = useMemo(() => {
    const r = holdCleared(heldRef.current, {
      roomId,
      positions: positions.snapshot?.positions ?? null,
      memberIds,
      answered,
      nextSeq: nextSeq(),
    });
    heldRef.current = r.state;
    return r;
  }, [positions.snapshot, memberIds, answered, nextSeq, roomId]);
  const holding = holdKey(hold.state);
  useEffect(() => {
    if (holding !== "") void poll.refreshNow();
    // A new hold asks for a fresh presence answer once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holding]);
  const ownMemberId = ownMemberIdOf({
    chatMemberId: chatPanel.view.ownMemberId,
    seatId: my?.seatId ?? null,
    seatViews: mapView?.seatViews,
  });
  const remoteNow =
    allMembers && positions.snapshot
      ? positionsByMember(hold.positions, allMembers, ownMemberId)
      : undefined;
  // GAME-035: the own entry another tab wrote (last write wins); only the tab that steers draws the own character.
  const ownRemote = ownRemoteFor({
    steer,
    memberId: ownMemberId,
    members: allMembers,
    positions: hold.positions,
    mapReady: mapView !== null && mapView !== undefined,
    ...positions.own,
  });
  // A tab with no write or adoption yet (a reload) places the character at the server position with no walk (BUG-022).
  const ownRemoteInstant = positions.own.ack === null;
  // The adopted entry becomes the comparison base, so a later entry equal to the old own write is foreign again.
  const ownRemoteKey = JSON.stringify(ownRemote);
  const adoptOwn = positions.adopt;
  useEffect(() => {
    if (!ownRemote) return;
    // Read before the adoption replaces what this tab had there.
    chairRef.current?.adopted({
      ack: positions.own.ack,
      entry: ownRemote,
      positions: hold.positions,
      ownMemberId: ownMemberId!,
    });
    adoptOwn(ownRemote);
    battleRef.current?.moved(ownRemote, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adoptOwn, ownRemoteKey]);
  // Keyed by value so a read with the same answer does not redraw the map.
  const remoteKey = JSON.stringify(remoteNow);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const remote = useMemo(() => remoteNow, [remoteKey]);
  // The sit spots others hold (the own seat is left out of `remote`): a click on one shows the cue and starts no walk.
  const takenSitSpots = useMemo(() => takenSitKeys(Object.values(remote ?? {})), [remote]);
  // PRE-09: the map's controller fills the handle and reports `away`.
  const moveHandle = useRef<MoveHandle | null>(null);
  // PRE-17: check-out, check-in and another seat send the character home: an ask still waiting must not move it.
  const homeKey = steer && my ? `${my.roomId}/${my.seatId}` : "";
  const interruptPositions = positions.interrupt;
  useEffect(() => interruptPositions(), [interruptPositions, homeKey]);
  // Emotes (PRE-11): the palette shows only while checked in to the shown room (`steer`); everyone draws the live ones.
  const emotesApi = useMemo(() => createEmotesApi(apiFetch), [apiFetch]);
  const emotes = useEmotes(emotesApi, roomId);
  const emoteBySeat = useMemo(
    () =>
      mapView && members
        ? emoteSeats(
            emotes.emotes,
            members,
            new Set(mapView.layout.seats.map((s) => s.id)),
            Date.now(),
          )
        : undefined,
    // Keyed by value so a poll with the same answer does not redraw the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [emotes.emotes, mapView?.seatViews, memberKey],
  );
  // SiLoteri (GAM-04, GAM-05): the state is read only in the room that has the kiosk; `kioskNear` is the own tile hint.
  const lotteryApi = useMemo(() => createLotteryApi(apiFetch), [apiFetch]);
  const kioskHere = !!mapView && map.roomId === roomId && kioskPlaced(mapView.layout.fixtures);
  const lottery = useLotteryState(lotteryApi, { active: kioskHere, live: events.live });
  const kioskMoment = useKioskMoment(lottery.snapshot, kioskHere);
  const reduced = useReducedMotion();
  const winnerPhase = useWinnerPhase(kioskMoment, lottery.snapshot?.clock ?? null, reduced);
  // GAM-04 winner moment: the prize bubble (over a chat bubble while it shows) and the confetti, only in the kiosk's room.
  const winner = useMemo(
    () =>
      kioskHere && mapView && members
        ? winnerEffects({
            moment: kioskMoment,
            phase: winnerPhase,
            reduced,
            members,
            seatIds: new Set(mapView.layout.seats.map((s) => s.id)),
            prize: lotteryCopy.kiosk.prize,
          })
        : undefined,
    // Keyed by value so a poll with the same answer does not redraw the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kioskHere, kioskMoment?.result.id, winnerPhase, memberKey, reduced, mapView?.seatViews],
  );
  const shownBubbles = useMemo(
    () =>
      winner && bubbleText ? { ...bubbleText, ...winner.bubbles } : (winner?.bubbles ?? bubbleText),
    [bubbleText, winner],
  );
  const kiosk = lottery.snapshot?.state.kiosk ?? null;
  // The last reported own tile (BUG-035): near is derived from it, never reset. Mid-walk frames re-render only when
  // the rounded tile changes; an integer tile always re-renders so the pose can be re-sent when a walk ends.
  const [ownTile, setOwnTile] = useState<{ roomId: string | null; x: number; y: number } | null>(
    null,
  );
  const roomIdRef = useRef(roomId);
  roomIdRef.current = roomId;
  const onKioskTile = useCallback((t: { x: number; y: number } | null) => {
    if (!t) return setOwnTile(null);
    const whole = Number.isInteger(t.x) && Number.isInteger(t.y);
    setOwnTile((prev) =>
      !whole &&
      prev &&
      prev.roomId === roomIdRef.current &&
      Math.round(prev.x) === Math.round(t.x) &&
      Math.round(prev.y) === Math.round(t.y) &&
      !(Number.isInteger(prev.x) && Number.isInteger(prev.y))
        ? prev
        : { roomId: roomIdRef.current, x: t.x, y: t.y },
    );
  }, []);
  const kioskNear = kioskNearFor({
    steer,
    tileRoomId: ownTile?.roomId ?? null,
    roomId,
    tile: ownTile,
    kiosk,
  });
  // Pet battles (GAM-09, GAM-11): the arena is read only in a room that has one; near is a hint, the server decides.
  const arena = useMemo(
    () =>
      mapView && map.roomId === roomId
        ? arenaRect(mapView.layout.fixtures, catalogSpecs(mapView.items ?? [], registrySpecs))
        : null,
    [mapView, map.roomId, roomId],
  );
  const battleApi = useMemo(() => createBattleApi(apiFetch), [apiFetch]);
  const roomBattle = useRoomBattle(battleApi, roomId, {
    active: arena !== null,
    live: events.live,
  });
  const petBattle = usePetBattle(battleApi, {
    roomId,
    superAdmin: !!session?.superAdmin,
    live: events.live,
    room: roomBattle.state,
    near: kioskNearFor({
      steer,
      tileRoomId: ownTile?.roomId ?? null,
      roomId,
      tile: ownTile,
      kiosk: arena,
    }),
    refreshRoom: roomBattle.refresh,
    roomReadNo: roomBattle.snapshot?.readNo ?? null,
    here: steer,
    seatId: my?.seatId ?? null,
    ownTile,
    layoutKey: mapView && map.roomId === roomId ? mapView.version : null,
    arena: arena !== null,
    walk: () => {
      const avoid = new Set(Object.values(remote ?? {}).map((t) => `${t.x},${t.y}`));
      return arena ? (moveHandle.current?.goNear(arena, avoid) ?? null) : null;
    },
    send: positions.write,
  });
  battleRef.current = petBattle;
  // A pet battle sheet that opens by itself would cover a running tug-of-war match: it waits until that sheet closes.
  // Its state is in `usePetBattle`, so nothing is lost.
  const petBattleHost = tug.open ? null : <PetBattleHost battle={petBattle} />;
  // Xì dách (GAM-16): the table is read only in a room that has one; near is a hint, the server decides.
  const xidachTable = useMemo(
    () =>
      mapView && map.roomId === roomId
        ? xidachTableRect(mapView.layout.fixtures, catalogSpecs(mapView.items ?? [], registrySpecs))
        : null,
    [mapView, map.roomId, roomId],
  );
  const xidachApi = useMemo(() => createXidachApi(apiFetch), [apiFetch]);
  // On a wide screen an own round is a panel over the map; while there is no map, over its column. The views without
  // a chat have neither place and keep the dialog.
  const desktop = useIsDesktop();
  const [mapSlot, setMapSlot] = useState<HTMLDivElement | null>(null);
  const [columnSlot, setColumnSlot] = useState<HTMLDivElement | null>(null);
  const panelIn = desktop === true ? (mapSlot ?? columnSlot) : null;
  const roomXidach = useRoomXidach(xidachApi, roomId, {
    active: xidachTable !== null,
    live: events.live,
  });
  const xidach = useXidach(xidachApi, {
    roomId,
    superAdmin: !!session?.superAdmin,
    live: events.live,
    room: roomXidach.snapshot,
    near: kioskNearFor({
      steer,
      tileRoomId: ownTile?.roomId ?? null,
      roomId,
      tile: ownTile,
      kiosk: xidachTable,
    }),
    refreshRoom: roomXidach.refresh,
    panel: panelIn !== null,
    onAccepted: (c) => chairRef.current?.accepted(c),
  });
  const chair = useXidachChair({
    map: moveHandle,
    roomId,
    steer,
    table: xidachTable,
    chair: xidach.chair,
    sheetOpen: xidach.sheet.kind !== "closed",
  });
  chairRef.current = chair;
  // GAM-21: read only for a room with a machine, and not before the game is available.
  const tugHere =
    TUG_AVAILABLE &&
    map.roomId === roomId &&
    !!mapView?.layout.fixtures.some((f) => f.sprite === TUG_MACHINE_KEY);
  const tugApi = useMemo(() => createRoomTugApi(apiFetch), [apiFetch]);
  const roomTug = useRoomTug(tugApi, roomId, {
    active: tugHere,
    live: events.live,
    layoutVersion: mapView?.version ?? null,
  });
  // One dialog and its chip, placed in each of the page's three returns.
  const xidachHost = (quick: QuickChat | null = null) => (
    <XidachHost xidach={xidach} arrival={chair.arrival} panelIn={panelIn} quick={quick} />
  );
  const [away, setAway] = useState(false);
  useEffect(() => {
    if (!steer) setAway(false);
  }, [steer]);
  // PRE-17: the picture of a scene. Its host is in each of the page's three returns, so a preview outlives a view change.
  const picture = useScenePicture();
  const pictureHost = <ScenePictureHost picture={picture} />;
  const [musicOpen, setMusicOpen] = useState(false);
  useEffect(() => setMusicOpen(false), [roomId]);
  const [lotteryOpen, setLotteryOpen] = useState(false);
  const [buyOpen, setBuyOpen] = useState(false);
  useEffect(() => {
    setLotteryOpen(false);
    setBuyOpen(false);
  }, [roomId, steer]);
  const lotteryViewer = {
    checkedInRoomId: my?.roomId ?? null,
    near: kioskNear,
    superAdmin: !!session?.superAdmin,
  };
  // The buying pose: while the own Buy sheet is open, the own character faces the kiosk (a turn only, nothing is written).
  const gateShows = !!lottery.snapshot && buyGate(lottery.snapshot.state, lotteryViewer).show;
  useEffect(() => {
    if (!buyOpen || !kioskHere || !gateShows) return;
    const dir = kioskFaceDir(ownTile, kiosk);
    if (dir) moveHandle.current?.intent({ kind: "face", dir });
  }, [buyOpen, kioskHere, gateShows, ownTile, kiosk?.tileX, kiosk?.tileY, kiosk?.w, kiosk?.h]); // eslint-disable-line react-hooks/exhaustive-deps
  const jukeboxApi = useMemo(() => createJukeboxApi(apiFetch), [apiFetch]);
  const loungeApi = useMemo(() => createLoungeApi(apiFetch), [apiFetch]);
  const pointsApi = useMemo(() => createPointsMemberApi(apiFetch), [apiFetch]);
  const musicApi = useMemo(() => createMusicApi(apiFetch), [apiFetch]);
  const openMusicPanel = () => setMusicOpen(true);
  // PRE-16: the seatless members, with their live bubble and emote (keyed by member id, like the seat ones).
  const lobbyKey = JSON.stringify(allMembers ? lobbyRoster(allMembers) : []);
  const lobby = useMemo(() => {
    const roster = allMembers ? lobbyRoster(allMembers) : [];
    if (roster.length === 0) return undefined;
    const ids = new Set(roster.map((m) => m.memberId));
    const bubbles = bubbleMembers(chatBubbles, ids, Date.now());
    const live = emoteMembers(emotes.emotes, ids, Date.now());
    return roster.map((m) => ({ ...m, bubble: bubbles[m.memberId], emote: live[m.memberId] }));
    // Keyed by value so a poll with the same answer does not redraw the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lobbyKey, chatBubbles, emotes.emotes]);
  const lobbyShown = lobbies.some((l) => l.roomId === roomId) && mapView !== null;
  const presenceView =
    mapView && roomId !== null
      ? {
          roomId,
          presence,
          openTags: openTagSeats({
            layout: mapView.layout,
            seatViews: mapView.seatViews,
            my: myPresence.data?.presence ?? null,
            roomId,
          }),
          onOpenTag: (seatId: string) => void mover.move(seatId),
          busy: mover.busy,
          focusSeat: focus,
          lobby,
          focusMember,
          bubbles: shownBubbles,
          statuses,
          emotes: emoteBySeat,
          confetti: winner?.confetti,
          positions: remote,
          sceneCast: picture.sceneCast,
          onScenePlace: picture.onScenePlace,
          jukebox: {
            playing:
              music.snapshot?.state.status === "playing" &&
              music.snapshot.state.source === "jukebox",
            onOpen: openMusicPanel,
          },
          kiosk: kioskHere
            ? {
                onOpen: () => setLotteryOpen(true),
                display:
                  lottery.snapshot && lottery.snapshot.state.kiosk?.roomId === roomId
                    ? { ...lottery.snapshot, moment: kioskMoment }
                    : null,
                buy: gateShows
                  ? {
                      onBuy: () => {
                        setLotteryOpen(false);
                        setBuyOpen(true);
                      },
                      lifted: kioskMoment !== null,
                    }
                  : undefined,
              }
            : undefined,
          arena: arena
            ? { button: petBattle.button, onPress: petBattle.press, snapshot: roomBattle.snapshot }
            : undefined,
          xidach: xidachTable
            ? { button: xidach.button, onPress: xidach.press, snapshot: roomXidach.snapshot }
            : undefined,
          tug: tugHere
            ? {
                snapshot: roomTug.snapshot,
                viewer: tugViewer({
                  steer,
                  superAdmin: !!session?.superAdmin,
                  memberId: ownMemberId,
                  roomId,
                  tile: ownTile,
                }),
                onPlay: (t: { x: number; y: number }) =>
                  tug.handle.current?.open({ roomId, x: t.x, y: t.y }),
              }
            : undefined,
          move:
            steer && my
              ? {
                  ownSeatId: my.seatId,
                  ownMemberId,
                  takenSitSpots,
                  ...chair.move,
                  onAwayChange: setAway,
                  onDestination: (w: PositionWrite) => {
                    battleRef.current?.moved(w);
                    positions.write(w);
                  },
                  onStay: positions.stay,
                  onAsk: (t: { x: number; y: number }, any: boolean) =>
                    positions.write({ kind: "move", ...t, sit: true, ask: any ? "any" : "spot" }),
                  ownRemote,
                  ownRemoteInstant,
                  onListenerTile: (t: { x: number; y: number } | null) => {
                    listening.onListenerTile(t);
                    onKioskTile(t);
                  },
                  handle: moveHandle,
                }
              : undefined,
        }
      : undefined;
  const backToSeat = () => {
    moveHandle.current?.intent({ kind: "seat" });
  };
  // `useRoomPresence` stays "loading" for a null room id, so a room that did not resolve shows the error here.
  let listStatus: "loading" | "ready" | "error" = roomPresence.status;
  if (roomId === null) listStatus = resolution.kind === "loading" ? "loading" : "error";
  else if (listStatus === "ready" && members === null) listStatus = "loading";

  const view = panelView(param, resolution, list, detail);
  const occupant = view.kind === "ready" ? view.seat.occupant : null;
  // One photo list for chat authors, the open seat's occupant and the Online list (D227).
  const chatPhotos = chatPhotoRefs(chatPanel.view.messages, [
    ...(occupant ? [occupant] : []),
    ...(allMembers ?? []).map((m) => ({
      id: m.memberId,
      hasPhoto: m.hasPhoto ?? false,
      photoVersion: m.photoVersion ?? 0,
    })),
  ]);
  const photoItems = useMemo(
    () => chatPhotos.refs,
    // Keyed by value so polls and reloads keep the cache entries.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chatPhotos.key],
  );
  // One call: `sync` drops ids not in the list, so a second list would evict the occupant.
  const photoUrl = useMemberPhotos(membersApi, photoItems);

  const openSeat = (code: string) =>
    router.push(checkinRoomHref(pathname, requested, code), { scroll: false });
  const onPanelRetry = () => {
    if (resolution.kind === "error") void reloadRooms();
    else if (list.status === "error") void reloadSeats();
    else retryDetail();
  };
  const panelSeat = view.kind === "ready" ? view.seat : null;
  const seatRequest = useCheckinSeatRequest({
    requestsApi,
    seatId: panelSeat?.id ?? null,
    refresh: async () => {
      await Promise.all([refresh(), map.reload()]);
    },
    onGone: () => router.replace(checkinRoomHref(pathname, requested, null), { scroll: false }),
  });

  const flow = useCheckinFlow({
    mySeats,
    rooms: goodRooms,
    lobbies,
    myPresence,
    presenceApi,
    shownCode,
    linked: hasViewLink({ requested, shownCode, openCode }),
    navigate: (code) => router.replace(checkinRoomHref(pathname, code, null), { scroll: false }),
  });

  usePushPresence(
    roomId,
    chatOnScreen({
      tab,
      popupOpen: flow.popup.open,
      roomView: mySeats.status !== "error" && shown.kind === "room",
    }),
  );
  const me = useMyCharacter(apiFetch, flow.popup.open);
  // Worn uploaded items of seat occupants, chat authors and the member (their sheets load once per page).
  const atlas = useWornSheets(
    office,
    uploadedRefsOf([
      ...Object.values(mapView?.seatViews ?? {}).map((v) => v.character),
      ...chatPanel.view.messages.map((m) => m.author.character),
      me.character,
    ]),
  );
  // A member with no seat gets the Request-a-seat card instead of the welcome card (PRE-02, D109).
  if (
    requestCardOpen({
      seats: mySeats.status,
      seatCount: mySeats.seats.length,
      rooms: rooms.status,
      presence: myPresence.status,
      today: checkedInToday(myPresence.data ?? null),
      browsing,
      shownIsRoom: shown.kind === "room",
    })
  ) {
    return (
      <>
        <RequestSeatCardContainer
          rooms={requestCardRooms(offered)}
          requested={requested}
          lobbyCheckIn={flow.lobbyCheckIn}
          onChoose={(code) => {
            setBrowsing(true);
            router.replace(chooseHref(pathname, code, requested, openCode), { scroll: false });
          }}
        />
        {pictureHost}
        {petBattleHost}
        {xidachHost()}
      </>
    );
  }
  // Until the member checks in, the welcome card takes the room view's place (PRE-02, D99).
  if (flow.popup.open) {
    return (
      <>
        <CheckinWelcome
          {...flow.popup}
          name={me.name}
          character={
            me.character ? (
              <LookPreview
                atlas={atlas}
                character={me.character}
                view="front"
                scale={2}
                label={checkinPopupCopy.characterLabel}
              />
            ) : null
          }
        />
        {pictureHost}
        {petBattleHost}
        {xidachHost()}
      </>
    );
  }

  let state: CheckinViewState;
  const choice = checkinViewChoice({
    seats: mySeats.status,
    rooms: rooms.status,
    shownKind: shown.kind,
  });
  if (choice === "seatsError") {
    state = {
      kind: "error",
      code: mySeats.errorCode ?? "internal",
      onRetry: () => void mySeats.reload(),
    };
  } else if (choice === "roomsError") {
    state = {
      kind: "error",
      code: rooms.errorCode ?? "internal",
      onRetry: () => void rooms.reload(),
    };
  } else if (choice === "loading") {
    state = { kind: "loading" };
  } else {
    state = {
      kind: "room",
      map: (
        <RoomMapSection
          state={map.state}
          onRetry={() => void map.reload()}
          onSelect={openSeat}
          catalogImages={catalogImages}
          presenceView={presenceView}
          fill
          exportName={shownCode ?? undefined}
          mapActions={
            <>
              {steer &&
              showBackToSeat({
                my,
                shownRoomId: roomId,
                checkoutShown: flow.button.action.kind === "checkout",
                away,
              }) ? (
                <Button
                  type="button"
                  variant="pixel"
                  aria-label={movementCopy.backToSeatLabel}
                  onClick={backToSeat}
                >
                  {movementCopy.backToSeat}
                </Button>
              ) : null}
              {chair.showBack ? <BackToChairButton onPress={chair.back} /> : null}
              <ScenePictureButton picture={picture} />
              {showStatusPicker({ myRoomId: my?.roomId, shownRoomId: roomId }) ? (
                <PresenceStatusPicker
                  current={my?.status ?? null}
                  busy={statusSetter.busy}
                  errorCode={statusSetter.errorCode}
                  onPick={(s) => void statusSetter.setStatus(s)}
                />
              ) : null}
              {steer ? (
                <EmotePalette
                  busy={emotes.busy}
                  errorCode={emotes.errorCode}
                  onSend={(e) => void emotes.send(e)}
                />
              ) : null}
            </>
          }
          topRight={
            <>
              {xidachTable && roomId !== null && (
                <XidachTableList key={roomId} snapshot={roomXidach.snapshot} roomId={roomId} />
              )}
              <VolumeControl
                volume={listening.volume}
                view={listening.view}
                status={listening.status}
                onVolume={listening.setVolume}
                onToggleMute={listening.toggleMute}
              />
              <NowPlaying state={music.snapshot?.state ?? null} />
              <LoungeQueueButton state={music.snapshot?.state ?? null} onOpen={openMusicPanel} />
            </>
          }
          fitKey={map.roomId ?? undefined}
          {...CHECKIN_MAP}
          panelSlot={<div ref={setMapSlot} />}
          notice={
            <>
              {mover.errorCode ? (
                <p role="alert" className="text-label font-semibold text-danger">
                  {presenceCopy.moveError(mover.errorCode)}
                </p>
              ) : null}
              <p
                role="status"
                className={
                  petBattle.notice ? "text-label font-semibold text-text-secondary" : "sr-only"
                }
              >
                {walkText(petBattle.notice)}
              </p>
            </>
          }
        />
      ),
    };
  }

  return (
    <>
      <CheckinView
        state={state}
        panelSlot={<div ref={setColumnSlot} />}
        button={<CheckinButton {...flow.button} />}
        sidePanel={
          <CheckinSidePanel
            tab={tab}
            onTab={setTab}
            unread={chatPanel.unread}
            present={presentCount(allMembers)}
            chat={
              <ChatDropZone
                shown={tab === "chat"}
                enabled={chatPanel.composer.mode === "compose"}
                onFile={(f) => void chatPanel.composer.image.attach(f)}
                onRefuse={chatPanel.composer.image.refuse}
              >
                <RoomChat
                  {...chatPanel.view}
                  thank={thanks.control}
                  gift={thanks.gift}
                  photoUrl={(a) => {
                    const r = chatPhotos.byId.get(a.memberId);
                    return r ? photoUrl(r) : null;
                  }}
                  atlas={atlas}
                  lobby={lobbies.some((l) => l.roomId === roomId)}
                  now={new Date()}
                  hint={<ChatPushHint />}
                  composer={
                    <ChatComposer
                      {...chatPanel.composer}
                      atlas={atlas}
                      mentionPhotoUrl={(id) => {
                        const r = chatPhotos.byId.get(id);
                        return r ? photoUrl(r) : null;
                      }}
                      checkIn={
                        flow.button.action.kind === "checkin"
                          ? {
                              onPress: flow.button.onPress,
                              busy: flow.button.busy,
                              errorCode: flow.button.errorCode,
                            }
                          : null
                      }
                    />
                  }
                />
              </ChatDropZone>
            }
            whosHere={
              <WhosHere
                thank={thanks.control}
                gift={thanks.gift}
                photoUrl={(id) => {
                  const r = chatPhotos.byId.get(id);
                  return r ? photoUrl(r) : null;
                }}
                status={listStatus}
                rows={whosHereRows({
                  lobbyShown,
                  members: allMembers ?? [],
                  seatViews: mapView?.seatViews ?? {},
                  placedCodes: new Set(mapView?.layout.seats.map((s) => s.code)),
                })}
                stale={poll.stale}
                atlas={atlas}
                onFocus={(code) => setFocus((f) => ({ code, n: (f?.n ?? 0) + 1 }))}
                onFocusMember={(memberId) =>
                  setFocusMember((f) => ({ memberId, n: (f?.n ?? 0) + 1 }))
                }
                onRetry={() => (roomId === null ? void reloadRooms() : void roomPresence.refresh())}
              />
            }
          />
        }
        switcher={
          <div className="flex w-full min-w-0 flex-col gap-2">
            <RoomSwitcherView
              rooms={goodRooms}
              current={shownCode}
              onPick={(code) => {
                const href = checkinGoTarget(pathname, code, shownCode);
                if (href) router.push(href);
              }}
            />
            <FindColleague
              apiFetch={apiFetch}
              presenceApi={presenceApi}
              lobbies={lobbies}
              atlas={office}
              onFind={onFind}
              announcement={foundNote}
            />
          </div>
        }
      />
      {shown.kind === "room" && (
        <SeatDetailPanel
          thank={thanks.control}
          gift={thanks.gift}
          view={view}
          seatCode={openCode}
          onClose={() =>
            router.replace(checkinRoomHref(pathname, requested, null), { scroll: false })
          }
          onRetry={onPanelRetry}
          occupantPhoto={occupant ? photoUrl(occupant) : null}
          focusSignal={seatRequest.focusSignal}
          actions={
            <CheckinSeatActions
              tier={tier}
              seat={panelSeat}
              roomDisabled={resolution.kind === "found" && resolution.room.disabled}
              pending={seatRequest.pending}
              notice={seatRequest.notice}
              info={seatRequest.info}
              busy={seatRequest.busy}
              onRequest={(seat) => void seatRequest.request(seat)}
              onCancel={(id) => void seatRequest.cancel(id)}
              sitHere={
                panelSeat &&
                showSitHere({ my, shownRoomId: roomId, detailSeatId: panelSeat.id, away })
                  ? { onPress: backToSeat, seatCode: panelSeat.code }
                  : undefined
              }
            />
          }
        />
      )}
      {thanks.dialog}
      <LotteryPanel
        open={lotteryOpen && kioskHere}
        snapshot={lottery.snapshot}
        status={lottery.status}
        refresh={lottery.refresh}
        viewer={lotteryViewer}
        onClose={() => setLotteryOpen(false)}
      />
      <LotteryBuySheet
        open={buyOpen && kioskHere}
        snapshot={lottery.snapshot}
        refresh={lottery.refresh}
        viewer={lotteryViewer}
        lotteryApi={lotteryApi}
        pointsApi={pointsApi}
        onClose={() => setBuyOpen(false)}
      />
      {roomId !== null && (
        <MusicPanel
          open={musicOpen}
          roomId={roomId}
          state={music.snapshot?.state ?? null}
          isAdmin={tier !== null && atLeast(tier, "admin")}
          jukeboxApi={jukeboxApi}
          musicApi={musicApi}
          refresh={music.refresh}
          onClose={() => setMusicOpen(false)}
          lounge={
            <LoungePanel
              roomId={roomId}
              state={music.snapshot?.state ?? null}
              checkedInHere={steer}
              isAdmin={tier !== null && atLeast(tier, "admin")}
              ownMemberId={chatPanel.view.ownMemberId}
              loungeApi={loungeApi}
              musicApi={musicApi}
              pointsApi={pointsApi}
              refresh={music.refresh}
              refreshPresence={() => void myPresence.refresh()}
            />
          }
        />
      )}
      {pictureHost}
      {petBattleHost}
      {xidachHost(quickChat({ composer: chatPanel.composer, post: chatPanel.post, tab, setTab }))}
    </>
  );
}

/** The check-in room view. `useSearchParams` sits inside `<Suspense>`. Renders only below `AuthGate`. */
export function CheckinPage() {
  const session = useSession();
  const handle = useRef<TugSheetHandle | null>(null);
  const refresh = useRef(() => {});
  const [tugOpen, setTugOpen] = useState(false);
  // One organization's member (not the member id, which is unknown during a room change).
  const owner = `${session?.orgId ?? ""}/${session?.email ?? ""}`;
  return (
    <>
      {/* Outside the views below, so that none of them can unmount a running match. */}
      <TugSheet
        key={owner}
        owner={owner}
        handle={handle}
        onOpenChange={setTugOpen}
        onMatch={() => refresh.current()}
      />
      <Suspense
        fallback={
          <div className="page-content max-w-none!">
            <Card className="h-48 animate-pulse">
              <div aria-busy="true" />
            </Card>
          </div>
        }
      >
        <CheckinPageInner tug={{ handle, refresh, open: tugOpen }} />
      </Suspense>
    </>
  );
}
