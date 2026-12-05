import { fromAvatarLook } from "@/lib/sprites/character";
import { derivedChoice, lookFromChoice } from "@/lib/sprites/pixel-look";
import { describe, expect, it } from "vitest";
import { chatPhotoRefs } from "./author-photos";
import type { ChatMessageDto } from "./types";

const msg = (id: string, who: string, hasPhoto = false, photoVersion = 0) =>
  ({
    id,
    author: {
      memberId: who,
      displayName: who,
      character: fromAvatarLook(lookFromChoice(derivedChoice("t"))),
      hasPhoto,
      photoVersion,
    },
    createdAt: "2026-12-02T05:00:00.000Z",
    body: "hi",
    deleted: false,
  }) as ChatMessageDto;

describe("chatPhotoRefs", () => {
  it("dedupes by id and the higher version wins", () => {
    const { refs } = chatPhotoRefs([msg("1", "a", true, 1), msg("2", "a", true, 3), msg("3", "b")]);
    expect(refs).toHaveLength(2);
    expect(refs.find((r) => r.id === "a")?.photoVersion).toBe(3);
  });
  it("merges extra refs with the same rule", () => {
    const { refs, byId } = chatPhotoRefs(
      [msg("1", "a", true, 1)],
      [
        { id: "a", hasPhoto: true, photoVersion: 2 },
        { id: "c", hasPhoto: false, photoVersion: 0 },
      ],
    );
    expect(refs).toHaveLength(2);
    expect(byId.get("a")?.photoVersion).toBe(2);
  });
  it("has a stable key that changes with the photo state", () => {
    const k1 = chatPhotoRefs([msg("1", "a", true, 1), msg("2", "b")]).key;
    const k2 = chatPhotoRefs([msg("3", "b"), msg("4", "a", true, 1), msg("5", "b")]).key;
    expect(k2).toBe(k1);
    expect(chatPhotoRefs([msg("1", "a", true, 2), msg("2", "b")]).key).not.toBe(k1);
    expect(chatPhotoRefs([msg("1", "a", false, 1), msg("2", "b")]).key).not.toBe(k1);
  });
});
