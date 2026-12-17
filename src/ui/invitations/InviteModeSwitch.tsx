import { invitationsBulkCopy } from "../copy/invitations-bulk";

export type InviteMode = "single" | "bulk";

/** One address / many addresses. Shown only to callers who may invite a User (Admin, Manager). */
export function InviteModeSwitch({
  mode,
  disabled = false,
  onChange,
}: {
  mode: InviteMode;
  disabled?: boolean;
  onChange: (m: InviteMode) => void;
}) {
  const c = invitationsBulkCopy;
  const options: [InviteMode, string][] = [
    ["single", c.modeOne],
    ["bulk", c.modeMany],
  ];
  return (
    <fieldset disabled={disabled} className="flex flex-wrap items-center gap-4 px-1">
      <legend className="sr-only">{c.modeLegend}</legend>
      {options.map(([value, label]) => (
        <label
          key={value}
          className="flex min-h-control cursor-pointer items-center gap-2 text-label text-text-primary"
        >
          <input
            type="radio"
            name="invite-mode"
            value={value}
            checked={mode === value}
            onChange={() => onChange(value)}
            className="size-5 cursor-pointer accent-workspace-action"
          />
          <span>{label}</span>
        </label>
      ))}
    </fieldset>
  );
}
