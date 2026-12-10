import { describe, expect, it } from "vitest";
import { toTrackDto, toTrackRecord } from "@/server/music/tracks";

const row = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Sóng gió",
  artist: null,
  format: "mp3",
  duration_ms: 215000,
  size_bytes: "5000000000",
  drive_file_id: "abcdefghij1234",
  etag: "a".repeat(64),
  licence_confirmed_by: "22222222-2222-4222-8222-222222222222",
  licence_confirmed_at: new Date("2026-12-08T01:00:00Z"),
  uploaded_by: "22222222-2222-4222-8222-222222222222",
  uploaded_at: new Date("2026-12-08T02:00:00Z"),
  hidden: true,
  source: "lounge",
};

describe("toTrackRecord", () => {
  it("maps snake_case, bigint string size to number, Date to ISO, null artist kept", () => {
    expect(toTrackRecord(row)).toEqual({
      id: row.id,
      title: "Sóng gió",
      artist: null,
      format: "mp3",
      durationMs: 215000,
      sizeBytes: 5_000_000_000,
      uploadedBy: row.uploaded_by,
      uploadedAt: "2026-12-08T02:00:00.000Z",
      hidden: true,
      source: "lounge",
      driveFileId: "abcdefghij1234",
      etag: "a".repeat(64),
      licenceConfirmedBy: row.licence_confirmed_by,
      licenceConfirmedAt: "2026-12-08T01:00:00.000Z",
    });
  });

  it("keeps a present artist and accepts ISO strings", () => {
    const r = toTrackRecord({ ...row, artist: "A", uploaded_at: "2026-12-08T02:00:00Z" });
    expect(r.artist).toBe("A");
    expect(r.uploadedAt).toBe("2026-12-08T02:00:00.000Z");
  });
});

describe("toTrackRecord source", () => {
  it("maps source", () => {
    expect(toTrackRecord(row).source).toBe("lounge");
  });
});

describe("toTrackDto", () => {
  it("returns exactly the ten DTO keys; the serialized output has no Drive id, ETag or licence confirmation", () => {
    const dto = toTrackDto(toTrackRecord(row));
    expect(Object.keys(dto).sort()).toEqual(
      [
        "artist",
        "durationMs",
        "format",
        "hidden",
        "id",
        "sizeBytes",
        "source",
        "title",
        "uploadedAt",
        "uploadedBy",
      ].sort(),
    );
    const s = JSON.stringify(dto);
    for (const k of [
      "driveFileId",
      "etag",
      "licenceConfirmedBy",
      "licenceConfirmedAt",
      "abcdefghij1234",
    ]) {
      expect(s).not.toContain(k);
    }
  });
});
