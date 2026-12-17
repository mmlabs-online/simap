import { portalCopy } from "../copy/portal";
import { Icon } from "../Icon";
import { PREVIEW_DIRS, PREVIEW_POSES, type PoseCell } from "./pixel-look-preview";

const copy = portalCopy.profile.character;

const SEGMENT =
  "relative flex min-h-control min-w-control shrink-0 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-md border border-border bg-surface px-3 text-label text-text-primary has-[:checked]:border-2 has-[:checked]:border-workspace-primary has-[:checked]:font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus";

/** One segmented control: a fieldset of sr-only radios in labels; the checked one shows a border and a check mark. */
function Segmented<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
}: {
  legend: string;
  name: string;
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-1 @2xl:flex-row @2xl:items-center @2xl:gap-2">
      <legend className="sr-only">{legend}</legend>
      <span
        aria-hidden
        className="shrink-0 text-caption @2xl:w-14 font-semibold text-text-secondary"
      >
        {legend}
      </span>
      <div className="flex min-w-0 flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.id} className={SEGMENT}>
            <input
              type="radio"
              name={name}
              value={o.id}
              checked={value === o.id}
              onChange={() => onChange(o.id)}
              className="sr-only"
            />
            {value === o.id && <Icon name="check" size={16} className="text-workspace-primary" />}
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** "Pose" and "Facing" segmented controls over the same `PoseCell` state the old 12-tile grid used. Pure view. */
export function PoseControls({
  pose,
  onChange,
}: {
  pose: PoseCell;
  onChange: (pose: PoseCell) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <Segmented
        legend={copy.poseLegend}
        name="look-pose"
        options={PREVIEW_POSES.map((p) => ({ id: p.anim, label: copy.poses[p.anim] }))}
        value={pose.anim}
        onChange={(anim) => onChange({ ...pose, anim })}
      />
      <Segmented
        legend={copy.facingLegend}
        name="look-facing"
        options={PREVIEW_DIRS.map((d) => ({ id: d, label: copy.dirs[d] }))}
        value={pose.dir}
        onChange={(dir) => onChange({ ...pose, dir })}
      />
    </div>
  );
}
