import "server-only";
import { ISO } from "@/server/requests/requests";

/** Message joined to its author; every join repeats org_id (R6). */
export const MESSAGE_FROM = `chat_message m join members a on a.org_id = m.org_id and a.id = m.author_id`;

export const MESSAGE_COLUMNS = `m.id::text as id, m.author_id, a.display_name, a.pixel_look,
  (a.photo_drive_file_id is not null) as has_photo, a.photo_version, m.body,
  to_char(m.created_at at time zone 'UTC', ${ISO}) as created_at, (m.deleted_at is not null) as deleted`;

/** Reads see only messages created within the retention window (`$n` is the injected `now`). */
export const windowWhere = (nowParam: string) =>
  `m.created_at > ${nowParam}::timestamptz - interval '7 days'`;
