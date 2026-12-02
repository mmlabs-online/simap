import { describe, expect, it } from "vitest";
import { roomsCopy } from "../copy/rooms";
import { disableImpactLines } from "./disable-flow";

describe("disableImpactLines", () => {
  it("one line per non-zero count, in order", () => {
    expect(
      disableImpactLines({
        occupiedSeats: 2,
        members: 2,
        placedDevices: 1,
        pendingRequests: 0,
        activeCheckIns: 1,
      }),
    ).toEqual([
      roomsCopy.disableOccupied(2),
      roomsCopy.disableMembers(2),
      roomsCopy.disableDevices(1),
      roomsCopy.disableCheckIns(1),
    ]);
  });
  it("all zero gives the nothing-to-release line", () => {
    expect(
      disableImpactLines({
        occupiedSeats: 0,
        members: 0,
        placedDevices: 0,
        pendingRequests: 0,
        activeCheckIns: 0,
      }),
    ).toEqual([roomsCopy.disableNothing]);
  });
});
