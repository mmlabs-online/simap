export type CelebrationGateInput = {
  pointsOn: boolean;
  visible: boolean;
  modalOpen: boolean;
  whatsNewOpen: boolean;
  editableFocused: boolean;
  celebrationOpen: boolean;
};

/** PTS-14 "When it opens": drop when points are off, wait on any blocker, otherwise open. */
export function celebrationGate(i: CelebrationGateInput): "open" | "wait" | "drop" {
  if (!i.pointsOn) return "drop";
  if (!i.visible || i.modalOpen || i.whatsNewOpen || i.editableFocused || i.celebrationOpen) {
    return "wait";
  }
  return "open";
}

const NOT_TEXT_INPUT = [
  "button",
  "submit",
  "reset",
  "checkbox",
  "radio",
  "range",
  "color",
  "file",
  "image",
  "hidden",
];

/** True for a field the member types in; buttons, checkboxes and radios do not count. */
export function isEditableTarget(
  el: { tagName?: string; type?: string; isContentEditable?: boolean } | null,
): boolean {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = (el.tagName ?? "").toUpperCase();
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  return tag === "INPUT" && !NOT_TEXT_INPUT.includes((el.type ?? "text").toLowerCase());
}
