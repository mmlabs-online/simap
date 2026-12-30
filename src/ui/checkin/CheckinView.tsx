import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { PANEL_MIN_PX, clampPanelWidth } from "@/lib/checkin-panel-width";
import { Button } from "../Button";
import { Card } from "../Card";
import { apiErrorMessage } from "../copy/api";
import { chatCopy } from "../copy/chat";
import { checkinCopy } from "../copy/checkin";
import { PanelSplitter } from "./PanelSplitter";

export type CheckinViewState =
  | { kind: "loading" }
  | { kind: "error"; code: string; onRetry: () => void }
  | { kind: "room"; map: ReactNode };

/**
 * What the check-in map section gets: opens at the fit-to-screen zoom (D91; defaultZoom is the fallback when the
 * frame cannot be measured), the stepper over the corner, no heading row (SIM-072).
 */
export const CHECKIN_MAP = {
  defaultZoom: 1,
  zoomPlacement: "corner",
  bare: true,
  fitToFrame: true,
  lights: true,
} as const;

/** The slot for the Check in / Check out button (SIM-059): floating below lg, bottom of the sidebar from lg. */
export function CheckinButtonSlot({ children }: { children?: ReactNode }) {
  return (
    <div
      data-slot="checkin-button"
      className="pointer-events-none fixed right-4 z-20 bottom-[calc(--spacing(20)+env(safe-area-inset-bottom))] lg:pointer-events-auto lg:static lg:z-auto lg:col-start-1 lg:row-start-3"
    >
      {children}
    </div>
  );
}

/** The check-in room view. Pure: state and slots come from props. */
export function CheckinView({
  state,
  switcher,
  button,
  sidePanel,
  panelSlot,
}: {
  state: CheckinViewState;
  switcher: ReactNode;
  button?: ReactNode;
  /** The Chat / Online side panel (SIM-082); without it the card shows the placeholder. */
  sidePanel?: ReactNode;
  /** The place of the xì dách panel while there is no map to hold it (GAM-16). */
  panelSlot?: ReactNode;
}) {
  const headingId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [panel, setPanel] = useState(PANEL_MIN_PX);
  // First render matches the server (min width, 2x min viewport = no extra room); the effect measures.
  const [viewport, setViewport] = useState(PANEL_MIN_PX * 2);
  useEffect(() => {
    const onResize = () => {
      setViewport(window.innerWidth);
      setPanel((w) => clampPanelWidth(w, window.innerWidth));
    };
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  let body: ReactNode;
  if (state.kind === "loading") {
    body = (
      <Card className="h-48 animate-pulse">
        <div aria-busy="true" aria-label={checkinCopy.loading} />
      </Card>
    );
  } else if (state.kind === "error") {
    body = (
      <Card className="flex flex-col items-start gap-3 p-4">
        <p role="alert" className="text-label font-semibold text-danger">
          {apiErrorMessage(state.code)}
        </p>
        <Button variant="tonal" size="sm" onClick={state.onRetry}>
          {checkinCopy.retry}
        </Button>
      </Card>
    );
  } else {
    body = state.map;
  }
  const room = state.kind === "room";
  return (
    <div
      ref={rootRef}
      style={{ "--checkin-panel": `${panel}px` } as CSSProperties}
      className="page-content max-w-none! grid grid-cols-[minmax(0,1fr)] content-start gap-4 lg:flex-1 lg:min-h-0 lg:grid-cols-[var(--checkin-panel)_minmax(0,1fr)] lg:grid-rows-[auto_minmax(0,1fr)_auto] lg:content-stretch"
    >
      <h1 className="sr-only">{checkinCopy.title}</h1>
      <div className="min-w-0 lg:col-start-1 lg:row-start-1">{switcher}</div>
      <div className="relative flex min-w-0 flex-col lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:min-h-0">
        {room && (
          <PanelSplitter
            width={panel}
            viewport={viewport}
            containerRef={rootRef}
            onChange={setPanel}
          />
        )}
        {body}
        {panelSlot}
      </div>
      {room && (
        <section
          aria-labelledby={headingId}
          className="flex min-w-0 flex-col pb-[calc(--spacing(32)+env(safe-area-inset-bottom))] lg:col-start-1 lg:row-start-2 lg:min-h-0 lg:pb-0"
        >
          <h2 id={headingId} className="sr-only">
            {chatCopy.panelTitle}
          </h2>
          {sidePanel ?? (
            <Card className="p-4">
              <p className="text-label font-normal text-text-secondary">
                {checkinCopy.whosHerePlaceholder}
              </p>
            </Card>
          )}
        </section>
      )}
      <CheckinButtonSlot>{button}</CheckinButtonSlot>
    </div>
  );
}
