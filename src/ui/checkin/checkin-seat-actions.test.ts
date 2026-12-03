import { describe, expect, it } from "vitest";
import type { RequestCreateResult, RequestDto, RequestStatus } from "@/lib/requests/types";
import type { SeatDto } from "@/lib/seats/types";
import { requestsCopy } from "../copy/requests";
import { seatsCopy } from "../copy/seats";
import { apiErrorMessage } from "../copy/api";
import {
  checkinSeatButtons,
  manageSeatHref,
  pendingRequestFor,
  settleCancel,
  settleRequest,
  type PendingLookup,
} from "./checkin-seat-actions";

const seat = (over: Partial<SeatDto> = {}): SeatDto => ({
  id: "s1",
  code: "B2-03",
  seq: 3,
  roomId: "r1",
  roomCode: "B2",
  status: "empty",
  cannotSeat: false,
  cannotSeatReason: null,
  occupant: null,
  mine: false,
  group: null,
  project: null,
  deviceCount: 0,
  devices: [],
  ...over,
});
const someone = { id: "m2", displayName: "Lan", photo: null } as unknown as SeatDto["occupant"];
const req = (status: RequestStatus, seatId = "s1", id = "q1"): RequestDto => ({
  id,
  status,
  seat: { id: seatId, code: "B2-03", roomId: "r1", roomCode: "B2" },
  subject: { id: "m1", displayName: "An" },
  createdAt: "2026-12-03T00:00:00Z",
  decidedAt: null,
  decidedBy: null,
  reason: null,
});
const none: PendingLookup = { status: "ready", requestId: null };
const has: PendingLookup = { status: "ready", requestId: "q1" };

describe("checkinSeatButtons", () => {
  it("request for every tier on an empty seat; manage for manager and admin only", () => {
    for (const tier of ["user", "manager", "admin"] as const) {
      expect(checkinSeatButtons(tier, seat(), none, false)).toEqual({
        request: true,
        cancel: null,
        manage: tier !== "user",
      });
    }
  });
  it("tier null gives nothing", () => {
    expect(checkinSeatButtons(null, seat(), has, false)).toEqual({
      request: false,
      cancel: null,
      manage: false,
    });
  });
  it("no request on occupied, own, cannot-seat or disabled-room seats", () => {
    expect(checkinSeatButtons("user", seat({ occupant: someone }), none, false).request).toBe(
      false,
    );
    expect(
      checkinSeatButtons("user", seat({ occupant: someone, mine: true }), none, false).request,
    ).toBe(false);
    expect(checkinSeatButtons("user", seat({ cannotSeat: true }), none, false).request).toBe(false);
    expect(checkinSeatButtons("user", seat(), none, true).request).toBe(false);
  });
  it("cancel shows the pending id, also on an occupied seat and in a disabled room", () => {
    expect(checkinSeatButtons("user", seat(), has, false)).toMatchObject({
      request: false,
      cancel: "q1",
    });
    expect(checkinSeatButtons("user", seat({ occupant: someone }), has, true).cancel).toBe("q1");
  });
  it("pending lookup: loading hides request, error shows it", () => {
    expect(checkinSeatButtons("user", seat(), { status: "loading" }, false).request).toBe(false);
    expect(checkinSeatButtons("user", seat(), { status: "error" }, false)).toMatchObject({
      request: true,
      cancel: null,
    });
  });
});

describe("pendingRequestFor", () => {
  it("picks the pending item of the seat only", () => {
    const items = [
      req("approved", "s1", "a"),
      req("pending", "s2", "b"),
      req("cancelled", "s1", "c"),
      req("pending", "s1", "d"),
    ];
    expect(pendingRequestFor(items, "s1")).toBe("d");
    expect(pendingRequestFor(items.slice(0, 3), "s1")).toBeNull();
    expect(pendingRequestFor([], "s1")).toBeNull();
  });
});

describe("manageSeatHref", () => {
  it("builds and encodes both parts", () => {
    expect(manageSeatHref("B2", "B2-03")).toBe("/rooms/B2?seat=B2-03");
    expect(manageSeatHref("Tầng 1 #A", "A&B #1")).toBe(
      `/rooms/${encodeURIComponent("Tầng 1 #A")}?seat=${encodeURIComponent("A&B #1")}`,
    );
    expect(manageSeatHref("..", "X")).toBeNull();
    expect(manageSeatHref(".", "X")).toBeNull();
  });
});

describe("settleRequest", () => {
  const ok = (
    created: boolean,
    status: RequestStatus = "pending",
  ): { ok: true; value: RequestCreateResult } => ({
    ok: true,
    value: { created, request: req(status) },
  });
  it("201 sets the pending id and says sent", () => {
    expect(settleRequest(ok(true))).toEqual({
      pending: "q1",
      notice: null,
      info: seatsCopy.actions.requestSent,
      refresh: true,
      closePanel: false,
    });
  });
  it("200 duplicate is info, not an error", () => {
    const s = settleRequest(ok(false));
    expect(s).toMatchObject({
      pending: "q1",
      notice: null,
      info: seatsCopy.actions.requestDuplicate,
    });
  });
  it("a non-pending DTO asks to re-read", () => {
    expect(settleRequest(ok(false, "approved")).pending).toBe("reread");
  });
  it("state-changing refusals show the message and refresh", () => {
    for (const code of ["seat_taken", "seat_cannot_seat", "room_disabled"]) {
      expect(settleRequest({ ok: false, code })).toMatchObject({
        notice: apiErrorMessage(code),
        refresh: true,
        closePanel: false,
      });
    }
  });
  it("no_linked_member and auth codes do not refresh", () => {
    for (const code of [
      "no_linked_member",
      "unauthenticated",
      "forbidden",
      "member_deactivated",
      "org_required",
      "invalid_request",
    ]) {
      expect(settleRequest({ ok: false, code })).toMatchObject({
        notice: apiErrorMessage(code),
        refresh: false,
        pending: "keep",
      });
    }
  });
  it("not_found closes the panel", () => {
    expect(settleRequest({ ok: false, code: "not_found" })).toMatchObject({
      closePanel: true,
      refresh: true,
    });
  });
});

describe("settleCancel", () => {
  it("cancelled", () => {
    expect(settleCancel({ ok: true, value: req("cancelled") })).toEqual({
      pending: null,
      notice: null,
      info: requestsCopy.mine.cancelled,
      refresh: true,
      closePanel: false,
    });
  });
  it("decided first", () => {
    for (const status of ["approved", "rejected"] as const) {
      expect(settleCancel({ ok: true, value: req(status) })).toMatchObject({
        pending: null,
        info: requestsCopy.mine.alreadyDecided(requestsCopy.statusLabel[status]),
        refresh: true,
      });
    }
  });
  it("not_found refreshes; auth codes and invalid_request do not", () => {
    expect(settleCancel({ ok: false, code: "not_found" })).toMatchObject({
      notice: apiErrorMessage("not_found"),
      refresh: true,
      pending: "reread",
    });
    for (const code of [
      "unauthenticated",
      "forbidden",
      "member_deactivated",
      "org_required",
      "invalid_request",
    ]) {
      expect(settleCancel({ ok: false, code })).toMatchObject({ refresh: false, pending: "keep" });
    }
  });
});
