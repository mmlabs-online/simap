import type { PlanError, PlanErrorKey } from "@/lib/rooms/plan-dialog";
import { layoutAiCopy } from "./layout-ai";
import { planImageCopy } from "./plan-image";
import { roomsCopy } from "./rooms";

/** "New room from floor plan" dialog on the Rooms page (LAY-08 phase 3, SIM-119.7c, D36). English, no diacritics. */
export const planRoomCopy = {
  button: "New room from floor plan",
  dialog: {
    title: "New room from a floor plan",
    subtitle:
      "Pick a floor plan image. The AI suggests a code, a name and a size. Nothing is created until you confirm.",
    cancel: "Cancel",
    stopWaiting: "Stop waiting",
    back: "Back",
  },
  image: {
    label: "Floor plan image",
    replace: "Choose another image",
    helper:
      "PNG or JPEG. Large images are scaled down in your browser. Export a PDF plan to PNG or JPEG first.",
    alt: "The floor plan image you picked",
    preparing: "Preparing the image...",
    size: planImageCopy.size,
  },
  analyse: {
    submit: "Analyse",
    submitting: "Analysing...",
    waiting: "Reading the floor plan. This can take a minute.",
    stopHint: "You can stop waiting. Nothing is created.",
  },
  review: {
    intro: "Check the suggestion and change what you need.",
    why: layoutAiCopy.size.why,
    size: (w: number, h: number) => `${w} × ${h} tiles`,
    sizeNote:
      "The room is created with this size and the floor plan image. The AI then draws a layout you can edit before saving.",
    codeTaken: "Already used",
    codeEmpty: "The AI gave no usable code. Enter one.",
    nameEmpty: "The AI gave no usable name. Enter one.",
    optionalNote: "Floor and description are optional. The AI does not suggest them.",
    creating: "Creating the room...",
  },
  create: {
    submit: "Create room and generate",
    submitting: "Creating...",
  },
  settings: layoutAiCopy.button.settingsLink,
  errors: {
    ...layoutAiCopy.errors,
    image_invalid: planImageCopy.errors.image_invalid,
    image_too_large: planImageCopy.errors.image_too_large,
    analysis_expired: "This analysis expired. Analyse the image again.",
    image_changed: "The image changed since it was analysed. Analyse the image again.",
    code_taken: "Already used. Change the code to continue.",
    invalid_field: roomsCopy.fieldErrors.body,
    prompt_invalid:
      "This does not look like a floor plan request. Check the description and try again.",
    invalid_request: "The request was not accepted. Check the image and the description.",
  } satisfies Record<PlanErrorKey, string>,
};

/** Dialog copy of one error; a 400 names its field from the ROO-01 messages. */
export function planRoomErrorMessage(error: PlanError): string {
  if (error.key === "invalid_field" && error.field !== undefined) {
    const messages: Record<string, string> = roomsCopy.fieldErrors;
    return messages[error.field] ?? roomsCopy.fieldErrors.body;
  }
  return planRoomCopy.errors[error.key];
}
