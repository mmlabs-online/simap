import { describe, expect, it, vi } from "vitest";
import type { MemberAnnouncement } from "@/lib/announcements/types";
import { createFakeChannelHub, createFakeDoc } from "../auth/fakeTabs";
import { createAnnouncementChannel } from "./announcement-channel";
import { createAnnouncementSync } from "./announcement-sync";

const ACC = "0190a000-0000-7000-8000-0000000000aa";
const ORG = "0190a000-0000-7000-8000-0000000000bb";
const ID = "0190a000-0000-7000-8000-000000000001";
const A: MemberAnnouncement = {
  id: ID,
  title: "t",
  versionLabel: null,
  body: "b",
  publishedAt: "2026-12-10T00:00:00.000000Z",
  closed: false,
};
const MIN = 60_000;
const flush = () => new Promise((r) => setTimeout(r, 0));

function setup(
  opts: {
    accountId?: string | null;
    orgId?: string;
    hub?: ReturnType<typeof createFakeChannelHub>;
  } = {},
) {
  const hub = opts.hub ?? createFakeChannelHub();
  let t = 1_000_000;
  const doc = createFakeDoc();
  const channel = createAnnouncementChannel({ create: () => hub.endpoint(), now: () => t });
  const fetchAnnouncement = vi.fn<
    (s: AbortSignal) => Promise<MemberAnnouncement | null | undefined>
  >(async () => A);
  const onRead = vi.fn();
  const onClosed = vi.fn();
  const sync = createAnnouncementSync({
    accountId: opts.accountId === undefined ? ACC : opts.accountId,
    orgId: opts.orgId ?? ORG,
    doc,
    channel,
    fetchAnnouncement,
    onRead,
    onClosed,
    now: () => t,
  });
  sync.start();
  const peer = (accountId: string, orgId: string) =>
    createAnnouncementSync({
      accountId,
      orgId,
      doc: createFakeDoc(),
      channel: createAnnouncementChannel({ create: () => hub.endpoint(), now: () => t }),
      fetchAnnouncement: async () => undefined,
      onRead: () => {},
      onClosed: () => {},
      now: () => t,
    });
  return {
    sync,
    doc,
    peer,
    fetchAnnouncement,
    onRead,
    onClosed,
    advance: (ms: number) => (t += ms),
  };
}

describe("visibility re-read", () => {
  it("within 5 min no fetch; after 5 min one fetch; none while in flight", async () => {
    const s = setup();
    s.advance(4 * MIN);
    s.doc.set("visible");
    expect(s.fetchAnnouncement).not.toHaveBeenCalled();
    s.advance(MIN);
    let release!: (v: MemberAnnouncement | null) => void;
    s.fetchAnnouncement.mockImplementationOnce(() => new Promise((r) => (release = r)));
    s.doc.set("visible");
    s.doc.set("visible");
    expect(s.fetchAnnouncement).toHaveBeenCalledTimes(1);
    release(null);
    await flush();
    expect(s.onRead).toHaveBeenCalledWith(null);
  });

  it("an unusable answer or a failure does not call onRead and advances lastReadAt", async () => {
    const s = setup();
    s.advance(5 * MIN);
    s.fetchAnnouncement.mockResolvedValueOnce(undefined);
    s.doc.set("visible");
    await flush();
    expect(s.onRead).not.toHaveBeenCalled();
    s.advance(MIN);
    s.doc.set("visible");
    expect(s.fetchAnnouncement).toHaveBeenCalledTimes(1);
    s.advance(5 * MIN);
    s.fetchAnnouncement.mockRejectedValueOnce(new Error("x"));
    s.doc.set("visible");
    await flush();
    s.advance(MIN);
    s.doc.set("visible");
    expect(s.fetchAnnouncement).toHaveBeenCalledTimes(2);
    expect(s.onRead).not.toHaveBeenCalled();
  });
});

describe("channel", () => {
  it("closed for the same account and org calls onClosed; other account or org is ignored", async () => {
    const s = setup();
    s.peer("0190a000-0000-7000-8000-0000000000cc", ORG).announceClosed(ID);
    s.peer(ACC, "0190a000-0000-7000-8000-0000000000dd").announceClosed(ID);
    await flush();
    expect(s.onClosed).not.toHaveBeenCalled();
    s.peer(ACC, ORG).announceClosed(ID);
    await flush();
    expect(s.onClosed).toHaveBeenCalledWith(ID);
  });

  it("changed forces a re-read even inside 5 minutes and aborts one in flight", async () => {
    const s = setup();
    let signal!: AbortSignal;
    s.fetchAnnouncement.mockImplementationOnce((sig) => {
      signal = sig;
      return new Promise(() => {});
    });
    s.peer(ACC, ORG).announceChanged();
    await flush();
    expect(s.fetchAnnouncement).toHaveBeenCalledTimes(1);
    s.peer(ACC, ORG).announceChanged();
    await flush();
    expect(signal.aborted).toBe(true);
    expect(s.fetchAnnouncement).toHaveBeenCalledTimes(2);
    expect(s.onRead).toHaveBeenCalledWith(A);
  });

  it("announceClosed and announceChanged post this tab's account, org and time", () => {
    const post = vi.fn();
    const sync = createAnnouncementSync({
      accountId: ACC,
      orgId: ORG,
      doc: createFakeDoc(),
      channel: { post, subscribe: () => () => {}, close: () => {} },
      fetchAnnouncement: async () => undefined,
      onRead: () => {},
      onClosed: () => {},
      now: () => 42,
    });
    sync.announceClosed(ID);
    sync.announceChanged();
    expect(post).toHaveBeenNthCalledWith(1, {
      v: 1,
      type: "closed",
      accountId: ACC,
      orgId: ORG,
      id: ID,
      at: 42,
    });
    expect(post).toHaveBeenNthCalledWith(2, {
      v: 1,
      type: "changed",
      accountId: ACC,
      orgId: ORG,
      at: 42,
    });
  });

  it("no account: nothing is posted", async () => {
    const s = setup({ accountId: null });
    s.sync.announceChanged();
    s.sync.announceClosed(ID);
    await flush();
    expect(s.onClosed).not.toHaveBeenCalled();
  });
});

describe("lifecycle", () => {
  it("stop removes listeners and a fetch settling after stop calls nothing", async () => {
    const s = setup();
    s.advance(5 * MIN);
    let release!: (v: MemberAnnouncement | null) => void;
    s.fetchAnnouncement.mockImplementationOnce(() => new Promise((r) => (release = r)));
    s.doc.set("visible");
    s.sync.stop();
    expect(s.doc.count()).toBe(0);
    release(A);
    await flush();
    expect(s.onRead).not.toHaveBeenCalled();
    s.doc.set("visible");
    expect(s.fetchAnnouncement).toHaveBeenCalledTimes(1);
  });
});
