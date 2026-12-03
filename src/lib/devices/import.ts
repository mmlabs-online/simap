import { toCsv } from "@/lib/export/csv";

/** DEV-13: the import file's columns, in template order. */
export const DEVICE_IMPORT_COLUMNS = [
  "name",
  "type",
  "inventory_no",
  "mac",
  "serial",
  "manufacturer",
  "brand",
  "owner_email",
  "expiry_date",
  "note",
] as const;
export type ImportColumn = (typeof DEVICE_IMPORT_COLUMNS)[number];

export const DEVICE_IMPORT_LIMITS = { maxRows: 1000, maxBytes: 1_048_576 } as const;
export const DEVICE_IMPORT_FILENAME = "devices-import-template.csv";

const EXAMPLE_ROW = [
  "Dell Latitude 5440",
  "Laptop",
  "INV-0001",
  "00:1a:2b:3c:4d:5e",
  "SN-0001",
  "Dell",
  "Latitude",
  "someone@example.com",
  "2027-12-31",
  "Example row: replace or delete",
] as const;

/** BOM + header + one example row, CRLF (as the DSH-02 export). */
export const deviceImportTemplate = (): string => toCsv(DEVICE_IMPORT_COLUMNS, [EXAMPLE_ROW]);

export type ImportErrorCode =
  | "required"
  | "invalid"
  | "inventory_taken"
  | "inventory_repeated"
  | "bad_columns";
export type ImportWarningCode =
  | "invalid"
  | "duplicate"
  | "type_not_in_catalog"
  | "owner_not_found"
  | "owner_ambiguous"
  | "no_owner";

/** `row` is the spreadsheet row (header = 1); `column` is null for a row-level issue. */
export type ImportIssue<C extends string = ImportErrorCode | ImportWarningCode> = {
  row: number;
  column: ImportColumn | null;
  code: C;
};

export type ImportReport = {
  okToImport: boolean;
  rows: number;
  errors: ImportIssue<ImportErrorCode>[];
  warnings: ImportIssue<ImportWarningCode>[];
  summary: { create: number; assign: number; inventory: number };
};

/** A row to write at confirm (DEV-13): the final values, with D129 duplicates and no-owner expiry/note already null. */
export type ImportCreateRow = {
  row: number;
  name: string;
  type: string;
  inventoryNumber: string;
  mac: string | null;
  serial: string | null;
  manufacturer: string | null;
  brand: string | null;
  ownerId: string | null;
  expiresOn: string | null;
  note: string | null;
};
export type ImportOutcome = { report: ImportReport; rows: ImportCreateRow[] };

/** A row after the format checks (phase 1). `null` = no value (blank, or invalid and dropped). */
export type ImportRow = {
  row: number;
  name: string | null;
  type: string | null;
  inventoryNumber: string | null;
  mac: string | null;
  serial: string | null;
  manufacturer: string | null;
  brand: string | null;
  ownerEmail: string | null;
  expiresOn: string | null;
  note: string | null;
};

/** Whole-file refusals (422), before any row is checked. */
export type ImportRefusalCode =
  | "import_not_csv"
  | "import_bad_csv"
  | "import_bad_header"
  | "import_no_rows"
  | "import_too_many_rows";
