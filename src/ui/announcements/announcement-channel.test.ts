import { describe, expect, it } from "vitest";
import { createFakeChannelHub } from "../auth/fakeTabs";
import {
  createAnnouncementChannel,
  parseAnnouncementMessage,
  type AnnouncementMessage,
} from "./announcement-channel";

const NOW = 1_000_000;
const ACC = "0190a000-0000-7000-8000-0000000000aa";
const ORG = "0190A000-0000-7000-8000-0000000000bb";
const ID = "0190a000-0000-7000-8000-000000000001";
const closed = { v: 1, type: "closed", accountId: ACC, orgId: ORG, id: ID, at: NOW };

describe("parseAnnouncementMessage", () => {
  it("accepts closed (org lower-cased) and changed; strips extra fields", () => {
    expect(parseAnnouncementMessage({ ...closed, x: 1 }, NOW)).toEqual({
      ...closed,
      orgId: ORG.toLowerCase(),
    });
    expect(
      parseAnnouncementMessage(
        { v: 1, type: "changed", accountId: "dev", orgId: ORG, at: NOW },
        NOW,
      ),
    ).toEqual({ v: 1, type: "changed", accountId: "dev", orgId: ORG.toLowerCase(), at: NOW });
  });

  it("rejects bad shapes", () => {
    for (const bad of [
      { ...closed, v: 2 },
      { ...closed, type: "other" },
      { ...closed, id: "nope" },
      { ...closed, id: ID.toUpperCase() },
      { ...closed, orgId: "x" },
      { ...closed, accountId: "someone" },
      { ...closed, at: NOW - 10_001 },
      { ...closed, at: NOW + 5_001 },
      null,
      [],
    ])
      expect(parseAnnouncementMessage(bad, NOW)).toBeNull();
  });
});

describe("createAnnouncementChannel", () => {
  it("a post reaches the other tab, not the sender", async () => {
    const hub = createFakeChannelHub();
    const a = createAnnouncementChannel({ create: () => hub.endpoint(), now: () => NOW });
    const b = createAnnouncementChannel({ create: () => hub.endpoint(), now: () => NOW });
    const gotA: AnnouncementMessage[] = [];
    const gotB: AnnouncementMessage[] = [];
    a.subscribe((m) => gotA.push(m));
    b.subscribe((m) => gotB.push(m));
    a.post(closed as AnnouncementMessage);
    await Promise.resolve();
    expect(gotA).toEqual([]);
    expect(gotB).toHaveLength(1);
  });

  it("no endpoint or a throwing one: no-ops", () => {
    for (const create of [
      () => undefined,
      () => {
        throw new Error("x");
      },
    ]) {
      const c = createAnnouncementChannel({ create });
      expect(() => {
        c.post(closed as AnnouncementMessage);
        c.subscribe(() => {})();
        c.close();
      }).not.toThrow();
    }
  });
});
