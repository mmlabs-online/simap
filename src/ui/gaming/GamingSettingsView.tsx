import type { ReactNode } from "react";
import { apiErrorMessage } from "../copy/api";
import { gamingCopy } from "../copy/gaming";
import { Button } from "../Button";
import { Card } from "../Card";
import type { GamingDraft, GamingForm } from "./gaming-state";
import { SiLoteriSection } from "./SiLoteriSection";

export type GamingViewState =
  | { status: "loading" }
  | { status: "error"; errorCode: string }
  | { status: "ready"; form: GamingForm };

export type GamingSettingsViewProps = {
  access: "ok" | "forbidden";
  state: GamingViewState;
  onRetry: () => void;
  onChange: <K extends keyof GamingDraft>(key: K, value: GamingDraft[K]) => void;
  onSave: () => void;
};

/** The page heading and lead; every game's section goes inside. */
export function GamingPageFrame({ children }: { children: ReactNode }) {
  return (
    <div className="page-content flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-display text-text-primary">{gamingCopy.title}</h1>
        <p className="text-body text-text-secondary">{gamingCopy.lead}</p>
      </div>
      {children}
    </div>
  );
}

/** The Gaming page with the SiLoteri section. Pure: data and handlers come from props. */
export function GamingSettingsView(props: GamingSettingsViewProps) {
  return (
    <GamingPageFrame>
      {props.access === "forbidden" ? (
        <Card className="px-6 py-12 text-center">
          <p role="alert" className="text-label text-text-secondary">
            {gamingCopy.noAccess}
          </p>
        </Card>
      ) : (
        <GamingBody {...props} />
      )}
    </GamingPageFrame>
  );
}

/** The SiLoteri part: loading, error or the card. */
export function GamingBody(props: Omit<GamingSettingsViewProps, "access">) {
  const { state } = props;
  if (state.status === "loading") {
    return (
      <Card className="max-w-3xl p-6">
        <p aria-busy="true" className="text-label text-text-secondary">
          {gamingCopy.loading}
        </p>
      </Card>
    );
  }
  if (state.status === "error") {
    return (
      <Card className="flex max-w-3xl flex-col items-start gap-4 p-6">
        <p role="alert" className="text-label font-semibold text-danger">
          {apiErrorMessage(state.errorCode)}
        </p>
        <Button variant="tonal" onClick={props.onRetry}>
          {gamingCopy.retry}
        </Button>
      </Card>
    );
  }
  return <SiLoteriSection form={state.form} onChange={props.onChange} onSave={props.onSave} />;
}
