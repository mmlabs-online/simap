import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MemberDto } from "@/lib/members/types";
import { apiCopy } from "../copy/api";
import { membersCopy } from "../copy/members";
import { shellCopy } from "../copy/shell";
import type { BulkControl } from "./BulkGrantBar";
import { MembersView, type MembersViewProps } from "./MembersView";
import type { MemberSyncControl } from "./useMemberSync";

const noop = () => {};
const base: MemberDto = {
  id: "1",
  displayName: "Nguyễn Thị Ánh",
  email: "anh@example.com",
  employeeCode: "E1",
  group: { id: "g1", name: "Dev", color: "#336699" },
  status: "active",
  leftOrgAt: null,
  removalPending: false,
  isAdmin: false,
  hasPhoto: false,
  photoVersion: 0,
  seatCount: 1,
  deviceCount: 1,
  seats: [{ id: "s1", code: "C302-01" }],
  devices: [
    {
      id: "d1",
      name: "Laptop",
      inventoryNumber: "INV-1",
      role: "primary",
      seatId: "s1",
      seatCode: "C302-01",
    },
  ],
};
const gone: MemberDto = {
  ...base,
  id: "2",
  displayName: "Bình",
  status: "deactivated",
  employeeCode: null,
  group: null,
  seatCount: 0,
  deviceCount: 0,
  seats: [],
  devices: [],
};
const render = (p: Partial<MembersViewProps> = {}) =>
  renderToStaticMarkup(
    <MembersView
      status="ready"
      items={[base, gone]}
      errorCode={null}
      canManage={false}
      search=""
      statusFilter="active"
      searching={false}
      hasMore={false}
      loadingMore={false}
      invitations={null}
      onSearch={noop}
      onSearchCommit={noop}
      onStatusFilter={noop}
      onRetry={noop}
      onLoadMore={noop}
      onEdit={noop}
      onDeactivate={noop}
      onReactivate={noop}
      {...p}
    />,
  );

describe("MembersView", () => {
  it("a very wide long name is truncated with a title in its cell", () => {
    const name = "Cao Vip Pro No 1 " + "\uFDFD".repeat(60);
    const html = render({ items: [{ ...base, id: "5", displayName: name }] });
    expect(html).toContain(`title="${name}"`);
    expect(html).toMatch(/<span class="[^"]*\bmin-w-0\b[^"]*\btruncate\b[^"]*"/);
    expect(html).toMatch(/<td class="[^"]*\bmax-w-/);
  });

  it("deviceCount null renders a dash and Not shown, no device refs, no +N more", () => {
    const html = render({
      items: [{ ...base, id: "3", displayName: "Hidden", deviceCount: null, devices: [] }],
    });
    expect(html).toContain(`>${membersCopy.hiddenDevices}<`);
    expect(html).toContain(membersCopy.hiddenDevicesLabel);
    expect(html).not.toContain("INV-1");
    expect(html).not.toContain("more</li>");
  });

  it("renders a dash when email is null", () => {
    const html = render({ items: [{ ...base, id: "4", email: null }] });
    expect(html).toContain(`>${membersCopy.hiddenEmail}</td>`);
    expect(html).not.toContain("anh@example.com");
  });

  it("user sees no actions, no invitations section, accounts note present", () => {
    const html = render();
    expect(html).toContain(membersCopy.accountsNote.replace("'", "&#x27;"));
    expect(html).not.toContain(membersCopy.columns.actions);
    expect(html).not.toContain(`>${membersCopy.edit}<`);
    expect(html).not.toContain(`>${membersCopy.deactivate}<`);
    expect(html).not.toContain(`>${membersCopy.reactivate}<`);
    expect(html).not.toContain(membersCopy.invitations.heading);
  });

  it("Admin rows: no Deactivate/Reactivate for a Manager, still Edit; Admin viewer sees them", () => {
    const admin = { ...base, isAdmin: true };
    const adminGone = { ...gone, isAdmin: true };
    const items = [admin, adminGone];
    const manager = render({ canManage: true, items });
    expect(manager).toContain(`>${membersCopy.edit}<`);
    expect(manager).not.toContain(`>${membersCopy.deactivate}<`);
    expect(manager).not.toContain(`>${membersCopy.reactivate}<`);
    const viewerAdmin = render({ canManage: true, canChangeAdmins: true, items });
    expect(viewerAdmin).toContain(`>${membersCopy.deactivate}<`);
    expect(viewerAdmin).toContain(`>${membersCopy.reactivate}<`);
    const plain = render({ canManage: true });
    expect(plain).toContain(`>${membersCopy.deactivate}<`);
    expect(plain).toContain(`>${membersCopy.reactivate}<`);
  });

  it("manager sees Edit + Deactivate on active rows and Edit + Reactivate on deactivated rows", () => {
    const html = render({
      canManage: true,
      headerAction: <span>HEADER-SLOT</span>,
      invitations: {
        status: "ready",
        items: [
          {
            id: "i1",
            email: "new@example.com",
            role: "simap:manager",
            createdAt: "2026-03-05T17:30:00Z",
            expiresAt: null,
          },
        ],
        errorCode: null,
        reload: noop,
      },
    });
    expect(html).toContain(membersCopy.editLabel("Nguyễn Thị Ánh"));
    expect(html).toContain(membersCopy.deactivateLabel("Nguyễn Thị Ánh"));
    expect(html).not.toContain(membersCopy.reactivateLabel("Nguyễn Thị Ánh"));
    expect(html).toContain(membersCopy.editLabel("Bình"));
    expect(html).toContain(membersCopy.reactivateLabel("Bình"));
    expect(html).not.toContain(membersCopy.deactivateLabel("Bình"));
    expect(html).toContain(membersCopy.statusLabels.deactivated);
    expect(html).toContain("HEADER-SLOT");
    expect(html).toContain(membersCopy.invitations.heading);
    expect(html).toContain("new@example.com");
    expect(html).toContain("Manager");
    expect(html).toContain("06 Mar 2026");
    expect(html).toContain(membersCopy.invitations.noExpiry);
  });

  it("status pills: active is green, deactivated sits on canvas with a neutral pill, no dimming", () => {
    const html = render({ canManage: true });
    expect(html).toContain("bg-success-tint");
    expect(html).toContain(`</span>${membersCopy.statusLabels.active}</span>`);
    expect(html).toContain(`</span>${membersCopy.statusLabels.deactivated}</span>`);
    const rows = html.match(/<tr class="[^"]*">/g) ?? [];
    expect(rows.filter((r) => r.includes("bg-canvas"))).toHaveLength(1);
    expect(html).not.toContain("opacity-60");
  });

  it("uses the token type scale, min width and 44 px row buttons", () => {
    const html = render({ canManage: true });
    expect(html).toMatch(/<h1[^>]*text-display/);
    for (const th of html.match(/<th [^>]*>/g) ?? []) {
      expect(th).toContain("text-caption");
      expect(th).toContain("uppercase");
    }
    expect(html).toContain("min-w-224");
    const actions = html.match(/<button[^>]*aria-label="(Edit|Deactivate|Reactivate)[^>]*>/g) ?? [];
    expect(actions.length).toBeGreaterThan(0);
    for (const b of actions) expect(b).toContain("min-h-control");
  });

  it("renders loading, error, and empty states", () => {
    expect(render({ status: "loading", items: [] })).toContain('aria-busy="true"');
    const err = render({ status: "error", items: [], errorCode: "unavailable" });
    expect(err).toContain('role="alert"');
    expect(err).toContain(apiCopy.errors.unavailable);
    expect(err).toContain(membersCopy.retry);
    expect(render({ items: [] })).toContain(shellCopy.pages.members.empty);
    expect(render({ items: [], searching: true })).toContain(membersCopy.emptyFiltered);
    expect(render({ items: [], statusFilter: "all" })).toContain(membersCopy.emptyFiltered);
  });

  it("shows Load more only when hasMore, and the loading text while loading", () => {
    expect(render()).not.toContain(membersCopy.loadMore);
    expect(render({ hasMore: true })).toContain(membersCopy.loadMore);
    const busy = render({ hasMore: true, loadingMore: true });
    expect(busy).toContain(membersCopy.loadingMore);
    expect(busy).toContain("disabled");
  });

  it("shows capped refs, placeholders and Vietnamese names", () => {
    const html = render({
      items: [
        {
          ...base,
          seatCount: 22,
          seats: Array.from({ length: 20 }, (_, i) => ({ id: `s${i}`, code: `R-${i}` })),
        },
        gone,
      ],
    });
    expect(html).toContain(membersCopy.moreRefs(2));
    expect(html).toContain(membersCopy.noGroup);
    expect(html).toContain(membersCopy.noCode);
    expect(html).toContain("Nguyễn Thị Ánh");
    expect(html).toContain(membersCopy.deviceRef("Laptop", "INV-1", "primary"));
  });

  it("invitations: empty and error with retry", () => {
    const empty = render({
      canManage: true,
      invitations: { status: "ready", items: [], errorCode: null, reload: noop },
    });
    expect(empty).toContain(membersCopy.invitations.empty);
    const err = render({
      canManage: true,
      invitations: { status: "error", items: [], errorCode: "unavailable", reload: noop },
    });
    expect(err).toContain(apiCopy.errors.unavailable);
    expect(err).toContain(membersCopy.invitations.retry);
  });
});

describe("MembersView photos (SIM-046.2)", () => {
  it("row shows the photo img when photoUrl returns a url, initials otherwise", () => {
    const html = render({
      items: [{ ...base, hasPhoto: true, photoVersion: 1 }, gone],
      photoUrl: (m) => (m.id === base.id ? "blob:ph-1" : null),
    });
    expect(html.split("<img")).toHaveLength(2);
    expect(html).toContain('src="blob:ph-1"');
    expect(render()).not.toContain("<img");
  });
  it("canManage=false: no Edit action, so no member card with Remove photo", () => {
    const html = render({ items: [{ ...base, hasPhoto: true, photoVersion: 1 }] });
    expect(html).not.toContain(`>${membersCopy.edit}<`);
    expect(html).not.toContain(membersCopy.photo.remove);
  });

  const control: MemberSyncControl = {
    state: {
      enabled: true,
      lastSuccessAt: null,
      lastAttemptAt: null,
      lastResult: null,
      counts: null,
    },
    running: false,
    errorCode: null,
    runNow: noop,
  };

  it("sync control shown for a Manager when enabled; hidden for a User or without a control", () => {
    expect(render({ canManage: true, sync: control })).toContain(membersCopy.sync.button);
    expect(render({ canManage: true, sync: control })).toContain(membersCopy.sync.never);
    expect(render({ canManage: false, sync: control })).not.toContain(membersCopy.sync.button);
    expect(render({ canManage: true, sync: null })).not.toContain(membersCopy.sync.button);
    expect(render({ canManage: true })).not.toContain(membersCopy.sync.button);
  });

  it("sync control shows running state and the last error", () => {
    const html = render({
      canManage: true,
      sync: { ...control, running: true, errorCode: "rate_limited" },
    });
    expect(html).toContain(membersCopy.sync.running);
    expect(html).toContain("disabled");
    expect(html).toContain(apiCopy.errors.rate_limited);
  });

  it("Left the org pill when leftOrgAt is set", () => {
    expect(render()).not.toContain(membersCopy.leftOrg);
    const html = render({ items: [{ ...base, leftOrgAt: "2026-11-30T03:00:00.000Z" }] });
    expect(html).toContain(membersCopy.leftOrg);
  });

  it("Remove from org shown only when canRemove; not on a row with leftOrgAt", () => {
    const left = { ...base, id: "3", displayName: "Cường", leftOrgAt: "2026-11-30T03:00:00.000Z" };
    const label = (n: string) => membersCopy.removeLabel(n);
    const no = render({ canManage: true, onRemove: noop });
    expect(no).not.toContain(label("Nguyễn Thị Ánh"));
    const yes = render({
      canManage: true,
      canRemove: true,
      onRemove: noop,
      items: [base, gone, left],
    });
    expect(yes).toContain(label("Nguyễn Thị Ánh"));
    expect(yes).toContain(label("Bình"));
    expect(yes).not.toContain(label("Cường"));
    expect(yes).toContain(`>${membersCopy.remove}<`);
  });

  it("Removal pending pill and Retry removal for Admin; pill without Retry for a Manager", () => {
    const pending = { ...gone, removalPending: true };
    const admin = render({ canManage: true, canRemove: true, onRemove: noop, items: [pending] });
    expect(admin).toContain(membersCopy.removalPending);
    expect(admin).toContain(membersCopy.retryRemoveLabel("Bình"));
    expect(admin).not.toContain(`>${membersCopy.remove}<`);
    const manager = render({ canManage: true, items: [pending] });
    expect(manager).toContain(membersCopy.removalPending);
    expect(manager).not.toContain(membersCopy.retryRemove);
    expect(render({ items: [pending] })).not.toContain(membersCopy.removalPending);
  });
});

describe("MembersView points controls (SIM-149)", () => {
  const on = { canManage: true, canGrantPoints: true, canViewPoints: true };
  const handlers = { onGrantPoints: noop, onViewPoints: noop };

  it("Grant on active rows only; Points on every row, including deactivated", () => {
    const html = render({ ...on, ...handlers, statusFilter: "all" });
    expect(html.match(/aria-label="Grant cookies to /g)).toHaveLength(1);
    expect(html).toContain('aria-label="Grant cookies to Nguyễn Thị Ánh"');
    expect(html.match(/aria-label="View cookies for /g)).toHaveLength(2);
  });

  it("Grant is hidden for left and removal-pending rows", () => {
    const html = render({
      ...on,
      ...handlers,
      items: [
        { ...base, id: "3", leftOrgAt: "2026-12-01T00:00:00.000Z" },
        { ...base, id: "4", removalPending: true },
      ],
    });
    expect(html).not.toContain("Grant cookies to");
    expect(html.match(/View cookies for/g)).toHaveLength(2);
  });

  it("points off: no Grant and no Points button", () => {
    const html = render({ canManage: true, ...handlers });
    expect(html).not.toContain("Grant cookies to");
    expect(html).not.toContain("View cookies for");
  });

  it("without canManage there is no actions column", () => {
    const html = render({ ...on, canManage: false, ...handlers });
    expect(html).not.toContain("Grant cookies to");
    expect(html).not.toContain("View cookies for");
  });

  it("SIM-277: with onNameClick every name is a button for that member's cookies; without it plain text", () => {
    const nameButton = /<button[^>]*title="[^"]*"[^>]*aria-label="View cookies for [^"]*"[^>]*>/g;
    const html = render({ ...on, ...handlers, onNameClick: noop, statusFilter: "all" });
    expect(html.match(nameButton)).toHaveLength(2);
    // The Cookies button of the row stays.
    expect(html.match(/aria-label="View cookies for /g)).toHaveLength(4);
    expect(render({ ...on, ...handlers, statusFilter: "all" }).match(nameButton)).toBeNull();
  });

  it("the notice renders in the status line", () => {
    expect(render({ notice: "Granted 20 cookies to Lan." })).toMatch(
      /<p role="status"[^>]*>Granted 20 cookies to Lan\.<\/p>/,
    );
  });
});

describe("MembersView Thanks (PTS-07)", () => {
  const other: MemberDto = { ...base, id: "3", displayName: "Lan" };
  const thank = {
    can: (id: string, active?: boolean) => id !== "1" && active !== false,
    open: () => {},
  };
  const label = (n: string) => `aria-label="Send a cookie to ${n}"`;

  it("a non-manager gets the actions column with only Thank on active other members", () => {
    const html = render({
      canManage: false,
      thank,
      items: [
        base,
        gone,
        other,
        { ...other, id: "4", displayName: "Hoa", leftOrgAt: "2026-01-01" },
      ],
    });
    expect(html).toContain(membersCopy.columns.actions);
    expect(html).toContain(label("Lan"));
    expect(html).not.toContain(label("Nguyễn Thị Ánh"));
    expect(html).not.toContain(label("Bình"));
    expect(html).not.toContain(label("Hoa"));
    expect(html).not.toContain("Edit ");
  });

  it("a removal-pending member gets no Thank", () => {
    const html = render({ thank, items: [{ ...other, removalPending: true }] });
    expect(html).not.toContain(label("Lan"));
  });

  it("without thank and canManage=false there is no actions column", () => {
    expect(render({ canManage: false })).not.toContain(membersCopy.columns.actions);
  });

  it("with both, Thank comes before the manager buttons", () => {
    const html = render({ canManage: true, thank, items: [other] });
    expect(html.indexOf(label("Lan"))).toBeGreaterThan(-1);
    expect(html.indexOf(label("Lan"))).toBeLessThan(html.indexOf("Edit"));
  });
});

describe("MembersView bulk grant (PTS-15)", () => {
  const lan: MemberDto = { ...base, id: "a", displayName: "Lan" };
  const me: MemberDto = { ...base, id: "me", displayName: "Admin Me" };
  const left: MemberDto = {
    ...base,
    id: "l",
    displayName: "Left",
    leftOrgAt: "2026-01-01T00:00:00Z",
  };
  const pending: MemberDto = { ...base, id: "p", displayName: "Pending", removalPending: true };
  const bulk = (over: Partial<BulkControl> = {}): BulkControl => ({
    status: "ready",
    errorText: null,
    header: "none",
    tickedCount: 0,
    hiddenCount: 0,
    recipients: 42,
    atCap: false,
    isTicked: () => false,
    isSelectable: (m) =>
      m.status === "active" && m.leftOrgAt === null && !m.removalPending && m.id !== "me",
    isSelf: (m) => m.id === "me",
    onToggle: noop,
    onToggleLoaded: noop,
    onGiveSelected: noop,
    onGiveAll: noop,
    onRetry: noop,
    ...over,
  });
  const items = [lan, me, gone, left, pending];

  it("shows no checkbox, bar or Select all without the bulk prop", () => {
    for (const p of [{}, { bulk: null }, { canManage: true }]) {
      const html = render({ items, ...p });
      expect(html).not.toContain('type="checkbox"');
      expect(html).not.toContain("Give cookies");
    }
  });

  it("Admin view: header and row checkboxes, bar outside the table", () => {
    const html = render({ items, bulk: bulk() });
    expect(html).toContain("Select all loaded active members");
    expect(html).toContain('aria-label="Select Lan"');
    expect(html).not.toContain('aria-label="Select Bình"');
    expect(html).not.toContain('aria-label="Select Left"');
    expect(html).not.toContain('aria-label="Select Pending"');
    expect(html).toContain("Give cookies to all active members (42)");
    expect(html).not.toContain("Give cookies (");
    expect(html.indexOf("Give cookies to all")).toBeLessThan(html.indexOf("<table"));
    expect(html).toMatch(/<label class="[^"]*\bmin-h-control\b[^"]*\bmin-w-11\b/);
    expect(html).toContain("flex-wrap");
  });

  it("the self row has a disabled checkbox with the reason", () => {
    const html = render({ items, bulk: bulk() });
    const input = html.match(/<input[^>]*aria-label="Select Admin Me"[^>]*>/)?.[0] ?? "";
    expect(input).toContain(`disabled=""`);
    expect(html).toContain("You can&#x27;t give cookies to yourself.");
    expect(html).toContain('aria-describedby="self-me"');
  });

  it("shows Give cookies (N) with ticks, and disables unticked boxes at the cap", () => {
    const html = render({
      items,
      bulk: bulk({ tickedCount: 2, hiddenCount: 1, atCap: true, isTicked: (m) => m.id === "a" }),
    });
    expect(html).toContain("Give cookies (2)");
    expect(html).toContain("2 selected");
    expect(html).toContain("1 not in the current list");
    expect(html).toContain("at most 1,000 members");
    expect(html).toMatch(/<input[^>]*aria-label="Select Lan"[^>]*checked=""/);
  });

  it("Select all is disabled with no recipients; an error shows Retry and no checkboxes", () => {
    expect(render({ items, bulk: bulk({ recipients: 0 }) })).toMatch(
      /<button[^>]*disabled=""[^>]*>Give cookies to all active members \(0\)/,
    );
    const html = render({ items, bulk: bulk({ status: "error", errorText: "Boom" }) });
    expect(html).toContain("Boom");
    expect(html).not.toContain('type="checkbox"');
  });
});

describe("MembersView Gift cookies (PTS-16)", () => {
  const other: MemberDto = { ...base, id: "3", displayName: "Lan" };
  const gift = {
    can: (id: string, active?: boolean) => id !== "1" && active !== false,
    open: () => {},
  };
  const label = (n: string) => `aria-label="Gift cookies to ${n}"`;

  it("a non-manager gets the actions column with only Gift on active other members", () => {
    const html = render({
      canManage: false,
      gift,
      items: [
        base,
        other,
        { ...other, id: "4", displayName: "Hoa", leftOrgAt: "2026-01-01" },
        { ...other, id: "5", displayName: "Binh", removalPending: true },
      ],
    });
    expect(html).toContain(membersCopy.columns.actions);
    expect(html).toContain(label("Lan"));
    expect(html).not.toContain(label("Nguyễn Thị Ánh"));
    expect(html).not.toContain(label("Hoa"));
    expect(html).not.toContain(label("Binh"));
  });

  it("without gift there is no Gift button", () => {
    expect(render({ items: [other] })).not.toContain("Gift cookies to ");
  });
});
