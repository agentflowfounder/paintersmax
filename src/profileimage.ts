import { companyPlan } from "./files.ts";
import { recordMedia } from "./mediatabs.ts";
import { getSessionUser } from "./auth.ts";
import type { Env } from "./types.ts";

/**
 * The company's own profile pictures: a profile image (avatar) and a header image (cover).
 * Kept in R2 under profile/<companyId>/<kind>, so each painting company sees only its own and nothing is shared.
 * GET /api/profile-image?kind=avatar|cover   -> the image of the signed-in company (404 when none)
 * POST /api/profile-image (multipart: kind, file)  or (kind, action=remove)
 */

export const PROFILE_KINDS = ["avatar", "cover"] as const;
export type ProfileKind = (typeof PROFILE_KINDS)[number];
export const PROFILE_MAX_BYTES = 4 * 1024 * 1024;
const OK_MIME = ["image/jpeg", "image/png", "image/webp"];

export const profileKey = (companyId: number, kind: ProfileKind) => `profile/${companyId}/${kind}`;
export const isKind = (k: unknown): k is ProfileKind => (PROFILE_KINDS as readonly string[]).includes(String(k));
export const imageOk = (mime: string, bytes: number): string | null => {
  if (!OK_MIME.includes(mime)) return "Use a JPG, PNG or WebP picture.";
  if (bytes <= 0) return "That picture is empty.";
  if (bytes > PROFILE_MAX_BYTES) return "That picture is too big. Use one under 4 MB.";
  return null;
};

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

export async function handleProfileImage(request: Request, env: Env): Promise<Response> {
  const user = await getSessionUser(env, request);
  if (!user) return json({ error: "Not signed in." }, 401);
  if (!env.FILES) return json({ error: "Picture storage is not switched on yet." }, 503);
  const c = user.companyId;
  if (request.method === "GET") {
    const kind = new URL(request.url).searchParams.get("kind");
    if (!isKind(kind)) return new Response("Not found.", { status: 404 });
    const obj = await env.FILES.get(profileKey(c, kind));
    if (!obj) return new Response(null, { status: 204 });
    return new Response(obj.body, { headers: { "content-type": obj.httpMetadata?.contentType || "image/jpeg", "cache-control": "private, no-cache", "x-content-type-options": "nosniff" } });
  }
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const form = await request.formData().catch(() => null);
  const kind = form?.get("kind");
  if (!form || !isKind(kind)) return json({ error: "Pick the profile picture or the header picture." }, 400);
  if (form.get("action") === "remove") {
    await env.FILES.delete(profileKey(c, kind));
    return json({ ok: true });
  }
  const file = form.get("file");
  if (!(file instanceof File)) return json({ error: "Choose a picture first." }, 400);
  // Only paid plans add pictures to the account (Rogelio 12/15/2026). The master admin company is Commercial, so it is never blocked.
  if ((await companyPlan(env, c)) === "free") {
    await recordMedia(env, c, "profile_image", "blocked");
    return json({ error: "Adding pictures to your account is part of the paid plans. Your records and job photos stay free.", upgrade: true }, 403);
  }
  const bad = imageOk(file.type, file.size);
  if (bad) return json({ error: bad }, 400);
  await env.FILES.put(profileKey(c, kind), await file.arrayBuffer(), { httpMetadata: { contentType: file.type } });
  await recordMedia(env, c, "profile_image", "ok");
  return json({ ok: true });
}
