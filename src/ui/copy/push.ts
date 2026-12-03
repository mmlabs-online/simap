import type { PushStatus } from "@/lib/push/opt-in";

/** English strings for push notifications (D36). */
export const pushCopy = {
  title: "Push notifications",
  description: "Get a notification on this browser when someone mentions you in a room chat.",
  privacy:
    "The notification shows the room, the sender and the start of the message, also on a locked screen.",
  status: {
    checking: "Checking this browser...",
    on: "On for this browser.",
    off: "Off for this browser.",
    unsupported: "This browser does not support push notifications.",
    server_off: "Push notifications are not available on this server.",
    key_error: "Could not check whether push notifications are available.",
    denied:
      "Notifications are blocked for simap. Allow them in the browser's site settings, then reload this page.",
    ios_home_screen:
      "On iPhone and iPad, push notifications need simap on your Home Screen. Tap Share, then Add to Home Screen, and open simap from there.",
  } satisfies Record<PushStatus, string>,
  turnOn: "Turn on",
  turnOff: "Turn off",
  retry: "Try again",
  busy: "Working...",
  failed: "Could not change push notifications. Try again.",
  hint: {
    label: "Push notifications tip",
    text: "Get a notification when someone mentions you in a chat. You can turn it on in your profile.",
    link: "Open profile",
    dismiss: "Not now",
  },
} as const;
