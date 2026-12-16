import type { Env } from "./types.ts";

/**
 * Code first, AI second. The estimate form never waits on a broken or slow AI:
 * - AI_KILL_SWITCH=1 skips every AI call (the code text is used).
 * - Each AI call has a time limit; past it, the code text is used.
 * - A provider that fails (bad key, outage) is skipped for a while, so the next customers do not wait on it again.
 *   A rejected key (401/403) is skipped for 30 minutes, any other failure for 5 minutes. Kept per Worker instance.
 */

const downUntil = new Map<string, number>();
export const COOLDOWN_MS = { auth: 30 * 60_000, other: 5 * 60_000 } as const;

export const aiOff = (env: Env) => env.AI_KILL_SWITCH === "1";

export function isDown(provider: string, now = Date.now()): boolean {
  const t = downUntil.get(provider);
  return t !== undefined && t > now;
}

/** Remembers a failure. A rejected key (401/403 in the error text) keeps the provider off longer. */
export function markDown(provider: string, err: unknown, now = Date.now()): void {
  const auth = /\b(401|403)\b|unauthori[sz]ed|invalid.{0,20}key/i.test(String(err));
  downUntil.set(provider, now + (auth ? COOLDOWN_MS.auth : COOLDOWN_MS.other));
}

export function markUp(provider: string): void {
  downUntil.delete(provider);
}

/** Only for tests. */
export function resetGuard(): void {
  downUntil.clear();
}

/** Resolves with the promise, or rejects with a timeout error after ms. */
export function within<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  const timer = new Promise<T>((_, rej) => {
    t = setTimeout(() => rej(new Error(`timeout after ${ms} ms`)), ms);
  });
  return Promise.race([p, timer]).finally(() => clearTimeout(t));
}
