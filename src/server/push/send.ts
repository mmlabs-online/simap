import "server-only";
import webpush from "web-push";
import { buildMentionPayload, type MentionPushPayload } from "@/lib/push/payload";
import { selectRecipients } from "@/lib/push/recipients";
import type { OrgScope } from "@/server/http/org-scope";
import { orgQuery } from "@/server/http/org-scope";
import { getPushConfig, type PushConfig } from "./config";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type PushTarget = { endpoint: string; p256dh: string; auth: string };
export type PushVapid = { subject: string; publicKey: string; privateKey: string };

/** Sends one notification; rejects with an error that may carry `statusCode`. */
export type PushSend = (target: PushTarget, payload: string, vapid: PushVapid) => Promise<unknown>;

export type SendMentionInput = {
  scope: OrgScope;
  messageId: string;
  roomId: string;
  authorMemberId: string;
  senderName: string;
  body: string;
  mentionedMemberIds: readonly string[];
};

export type SendDeps = {
  db: Db;
  config?: () => PushConfig;
  send?: PushSend;
  log?: (entry: Record<string, unknown>) => void;
  deadlineMs?: number;
  concurrency?: number;
};

const SEND_TIMEOUT_MS = 5000;

const webPushSend: PushSend = (t, payload, vapid) =>
  webpush.sendNotification(
    { endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } },
    payload,
    {
      TTL: 3600,
      urgency: "normal",
      timeout: SEND_TIMEOUT_MS,
      vapidDetails: vapid,
    },
  );

const defaultLog = (entry: Record<string, unknown>) => console.error(JSON.stringify(entry));

type Row = { id: string; endpoint: string; p256dh: string; auth: string };

/**
 * PRE-08 / D105: Web Push for the members mentioned in a committed chat message. Best effort and bounded: it never
 * rejects, never throws, and logs counts only (no endpoint, key, body, room name or error object).
 */
export async function sendMentionPushes(input: SendMentionInput, deps: SendDeps): Promise<void> {
  const log = deps.log ?? defaultLog;
  try {
    const cfg = (deps.config ?? getPushConfig)();
    if (cfg.mode === "off") return;
    const recipients = selectRecipients(input.mentionedMemberIds, input.authorMemberId);
    if (recipients.length === 0) return;
    const { db, scope } = { db: deps.db, scope: input.scope };

    // Also skips a message unsent, or a room disabled, since the post committed.
    const room = await orgQuery<{ name: string }>(
      db,
      scope,
      `select r.name from chat_message m
       join rooms r on r.org_id = m.org_id and r.id = m.room_id
       where m.org_id = $1 and m.id = $2::bigint and m.deleted_at is null and r.disabled_at is null`,
      [input.messageId],
    );
    if (!room.rows[0]) return;

    const { rows } = await orgQuery<Row>(
      db,
      scope,
      `select s.id, s.endpoint, s.p256dh, s.auth
       from push_subscriptions s
       join members m on m.org_id = s.org_id and m.id = s.member_id
       where s.org_id = $1 and s.member_id = any($2::uuid[])
         and m.status = 'active' and m.left_org_at is null`,
      [recipients],
    );
    if (rows.length === 0) return;

    const payload: MentionPushPayload = buildMentionPayload({
      orgId: scope.orgId,
      roomId: input.roomId,
      roomName: room.rows[0].name,
      messageId: input.messageId,
      senderName: input.senderName,
      body: input.body,
    });
    const json = JSON.stringify(payload);
    const vapid: PushVapid = {
      subject: cfg.subject,
      publicKey: cfg.publicKey,
      privateKey: cfg.privateKey,
    };
    const send = deps.send ?? webPushSend;

    const sent: string[] = [];
    const gone: string[] = [];
    const statuses = new Set<number>();
    let failed = 0;
    let next = 0;
    let stopped = false;
    const worker = async () => {
      while (!stopped && next < rows.length) {
        const row = rows[next++];
        try {
          await send(row, json, vapid);
          sent.push(row.id);
        } catch (err) {
          const code = (err as { statusCode?: unknown } | null)?.statusCode;
          if (typeof code === "number") statuses.add(code);
          if (code === 404 || code === 410) gone.push(row.id);
          else failed++;
        }
      }
    };
    const workers = Array.from({ length: Math.max(1, deps.concurrency ?? 5) }, worker);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<"deadline">((resolve) => {
      timer = setTimeout(() => resolve("deadline"), deps.deadlineMs ?? 15000);
    });
    const outcome = await Promise.race([
      Promise.all(workers).then(() => "done" as const),
      deadline,
    ]);
    clearTimeout(timer);
    if (outcome === "deadline") stopped = true;
    const timedOut = outcome === "deadline" ? rows.length - sent.length - gone.length - failed : 0;
    // Sends still running after the deadline are abandoned; they only push to their own arrays.
    const sentNow = [...sent];
    const goneNow = [...gone];

    if (goneNow.length > 0) {
      await orgQuery(
        db,
        scope,
        "delete from push_subscriptions where org_id = $1 and id = any($2::uuid[])",
        [goneNow],
      );
    }
    if (sentNow.length > 0) {
      await orgQuery(
        db,
        scope,
        `update push_subscriptions set last_success_at = now()
         where org_id = $1 and id = any($2::uuid[])
           and (last_success_at is null or last_success_at < now() - interval '1 day')`,
        [sentNow],
      );
    }
    log({
      event: "push_sent",
      sent: sentNow.length,
      gone: goneNow.length,
      failed,
      timedOut,
      statuses: [...statuses].sort((a, b) => a - b),
    });
  } catch {
    try {
      log({ event: "push_error" });
    } catch {
      // logging must never throw out of the sender
    }
  }
}
