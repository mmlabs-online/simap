import type { EffectKey, Season } from "@/lib/season";

/** Configurations → Theme (SHL-04). Season names come from the SEASONS registry, not from here. */
export const themeCopy = {
  title: "Theme",
  lead: "Choose a seasonal colour theme for your whole organization.",
  noAccess: "Only admins can change the theme.",
  seasonLabel: "Season",
  none: "None",
  current: (name: string) => `Current: ${name}`,
  hint: "Applies to every member of this organization, in light and dark mode. Members cannot turn it off. It stays on until an admin sets it to None. Other members see a change the next time simap loads or when they return to the tab.",
  effectsLabel: "Effects",
  effectsHint: "Saved with the season. Every member sees them, like the colours.",
  previewTitle: "Preview",
  previewCaption: "Colours only. Effects show after you save.",
  previewNone: "No season: the normal colours.",
  light: "Light",
  dark: "Dark",
  lightPreview: "Light preview",
  darkPreview: "Dark preview",
  sample: { button: "Button", pixel: "Pixel button", link: "Link", focus: "Focus ring" },
  save: "Save",
  saving: "Saving…",
  savedOn: "Theme saved. It is on for all members.",
  savedOff: "Theme turned off.",
  loading: "Loading…",
  retry: "Try again",
};

type EffectCopy = { label: string; hint: string };

/** Per-season label and hint of each effect (SHL-06 amendment): Tet calls its snowfall "Falling blossoms". */
const effectCopyBySeason = {
  christmas: {
    snowfall: {
      label: "Snowfall",
      hint: "Pixel snowflakes fall over every page. Hidden for members who prefer reduced motion.",
    },
    "season-cursor": {
      label: "Season cursor",
      hint: "Replaces the mouse arrow with a seasonal one. Touch screens are not affected.",
    },
  },
  tet: {
    snowfall: {
      label: "Falling blossoms",
      hint: "Apricot and peach blossoms and petals drift down over every page. Hidden for members who prefer reduced motion.",
    },
    "season-cursor": {
      label: "Season cursor",
      hint: "Replaces the mouse arrow with a red and gold Lunar New Year one. Touch screens are not affected.",
    },
  },
} satisfies Record<Season, Record<EffectKey, EffectCopy>>;

export function effectCopy(season: Season, key: EffectKey): EffectCopy {
  return effectCopyBySeason[season][key];
}
