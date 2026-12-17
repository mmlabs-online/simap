import type { ColourKind } from "@/lib/character-options/types";
import { WARDROBE_LIMITS, type UploadSlot, type WardrobeSlot } from "@/lib/wardrobe/types";
import { cookies } from "./cookies";

const SHEET_KB = WARDROBE_LIMITS.sheetBytes / 1024;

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
      "Starter and uploaded items members can wear. Hidden items are no longer offered to members. Members who already wear one keep it.",
    loading: "Loading items",
    slots: {
      top: "Tops",
      outfit: "Outfits",
      headwear: "Headwear",
      face: "Face",
      pet: "Pets",
    } satisfies Record<WardrobeSlot, string>,
    empty: "No items in this slot yet.",
    recolourable: "Recolourable",
    noPreview: "No preview for this item yet.",
    free: "Free",
    priceTag: (n: number) => cookies(n),
  },
  upload: {
    button: "Upload item",
    buttonLabel: (slot: string) => `Upload an item to ${slot}`,
    capNote: (n: number) =>
      `This slot has ${n} items, the limit. Hidden items count; items are never deleted.`,
    slotOne: {
      top: "top",
      outfit: "outfit",
      headwear: "headwear",
      face: "face",
      pet: "pet",
    } satisfies Record<UploadSlot, string>,
    titleCreate: (slot: string) => `Upload a ${slot} item`,
    titleReplace: (name: string) => `Replace the sheet of ${name}`,
    keepsNote:
      "Replace keeps the slot, the name, the hair mode and whether the item is recolourable.",
    keepsNotePet:
      "Replace keeps the slot and the name. A pet has no hair mode and is never recolourable.",
    template: "Download the template",
    templateHint: (w: number, h: number) =>
      `PNG, exactly ${w} × ${h} pixels, at most ${SHEET_KB} KB, transparent background. Draw in every cell marked as required; the w column is optional (it mirrors e).`,
    templateHintPet: (w: number, h: number) =>
      `PNG, exactly ${w} × ${h} pixels, at most ${SHEET_KB} KB, transparent background. Draw the pet in all 16 cells, feet at the bottom centre of each cell. There is no w column: the right-facing frames are mirrored for left. Do not use the template's index colours.`,
    fileLabel: "Sheet (PNG)",
    choose: "Choose a file",
    noFile: "No file chosen",
    checking: (name: string) => `Checking ${name}…`,
    ready: (name: string) => `${name} passed the checks. The server checks it again on upload.`,
    unchecked: "This browser could not read the pixels. The server will check them on upload.",
    previewCaption: "Your sheet as uploaded.",
    worn: {
      heading: "On the sample character",
      caption: (scale: number) => `Every pose, ${scale}x`,
      poses: {
        stand: "Stand",
        walk0: "Walk 1",
        walk1: "Walk 2",
        walk2: "Walk 3",
        walk3: "Walk 4",
        sit: "Sit",
        type: "Type",
      },
      dirs: {
        s: "Facing down",
        e: "Facing right",
        n: "Facing up",
        w: "Facing left",
      },
      loading: "Drawing the preview…",
      failed: "The item could not be drawn on the sample character.",
      unavailable: "The item could not be drawn on the sample character.",
      unchecked:
        "This browser could not read the pixels, so the item cannot be shown on the sample character.",
      hairHint: "Shown with full hair until you choose how the hair is drawn.",
    },
    pet: {
      heading: "Your pet",
      caption: (scale: number) => `Every frame, ${scale}x`,
      poses: {
        walk0: "Walk 1",
        walk1: "Walk 2",
        walk2: "Walk 3",
        walk3: "Walk 4",
        sit: "Sit",
        sleep: "Sleep",
      },
      dirs: {
        s: "Facing down",
        e: "Facing right",
        n: "Facing up",
      },
    },
    previewAlt: (scale: number) => `Your sheet, ${scale}x`,
    nameLabel: "Name",
    recolourable:
      "Recolourable: takes the member's shirt colour (an outfit's pants part takes the pants colour)",
    hairMode: {
      label: "Hair under this item",
      choose: "Choose…",
      full: "Full hair",
      trim: "Trimmed hair (top rows cut)",
      hidden: "No hair",
    },
    licence: "I confirm that I have the right to use this art in this organisation.",
    licenceHelp:
      "For example, you drew it yourself or its licence allows this use. Your confirmation is recorded with your account.",
    submit: "Upload",
    submitReplace: "Replace sheet",
    submitting: "Uploading…",
    blocked: {
      file: "Choose a sheet that passes the checks.",
      name: "Enter a name of 1 to 40 characters.",
      hairMode: "Choose how the hair is drawn.",
      licence: "Tick the licence confirmation to upload.",
      busy: "Another change is being saved.",
    },
    errors: {
      tooLarge: `The sheet is too large. The limit is ${SHEET_KB} KB.`,
      notPng: "This file is not a valid PNG image. Animated PNG (APNG) is not accepted.",
      readFailed: "The file could not be read. Choose it again.",
      badSize: (w: number, h: number, got?: string) =>
        `The sheet must be ${w} × ${h} pixels${got ? `; yours is ${got}` : ""}.`,
      missingFrame: (list: string) =>
        `These required frames are empty: ${list}. Draw something in every required cell; the w column is optional.`,
      missingFramePet: (list: string) =>
        `These required frames are empty: ${list}. Draw the pet in all 16 cells.`,
      indexNotAllowed: (list: string) =>
        `These cells use the template's index colours: ${list}. A pet is never recolourable, so repaint those pixels in other colours.`,
      background: (list: string) =>
        `These cells have no transparent pixel: ${list}. Clear the background around the drawing.`,
      noIndex:
        "A recolourable item must use the template's three index colours where it takes the member's colour. Use them, or untick Recolourable.",
      more: (n: number) => `and ${n} more`,
      limit: (n: number) => `This slot has reached the limit of ${n} items. Hidden items count.`,
      changed: "Another admin replaced this sheet. The list has been reloaded; try again.",
      gone: "This item no longer exists. The list has been reloaded.",
    },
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
    replace: "Replace sheet",
    replaceLabel: (name: string) => `Replace the sheet of ${name}`,
    preview: "Preview",
    previewLabel: (name: string) => `Preview ${name}`,
    previewing: "Previewing",
    lastVisibleHint: (kindLower: string) => `Last visible ${kindLower}. Hiding it will be refused.`,
    renameField: "Name",
    price: "Price",
    priceLabel: (name: string) => `Set the price of ${name}`,
    priceField: "Price (cookies)",
    priceHint: "Whole cookies, 1 to 10,000. Leave empty to make it free.",
    priceError: "Enter whole cookies from 1 to 10,000, or leave it empty for free.",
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
    sheetLoading: "Loading the item sheet…",
    sheetFailed:
      "The sheet could not be loaded, so the item cannot be previewed. Reload the page to try again.",
    caption: "Preview only. Nothing is saved to a member.",
    pantsNote:
      "Pants and shoes are not drawn on the sample yet: the character art has no pants layer.",
  },
  status: {
    added: (name: string) => `Added ${name}.`,
    replaced: (name: string) =>
      `Replaced the sheet of ${name}. Open maps show it at the next layout load.`,
    renamed: (name: string) => `Renamed to ${name}.`,
    priced: (name: string, n: number) => `${name} now costs ${cookies(n)}.`,
    madeFree: (name: string) => `${name} is now free.`,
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
