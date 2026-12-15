import { blobsWithPrefix, updateBlob } from "./kv.ts";
import type { Env } from "./types.ts";

/**
 * Calm email rules (D65, Rogelio, 12/15/2026). PaintersMax should never feel pushy:
 *  - A company flagged "Test account" in admin gets no reminder digests and no tips.
 *  - Each inbox gets at most one non-urgent email a day from PaintersMax (the morning reminders and the tips share it).
 * Lead alerts, sign-in links, receipts, insurance warnings and customer emails are the work itself, so they are never held back here.
 * Everything lives in app_settings blobs; no database change.
 */

/** The admin client flag that silences a company's non-urgent emails (see FLAGS in admincp.ts). */
export const TEST_FLAG = "test_account";

/** Companies flagged as test accounts. One key-range read; cheap enough for the 5-minute check. */
export async function testCompanyIds(env: Env): Promise<Set<number>> {
  const out = new Set<number>();
  for (const b of await blobsWithPrefix(env, "admnote:", 5000).catch(() => [])) {
    const flags = (b.value as any)?.flags;
    if (Array.isArray(flags) && flags.includes(TEST_FLAG)) out.add(Number(b.key.slice(8)));
  }
  return out;
}

export interface MailCap {
  day: string; // YYYY-MM-DD the list belongs to
  to: string[]; // inboxes that already had their non-urgent email that day (lowercase)
}
export const CAP_KEY = "mailcap";
const MAX_TRACKED = 5000;

export function readCap(raw: unknown): MailCap {
  const r = (raw && typeof raw === "object" ? raw : {}) as any;
  return {
    day: typeof r.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.day) ? r.day : "",
    to: Array.isArray(r.to) ? r.to.filter((x: unknown): x is string => typeof x === "string").slice(0, MAX_TRACKED) : [],
  };
}

/** Pure: may this inbox get a non-urgent email on `day`, and what the list looks like after it takes the slot. */
export function takeSlot(cur: MailCap, to: string, day: string): { allowed: boolean; next: MailCap } {
  const who = to.trim().toLowerCase();
  const list = cur.day === day ? cur.to : [];
  if (!who || list.includes(who)) return { allowed: false, next: { day, to: list } };
  return { allowed: true, next: { day, to: [...list, who].slice(-MAX_TRACKED) } };
}

/** Read-only: has this inbox still got today's non-urgent slot? Ask before sending. */
export async function slotFree(env: Env, to: string, day: string): Promise<boolean> {
  const row = await env.DB.prepare("SELECT value FROM app_settings WHERE key = ?").bind(CAP_KEY).first<{ value: string }>().catch(() => null);
  let cur: MailCap;
  try {
    cur = readCap(row ? JSON.parse(row.value) : null);
  } catch {
    cur = readCap(null);
  }
  return takeSlot(cur, to, day).allowed;
}

/** Records that this inbox had its non-urgent email today. Call it after the email went out. */
export async function useSlot(env: Env, to: string, day: string): Promise<void> {
  await updateBlob<MailCap>(env, CAP_KEY, readCap, (cur) => ({ value: takeSlot(cur, to, day).next })).catch(() => undefined);
}
