/** English strings of the Dashboard page (D36). API error messages come from `apiErrorMessage`. */
export const dashboardCopy = {
  retry: "Try again",
  percent: (p: number) => `${p}%`,
  tiles: {
    rooms: "Rooms",
    seats: "Seats",
    occupied: "Occupied seats",
    rate: "Occupancy rate",
    inLobbies: "In lobbies now",
    devicesPlaced: "Devices placed",
    devicesInventory: "Devices in inventory",
  },
  roomsHeading: "Rooms",
  noRooms: "No rooms yet.",
  roomsTruncated: (shown: number, total: number) => `Showing ${shown} of ${total} rooms.`,
  export: {
    heading: "Export",
    hint: "Download a CSV that opens in Excel.",
    seats: "Seats",
    devices: "Devices",
    members: "Members",
    busy: "Preparing…",
    truncated: (n: number) => `Export limited to the first ${n.toLocaleString("en-US")} rows.`,
  },
  holders: {
    title: (n: number) =>
      `${n} deactivated ${n === 1 ? "member still holds" : "members still hold"} seats`,
    hint: "Release their seats from the seat detail in the room.",
    seatCount: (n: number) => `${n} ${n === 1 ? "seat" : "seats"}`,
    moreSeats: (n: number) => `+${n} more`,
    moreMembers: (n: number) => `+${n} more ${n === 1 ? "member" : "members"}`,
  },
  usage: {
    heading: "Seat usage",
    rangeLabel: "Range",
    ranges: { 30: "30 days", 90: "90 days", 365: "365 days" },
    roomLabel: "Room",
    allRooms: "All rooms",
    roomOption: (code: string, name: string) => `${code} · ${name}`,
    roomsTruncated: (shown: number, total: number) => `The list shows ${shown} of ${total} rooms.`,
    assigned: "Assigned seats",
    total: "Total seats",
    chartLabel: (range: number, scope: string) => `Seat usage chart, last ${range} days, ${scope}`,
    noDataBefore: (date: string) => `No data before ${date}`,
    empty: "No seat history yet.",
    noSeats: "No seats in this range.",
    loading: "Loading seat usage",
    summary: (s: {
      range: number;
      scope: string;
      last: string;
      lastAssigned: number;
      lastTotal: number;
      percent: number;
      peak: number;
      peakDay: string;
    }) =>
      `Last ${s.range} days, ${s.scope}. On ${s.last}, ${s.lastAssigned} of ${s.lastTotal} seats assigned (${s.percent}%). Peak: ${s.peak} assigned on ${s.peakDay}.`,
    disabledDays: (n: number) => `The room was disabled on ${n} ${n === 1 ? "day" : "days"}.`,
    tableToggle: "Show data as a table",
    tableCaption: "Seat usage by day",
    columns: { day: "Date", assigned: "Assigned seats", total: "Total seats", rate: "Occupancy" },
    noDataCell: "No data",
    disabledCell: "Disabled",
  },
} as const;
