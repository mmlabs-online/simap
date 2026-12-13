import type { Tier } from "@/lib/auth/tier";
import { toCsv } from "@/lib/export/csv";

/** ROO-04: the import file's columns, in template order. */
export const ROOM_IMPORT_COLUMNS = ["code", "name", "floor", "seats"] as const;
export type RoomImportColumn = (typeof ROOM_IMPORT_COLUMNS)[number];

export const ROOM_IMPORT_LIMITS = { maxRows: 1000, maxBytes: 1_048_576, maxSeats: 5000 } as const;
export const ROOM_IMPORT_FILENAME = "rooms-import-template.csv";

const EXAMPLE_ROW = ["R101", "Phòng họp Tầng 1", "1", "8"] as const;

/** BOM + header + one example row, CRLF (as the DEV-13 template). */
export const roomImportTemplate = (): string => toCsv(ROOM_IMPORT_COLUMNS, [EXAMPLE_ROW]);

/** ROO-04: only an Admin imports (the D86 grant arrives as the admin tier). */
export const canImportRooms = (tier: Tier): boolean => tier === "admin";

export type RoomImportErrorCode =
  | "required"
  | "invalid"
  | "code_repeated"
  | "code_taken"
  | "bad_columns";

/** `row` is the spreadsheet row (header = 1); `column` is null for a row-level issue. */
export type RoomImportIssue = {
  row: number;
  column: RoomImportColumn | null;
  code: RoomImportErrorCode;
};

export type RoomImportReport = {
  okToImport: boolean;
  rows: number;
  errors: RoomImportIssue[];
  summary: { rooms: number; seats: number };
};

/** A row after the format checks (phase 1). `null` = missing or invalid. */
export type RoomImportRow = {
  row: number;
  code: string | null;
  name: string | null;
  floor: string | null;
  seats: number | null;
};

/** A valid row to write at confirm. */
export type RoomImportCreateRow = {
  row: number;
  code: string;
  name: string;
  floor: string | null;
  seats: number;
};
export type RoomImportOutcome = { report: RoomImportReport; rows: RoomImportCreateRow[] };

/** Whole-file refusals (422), before any row is checked. */
export type RoomImportRefusalCode =
  | "import_not_csv"
  | "import_bad_csv"
  | "import_bad_header"
  | "import_no_rows"
  | "import_too_many_rows"
  | "import_too_many_seats";
