import "server-only";
import { ISO } from "@/server/requests/requests";

/** Message joined to its author and its image row (size only, never bytes); every join repeats org_id (R6). */
export const MESSAGE_FROM = `chat_message m join members a on a.org_id = m.org_id and a.id = m.author_id
  left join chat_image ci on ci.org_id = m.org_id and ci.message_id = m.id`;

/** `has_seat`: the author occupies a seat in the message's room now (D100; the client dims the avatar otherwise). */
export const MESSAGE_COLUMNS = `m.id::text as id, m.author_id, a.display_name, a.pixel_look_v2,
  (a.photo_drive_file_id is not null) as has_photo, a.photo_version, m.body, m.has_image, ci.width as image_width, ci.height as image_height,
  to_char(m.created_at at time zone 'UTC', ${ISO}) as created_at, (m.deleted_at is not null) as deleted,
  exists (select 1 from seats s where s.org_id = m.org_id and s.room_id = m.room_id
          and s.occupant_id = m.author_id) as has_seat,
  coalesce((select json_agg(json_build_object('memberId', x.member_id, 'displayName', xm.display_name,
                                              'start', x.start_cp, 'end', x.end_cp) order by x.start_cp)
            from chat_message_mention x
            join members xm on xm.org_id = x.org_id and xm.id = x.member_id
            where x.org_id = m.org_id and x.message_id = m.id), '[]'::json) as mentions`;

/** Reads see only messages created within the retention window (`$n` is the injected `now`). */
export const windowWhere = (nowParam: string) =>
  `m.created_at > ${nowParam}::timestamptz - interval '7 days'`;
