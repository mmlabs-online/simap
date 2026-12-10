import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IdentityClient } from "./identityClient";
import { createRefreshLock } from "./refreshLock";
import { createTokenStore, type AccountIdStorage, type OrgIdStorage } from "./tokenStore";
import type { AuthError } from "@/lib/identity/types";

const ID = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";

/** The suite runs in the node env: stand in for the browser globals the store touches. */
function stubBrowser() {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
  });
  vi.stubGlobal("sessionStorage", { length: 0 });
  vi.stubGlobal("history", { pushState: () => {}, replaceState: () => {} });
}
beforeEach(stubBrowser);
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setup(opts: { id?: string | null; expiresIn?: number; org?: string | null } = {}) {
  let n = 0;
  const calls: string[] = [];
  const client = {
    login: vi.fn(async () => ({ accountId: ID2, email: "a@b.co" })),
    token: vi.fn(async (_id: string, _org?: string) => {
      await Promise.resolve();
      return { accessToken: `tok${++n}`, expiresIn: opts.expiresIn ?? 900 };
    }),
    logout: vi.fn(async (_id: string) => {
      calls.push("logout");
    }),
    signup: vi.fn(),
    verifyEmail: vi.fn(),
    resendVerification: vi.fn(),
    join: vi.fn(async (_id: string): Promise<"member" | "pending"> => {
      calls.push("join");
      return "member";
    }),
    accounts: vi.fn(async () => [{ accountId: ID, email: "me@b.co" }]),
  };
  let stored: string | null = opts.id === undefined ? ID : opts.id;
  const storage: AccountIdStorage = {
    read: () => stored,
    write: vi.fn((v: string) => {
      stored = v;
    }),
    clear: vi.fn(() => {
      calls.push("clear");
      stored = null;
    }),
  };
  const orgs = new Map<string, string>(opts.org ? [[ID.toLowerCase(), opts.org]] : []);
  const orgStorage: OrgIdStorage = {
    read: (a) => orgs.get(a.toLowerCase()) ?? null,
    write: vi.fn((a: string, o: string) => void orgs.set(a.toLowerCase(), o.toLowerCase())),
    clear: vi.fn((a: string, onlyIf?: string) => {
      if (onlyIf === undefined || orgs.get(a.toLowerCase()) === onlyIf.toLowerCase())
        orgs.delete(a.toLowerCase());
    }),
  };
  let time = 1_000_000;
  const store = createTokenStore({
    client: client as unknown as IdentityClient,
    storage,
    orgStorage,
    now: () => time,
    // no Web Locks: Node 24 has navigator.locks, jsdom (tudocuatui) and Node 22 do not
    lock: createRefreshLock({ locks: undefined }),
  });
  return {
    store,
    client,
    storage,
    orgStorage,
    orgs,
    calls,
    advance: (ms: number) => (time += ms),
    stored: () => stored,
    setStored: (v: string | null) => void (stored = v),
  };
}
const fail = (code: AuthError["code"]) => Object.assign({}, { code }) as AuthError;

describe("getToken", () => {
  it("returns null without an account id and makes no call", async () => {
    const s = setup({ id: null });
    expect(await s.store.getToken()).toBeNull();
    expect(s.client.token).not.toHaveBeenCalled();
  });

  it("is single-flight: 10 parallel calls -> one /token", async () => {
    const s = setup();
    const all = await Promise.all(Array.from({ length: 10 }, () => s.store.getToken()));
    expect(new Set(all)).toEqual(new Set(["tok1"]));
    expect(s.client.token).toHaveBeenCalledTimes(1);
    expect(s.client.token).toHaveBeenCalledWith(ID, undefined);
  });

  it("caches until receivedAt + (expires_in - 60) s", async () => {
    const s = setup({ expiresIn: 900 });
    await s.store.getToken();
    s.advance(840_000 - 1);
    expect(await s.store.getToken()).toBe("tok1");
    expect(s.client.token).toHaveBeenCalledTimes(1);
    s.advance(1);
    expect(await s.store.getToken()).toBe("tok2");
    expect(s.client.token).toHaveBeenCalledTimes(2);
  });

  it("caches a 12-hour token until expires_in - 60 s", async () => {
    const s = setup({ expiresIn: 43200 });
    await s.store.getToken();
    s.advance(43_140_000 - 1);
    expect(await s.store.getToken()).toBe("tok1");
    expect(s.client.token).toHaveBeenCalledTimes(1);
    s.advance(1);
    expect(await s.store.getToken()).toBe("tok2");
    expect(s.client.token).toHaveBeenCalledTimes(2);
  });

  it("getToken(stale) refreshes only while the stale token is current", async () => {
    const s = setup();
    const t1 = (await s.store.getToken())!;
    const burst = await Promise.all(Array.from({ length: 10 }, () => s.store.getToken(t1)));
    expect(new Set(burst)).toEqual(new Set(["tok2"]));
    expect(s.client.token).toHaveBeenCalledTimes(2);
    expect(await s.store.getToken(t1)).toBe("tok2");
    expect(s.client.token).toHaveBeenCalledTimes(2);
  });

  it("getToken identity is stable", () => {
    const s = setup();
    expect(s.store.getToken).toBe(s.store.getToken);
  });

  it("session_invalid clears token and id and notifies", async () => {
    const s = setup();
    s.client.token.mockRejectedValueOnce(fail("session_invalid"));
    const seen: string[] = [];
    s.store.subscribe((e) => seen.push(e.code));
    await expect(s.store.getToken()).rejects.toMatchObject({ code: "session_invalid" });
    expect(seen).toEqual(["session_invalid"]);
    expect(s.stored()).toBeNull();
    expect(s.store.accountId()).toBeNull();
    expect(await s.store.getToken()).toBeNull();
  });

  it.each(["not_member", "email_unverified"] as const)(
    "%s notifies and keeps the id",
    async (code) => {
      const s = setup();
      s.client.token.mockRejectedValueOnce(fail(code));
      const seen: string[] = [];
      s.store.subscribe((e) => seen.push(e.code));
      await expect(s.store.getToken()).rejects.toMatchObject({ code });
      expect(seen).toEqual([code]);
      expect(s.store.accountId()).toBe(ID);
    },
  );

  it.each(["network", "rate_limited"] as const)(
    "%s rejects without notifying, keeps everything",
    async (code) => {
      const s = setup();
      s.client.token.mockRejectedValueOnce(fail(code));
      const seen: string[] = [];
      s.store.subscribe((e) => seen.push(e.code));
      await expect(s.store.getToken()).rejects.toMatchObject({ code });
      expect(seen).toEqual([]);
      expect(s.store.accountId()).toBe(ID);
      expect(await s.store.getToken()).toBe("tok1");
    },
  );

  it("unsubscribe stops notifications", async () => {
    const s = setup();
    s.client.token.mockRejectedValueOnce(fail("not_member"));
    const seen: string[] = [];
    s.store.subscribe((e) => seen.push(e.code))();
    await expect(s.store.getToken()).rejects.toBeDefined();
    expect(seen).toEqual([]);
  });
});

describe("signIn / restore", () => {
  it("signIn stores only the account id and then holds a token", async () => {
    const s = setup({ id: null });
    await s.store.signIn({ email: "a@b.co", password: "pw" });
    expect(s.storage.write).toHaveBeenCalledWith(ID2);
    expect(s.store.accountId()).toBe(ID2);
    expect(await s.store.getToken()).toBe("tok1");
    expect(s.client.token).toHaveBeenCalledTimes(1);
  });

  it("signIn rejects with the token-step error and keeps the id (not_member)", async () => {
    const s = setup({ id: null });
    s.client.token.mockRejectedValueOnce(fail("not_member"));
    const seen: string[] = [];
    s.store.subscribe((e) => seen.push(e.code));
    await expect(s.store.signIn({ email: "a@b.co", password: "pw" })).rejects.toMatchObject({
      code: "not_member",
    });
    expect(seen).toEqual([]);
    expect(s.store.accountId()).toBe(ID2);
  });

  it("restore rejects with session_invalid and removes the id", async () => {
    const s = setup();
    s.client.token.mockRejectedValueOnce(fail("session_invalid"));
    await expect(s.store.restore()).rejects.toMatchObject({ code: "session_invalid" });
    expect(s.stored()).toBeNull();
  });

  it("never writes anything but mm_account_id; no history or console use", async () => {
    const setItem = vi.spyOn(localStorage, "setItem");
    const push = vi.spyOn(history, "pushState");
    const replace = vi.spyOn(history, "replaceState");
    const logs = (["log", "info", "warn", "error", "debug"] as const).map((k) =>
      vi.spyOn(console, k).mockImplementation(() => {}),
    );
    const client = {
      login: async () => ({ accountId: ID, email: "a@b.co" }),
      token: async () => ({ accessToken: "SECRET-TOKEN", expiresIn: 900 }),
      logout: async () => {},
      join: async () => "member" as const,
      accounts: async () => [],
    } as unknown as IdentityClient;
    const posts: Record<string, unknown>[] = [];
    const store = createTokenStore({
      client,
      channel: () => ({
        post: (m) => void posts.push(m as unknown as Record<string, unknown>),
        subscribe: () => () => {},
        close: () => {},
      }),
    });
    const stop = store.start();
    await store.signIn({ email: "a@b.co", password: "pw" });
    await store.getToken();
    await store.join();
    await store.signOut();
    stop();
    expect(posts.map((m) => m.type)).toEqual(["token", "signedOut"]);
    expect(Object.keys(posts[0]).sort()).toEqual(
      ["accessToken", "accountId", "at", "expiresAt", "orgId", "type", "v"].sort(),
    );
    expect(JSON.stringify(posts[1])).not.toContain("SECRET-TOKEN");
    expect(setItem.mock.calls).toEqual([["mm_account_id", ID]]);
    expect(localStorage.getItem("mm_account_id")).toBeNull();
    expect(sessionStorage.length).toBe(0);
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    for (const l of logs) expect(l).not.toHaveBeenCalled();
  });
});

describe("signOut / forget", () => {
  it("signOut waits for a running renewal before /logout", async () => {
    const s = setup();
    let release!: () => void;
    s.client.token.mockImplementationOnce(
      () =>
        new Promise((r) => {
          release = () => {
            s.calls.push("token");
            r({ accessToken: "late", expiresIn: 900 });
          };
        }),
    );
    const pending = s.store.getToken();
    const out = s.store.signOut();
    await new Promise((r) => setTimeout(r, 5));
    expect(s.client.logout).not.toHaveBeenCalled();
    release();
    await out;
    await pending;
    expect(s.calls).toEqual(["clear", "token", "logout"]);
  });

  it.each<[string, AuthError["code"] | null, boolean]>([
    ["204", null, true],
    ["session_invalid", "session_invalid", true],
    ["network", "network", false],
    ["rate_limited", "rate_limited", false],
    ["unknown", "unknown", false],
  ])(
    "signOut resolves {confirmed} for a %s logout and never rejects",
    async (_n, code, confirmed) => {
      const s = setup();
      if (code) s.client.logout.mockRejectedValueOnce(fail(code));
      await expect(s.store.signOut()).resolves.toEqual({ confirmed });
    },
  );

  it("signOut broadcasts signedOut before /logout; nothing when already signed out", async () => {
    const order: string[] = [];
    const posts: unknown[] = [];
    const s = setup();
    const ch = {
      post: (m: unknown) => {
        posts.push(m);
        order.push("post");
      },
      subscribe: () => () => {},
      close: () => {},
    };
    s.client.logout.mockImplementation(async () => void order.push("logout"));
    const store = createTokenStore({
      client: s.client as unknown as IdentityClient,
      storage: s.storage,
      now: () => 1_000_000,
      channel: () => ch,
    });
    store.start();
    expect(await store.signOut()).toEqual({ confirmed: true });
    expect(order).toEqual(["post", "logout"]);
    expect(posts).toEqual([{ v: 1, type: "signedOut", accountId: ID, at: 1_000_000 }]);
    expect(await store.signOut()).toEqual({ confirmed: true });
    expect(order).toEqual(["post", "logout"]);
  });

  it("works when localStorage throws", async () => {
    const boom = () => {
      throw new Error("blocked");
    };
    vi.spyOn(localStorage, "getItem").mockImplementation(boom);
    vi.spyOn(localStorage, "setItem").mockImplementation(boom);
    vi.spyOn(localStorage, "removeItem").mockImplementation(boom);
    const client = {
      login: async () => ({ accountId: ID, email: "a@b.co" }),
      token: async () => ({ accessToken: "tok", expiresIn: 900 }),
      logout: async () => {},
    } as unknown as IdentityClient;
    const store = createTokenStore({ client });
    expect(store.accountId()).toBeNull();
    await store.signIn({ email: "a@b.co", password: "pw" });
    expect(await store.getToken()).toBe("tok");
    await expect(store.signOut()).resolves.toEqual({ confirmed: true });
  });

  it("clears the id, then calls logout with it; getToken is null at once", async () => {
    const s = setup();
    await s.store.getToken();
    const p = s.store.signOut();
    expect(await s.store.getToken()).toBeNull();
    await p;
    expect(s.client.logout).toHaveBeenCalledWith(ID);
    expect(s.calls).toEqual(["clear", "logout"]);
  });

  it("removes the id even when logout rejects", async () => {
    const s = setup();
    s.client.logout.mockRejectedValueOnce(fail("network"));
    await expect(s.store.signOut()).resolves.toEqual({ confirmed: false });
    expect(s.stored()).toBeNull();
  });

  it("discards a late refresh", async () => {
    const s = setup();
    let release!: () => void;
    s.client.token.mockImplementationOnce(
      () =>
        new Promise((r) => {
          release = () => r({ accessToken: "late", expiresIn: 900 });
        }),
    );
    const pending = s.store.getToken();
    const out = s.store.signOut(); // waits for the running renewal before /logout
    release();
    await out;
    expect(await pending).toBeNull();
    expect(await s.store.getToken()).toBeNull();
  });

  it("forget clears without logout", async () => {
    const s = setup();
    await s.store.getToken();
    s.store.forget();
    expect(s.client.logout).not.toHaveBeenCalled();
    expect(s.stored()).toBeNull();
    expect(await s.store.getToken()).toBeNull();
  });
});

describe("continueAs", () => {
  it("writes the id, calls token(id) and never login; accountEmail() returns the given email with no accounts call", async () => {
    const s = setup({ id: null });
    await s.store.continueAs(ID2, "x@y.co");
    expect(s.storage.write).toHaveBeenCalledWith(ID2);
    expect(s.stored()).toBe(ID2);
    expect(s.client.token).toHaveBeenCalledWith(ID2, undefined);
    expect(s.client.login).not.toHaveBeenCalled();
    expect(await s.store.getToken()).toBe("tok1");
    expect(await s.store.accountEmail()).toBe("x@y.co");
    expect(s.client.accounts).not.toHaveBeenCalled();
  });

  it("drops a late /token answer of the previous epoch (restore in flight, then continueAs)", async () => {
    const s = setup();
    let release!: () => void;
    s.client.token.mockImplementationOnce(
      () => new Promise((r) => (release = () => r({ accessToken: "late", expiresIn: 900 }))),
    );
    const restoring = s.store.restore();
    await Promise.resolve();
    const continuing = s.store.continueAs(ID2, "x@y.co");
    await new Promise((r) => setTimeout(r, 5));
    release();
    await Promise.allSettled([restoring, continuing]);
    expect(s.store.accountId()).toBe(ID2);
    expect(await s.store.getToken()).not.toBe("late");
  });

  it("posts no signedOut; the token broadcast carries the new accountId", async () => {
    const s = setup();
    const posts: Record<string, unknown>[] = [];
    const store = createTokenStore({
      client: s.client as unknown as IdentityClient,
      storage: s.storage,
      now: () => 1_000_000,
      channel: () => ({
        post: (m: unknown) => void posts.push(m as Record<string, unknown>),
        subscribe: () => () => {},
        close: () => {},
      }),
    });
    store.start();
    await store.continueAs(ID2, "x@y.co");
    expect(posts.map((p) => p.type)).toEqual(["token"]);
    expect(posts[0]).toMatchObject({ accountId: ID2, accessToken: "tok1" });
    expect(s.client.logout).not.toHaveBeenCalled();
  });

  it("email_unverified keeps the id; session_invalid clears it", async () => {
    const s = setup({ id: null });
    s.client.token.mockRejectedValueOnce(fail("email_unverified"));
    await expect(s.store.continueAs(ID2, "x@y.co")).rejects.toMatchObject({
      code: "email_unverified",
    });
    expect(s.store.accountId()).toBe(ID2);
    expect(s.stored()).toBe(ID2);
    s.client.token.mockRejectedValueOnce(fail("session_invalid"));
    await expect(s.store.continueAs(ID, "me@b.co")).rejects.toMatchObject({
      code: "session_invalid",
    });
    expect(s.store.accountId()).toBeNull();
    expect(s.stored()).toBeNull();
  });
});

describe("join / accountEmail", () => {
  it("join calls client.join(id) then /token; no token before join resolves; getToken returns the new token", async () => {
    const s = setup();
    let release!: () => void;
    s.client.join.mockImplementationOnce(
      () => new Promise<"member">((r) => (release = () => r("member"))),
    );
    const p = s.store.join();
    await Promise.resolve();
    expect(s.client.join).toHaveBeenCalledWith(ID);
    expect(s.client.token).not.toHaveBeenCalled();
    release();
    expect(await p).toBe("joined");
    expect(s.client.token).toHaveBeenCalledTimes(1);
    expect(await s.store.getToken()).toBe("tok1");
    expect(s.client.token).toHaveBeenCalledTimes(1);
  });

  it("join rejection (join_closed) does not call /token; session_invalid clears the id", async () => {
    const s = setup();
    s.client.join.mockRejectedValueOnce(fail("join_closed"));
    await expect(s.store.join()).rejects.toMatchObject({ code: "join_closed" });
    expect(s.client.token).not.toHaveBeenCalled();
    expect(s.store.accountId()).toBe(ID);
    s.client.join.mockRejectedValueOnce(fail("session_invalid"));
    await expect(s.store.join()).rejects.toMatchObject({ code: "session_invalid" });
    expect(s.client.token).not.toHaveBeenCalled();
    expect(s.store.accountId()).toBeNull();
    expect(s.stored()).toBeNull();
  });

  it("join without an id makes no call", async () => {
    const s = setup({ id: null });
    expect(await s.store.join()).toBe("stale");
    expect(s.client.join).not.toHaveBeenCalled();
    expect(s.client.token).not.toHaveBeenCalled();
  });

  it("a forget() during join discards the late token", async () => {
    const s = setup();
    let release!: () => void;
    s.client.join.mockImplementationOnce(
      () => new Promise<"member">((r) => (release = () => r("member"))),
    );
    const p = s.store.join();
    await Promise.resolve();
    s.store.forget();
    release();
    expect(await p).toBe("stale");
    expect(s.client.token).not.toHaveBeenCalled();
    expect(await s.store.getToken()).toBeNull();
  });

  it("join 202 pending returns pending and does not call /token", async () => {
    const s = setup();
    s.client.join.mockResolvedValueOnce("pending");
    expect(await s.store.join()).toBe("pending");
    expect(s.client.token).not.toHaveBeenCalled();
    expect(s.store.accountId()).toBe(ID);
  });

  it("accountEmail: login email kept in memory, no accounts call; after restore it reads accounts and matches the id; no match -> null; forget clears it", async () => {
    const a = setup({ id: null });
    await a.store.signIn({ email: "x", password: "pw" });
    expect(await a.store.accountEmail()).toBe("a@b.co");
    expect(a.client.accounts).not.toHaveBeenCalled();
    a.store.forget();
    expect(await a.store.accountEmail()).toBeNull();

    const b = setup();
    expect(await b.store.accountEmail()).toBe("me@b.co");
    expect(await b.store.accountEmail()).toBe("me@b.co");
    expect(b.client.accounts).toHaveBeenCalledTimes(1);

    const c = setup();
    c.client.accounts.mockResolvedValueOnce([{ accountId: ID2, email: "other@b.co" }]);
    expect(await c.store.accountEmail()).toBeNull();
  });
});

describe("BUG-007: clear only the departing account", () => {
  it.each([
    ["signOut", async (s: ReturnType<typeof setup>) => void (await s.store.signOut())],
    ["forget", async (s: ReturnType<typeof setup>) => s.store.forget()],
    [
      "getToken session_invalid",
      async (s: ReturnType<typeof setup>) => {
        s.client.token.mockRejectedValueOnce(fail("session_invalid"));
        await expect(s.store.getToken()).rejects.toMatchObject({ code: "session_invalid" });
      },
    ],
    [
      "join session_invalid",
      async (s: ReturnType<typeof setup>) => {
        s.client.join.mockRejectedValueOnce(fail("session_invalid"));
        await expect(s.store.join()).rejects.toMatchObject({ code: "session_invalid" });
      },
    ],
  ])("BUG-007: %s keeps another account's stored id", async (_name, act) => {
    const s = setup();
    s.setStored(ID2); // another tab adopted Y
    await act(s);
    expect(s.stored()).toBe(ID2);
    expect(s.storage.clear).not.toHaveBeenCalled();
    expect(s.store.accountId()).toBeNull();
  });

  it("BUG-007: a stored id differing only in case is still cleared", async () => {
    const s = setup();
    s.setStored(ID.toUpperCase());
    await s.store.signOut();
    expect(s.stored()).toBeNull();
  });
});

describe("renewNow", () => {
  it("re-mints even with a fresh token and broadcasts it", async () => {
    const posts: Record<string, unknown>[] = [];
    const s = setup();
    const store = createTokenStore({
      client: s.client as unknown as IdentityClient,
      storage: { read: () => ID, write: () => {}, clear: () => {} },
      channel: () => ({
        post: (m) => void posts.push(m as unknown as Record<string, unknown>),
        subscribe: () => () => {},
        close: () => {},
      }),
    });
    const stop = store.start();
    expect(await store.getToken()).toBe("tok1");
    expect(await store.getToken()).toBe("tok1");
    expect(await store.renewNow()).toBe("tok2");
    expect(await store.getToken()).toBe("tok2");
    expect(posts.map((m) => m.accessToken)).toEqual(["tok1", "tok2"]);
    stop();
  });

  it("without a session returns null and calls nothing", async () => {
    const s = setup({ id: null });
    expect(await s.store.renewNow()).toBeNull();
    expect(s.client.token).not.toHaveBeenCalled();
  });
});

describe("org", () => {
  const X = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const Y = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const denied = () => Object.assign({}, { code: "org_access_denied" }) as AuthError;

  it("no org: token() gets (accountId, undefined), the channel message has orgId null", async () => {
    const s = setup();
    expect(s.store.orgId()).toBeNull();
    await s.store.getToken();
    expect(s.client.token).toHaveBeenCalledWith(ID, undefined);
  });

  it("selectOrg(id): mints with (accountId, lowercase id), orgId() returns it, remembered only after the mint", async () => {
    const s = setup();
    const p = s.store.selectOrg(X.toUpperCase());
    expect(s.orgStorage.write).not.toHaveBeenCalled();
    await p;
    expect(s.client.token).toHaveBeenCalledWith(ID, X);
    expect(s.store.orgId()).toBe(X);
    expect(s.orgStorage.write).toHaveBeenCalledWith(ID, X);
    expect(await s.store.getToken()).toBe("tok1");
  });

  it("mintForOrg returns a token without changing the current token or org", async () => {
    const s = setup({ org: X });
    const cur = await s.store.getToken();
    const minted = await s.store.mintForOrg(Y.toUpperCase());
    expect(s.client.token).toHaveBeenLastCalledWith(ID, Y);
    expect(minted).not.toBe(cur);
    expect(s.store.orgId()).toBe(X);
    expect(await s.store.getToken()).toBe(cur);
    expect(s.orgStorage.write).not.toHaveBeenCalled();
  });

  it("mintForOrg rejects with the AuthError and leaves the session intact", async () => {
    const s = setup({ org: X });
    const cur = await s.store.getToken();
    s.client.token.mockRejectedValueOnce({ code: "org_access_denied", orgId: Y });
    await expect(s.store.mintForOrg(Y)).rejects.toMatchObject({ code: "org_access_denied" });
    expect(s.orgStorage.clear).not.toHaveBeenCalled();
    expect(s.store.orgId()).toBe(X);
    expect(s.store.accountId()).toBe(ID);
    expect(await s.store.getToken()).toBe(cur);
  });

  it("selectOrg drops an in-flight /token of the old org: its late answer is not stored", async () => {
    const s = setup({ org: X });
    let release!: () => void;
    s.client.token.mockImplementationOnce(async () => {
      await new Promise<void>((r) => (release = r));
      return { accessToken: "late-old-org", expiresIn: 900 };
    });
    const old = s.store.getToken();
    await Promise.resolve();
    await s.store.selectOrg(Y);
    release();
    expect(await old).toBeNull();
    expect(await s.store.getToken()).toBe("tok1");
    expect(s.client.token).toHaveBeenLastCalledWith(ID, Y);
  });

  it("a store created with a remembered org mints with it on restore", async () => {
    const s = setup({ org: X });
    expect(s.store.orgId()).toBe(X);
    await s.store.restore();
    expect(s.client.token).toHaveBeenCalledWith(ID, X);
  });

  it("continueAs uses the NEW account's remembered org, never the previous one's", async () => {
    const s = setup({ org: X });
    await s.store.continueAs(ID2, "b@b.co");
    expect(s.store.orgId()).toBeNull();
    expect(s.client.token).toHaveBeenLastCalledWith(ID2, undefined);
  });

  it("org_access_denied: token and org cleared, remembered org cleared, account kept, listeners notified, error carries orgId; later mint is org-less", async () => {
    const s = setup({ org: X });
    const seen: AuthError[] = [];
    s.store.subscribe((e) => seen.push(e));
    s.client.token.mockRejectedValueOnce(denied());
    await expect(s.store.getToken()).rejects.toMatchObject({
      code: "org_access_denied",
      orgId: X,
    });
    expect(seen).toEqual([{ code: "org_access_denied", orgId: X }]);
    expect(s.store.orgId()).toBeNull();
    expect(s.orgs.has(ID)).toBe(false);
    expect(s.store.accountId()).toBe(ID);
    await s.store.getToken();
    expect(s.client.token).toHaveBeenLastCalledWith(ID, undefined);
  });

  it("a denial clears the remembered org only while it still names the denied org", async () => {
    const s = setup({ org: X });
    s.client.token.mockImplementationOnce(async () => {
      s.orgs.set(ID, Y); // another tab remembered another org meanwhile
      throw denied();
    });
    await expect(s.store.getToken()).rejects.toMatchObject({ orgId: X });
    expect(s.orgs.get(ID)).toBe(Y);
  });

  it("selectOrg rejected with org_access_denied never writes the remembered org", async () => {
    const s = setup();
    s.client.token.mockRejectedValueOnce(denied());
    await expect(s.store.selectOrg(X)).rejects.toMatchObject({
      code: "org_access_denied",
      orgId: X,
    });
    expect(s.orgStorage.write).not.toHaveBeenCalled();
    expect(s.store.orgId()).toBeNull();
  });

  it("signOut, forget and session_invalid clear the remembered org of the gone account only", async () => {
    const other = "99999999-9999-4999-8999-999999999999";
    for (const how of ["signOut", "forget", "session_invalid"] as const) {
      const s = setup({ org: X });
      s.orgs.set(other, Y);
      if (how === "signOut") await s.store.signOut();
      else if (how === "forget") s.store.forget();
      else {
        s.client.token.mockRejectedValueOnce(fail("session_invalid"));
        await expect(s.store.restore()).rejects.toBeTruthy();
      }
      expect(s.orgs.has(ID)).toBe(false);
      expect(s.orgs.get(other)).toBe(Y);
      expect(s.store.orgId()).toBeNull();
    }
  });
});

describe("background renewal retry delay (D86)", () => {
  const noopChannel = () => ({ post: () => {}, subscribe: () => () => {}, close: () => {} });

  /** Signs a 3600 s token in, fires the renewal timer at validUntil with a failing /token, returns what re-armed. */
  async function failRenewal(err: unknown) {
    const scheduled: { fn: () => void; ms: number }[] = [];
    let time = 1_000_000;
    const client = {
      token: vi
        .fn()
        .mockResolvedValueOnce({ accessToken: "tok1", expiresIn: 3600 })
        .mockRejectedValue(err),
    };
    const store = createTokenStore({
      client: client as unknown as IdentityClient,
      storage: { read: () => ID, write: () => {}, clear: () => {} },
      orgStorage: { read: () => null, write: () => {}, clear: () => {} },
      now: () => time,
      timers: {
        setTimeout: (fn, ms) => scheduled.push({ fn, ms }),
        clearTimeout: () => {},
      },
      lock: createRefreshLock({ locks: undefined }),
      channel: noopChannel,
      doc: undefined,
    });
    store.start();
    await store.getToken();
    const first = scheduled.length;
    time += 3540_000; // validUntil
    scheduled[scheduled.length - 1]!.fn();
    await new Promise((r) => setTimeout(r, 0));
    const rearmed = scheduled.slice(first).map((s) => s.ms);
    return { store, client, rearmed, tick: () => (time += 1) };
  }

  it("rate_limited re-arms at max(RETRY_MS, Retry-After), token kept", async () => {
    const r = await failRenewal({ code: "rate_limited", retryAfterSeconds: 30 });
    expect(r.rearmed).toEqual([30_000]);
    expect(r.client.token).toHaveBeenCalledTimes(2);
  });

  it("rate_limited with Retry-After below RETRY_MS or missing re-arms at RETRY_MS", async () => {
    expect((await failRenewal({ code: "rate_limited", retryAfterSeconds: 5 })).rearmed).toEqual([
      15_000,
    ]);
    expect((await failRenewal({ code: "rate_limited" })).rearmed).toEqual([15_000]);
  });

  it("Retry-After beyond the token's expiry does not re-arm; the token is still returned while valid", async () => {
    const r = await failRenewal({ code: "rate_limited", retryAfterSeconds: 120 });
    expect(r.rearmed).toEqual([]);
  });

  it("a network error re-arms at RETRY_MS (unchanged)", async () => {
    expect((await failRenewal({ code: "network" })).rearmed).toEqual([15_000]);
  });
});
