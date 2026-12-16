import type { AiErrorKey } from "@/lib/layout-editor/ai-dialog";
import type { AiProvider } from "@/lib/ai-settings";

/** Provider label for the privacy line. */
export const providerName = (p: AiProvider): string => (p === "anthropic" ? "Claude" : "Gemini");

const seats = (n: number) => `${n} ${n === 1 ? "seat" : "seats"}`;

/** Room editor: "Generate with AI" button and dialog (LAY-08, SIM-119.5). English, no diacritics. */
export const layoutAiCopy = {
  button: {
    label: "Generate with AI",
    reasons: {
      read_only: "This room is shown read-only, so it cannot be generated.",
      checking: "Checking the AI setting...",
      setting_error: "Could not check the AI setting. Try again.",
      setting_off: "AI is not set up for this organization. Set it up in Settings first.",
      setting_reentry: "The AI key needs to be entered again in Settings.",
      occupied:
        "A seat in this room has someone sitting in it. Generate works only in an empty room.",
      running: "A layout is being generated.",
      saving: "Wait for the save to finish.",
      unsaved: "Save or undo your changes first.",
    },
    settingsLink: "Open Settings → AI",
    retry: "Try again",
  },
  dialog: {
    title: "Generate a layout with AI",
    subtitle: "Describe the room, check the size, then draw a draft you can edit and save.",
    close: "Close",
    stopWaiting: "Stop waiting",
    done: "Done",
  },
  prompt: {
    label: "Describe the room",
    placeholder: "For example: a quiet room for 12 people with two meeting tables and a plant.",
    counter: (n: number) => `${n.toLocaleString("en-US")} / 2,000`,
    limit: "Limit reached",
    check: "Check description",
    checking: "Checking...",
  },
  size: {
    title: "Suggested size",
    why: "Why this size",
    now: (w: number, h: number) => `Now: ${w} × ${h}`,
    width: "Width (tiles)",
    height: "Height (tiles)",
    range: (minW: number, minH: number, max: number) =>
      `Width at least ${minW}, height at least ${minH}, both at most ${max}.`,
    preview: (w: number, h: number) => `${w} × ${h} tiles`,
    adjusted: "The suggestion was raised to the smallest size that fits this room.",
    saveNote: "Confirming saves the new size to the room right away.",
    shrinkNote: "The room gets smaller. Items stay where they are.",
    confirm: "Confirm size",
    confirming: "Saving size...",
    fieldErrors: {
      not_integer: "Enter a whole number.",
      below_min: "This is smaller than the room can be.",
      above_max: "This is larger than the room can be.",
    },
    changePrompt: "Change description",
    minimum: (w: number, h: number) => `Smallest size: ${w} × ${h}`,
  },
  ready: {
    saved: (w: number, h: number) => `Room size saved: ${w} × ${h}`,
    draw: "Draw layout",
    drawing: "Drawing...",
    waiting: [
      "Asking the AI to plan the room...",
      "Still working. Placing desks and furniture...",
      "Almost there. Checking the plan...",
    ],
    patience: "This can take up to 2 minutes.",
    stopHint: "You can stop waiting. Nothing changes in the room until you save.",
    background: "If you stop waiting, the AI may still finish in the background.",
  },
  result: {
    title: "Draft summary",
    option: (n: number, total: number) => `Option ${n} of ${total}`,
    showing: (n: number, total: number) => `Showing option ${n} of ${total}`,
    another: "Another option",
    degraded: {
      deadline: "This draft was cut short to stay in time. Check it carefully.",
      repair_failed: "This draft could not be fully repaired. Check it carefully.",
      lease_lost:
        "Another run may have started for this room while this draft was made. Check it carefully.",
    },
    dropped: (n: number, refs: readonly string[]) =>
      `${n} ${n === 1 ? "item was" : "items were"} left out${
        refs.length > 0
          ? `: ${refs.join(", ")}${n > refs.length ? `, and ${n - refs.length} more` : ""}`
          : ""
      }.`,
    tooFewDesks: "There was no room for every existing seat.",
    wallsMissing: "The draft has no outer walls.",
    tray: (n: number) =>
      `${seats(n)} ${n === 1 ? "is" : "are"} in the tray. Place ${n === 1 ? "it" : "them"} before you save.`,
    removed: (n: number) =>
      `${n} unused ${n === 1 ? "seat" : "seats"} will be deleted when you save.`,
    newSeats: (n: number) => `${n} new ${n === 1 ? "desk" : "desks"}`,
    undoHint:
      "The draft is loaded in the editor and not saved. Undo restores your previous layout.",
  },
  errors: {
    prompt_invalid: "This does not look like a room description. Describe the room and try again.",
    run_expired: "This request expired. Check the description again.",
    not_configured: "AI is not set up for this organization. Set it up in Settings.",
    key_invalid: "The AI key was refused. Check the key in Settings.",
    invalid_model: "The AI model is not available. Choose another model in Settings.",
    quota: "The AI account has no quota left. Check your plan with the provider.",
    unavailable: "The AI service did not answer. Try again in a moment.",
    bad_output: "The AI gave an answer that could not be used. Try again.",
    room_occupied: "Someone sits in this room now. Reload the room.",
    run_in_progress: "A layout is already being generated for this room. Try again in a minute.",
    rate_limited: "This organization has reached its limit for AI requests. Try again later.",
    out_of_bounds: "The room cannot be smaller than the items in it.",
    plan_image_changed: "The floor plan image changed. Reload the room and try again.",
    image_unsupported:
      "This AI model could not use the floor plan image. Choose another model in Settings, or uncheck the floor plan image box and try again.",
    layout_stale: "The room changed while the AI was working. Reload the room and try again.",
    size_saved_reload_failed:
      "The new room size was saved, but the room could not be refreshed. Reload the room to continue.",
    size_unknown: "The size may or may not have been saved. Reload the room to see it.",
    seats_changed: "The seats in this room changed. Reload the room and try again.",
    draft_invalid: "The draft could not be loaded. Try another option.",
    invalid_request: "The request was not accepted. Check the description and try again.",
    not_found: "This room no longer exists.",
    network: "No connection. Check your network and try again.",
    timeout: "The AI took too long. Try again.",
    server_unavailable: "The service is not available right now. Try again in a moment.",
    access: "You cannot do this right now. Sign in again or ask an admin.",
    unknown: "Something went wrong. Try again.",
  } satisfies Record<AiErrorKey, string>,
  image: {
    use: "Use the floor plan image",
    alt: "Floor plan image of this room",
    add: "Add a floor plan image",
    adding: "Adding the image...",
    privacy: (provider: string) => `The image is sent to ${provider} with your prompt.`,
  },
  /** The editor opened from "New room from floor plan" and no layout was generated (SIM-119.7c). */
  fromPlan: { notice: "Room created. The layout was not generated.", retry: "Try again" },
  invalidLead: "The AI said:",
  reload: "Reload room",
  useMin: (w: number, h: number) => `Use ${w} × ${h}`,
};
