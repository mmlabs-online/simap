import type { RoomImportColumn, RoomImportErrorCode } from "@/lib/rooms/import";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Rooms import (ROO-04) text. Shared refusal codes worded for devices in `api.ts` get room wording in `refusals`. */
export const importCopy = {
  entry: "Import rooms",
  title: "Import rooms",
  subtitle: "Add many rooms and their seats from a CSV file. Nothing is saved until you confirm.",
  steps:
    "1. Download the template. 2. Fill it in and choose the file. 3. Check the result and import.",
  templateButton: "Download template",
  templateNote:
    "Columns: code, name, floor, seats. Up to 1,000 rows, 5,000 seats in total and 1 MB. Existing rooms are never changed.",
  fileLabel: "CSV file",
  fileHint: "A .csv file saved as UTF-8, up to 1,000 rows and 1 MB.",
  checking: "Checking the file…",
  fileName: (name: string) => `File: ${name}`,
  counts: (errors: number, rows: number) =>
    `${plural(rows, "row", "rows")} checked: ${plural(errors, "error", "errors")}.`,
  wouldDo: (rooms: number, seats: number) =>
    `Importing would create ${plural(rooms, "room", "rooms")} with ${plural(seats, "seat", "seats")}.`,
  noIssues: "No errors.",
  issuesCaption: "Errors found in the file",
  headers: { row: "Row", column: "Column", reason: "Reason" },
  wholeRow: "Whole row",
  columns: {
    code: "code",
    name: "name",
    floor: "floor",
    seats: "seats",
  } satisfies Record<RoomImportColumn, string>,
  errors: {
    required: "A value is required.",
    invalid: "The value is not valid. Fix it in the file.",
    code_repeated: "This room code appears more than once in the file.",
    code_taken: "A room with this code already exists.",
    bad_columns: "The columns of this row do not match the header.",
  } satisfies Record<RoomImportErrorCode, string>,
  unknownIssue: "This row has a problem. Check it in the file.",
  blockedReason: (errors: number) =>
    `Fix ${plural(errors, "error", "errors")} in the file, then choose it again.`,
  confirm: (n: number) => `Import ${plural(n, "room", "rooms")}`,
  importing: "Importing…",
  showAll: (n: number) => `Show all (${n})`,
  chooseAnother: "Choose another file",
  checkAgain: "Check again",
  close: "Close",
  done: {
    title: "Import finished",
    rooms: "Rooms created",
    seats: "Seats created",
    close: "Close",
  },
  doneNotice: (rooms: number, seats: number) =>
    `Imported ${plural(rooms, "room", "rooms")} with ${plural(seats, "seat", "seats")}.`,
  refusals: {
    import_no_rows: "The file has no room rows.",
    import_busy: "Another import or room change is in progress. Try again in a moment.",
  } as Record<string, string>,
};
