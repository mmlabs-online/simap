import { describe, expect, it } from "vitest";
import { searchTracks } from "./track-search";

const t = (id: string, title: string, artist: string | null = null, hidden = false) => ({
  id,
  title,
  artist,
  hidden,
});
const all = [
  t("1", "Alpha", "Band"),
  t("2", "Beta", null),
  t("3", "Gamma", "Nguyễn Văn"),
  t("4", "Delta", "X", true),
];

describe("searchTracks", () => {
  it("returns every shown track in input order for an empty or blank query", () => {
    expect(searchTracks(all, "").map((x) => x.id)).toEqual(["1", "2", "3"]);
    expect(searchTracks(all, "   ").map((x) => x.id)).toEqual(["1", "2", "3"]);
  });
  it("drops excluded ids (array or set)", () => {
    expect(searchTracks(all, "", ["2"]).map((x) => x.id)).toEqual(["1", "3"]);
    expect(searchTracks(all, "", new Set(["1", "3"])).map((x) => x.id)).toEqual(["2"]);
  });
  it("matches title or artist, case-insensitive", () => {
    expect(searchTracks(all, "ALPH").map((x) => x.id)).toEqual(["1"]);
    expect(searchTracks(all, "band").map((x) => x.id)).toEqual(["1"]);
  });
  it("finds Vietnamese text without diacritics in NFC and NFD", () => {
    expect(searchTracks(all, "nguyen").map((x) => x.id)).toEqual(["3"]);
    const nfd = [t("9", "Song", "Nguyễn".normalize("NFD"))];
    expect(searchTracks(nfd, "nguyen").map((x) => x.id)).toEqual(["9"]);
    expect(searchTracks(all, "Nguyễn".normalize("NFD")).map((x) => x.id)).toEqual(["3"]);
  });
  it("never matches artist-only text for a null artist", () => {
    expect(searchTracks(all, "null")).toEqual([]);
    expect(searchTracks([t("5", "Song", null)], "band")).toEqual([]);
  });
});
