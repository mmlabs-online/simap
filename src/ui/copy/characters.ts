import type { ColourKind } from "@/lib/character-options/types";
import type { WardrobeSlot } from "@/lib/wardrobe/types";

/** Copy for the Admin Characters page (D36). */
export const charactersCopy = {
  title: "Characters",
  eyebrow: "Admin",
  intro:
    "Choose the colours and hair styles members can pick for their character. Hidden options are no longer offered to members. Members who already wear one keep it.",
  noAccess: "Only admins can manage characters.",
  loading: "Loading characters",
  kinds: {
    skin: "Skin",
    hair: "Hair",
    shirt: "Shirt",
    pants: "Pants and shoes",
  } satisfies Record<ColourKind, string>,
  kindsLower: {
    skin: "skin colour",
    hair: "hair colour",
    shirt: "shirt colour",
    pants: "pants and shoes colour",
  } satisfies Record<ColourKind, string>,
  colours: {
    heading: "Colours",
    intro:
      "Each colour has a light, a mid and a dark tone, derived from it. Hiding a colour never deletes it.",
  },
  hairStyles: {
    heading: "Hair styles",
    intro: "Built-in styles. You can rename, hide, show and reorder them.",
    listLabel: "Hair styles",
    lower: "hair style",
  },
  items: {
    heading: "Items",
    intro:
      "Starter items members can wear. Hidden items are no longer offered to members. Members who already wear one keep it.",
    loading: "Loading items",
    slots: {
      top: "Tops",
      outfit: "Outfits",
      headwear: "Headwear",
      face: "Face",
    } satisfies Record<WardrobeSlot, string>,
    empty: "No items in this slot yet.",
    recolourable: "Recolourable",
    noPreview: "No preview for this item yet.",
  },
  counts: (visible: number, hidden: number) => `${visible} visible, ${hidden} hidden`,
  hidden: "Hidden",
  row: {
    rename: "Rename",
    renameLabel: (name: string) => `Rename ${name}`,
    hide: "Hide",
    hideLabel: (name: string) => `Hide ${name}`,
    show: "Show",
    showLabel: (name: string) => `Show ${name}`,
    moveUpLabel: (name: string) => `Move ${name} up`,
    moveDownLabel: (name: string) => `Move ${name} down`,
    preview: "Preview",
    previewLabel: (name: string) => `Preview ${name}`,
    previewing: "Previewing",
    lastVisibleHint: (kindLower: string) => `Last visible ${kindLower}. Hiding it will be refused.`,
    renameField: "Name",
    save: "Save",
    cancel: "Cancel",
    nameError: "Enter a name of 1 to 40 characters.",
  },
  add: {
    button: "Add colour",
    title: (kind: string) => `New ${kind.toLowerCase()} colour`,
    nameLabel: "Name",
    hexLabel: "Colour (#rrggbb)",
    pickerLabel: "Pick a colour",
    hexError: "Enter a colour like #rrggbb.",
    nameError: "Enter a name of 1 to 40 characters.",
    tonesLabel: "Derived tones",
    tones: { light: "Light", mid: "Mid", dark: "Dark" },
    flatNote: "The light and dark tones are derived from the colour. There is no contrast rule.",
    fixed: "A colour cannot be changed after it is added. Add a new one instead.",
    limitNote: "This list has reached the limit of 100 colours.",
    submit: "Add",
    cancel: "Cancel",
  },
  preview: {
    heading: "Preview",
    stageLabel: "Sample character",
    views: { front: "Front", back: "Back" },
    viewToggleLabel: "Sample character view",
    label: (view: string, scale: number) => `Sample character, ${view.toLowerCase()}, ${scale}x`,
    unavailable: "The preview is not available.",
    draftName: "New colour",
    hiddenMark: "(hidden)",
    draftMark: "(draft)",
    caption: "Preview only. Nothing is saved to a member.",
    pantsNote:
      "Pants and shoes are not drawn on the sample yet: the character art has no pants layer.",
  },
  status: {
    added: (name: string) => `Added ${name}.`,
    renamed: (name: string) => `Renamed to ${name}.`,
    hidden: (name: string) => `Hid ${name}.`,
    shown: (name: string) => `Showed ${name}.`,
    moved: (name: string, pos: number, total: number) =>
      `Moved ${name} to position ${pos} of ${total}.`,
  },
  errors: {
    lastOption: (kindLower: string) =>
      `Keep at least one visible ${kindLower}. Show another before hiding this one.`,
    nameTaken: (kindLower: string) => `Another ${kindLower} already has this name.`,
    limit: "This list has reached the limit of 100 colours.",
    invalidOption: "Check the name and the colour.",
    staleOrder: "The list changed. It has been reloaded; try again.",
  },
} as const;
