/** UI copy of the room plan image (LAY-08 phase 2, D36); shared by the layout editor and later dialogs. */
export const planImageCopy = {
  title: "Floor plan",
  show: "Show floor plan",
  upload: "Upload plan",
  replace: "Replace",
  remove: "Remove",
  uploading: "Uploading…",
  removing: "Removing…",
  empty: "No floor plan yet.",
  loading: "Loading floor plan…",
  loadError: "Floor plan could not be loaded",
  retry: "Retry",
  size: (w: number, h: number) => `${w} × ${h} px`,
  opacity: "Opacity",
  opacityValue: (n: number) => `${n} %`,
  helper:
    "PNG or JPEG. Large images are scaled down before upload. Export a PDF plan to PNG or JPEG first. Only Admins see it, here in the editor.",
  saved: "Floor plan saved.",
  removed: "Floor plan removed.",
  removeConfirm: {
    title: "Remove floor plan?",
    body: "The image is deleted for every Admin of this room. The layout does not change.",
    submit: "Remove",
    cancel: "Cancel",
  },
  errors: {
    image_too_large: "This image is too large. Use a smaller PNG or JPEG.",
    image_invalid: "Only PNG or JPEG images can be used as a floor plan.",
    opacity: "The opacity could not be saved. Try again.",
  } as Readonly<Record<string, string>>,
} as const;
