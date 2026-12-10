/**
 * Material Symbols used by the app, alphabetical (the Google Fonts `icon_names` subset requires it).
 * Add a name here before using it; `Icon` only accepts these.
 */
export const ICON_NAMES = [
  "add",
  "arrow_downward",
  "arrow_forward",
  "arrow_upward",
  "auto_awesome",
  "block",
  "bug_report",
  "category",
  "chair",
  "check",
  "close",
  "contrast",
  "copyright",
  "dark_mode",
  "description",
  "desktop_windows",
  "edit",
  "edit_square",
  "event",
  "event_seat",
  "expand_more",
  "fact_check",
  "factory",
  "flag",
  "grid_view",
  "group",
  "history",
  "inbox",
  "info",
  "lan",
  "left_panel_close",
  "left_panel_open",
  "library_music",
  "light_mode",
  "lock",
  "login",
  "logout",
  "mail",
  "meeting_room",
  "notifications",
  "open_in_new",
  "palette",
  "person",
  "qr_code",
  "question_mark",
  "restart_alt",
  "schedule",
  "search",
  "sell",
  "space_dashboard",
  "star",
  "swap_horiz",
  "sync",
  "tune",
  "undo",
  "upload",
  "visibility",
  "visibility_off",
  "volume_down",
  "volume_off",
  "volume_up",
  "volunteer_activism",
] as const;

export type IconName = (typeof ICON_NAMES)[number];

export function iconFontHref(): string {
  return (
    "https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,300..600,0..1,0" +
    `&icon_names=${ICON_NAMES.join(",")}&display=block`
  );
}
