import { getDb } from "./db";
import type { ActivityRow } from "./types";

/**
 * One row per thing a member did. `action` is a stable machine key
 * ("entry.delete", "auth.login", "member.role"); `detail` is the human
 * sentence fragment shown after the actor's name, e.g.
 * `deleted expense "Higgsfield Credits" ($39.00)`.
 */
export function logActivity(
  memberId: number | null,
  action: string,
  detail: string,
  entity?: string,
  entityId?: number
): void {
  getDb()
    .prepare(
      "INSERT INTO activity_log (member_id, action, entity, entity_id, detail) VALUES (?, ?, ?, ?, ?)"
    )
    .run(memberId, action, entity ?? null, entityId ?? null, detail);
}

export function getActivity(limit = 200): ActivityRow[] {
  return getDb()
    .prepare(
      `SELECT a.id, a.member_id, m.name AS member_name, m.avatar_hue,
              a.action, a.detail, a.created_at
       FROM activity_log a LEFT JOIN members m ON m.id = a.member_id
       ORDER BY a.id DESC LIMIT ?`
    )
    .all(Math.max(1, Math.min(500, limit))) as unknown as ActivityRow[];
}
