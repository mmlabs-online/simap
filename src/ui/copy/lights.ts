import type { TerminalData } from "@/lib/fake-terminal";

/** The check-in map's "lights off" button and its fake terminal (D210). */
export const lightsCopy = {
  turnOff: "Turn off the lights",
  turnOn: "Turn on the lights",
  terminalNote: "The lights are off. A decorative terminal is shown instead of the map.",
};

export const terminalData: TerminalData = {
  prompt: "→ static",
  pid: 1077,
  props: [
    "cat",
    "cd",
    "chmod",
    "cp",
    "dirname",
    "echo",
    "grep",
    "ln",
    "ls",
    "mkdir",
    "mv",
    "pwd",
    "rm",
    "sed",
    "sort",
    "tee",
    "touch",
    "which",
  ],
  files: [
    { name: "Inter-Light", was: 281.34, nows: [255.1, 106.27, 90.13] },
    { name: "Inter-Regular", was: 303.2, nows: [275.89, 117.5, 99.72] },
    { name: "Inter-SemiBold", was: 310.45, nows: [282.5, 120.04, 101.9] },
    { name: "Inter-Bold", was: 308.78, nows: [280.99, 118.81, 100.66] },
  ],
  outputs: [".ttf", ".zopfli.woff", ".woff2"],
  command: (file) => `glyphhanger --subset=${file}`,
  warning: (pid, prop) =>
    `(node:${pid}) Warning: Accessing non-existent property '${prop}' of module exports inside circular dependency`,
  subset: (from, to) => [`Subsetting ${from} to ${to} (was `, ", now ", ")"],
};
