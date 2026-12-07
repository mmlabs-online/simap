import type { Season } from "@/lib/season";
import { Button } from "../Button";
import { themeCopy } from "../copy/theme";

/** Literal class strings, so Tailwind generates them. One swatch per token a season can override. */
const SWATCHES = [
  "bg-workspace-primary",
  "bg-workspace-hover",
  "bg-workspace-action",
  "bg-workspace-action-hover",
  "bg-pixel-primary",
  "bg-pixel-hover",
  "bg-focus",
] as const;

const PANELS = [
  { theme: "light", heading: themeCopy.light, label: themeCopy.lightPreview },
  { theme: "dark", heading: themeCopy.dark, label: themeCopy.darkPreview },
] as const;

/** Light and dark panels of a season's colours. Scoped by attributes on the panels, so the live app does not change. */
export function SeasonPreview({ season }: { season: Season | null }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-label text-text-secondary">
        {themeCopy.previewCaption}
        {season === null ? ` ${themeCopy.previewNone}` : ""}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        {PANELS.map((p) => (
          <div
            key={p.theme}
            role="group"
            aria-label={p.label}
            data-theme={p.theme}
            data-season={season ?? undefined}
            className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 text-text-primary"
          >
            <p className="text-label font-semibold">{p.heading}</p>
            <div inert className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-3">
                <Button tabIndex={-1}>{themeCopy.sample.button}</Button>
                <Button variant="pixel" tabIndex={-1}>
                  {themeCopy.sample.pixel}
                </Button>
              </div>
              <span className="text-label text-workspace-primary underline">
                {themeCopy.sample.link}
              </span>
              <span className="w-fit rounded-lg border border-border px-3 py-2 text-label outline-2 outline-offset-2 outline-focus">
                {themeCopy.sample.focus}
              </span>
              <div aria-hidden="true" className="flex gap-2">
                {SWATCHES.map((s) => (
                  <span key={s} className={`size-6 rounded-md ${s}`} />
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
