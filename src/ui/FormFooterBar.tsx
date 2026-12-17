import { Button } from "./Button";
import { Icon } from "./Icon";

export type FooterStatus = {
  tone: "saved" | "dirty" | "busy" | "error";
  text: string;
  detail?: string;
};

/** Save status on the left, Cancel and a submit Save on the right. In flow by default; `sticky` pins it to the bottom of the scroll area with room for the Help button. Copy-free. */
export function FormFooterBar({
  status,
  cancelLabel,
  saveLabel,
  busyLabel,
  canCancel,
  canSave,
  busy,
  onCancel,
  sticky = false,
}: {
  status: FooterStatus;
  cancelLabel: string;
  saveLabel: string;
  busyLabel: string;
  canCancel: boolean;
  canSave: boolean;
  busy: boolean;
  onCancel: () => void;
  sticky?: boolean;
}) {
  const isError = status.tone === "error";
  return (
    <div
      data-slot={sticky ? "save-bar" : undefined}
      className={[
        "flex flex-wrap items-center justify-between gap-3 border-t border-divider",
        sticky
          ? "sticky bottom-0 z-10 bg-surface py-3 pe-[calc(--spacing(16))] shadow-card md:pe-[calc(--spacing(20))] tight:static"
          : "pt-4",
      ].join(" ")}
    >
      <p
        role={isError ? "alert" : "status"}
        className={[
          "flex min-w-0 items-center gap-2 text-label font-semibold",
          isError ? "text-danger" : "text-text-primary",
        ].join(" ")}
      >
        {status.tone === "saved" && (
          <Icon name="check" size={18} className="shrink-0 text-success" />
        )}
        <span className={isError ? "min-w-0 break-words" : "truncate"}>{status.text}</span>
        {status.detail && (
          <span className="hidden font-normal text-text-secondary sm:inline">{status.detail}</span>
        )}
      </p>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button type="button" variant="tonal" disabled={!canCancel || busy} onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button type="submit" icon="check" disabled={!canSave || busy}>
          {busy ? busyLabel : saveLabel}
        </Button>
      </div>
    </div>
  );
}
