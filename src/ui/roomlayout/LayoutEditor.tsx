"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { fromPlanAfter, showFromPlanNotice, type FromPlan } from "@/lib/layout-editor/ai-dialog";
import { aiButtonState, roomHasOccupant } from "@/lib/layout-editor/ai-gate";
import {
  editorFlags,
  editorItems,
  editorReducer,
  initEditor,
  savePayload,
} from "@/lib/layout-editor/editor-state";
import { floorOptions } from "@/lib/layout-editor/floor-options";
import {
  catalogPalette,
  editorPaletteGroups,
  seatSetPalette,
  seatSetSwatchEntries,
  toolPaletteKey,
  type PaletteEntry,
} from "@/lib/layout-editor/palette";
import {
  draftSeatArt,
  draftShapes,
  hiddenNewSeatSets,
  seatSetOf,
} from "@/lib/layout-editor/seat-sets";
import { runSave } from "@/lib/layout-editor/save-run";
import { isTextField, keyAction } from "@/lib/layout-editor/shortcuts";
import { currentFloor, draftToRoomLayout } from "@/lib/layout-editor/draft";
import { bankerBlocked, draftWarnings, lobbyNoDoor } from "@/lib/layout-editor/reachability";
import { AI_SETTINGS_PATH, roomDetailHref } from "@/lib/nav";
import { placedArtEntries, type ArtImageEntry } from "@/lib/sprites/item-art";
import type { SeatSetDto } from "@/lib/seat-sets/types";
import type { PlanImageMeta, Zoom } from "@/lib/sprites/layout";
import type { MapView } from "@/lib/sprites/map-view";
import { PLAN_OPACITY } from "@/lib/validate/plan-image";
import { planImageCopy } from "../copy/plan-image";
import { roomlayoutCopy } from "../copy/roomlayout";
import type { MapItemsState } from "../mapItems/useMapItems";
import { createOpacitySaver, type OpacitySaver } from "../plan-image/opacity-saver";
import type { PlanImageApi } from "../plan-image/plan-image-api";
import { preparePlanImage, planImageErrorMessage } from "../plan-image/prepare";
import { usePlanImage } from "../plan-image/usePlanImage";
import type { SeatsApi } from "../seats/seats-api";
import type { CatalogImages } from "./catalog-images";
import { EditorCanvas } from "./EditorCanvas";
import { EditorInspector } from "./EditorInspector";
import { LayoutAiDialog } from "./LayoutAiDialog";
import { EditorToolbar } from "./EditorToolbar";
import { EditorWarnings } from "./EditorWarnings";
import { EditorStatusLine, LeaveDialog, SaveErrorBanner } from "./EditorViews";
import { FloorPicker } from "./FloorPicker";
import { FromPlanNotice } from "./FromPlanNotice";
import { FloorPlanPanel, type FloorPlanBusy } from "./FloorPlanPanel";
import { Palette, PlacePanel } from "./Palette";
import { ShortcutList } from "./ShortcutList";
import type { LayoutAiApi } from "./layout-ai-api";
import type { AiSettingHook } from "./useAiSetting";
import { useAtlas } from "./useAtlas";
import type { ReloadRoom } from "./ai-run";
import { useLayoutAiRun } from "./useLayoutAiRun";
import { useLeaveGuard } from "./useLeaveGuard";
import { usePlanVisible } from "./usePlanVisible";

type Props = {
  view: MapView;
  roomId: string;
  roomCode: string;
  /** A lobby room: no seat sets in the palette, and a no-door warning (PRE-16). */
  lobby: boolean;
  seatsApi: SeatsApi;
  aiApi: LayoutAiApi;
  /** The room's plan image calls (LAY-08 phase 2); without it the editor has no Floor plan control. */
  planImageApi?: PlanImageApi;
  /** The org's AI setting (the button gate). */
  aiSetting: AiSettingHook;
  catalogImages?: CatalogImages;
  /** The org's map item catalog for the palette and the sizes. */
  palette: Pick<MapItemsState, "status" | "items" | "reload">;
  /** The org's seat sets (hidden ones included) for the palette's seat group. */
  seatSets: { status: "loading" | "ready" | "error"; items: SeatSetDto[]; reload: () => void };
  /** Refetches the layout; the page remounts this editor with the new view. */
  onReload: ReloadRoom;
  /** The custom images the draft shows, called when the set changes (the page loads them). */
  onArtEntries?: (entries: readonly ArtImageEntry[]) => void;
  /** The floor plan run handed over by "New room from floor plan" (`?ai=`), read once (SIM-119.7c). */
  aiRunId?: string | null;
  /** Called once the hand-over was read, so the page can remove it from the URL. */
  onAiHandoverUsed?: () => void;
};

/** The editor for one loaded layout: draft state, the save flow and the leave guard. */
export function LayoutEditor({
  view,
  roomId,
  roomCode,
  lobby,
  seatsApi,
  aiApi,
  planImageApi,
  aiSetting,
  catalogImages,
  palette,
  seatSets,
  onReload,
  onArtEntries,
  aiRunId = null,
  onAiHandoverUsed,
}: Props) {
  const [state, dispatch] = useReducer(editorReducer, view, (v: MapView) =>
    initEditor(v, palette.items, seatSets.items),
  );
  const [zoom, setZoom] = useState<Zoom>(2);
  useEffect(() => {
    dispatch({ type: "catalog", items: palette.items });
  }, [palette.items]);
  useEffect(() => {
    dispatch({ type: "seatSets", sets: seatSets.items });
  }, [seatSets.items]);
  const groups = useMemo(() => {
    return editorPaletteGroups({
      seatGroup: seatSetPalette(seatSets.items, roomlayoutCopy.editor.palette.seatGroup),
      catalog: catalogPalette(palette.items),
      lobby,
    });
  }, [palette.items, seatSets.items, lobby]);
  const paletteStatus =
    palette.status === "error" || seatSets.status === "error"
      ? "error"
      : palette.status === "loading" || seatSets.status === "loading"
        ? "loading"
        : "ready";
  // Layout rows win over palette rows, so a placed hidden item keeps its name.
  const names = useMemo(
    () => new Map([...palette.items, ...view.items].map((i) => [i.builtinKey, i.name])),
    [palette.items, view.items],
  );
  const artItems = useMemo(
    () => editorItems(state.layoutItems, state.palette),
    [state.layoutItems, state.palette],
  );
  const floor = currentFloor(state.history.present);
  const floorSprite = floor.kind === "single" ? floor.sprite : null;
  const floors = useMemo(
    () => floorOptions(state.palette, state.layoutItems, floorSprite),
    [state.palette, state.layoutItems, floorSprite],
  );
  const { atlas } = useAtlas();

  // The plan image background is not part of the layout: its state lives here, outside the reducer and the draft.
  const [planMeta, setPlanMeta] = useState<PlanImageMeta | null>(view.planImage ?? null);
  const [opacity, setOpacity] = useState<number>(view.planImage?.opacity ?? PLAN_OPACITY.default);
  const [planBusy, setPlanBusy] = useState<FloorPlanBusy>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [planNotice, setPlanNotice] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const planShown = usePlanVisible();
  const planImg = usePlanImage(planImageApi, roomId, planMeta?.version ?? null);
  const saverRef = useRef<OpacitySaver | null>(null);
  const savedOpacity = useRef(planMeta?.opacity ?? null);
  savedOpacity.current = planMeta?.opacity ?? null;
  useEffect(() => saverRef.current?.seed(planMeta?.opacity ?? null), [planMeta?.opacity]);
  useEffect(() => {
    if (!planImageApi) return;
    const saver = createOpacitySaver({
      save: (id, n) =>
        planImageApi
          .setOpacity(id, n)
          .then((r) => (r.ok ? { ok: true as const, meta: r.value } : r)),
      onSaved: (m) => setPlanMeta((prev) => (prev ? { ...prev, opacity: m.opacity } : prev)),
      onFailed: (_code, last) => {
        if (last !== null) setOpacity(last);
        setPlanError(planImageCopy.errors.opacity);
      },
    });
    saver.seed(savedOpacity.current);
    saverRef.current = saver;
    return () => {
      saver.dispose();
      saverRef.current = null;
    };
  }, [planImageApi]);
  const uploadPlan = async (file: File) => {
    if (!planImageApi || planBusy) return;
    setPlanBusy("upload");
    setPlanError(null);
    setPlanNotice(null);
    try {
      const prepared = await preparePlanImage(file);
      if (!prepared.ok) {
        setPlanError(planImageErrorMessage(prepared.code));
        return;
      }
      const r = await planImageApi.put(roomId, prepared.bytes, prepared.mime);
      if (!r.ok) {
        setPlanError(planImageErrorMessage(r.code));
        return;
      }
      setPlanMeta(r.value);
      setOpacity(r.value.opacity);
      planShown.show();
      setPlanNotice(planImageCopy.saved);
    } finally {
      setPlanBusy(null);
    }
  };
  const removePlan = async () => {
    if (!planImageApi || planBusy) return;
    setPlanBusy("remove");
    setPlanError(null);
    setPlanNotice(null);
    try {
      const r = await planImageApi.remove(roomId);
      // A 404 means it is already gone.
      if (r.ok || r.code === "not_found") {
        setPlanMeta(null);
        setPlanNotice(planImageCopy.removed);
      } else {
        setPlanError(planImageErrorMessage(r.code));
      }
    } finally {
      setPlanBusy(null);
      setConfirmRemove(false);
    }
  };
  const planSource = planImg.status === "ready" ? planImg.source : null;
  const planPaint = useMemo(
    () =>
      planMeta && planShown.shown && planSource
        ? { source: planSource, width: planMeta.width, height: planMeta.height, opacity }
        : null,
    [planMeta, planShown.shown, planSource, opacity],
  );
  const seatArt = useMemo(
    () => draftSeatArt(state.history.present, seatSets.items),
    [state.history.present, seatSets.items],
  );
  const setArt = useMemo(
    () => Object.fromEntries(seatSets.items.flatMap((s) => (s.art ? [[s.id, s.art]] : []))),
    [seatSets.items],
  );
  // The floor swatches need their custom images too, placed or not.
  const entries = useMemo(() => {
    const placed = placedArtEntries(
      draftToRoomLayout(state.history.present),
      artItems,
      draftShapes(state.history.present),
      seatArt,
    );
    const have = new Set(placed.map((e) => e.id));
    const setSwatches = seatSetSwatchEntries(seatSets.items).filter((e) => !have.has(e.id));
    for (const e of setSwatches) have.add(e.id);
    const swatches = placedArtEntries(
      {
        w: 1,
        h: 1,
        seats: [],
        fixtures: [],
        floors: floors.map((f) => ({ sprite: f.builtinKey, x: 0, y: 0, w: 1, h: 1 })),
      },
      floors,
    ).filter((e) => !have.has(e.id));
    return [...placed, ...setSwatches, ...swatches];
  }, [state.history.present, artItems, floors, seatArt, seatSets.items]);
  const entriesKey = entries.map((e) => `${e.id}@${e.imageVersion}`).join(",");
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  useEffect(() => {
    onArtEntries?.(entriesRef.current);
  }, [entriesKey, onArtEntries]);
  const flags = editorFlags(state);
  const saving = state.save.status === "saving";
  const guard = useLeaveGuard(flags.dirty);
  const draft = state.history.present;
  const occupied = useMemo(() => roomHasOccupant(view.seatViews), [view]);
  const ai = useLayoutAiRun({
    roomId,
    api: aiApi,
    editor: { state, dispatch },
    onReload,
    planImage: planMeta,
  });
  // Hand-over from "New room from floor plan": open the Generate dialog at step 2 once, then drop the query.
  const [fromPlan, setFromPlan] = useState<FromPlan | null>(null);
  const handoverRead = useRef(false);
  useEffect(() => {
    if (handoverRead.current || !aiRunId) return;
    handoverRead.current = true;
    const usable = planMeta !== null && !state.readOnly;
    if (usable) ai.actions.resume(aiRunId);
    setFromPlan({ runId: usable ? aiRunId : null, drafted: false });
    onAiHandoverUsed?.();
  }, [aiRunId, planMeta, state.readOnly, ai.actions, onAiHandoverUsed]);
  useEffect(() => {
    setFromPlan((p) => fromPlanAfter(p, ai.s));
  }, [ai.s]);
  const planSrc = (planImg.status === "ready" ? planImg.source : null) as { src?: unknown } | null;
  const planPreviewUrl = typeof planSrc?.src === "string" ? planSrc.src : null;
  const aiState = aiButtonState({
    readOnly: state.readOnly,
    setting: aiSetting,
    occupied,
    running: ai.running,
    saving,
    dirty: flags.dirty,
  });
  const warnings = useMemo(() => draftWarnings(draft, state.specs), [draft, state.specs]);
  const noDoorLobby = useMemo(
    () => lobby && lobbyNoDoor(draft, state.specs),
    [lobby, draft, state.specs],
  );
  const noRoomForBanker = useMemo(() => bankerBlocked(draft, state.specs), [draft, state.specs]);
  const { tool } = state;
  const frozen = state.readOnly || saving;
  const resizeRefused = state.notice?.kind === "refused" && state.notice.code === "resize_cut";
  const trayRef = tool?.kind === "tray" ? draft.tray.find((t) => t.id === tool.seatId) : undefined;
  const seatTool = tool?.kind === "desk" ? tool : trayRef;
  const toolName =
    tool === null
      ? null
      : tool.kind === "desk" && tool.set
        ? (seatSets.items.find((s) => s.id === tool.set?.setId)?.name ??
          roomlayoutCopy.editor.itemName({
            kind: "seat",
            sprite: "",
            code: null,
            set: seatSetOf(tool),
          }))
        : roomlayoutCopy.editor.itemName(
            tool.kind === "fixture"
              ? { kind: "fixture", sprite: tool.sprite, code: null }
              : {
                  kind: "seat",
                  sprite: "",
                  code: trayRef?.code ?? null,
                  set: seatSetOf(seatTool ?? {}),
                },
            tool.kind === "fixture" ? names.get(tool.sprite) : undefined,
          );
  const hiddenSets = hiddenNewSeatSets(draft, state.baseline, state.seatSets);
  const backHref = roomDetailHref(roomCode) ?? "/rooms";

  // Ctrl+S is a second trigger: the ref makes a duplicate PUT impossible before the next render.
  const inFlight = useRef(false);
  const save = async () => {
    if (inFlight.current || !flags.canSave) return;
    const payload = savePayload(state);
    if (!payload.ok) return;
    inFlight.current = true;
    dispatch({ type: "saveStart" });
    try {
      const out = await runSave(
        {
          draft: state.history.present,
          baseline: state.baseline,
          baseVersion: state.baseVersion,
          roomId,
          specs: state.specs,
        },
        seatsApi,
      );
      if (out.status === "saved") dispatch({ type: "saveDone", view: out.view });
      else {
        dispatch({
          type: "saveFailed",
          code: out.code,
          detail: out.detail,
          progress: out.progress,
        });
        // A stale palette: refresh the sets so the warning names the hidden one.
        if (out.code === "layout_item_hidden") seatSets.reload();
      }
    } finally {
      inFlight.current = false;
    }
  };

  return (
    <div
      className="flex flex-col gap-3"
      onKeyDown={(e) => {
        const r = keyAction(
          {
            key: e.key,
            ctrl: e.ctrlKey,
            meta: e.metaKey,
            shift: e.shiftKey,
            alt: e.altKey,
            repeat: e.repeat,
            composing: e.nativeEvent.isComposing,
            defaultPrevented: e.defaultPrevented,
            inTextField: isTextField(e.target as HTMLElement | null),
          },
          // The canvas stops keys while a gesture runs, so none reach this handler then.
          {
            dialogOpen: guard.pending !== null || ai.s.open,
            gesturing: false,
            armed: tool !== null,
            hasSelection: state.selection.length > 0,
          },
        );
        if (!r) return;
        e.preventDefault();
        if (r.type === "nudge") dispatch(r);
        else if (r.type === "save") void save();
        else if (r.type === "escape") dispatch({ type: tool ? "disarm" : "selectNone" });
        else dispatch({ type: r.type });
      }}
    >
      <EditorToolbar
        dirty={flags.dirty}
        canUndo={flags.canUndo && !saving}
        canSave={flags.canSave}
        saving={saving}
        saveBlock={flags.saveBlock}
        onBack={() => guard.request(backHref)}
        onUndo={() => dispatch({ type: "undo" })}
        onSave={() => void save()}
        plan={planMeta ? { shown: planShown.shown, onToggle: planShown.toggle } : undefined}
        ai={{
          state: aiState,
          onOpen: ai.actions.open,
          onSettings: () => guard.request(AI_SETTINGS_PATH),
          onRetry: aiSetting.reload,
        }}
      />
      {state.save.status === "error" && (
        <SaveErrorBanner
          code={state.save.code}
          detail={state.save.detail}
          roomHref={backHref}
          onReload={onReload}
          onRetry={() => void save()}
        />
      )}
      {showFromPlanNotice(fromPlan, ai.s) && (
        <FromPlanNotice
          onRetry={() =>
            fromPlan?.runId && planMeta ? ai.actions.resume(fromPlan.runId) : ai.actions.open()
          }
        />
      )}
      <EditorStatusLine notice={state.notice} />
      <EditorWarnings
        noDoor={warnings.noDoor}
        unreachable={warnings.unreachable}
        noDoorLobby={noDoorLobby}
        bankerBlocked={noRoomForBanker}
        hiddenSets={hiddenSets}
      />
      <div className="grid grid-cols-[minmax(0,1fr)_--spacing(72)] items-start gap-4">
        <EditorCanvas
          draft={draft}
          seatDevices={state.seatDevices}
          selection={state.selection}
          zoom={zoom}
          onZoom={setZoom}
          tool={tool}
          frozen={frozen}
          onAction={dispatch}
          catalogImages={catalogImages}
          seatArt={seatArt}
          items={artItems}
          specs={state.specs}
          plan={planPaint}
        />
        <div className="flex flex-col gap-4">
          <PlacePanel
            toolName={toolName}
            disabled={frozen}
            onPlace={(x, y) => dispatch({ type: "place", x, y })}
            onDone={() => dispatch({ type: "disarm" })}
          />
          <Palette
            groups={groups}
            status={paletteStatus}
            onRetry={() => {
              palette.reload();
              seatSets.reload();
            }}
            armed={toolPaletteKey(tool)}
            disabled={frozen}
            onArm={(e: PaletteEntry) =>
              dispatch({
                type: "arm",
                tool: e.set ? { kind: "desk", set: e.set } : { kind: "fixture", sprite: e.sprite },
              })
            }
            atlas={atlas}
            catalogImages={catalogImages}
            previewItems={artItems}
            setArt={setArt}
          />
          <EditorInspector
            draft={draft}
            selection={state.selection}
            disabled={frozen}
            tool={tool}
            names={names}
            resizeRefused={resizeRefused}
            onArmTray={(seatId) => dispatch({ type: "arm", tool: { kind: "tray", seatId } })}
            onResize={(w, h) => dispatch({ type: "resize", w, h })}
            onSelect={(key, additive) => dispatch({ type: "select", key, additive })}
            onMove={(dx, dy) => dispatch({ type: "move", dx, dy })}
            onRotate={() => dispatch({ type: "rotate" })}
            seatSets={state.seatSets}
            onSwitchSet={(setId) => dispatch({ type: "switchSet", setId })}
            onDelete={() => dispatch({ type: "delete" })}
          />
          <FloorPicker
            options={floors}
            current={floor}
            disabled={frozen}
            atlas={atlas}
            catalogImages={catalogImages}
            onPick={(sprite) => dispatch({ type: "floor", sprite })}
          />
          {view.planImage !== undefined && planImageApi && (
            <FloorPlanPanel
              meta={planMeta}
              image={planImg}
              shown={planShown.shown}
              opacity={opacity}
              busy={planBusy}
              error={planError}
              notice={planNotice}
              confirmRemove={confirmRemove}
              onPick={(file) => void uploadPlan(file)}
              onOpacity={(n) => {
                setOpacity(n);
                setPlanError(null);
                saverRef.current?.change(roomId, n);
              }}
              onAskRemove={() => setConfirmRemove(true)}
              onCancelRemove={() => setConfirmRemove(false)}
              onRemove={() => void removePlan()}
            />
          )}
          <ShortcutList />
        </div>
      </div>
      <LayoutAiDialog
        s={ai.s}
        waitPhase={ai.waitPhase}
        provider={aiSetting.status === "ready" ? aiSetting.view.provider : null}
        imagePreviewUrl={planPreviewUrl}
        onUploadPlan={
          view.planImage !== undefined && planImageApi ? (f) => void uploadPlan(f) : undefined
        }
        uploadBusy={planBusy === "upload"}
        uploadError={planError}
        actions={ai.actions}
        onReload={ai.actions.reload}
        onSettings={() => {
          ai.actions.close({ reload: false });
          guard.request(AI_SETTINGS_PATH);
        }}
      />
      <LeaveDialog open={guard.pending !== null} onStay={guard.stay} onLeave={guard.leave} />
    </div>
  );
}
