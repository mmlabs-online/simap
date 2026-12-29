"use client";

import { useMemo, useRef, useState } from "react";
import { avatarFor } from "@/lib/sprites/avatar";
import { fromAvatarLook } from "@/lib/sprites/character";
import type { TugOpponentId } from "@/lib/tug/rules";
import { Button } from "@/ui/Button";
import { tugDemoCopy as copy } from "@/ui/copy/tug";
import type { Atlas } from "@/ui/roomlayout/loadAtlas";
import { useAtlas } from "@/ui/roomlayout/useAtlas";
import { TugHost } from "@/ui/tug/TugHost";
import { useTug } from "@/ui/tug/useTug";
import { DEMO_FIXTURE_MARKER } from "../roommap/fixture";
import { createDemoTugApi } from "./demo-server";
import { matchStats, type MatchStats } from "./match-stats";

/** Where the demo's machine stands; the made-up server does not look. */
const MACHINE = { roomId: "00000000-0000-4000-8000-000000000001", x: 1, y: 1 };
const MEMBER = "tug-demo-member";

type Row = MatchStats & { no: number; opponent: TugOpponentId; hold: boolean };

/** The real sheet over the made-up server, and what happened in each match. */
export function TugPlayground(p: { atlas: Atlas | null; sheetUrl?: string; state?: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  // On the page as well as in the query: the single file has no query on a phone.
  const [connection, setConnection] = useState(p.state ?? "open");
  const connectionRef = useRef(connection);
  connectionRef.current = connection;
  const api = useMemo(
    () =>
      createDemoTugApi({
        state: () => connectionRef.current,
        onMatch: (m) => {
          const row = matchStats(m, m.input);
          setRows((list) => [
            { ...row, no: list.length + 1, opponent: m.opponent, hold: m.mode === "hold" },
            ...list,
          ]);
        },
      }),
    [],
  );
  // A counter and not `crypto.randomUUID`, which is missing over plain http on a LAN address.
  const count = useRef(0);
  const tug = useTug(api, { newId: () => `demo-request-${++count.current}`, owner: "demo" });
  const look = useMemo(() => fromAvatarLook(avatarFor(MEMBER)), []);
  const open = () => tug.open({ ...MACHINE, opponent: "cat" });

  return (
    <main
      className="mx-auto flex max-w-2xl flex-col gap-4 p-4"
      data-demo-fixture={DEMO_FIXTURE_MARKER}
    >
      <h1 className="text-title">{copy.title}</h1>
      <p className="text-body text-text-secondary">{copy.lead}</p>
      <label className="flex min-h-control items-center justify-between gap-3 text-label">
        {copy.connection}
        <select
          className="min-h-control rounded-lg border border-border bg-surface px-3 text-body"
          value={connection}
          onChange={(e) => setConnection(e.target.value)}
        >
          {Object.entries(copy.connections).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <Button size="lg" onClick={open}>
        {copy.play}
      </Button>
      <h2 className="text-subtitle">{copy.matches}</h2>
      {rows.length === 0 ? (
        <p className="text-body text-text-secondary">{copy.none}</p>
      ) : (
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {rows.map((r) => (
            <li
              key={r.no}
              data-tug-row={r.winner}
              className="rounded-xl border border-border bg-surface p-3 text-body select-text"
            >
              <strong>{copy.result(r.no, r.opponent, r.winner === "member")}</strong>{" "}
              {copy.length(r.seconds, r.hold)}
              <br />
              {copy.pulls(r.pulls, r.perSecond, r.braces)}
              <br />
              {copy.warnings(r.answered, r.warnings, r.napsUsed, r.naps)}
            </li>
          ))}
        </ol>
      )}
      <TugHost tug={tug} art={{ atlas: p.atlas, look, sheetUrl: p.sheetUrl }} />
    </main>
  );
}

export function TugDemo({ state }: { state?: string }) {
  const { atlas } = useAtlas();
  return <TugPlayground atlas={atlas} state={state} />;
}
