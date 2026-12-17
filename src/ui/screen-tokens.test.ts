import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TABLE_CELL, TABLE_HEAD, TABLE_REFS, TABLE_ROW } from "./table";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

/** Screens migrated to the kit tokens (slices 5–6); the last describe guards every non-test src file (slice 7). */
const MIGRATED = [
  "ui/table.ts",
  "ui/members/MembersView.tsx",
  "ui/members/PendingInvitations.tsx",
  "ui/members/MemberPhotoSection.tsx",
  "ui/members/DeactivateMemberDialog.tsx",
  "ui/members/ReactivateMemberDialog.tsx",
  "ui/invitations/InvitePeople.tsx",
  "ui/invitations/InviteDialog.tsx",
  "ui/invitations/BulkInviteDialog.tsx",
  "ui/invitations/InviteModeSwitch.tsx",
  "ui/groups/GroupsView.tsx",
  "ui/groups/ListSection.tsx",
  "ui/groups/DeleteDialog.tsx",
  "ui/requests/ApprovalsView.tsx",
  "ui/requests/RequestRowActions.tsx",
  "ui/requests/DecisionDialog.tsx",
  "ui/audit/AuditView.tsx",
  "ui/credits/CreditsPage.tsx",
  "ui/org/ProfileView.tsx",
  "ui/org/OrgPickerView.tsx",
  "ui/org/OrgSwitcherDialog.tsx",
  "ui/devices/DevicesView.tsx",
  "ui/devices/DeviceTable.tsx",
  "ui/devices/device-labels.tsx",
  "ui/devices/DeviceRowActions.tsx",
  "ui/devices/OverdueBanner.tsx",
  "ui/devices/IncomingTransfers.tsx",
  "ui/devices/PendingReturns.tsx",
  "ui/devices/PendingExtensions.tsx",
  "ui/devices/DeviceDetailView.tsx",
  "ui/devices/DeviceHistory.tsx",
  "ui/devices/NoteField.tsx",
  "ui/devices/AssignDeviceDialog.tsx",
  "ui/devices/ExtendDeviceDialog.tsx",
  "ui/devices/TransferDeviceDialog.tsx",
  "ui/devices/ReturnDeviceDialog.tsx",
  "ui/devices/DeviceFormDialog.tsx",
  "ui/devices/PlaceDeviceDialog.tsx",
  "ui/devices/DeleteDeviceDialog.tsx",
  "ui/devices/TakeBackDeviceDialog.tsx",
  "ui/deviceTypes/DeviceTypesView.tsx",
  "ui/deviceTypes/DeviceTypeFormDialog.tsx",
  "ui/deviceTypes/DeviceTypeImageField.tsx",
  "ui/deviceTypes/DeviceTypeSpriteField.tsx",
  "ui/deviceTypes/DeviceTypeThumb.tsx",
  "ui/deviceTypes/DeskSlotDiagram.tsx",
  "ui/deviceTypes/DeleteDeviceTypeDialog.tsx",
  "ui/theme/ThemeSettingsView.tsx",
  "ui/theme/SeasonPreview.tsx",
  "ui/music/MusicView.tsx",
  "ui/music/TrackCard.tsx",
  "ui/music/UploadDialog.tsx",
  "ui/music/RenameDialog.tsx",
  "ui/dashboard/DashboardView.tsx",
  "ui/dashboard/ExportCard.tsx",
  "ui/dashboard/StatTile.tsx",
  "ui/dashboard/SeatUsageCard.tsx",
  "ui/dashboard/SeatUsageView.tsx",
  "ui/dashboard/SeatUsageChart.tsx",
  "ui/rooms/RoomCard.tsx",
  "ui/rooms/OccupancyRing.tsx",
  "ui/rooms/RoomsView.tsx",
  "ui/rooms/DeleteRoomDialog.tsx",
  "ui/rooms/RoomFormDialog.tsx",
  "ui/search/SearchView.tsx",
  "ui/search/SearchPage.tsx",
  "ui/seats/SeatsView.tsx",
  "ui/seats/SeatDetailPanel.tsx",
  "ui/seats/MemberPickerDialog.tsx",
  "ui/seats/SeatActions.tsx",
  "ui/seats/ConfirmSeatDialog.tsx",
  "ui/seats/SeatTagsDialog.tsx",
  "ui/seats/AddSeatsDialog.tsx",
  "ui/seats/CannotSeatDialog.tsx",
  "ui/auth/AuthLayout.tsx",
  "ui/auth/DevGate.tsx",
  "ui/auth/accept-views.tsx",
  "ui/auth/account-views.tsx",
  "ui/auth/views.tsx",
  "ui/auth/fields.tsx",
  "ui/auth/SignInScene.tsx",
  "ui/auth/SmallWorld.tsx",
  "ui/RoomSwitcher.tsx",
  "ui/checkin/CheckinButton.tsx",
  "ui/checkin/CheckinWelcome.tsx",
  "ui/checkin/CheckinView.tsx",
  "ui/checkin/CheckinPage.tsx",
  "ui/checkin/WhosHere.tsx",
  "ui/checkin/PixelHead.tsx",
  "ui/portal/PortalPage.tsx",
  "ui/portal/PortalTabs.tsx",
  "ui/portal/MySeatTab.tsx",
  "ui/portal/MySeatView.tsx",
  "ui/portal/SeatCard.tsx",
  "ui/portal/MyRequestsPanel.tsx",
  "ui/portal/MyRequestRow.tsx",
  "ui/portal/MyDevicesTab.tsx",
  "ui/portal/MyDevicesView.tsx",
  "ui/portal/MyDevicesTiles.tsx",
  "ui/portal/MyDevicesTable.tsx",
  "ui/portal/ProfileTab.tsx",
  "ui/portal/ProfileTabView.tsx",
  "ui/portal/PersonalInfoCard.tsx",
  "ui/portal/MembershipCard.tsx",
  "ui/portal/ProfilePhotoSection.tsx",
  "ui/portal/ProfilePhoto.tsx",
  "ui/portal/PixelLookPicker.tsx",
  "ui/portal/LookStage.tsx",
  "ui/portal/LookPreview.tsx",
  "ui/roomlayout/RoomMap.tsx",
  "ui/roomlayout/RoomMapSection.tsx",
  "ui/roomlayout/SeatOverlay.tsx",
  "ui/roomlayout/ZoomControl.tsx",
  "ui/roomlayout/GestureOverlay.tsx",
  "ui/roomlayout/LayoutEditor.tsx",
  "ui/roomlayout/LayoutEditorPage.tsx",
  "ui/roomlayout/EditorToolbar.tsx",
  "ui/roomlayout/EditorInspector.tsx",
  "ui/roomlayout/EditorViews.tsx",
  "ui/roomlayout/EditorWarnings.tsx",
  "ui/roomlayout/EditorCanvas.tsx",
  "ui/roomlayout/ShortcutList.tsx",
  "ui/roomlayout/Palette.tsx",
  "ui/roomlayout/WalkLayer.tsx",
  "ui/mapItems/MapItemsPage.tsx",
  "ui/mapItems/MapItemsView.tsx",
  "ui/mapItems/MapItemCard.tsx",
  "ui/mapItems/MapItemEditor.tsx",
  "ui/mapItems/MapItemEditorAppearance.tsx",
  "ui/mapItems/MapItemEditorDetails.tsx",
  "ui/mapItems/SpriteBrowser.tsx",
  "ui/mapItems/FramePreview.tsx",
];

const LEGACY =
  /(?<![\w-])(?:bg|text|border|divide|outline|ring|fill|stroke|placeholder)-(?:primary|on-primary|on-surface(?:-variant)?|on-background|background|surface-(?:high|highest|low|lowest|container[\w-]*)|outline(?:-variant)?|error|secondary[\w-]*|tertiary[\w-]*|accent-orange[\w-]*|[\w-]*-container|status-(?:online|warn|alert)|inverse[\w-]*)(?![\w-])|var\(--(?:primary|on-|surface|outline|error|secondary|tertiary|accent-|status-|inverse-|card-shadow|field-focus)|rounded-md3/;
const RAW_TYPE =
  /(?<![\w-])(?:text-(?:xs|sm|base|lg|xl|[2-9]xl|h[1-3])|font-(?:bold|extrabold|black|heading))(?![\w-])/;
const LOW_TARGET = /(?<![\w-])(?:min-h-11|h-11|size-11|h-8|h-9)(?![\w-])/;
const PALETTE =
  /(?<![\w-])(?:bg|text|border)-(?:red|amber|orange|yellow|green|blue|gray|slate|zinc|neutral|stone)-\d{2,3}(?![\w-])/;
const OTHER =
  /opacity-60|(?<!group-)focus-visible:|group-focus-visible:(?!flex(?![\w-]))|focus-within:/;

const MAP_CHROME = MIGRATED.filter(
  (m) => m.startsWith("ui/roomlayout/") || m.startsWith("ui/mapItems/"),
);

describe("migrated management screens", () => {
  it("every file exists and matches no legacy class, raw size, low target or palette colour", () => {
    for (const f of MIGRATED) {
      expect(existsSync(new URL(`../${f}`, import.meta.url)), f).toBe(true);
      const text = read(f);
      for (const re of [LEGACY, RAW_TYPE, LOW_TARGET, PALETTE, OTHER]) {
        expect(text.match(re)?.[0], `${f} ${re.source.slice(0, 20)}`).toBeUndefined();
      }
    }
  });

  it("the focus guard exempts only group-focus-visible:flex", () => {
    for (const ok of ["group-focus-visible:flex", "has-[:focus-visible]:outline-focus"]) {
      expect(ok.match(OTHER)?.[0], ok).toBeUndefined();
    }
    for (const bad of [
      "focus-visible:ring-2",
      "peer-focus-visible:flex",
      "group-focus-visible:ring-2",
      "in-focus-visible:flex",
      "md:focus-visible:flex",
      "group-focus-visible:flex-col",
    ]) {
      expect(bad.match(OTHER), bad).not.toBeNull();
    }
  });

  it("no migrated file is still on the pending list", () => {
    const path = new URL("../../scripts/check-tokens.pending.json", import.meta.url);
    const pending: Record<string, number> = existsSync(path)
      ? JSON.parse(readFileSync(path, "utf8"))
      : {};
    for (const f of MIGRATED) expect(pending, f).not.toHaveProperty([`src/${f}`]);
  });

  it("the invitation entry points use the kit Button only", () => {
    for (const f of [
      "ui/invitations/InvitePeople.tsx",
      "ui/invitations/InviteDialog.tsx",
      "ui/devices/PlaceDeviceDialog.tsx",
      "ui/deviceTypes/DeviceTypeImageField.tsx",
      "ui/seats/SeatsView.tsx",
      "ui/seats/MemberPickerDialog.tsx",
      "ui/checkin/CheckinWelcome.tsx",
      "ui/checkin/CheckinButton.tsx",
      "ui/checkin/CheckinView.tsx",
      "ui/portal/ProfilePhotoSection.tsx",
      "ui/roomlayout/ZoomControl.tsx",
      "ui/roomlayout/EditorToolbar.tsx",
      "ui/roomlayout/EditorViews.tsx",
      "ui/mapItems/MapItemEditor.tsx",
      "ui/mapItems/MapItemEditorAppearance.tsx",
      "ui/mapItems/MapItemEditorDetails.tsx",
      "ui/mapItems/SpriteBrowser.tsx",
      "ui/theme/ThemeSettingsView.tsx",
      "ui/theme/SeasonPreview.tsx",
      "ui/music/MusicView.tsx",
      "ui/music/TrackCard.tsx",
      "ui/music/UploadDialog.tsx",
      "ui/music/RenameDialog.tsx",
    ]) {
      expect(read(f), f).not.toContain("<button");
    }
  });

  it("check-in pixel chrome uses tokens and the kit pixel button", () => {
    for (const f of [
      "ui/checkin/CheckinWelcome.tsx",
      "ui/checkin/CheckinButton.tsx",
      "ui/checkin/CheckinView.tsx",
      "ui/checkin/WhosHere.tsx",
    ]) {
      expect(read(f), f).not.toMatch(
        /px-(card|outline|wall|floor|accent)|--px-|rounded-none|border-\[|opacity-\d/,
      );
    }
    for (const f of ["ui/checkin/CheckinWelcome.tsx", "ui/checkin/CheckinButton.tsx"]) {
      expect(read(f), f).toContain('variant="pixel"');
      expect(read(f), f).not.toContain('variant="filled"');
    }
  });

  it("device lists switch layout at lg", () => {
    for (const n of [
      "DeviceTable",
      "IncomingTransfers",
      "PendingReturns",
      "PendingExtensions",
      "OverdueBanner",
    ]) {
      const text = read(`ui/devices/${n}.tsx`);
      expect(text, n).not.toMatch(/(?<![\w-])md:/);
      expect(text, n).toContain("lg:");
    }
  });

  it("DeviceTable, SeatsView and MyDevicesTable use the shared table classes", () => {
    for (const f of [
      "ui/devices/DeviceTable.tsx",
      "ui/seats/SeatsView.tsx",
      "ui/portal/MyDevicesTable.tsx",
    ]) {
      const text = read(f);
      expect(text, f).toContain("TABLE_HEAD");
      expect(text, f).toContain("TABLE_CELL");
      expect(text, f).not.toMatch(/const (CELL|HEAD|TH|TD)\b/);
    }
  });

  it("portal character picker uses pixel tokens", () => {
    const bad =
      /--px-|outline-variant|opacity-\d|(?<![\w-])(?:ring|outline|text|border)-primary(?![\w-])/;
    for (const f of ["PixelLookPicker", "LookStage", "PoseControls", "LookPreview"]) {
      expect(read(`ui/portal/${f}.tsx`), f).not.toMatch(bad);
    }
    const picker = read("ui/portal/PixelLookPicker.tsx");
    for (const c of ["ring-workspace-primary", "border-workspace-primary", "outline-focus"]) {
      expect(picker, c).toContain(c);
    }
    expect(picker).not.toMatch(/(?:ring|border|text)-pixel-primary/);
    expect(read("ui/portal/LookStage.tsx")).toContain("bg-tile");
    expect(read("ui/portal/PoseControls.tsx")).toContain("has-[:checked]:border-workspace-primary");
    for (const f of MIGRATED.filter((m) => m.startsWith("ui/portal/"))) {
      expect(read(f), f).not.toContain("outline-variant");
    }
  });

  it("map, editor and map items chrome uses tokens and pixel green only where planned", () => {
    const bad =
      /--px-|outline-none|peer-focus|rgba\(|(?<![\w-])(?:bg|text|border|ring|outline)-(?:white|black)(?![\w-])|-(?:emerald|teal|amber)-\d/;
    for (const f of MAP_CHROME) expect(read(f), f).not.toMatch(bad);
    expect(read("ui/roomlayout/Palette.tsx")).toContain("aria-pressed:border-pixel-primary");
    for (const f of ["ui/mapItems/MapItemEditor.tsx", "ui/mapItems/MapItemEditorDetails.tsx"]) {
      expect(read(f), f).toContain('variant="pixel"');
    }
    const browser = read("ui/mapItems/SpriteBrowser.tsx");
    for (const c of ["has-[:checked]:border-pixel-primary", "outline-focus", "bg-tile"]) {
      expect(browser, c).toContain(c);
    }
    const appearance = read("ui/mapItems/MapItemEditorAppearance.tsx");
    expect(appearance, "bg-tile").toContain("bg-tile");
    expect(read("ui/mapItems/Radios.tsx"), "radios").toContain("aria-checked:border-pixel-primary");
    expect(read("ui/roomlayout/LayoutEditor.tsx")).toContain("--spacing(72)");
  });

  it("table.ts exposes the shared table classes", () => {
    for (const c of ["text-caption", "font-semibold", "uppercase", "text-text-secondary"]) {
      expect(TABLE_HEAD).toContain(c);
    }
    for (const c of ["text-label", "font-normal", "text-text-primary"]) {
      expect(TABLE_CELL).toContain(c);
    }
    expect(TABLE_ROW).toContain("border-divider");
    expect(TABLE_REFS).toContain("text-caption");
  });
});

describe("whole src after the compat layer removal (slice 7)", () => {
  const REMOVED =
    /var\(--(?:scrim|shadow|shadow-strong|grid-line|card-shadow|card-shadow-hover|field-focus|px-bg|px-bg-alt|px-shadow|px-title|px-title-shadow|px-heading-shadow|px-btn|px-btn-ledge|px-btn-text)\)|(?<![\w-])(?:ease-md3|font-heading|text-h2)(?![\w-])/;

  it("no non-test ts/tsx file uses a removed alias, class or variable", () => {
    const files = readdirSync(new URL("../", import.meta.url), { recursive: true })
      .map((p) => String(p).split("\\").join("/"))
      .filter((p) => /\.tsx?$/.test(p) && !/\.test\.tsx?$/.test(p));
    expect(files.length).toBeGreaterThan(100);
    for (const f of files) {
      for (const re of [LEGACY, REMOVED]) expect(read(f).match(re)?.[0], f).toBeUndefined();
    }
  });
});
