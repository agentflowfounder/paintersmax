import { getSessionUser, sha256Hex } from "./auth.ts";
import { companyPlan } from "./files.ts";
import { signInView, signOutAll, signOutDevice } from "./signins.ts";
import type { Env } from "./types.ts";

const json = (b: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });

/** GET /api/signin shows this login's devices and history. POST signs one device or every device out (D68). */
export async function handleSignIn(request: Request, env: Env): Promise<Response> {
  const user = await getSessionUser(env, request);
  if (!user) return json({ error: "Not signed in." }, 401);
  const cookie = /(?:^|;\s*)pm_session=([0-9a-f]{64})/.exec(request.headers.get("cookie") ?? "")?.[1] ?? null;
  const currentHash = cookie ? await sha256Hex(cookie) : null;
  if (request.method === "POST") {
    let b: any = {};
    try {
      b = await request.json();
    } catch {}
    if (b?.action === "signout_all") {
      await signOutAll(env, user.userId);
      return json({ ok: true, signedOut: "all" }, 200, { "set-cookie": "pm_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0" });
    }
    if (b?.action === "signout" && typeof b.id === "string") {
      const same = !!currentHash && currentHash.startsWith(b.id);
      const ok = await signOutDevice(env, user.userId, b.id);
      return json({ ok, signedOut: same ? "this" : "one" }, ok ? 200 : 404, same && ok ? { "set-cookie": "pm_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0" } : {});
    }
    return json({ error: "Invalid request." }, 400);
  }
  if (request.method !== "GET") return json({ error: "Method not allowed." }, 405);
  const plan = await companyPlan(env, user.companyId).catch(() => "free" as const);
  return json({ email: user.email, ...(await signInView(env, user.userId, plan, currentHash)) });
}
