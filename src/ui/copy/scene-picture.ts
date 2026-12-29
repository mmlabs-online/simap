/** UI copy of taking a picture in a scene (PRE-17). English (D36). The scene's name comes from the item. */
export const scenePictureCopy = {
  take: "Take photo",
  cancel: "Cancel",
  title: "Your picture",
  close: "Close",
  showNames: "Show names",
  download: "Download",
  copy: "Copy",
  retake: "Retake",
  retakeOff: "Step back onto a spot to retake.",
  making: "Making the picture…",
  ready: "Picture ready",
  copied: "Picture copied.",
  copyFailed: "Could not copy the picture. Use Download.",
  failed: "Could not make the picture.",
  tryAgain: "Try again",
  alt: (item: string, date: string, names: readonly string[]) =>
    `Picture at the ${item}, ${date}${names.length > 0 ? `, with ${names.join(", ")}` : ""}`,
};
