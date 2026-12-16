import { recordMedia } from "./mediatabs.ts";
import { getSessionUser, randomToken } from "./auth.ts";
import { ADMIN_COMPANY_SLUG } from "./adminroles.ts";
import { cleanName, companyPlan, storageLimitFor, storageNotice, storageUsed } from "./files.ts";
import { readBlob, updateBlob, writeBlob } from "./kv.ts";
import { escapeHtml as e } from "./settings.ts";
import type { Plan } from "./usage.ts";
import type { Env } from "./types.ts";

/**
 * Media Studio (Rogelio 12/16/2026): paid members start, edit, produce and publish their own marketing videos and
 * pictures in the browser: scenes from their photos, videos and job photos, text, styles, music and voice-over,
 * then export (MP4 or WebM, or a still picture), download, share, save, or publish a link.
 *
 * The editing and the export happen on the painter's phone or computer (canvas + MediaRecorder), so the studio itself
 * uses no AI and costs nothing per use. The server only keeps the media (R2, counted in the plan's storage),
 * the projects (app_settings JSON, no migration) and the publish links.
 *
 * Who: Local Pro, Contractor and Commercial (and the 30-day full trial). Free sees a locked card. Master admin always.
 * Limits by plan are ⚠ proposed starting numbers (no prices: D38).
 */

const MB = 1024 * 1024;
export type MediaType = "image" | "video" | "audio";

/** File types the studio takes. Mic recordings arrive as audio/webm (Chrome) or audio/mp4 (iPhone). */
export const STUDIO_MIMES: Record<string, { ext: string; type: MediaType }> = {
  "image/jpeg": { ext: "jpg", type: "image" },
  "image/png": { ext: "png", type: "image" },
  "image/webp": { ext: "webp", type: "image" },
  "image/gif": { ext: "gif", type: "image" },
  "video/mp4": { ext: "mp4", type: "video" },
  "video/webm": { ext: "webm", type: "video" },
  "video/quicktime": { ext: "mov", type: "video" },
  "audio/mpeg": { ext: "mp3", type: "audio" },
  "audio/mp4": { ext: "m4a", type: "audio" },
  "audio/x-m4a": { ext: "m4a", type: "audio" },
  "audio/aac": { ext: "aac", type: "audio" },
  "audio/wav": { ext: "wav", type: "audio" },
  "audio/x-wav": { ext: "wav", type: "audio" },
  "audio/ogg": { ext: "ogg", type: "audio" },
  "audio/webm": { ext: "webm", type: "audio" },
};

/** Largest single file (a Worker takes up to 100 MB per upload). */
export const STUDIO_MAX_BYTES: Record<MediaType, number> = { image: 15 * MB, video: 95 * MB, audio: 25 * MB };

/** ⚠ Proposed limits per plan (Rogelio approves; no prices involved). starter = Local Pro, basic = Contractor, pro = Commercial. */
export const STUDIO_LIMITS: Record<Exclude<Plan, "free">, { projects: number; links: number; maxSeconds: number }> = {
  starter: { projects: 20, links: 20, maxSeconds: 90 },
  basic: { projects: 50, links: 50, maxSeconds: 180 },
  pro: { projects: 100, links: 100, maxSeconds: 300 },
};
export const MAX_PROJECT_BYTES = 60_000;
export const MAX_SCENES = 40;

/** "video/webm;codecs=vp9,opus" -> "video/webm"; unknown types -> null. */
export function cleanMime(raw: unknown): string | null {
  const m = String(raw ?? "").split(";")[0].trim().toLowerCase();
  return STUDIO_MIMES[m] ? m : null;
}

export function studioAccess(plan: Plan, isMaster: boolean): { allowed: boolean; limits: { projects: number; links: number; maxSeconds: number } } {
  if (isMaster) return { allowed: true, limits: STUDIO_LIMITS.pro };
  if (plan === "free") return { allowed: false, limits: { projects: 0, links: 0, maxSeconds: 0 } };
  return { allowed: true, limits: STUDIO_LIMITS[plan] };
}

/** Byte range from a Range header ("bytes=0-", "bytes=100-199", "bytes=-500"). Null when absent or unusable. */
export function parseRange(h: string | null, size: number): { offset: number; length: number } | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(h ?? "").trim());
  if (!m || size <= 0 || (m[1] === "" && m[2] === "")) return null;
  let start: number, end: number;
  if (m[1] === "") {
    const n = Math.min(Number(m[2]), size);
    start = size - n;
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (!(start >= 0) || start > end || start >= size) return null;
  return { offset: start, length: end - start + 1 };
}

// ---------- projects ----------

export interface ProjectMeta { id: string; name: string; format: string; seconds: number; updated: string }
interface Index { projects: ProjectMeta[] }
interface Share { token: string; fileId: number; title: string; at: string }
interface Shares { links: Share[] }

const FORMATS = ["reel", "square", "wide"];
const idxKey = (c: number) => `mstudio:idx:${c}`;
const projKey = (c: number, id: string) => `mstudio:p:${c}:${id}`;
const sharesKey = (c: number) => `mstudio:shares:${c}`;
const shareKey = (token: string) => `mstudio:share:${token}`;

const readIndex = (raw: unknown): Index => {
  const list = Array.isArray((raw as any)?.projects) ? (raw as any).projects : [];
  return { projects: list.filter((p: any) => p && typeof p.id === "string").slice(0, 200) };
};
const readShares = (raw: unknown): Shares => {
  const list = Array.isArray((raw as any)?.links) ? (raw as any).links : [];
  return { links: list.filter((s: any) => s && typeof s.token === "string").slice(0, 200) };
};

/**
 * Checks a project from the editor. Keeps only what the editor uses, so nothing odd is stored.
 * Returns the cleaned project or an error in plain words.
 */
export function cleanProject(raw: any, maxSeconds: number): { ok: true; project: any; meta: Omit<ProjectMeta, "id" | "updated"> } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Nothing to save." };
  const size = JSON.stringify(raw).length;
  if (size > MAX_PROJECT_BYTES) return { ok: false, error: "This project is too big to save. Remove some scenes or text." };
  const scenes = Array.isArray(raw.scenes) ? raw.scenes : [];
  if (scenes.length > MAX_SCENES) return { ok: false, error: `A project can have up to ${MAX_SCENES} scenes.` };
  const num = (v: unknown, lo: number, hi: number, d: number) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : d);
  const str = (v: unknown, n: number) => String(v ?? "").slice(0, n);
  const src = (s: any) => (s && ["studio", "photo", "marketing", "color"].includes(s.kind) ? { kind: s.kind, id: s.kind === "color" ? 0 : Math.trunc(Number(s.id)) || 0, type: ["image", "video"].includes(s.type) ? s.type : "image", ai: !!s.ai, name: str(s.name, 80) } : { kind: "color", id: 0, type: "image", ai: false, name: "" });
  const clean = {
    v: 1,
    name: str(raw.name, 60).trim() || "My video",
    format: FORMATS.includes(raw.format) ? raw.format : "reel",
    style: str(raw.style, 30),
    font: str(raw.font, 30),
    brand: { logo: !!raw.brand?.logo, corner: ["tl", "tr", "bl", "br"].includes(raw.brand?.corner) ? raw.brand.corner : "tr", endCard: !!raw.brand?.endCard, endText: str(raw.brand?.endText, 120), endSub: str(raw.brand?.endSub, 120), color: /^#[0-9a-f]{6}$/i.test(raw.brand?.color) ? raw.brand.color : "#0F1B2D", accent: /^#[0-9a-f]{6}$/i.test(raw.brand?.accent) ? raw.brand.accent : "#E8A33D" },
    audio: {
      music: raw.audio?.music ? { kind: ["studio", "beat"].includes(raw.audio.music.kind) ? raw.audio.music.kind : "beat", id: Math.trunc(Number(raw.audio.music.id)) || 0, beat: str(raw.audio.music.beat, 20), name: str(raw.audio.music.name, 80), start: num(raw.audio.music.start, 0, 3600, 0) } : null,
      musicVol: num(raw.audio?.musicVol, 0, 1, 0.6),
      voice: raw.audio?.voice ? { id: Math.trunc(Number(raw.audio.voice.id)) || 0, name: str(raw.audio.voice.name, 80), at: num(raw.audio.voice.at, 0, 3600, 0) } : null,
      voiceVol: num(raw.audio?.voiceVol, 0, 1, 1),
      clipVol: num(raw.audio?.clipVol, 0, 1, 0.8),
      duck: raw.audio?.duck !== false,
      fadeOut: raw.audio?.fadeOut !== false,
    },
    scenes: scenes.map((s: any) => ({
      id: str(s?.id, 16),
      src: src(s?.src),
      color: /^#[0-9a-f]{6}$/i.test(s?.color) ? s.color : "#0F1B2D",
      slot: !!s?.slot,
      dur: num(s?.dur, 0.5, 60, 3),
      trimIn: num(s?.trimIn, 0, 3600, 0),
      fit: s?.fit === "contain" ? "contain" : "cover",
      zoom: num(s?.zoom, 1, 3, 1),
      panX: num(s?.panX, -1, 1, 0),
      panY: num(s?.panY, -1, 1, 0),
      motion: ["none", "in", "out", "left", "right"].includes(s?.motion) ? s.motion : "none",
      look: { b: num(s?.look?.b, 50, 150, 100), c: num(s?.look?.c, 50, 150, 100), s: num(s?.look?.s, 0, 200, 100), warm: num(s?.look?.warm, -50, 50, 0), bw: !!s?.look?.bw, blur: num(s?.look?.blur, 0, 10, 0) },
      text: str(s?.text, 200),
      sub: str(s?.sub, 200),
      pos: ["top", "middle", "bottom"].includes(s?.pos) ? s.pos : "bottom",
      textStyle: str(s?.textStyle, 20),
      anim: ["none", "fade", "rise", "type", "pop"].includes(s?.anim) ? s.anim : "fade",
      trans: ["cut", "fade", "slide", "zoom", "wipe"].includes(s?.trans) ? s.trans : "fade",
      mute: !!s?.mute,
      label: !!s?.label,
    })),
  };
  const seconds = clean.scenes.reduce((a: number, s: any) => a + s.dur, 0) + (clean.brand.endCard ? 3 : 0);
  if (seconds > maxSeconds) return { ok: false, error: `Your plan makes videos up to ${maxSeconds} seconds. This one is ${Math.round(seconds)} seconds: shorten some scenes.` };
  return { ok: true, project: clean, meta: { name: clean.name, format: clean.format, seconds: Math.round(seconds * 10) / 10 } };
}

// ---------- HTTP ----------

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

async function who(env: Env, request: Request) {
  const user = await getSessionUser(env, request);
  if (!user) return null;
  const slug = await env.DB.prepare("SELECT slug FROM companies WHERE id = ?").bind(user.companyId).first<{ slug: string }>();
  const plan = await companyPlan(env, user.companyId);
  const isMaster = slug?.slug === ADMIN_COMPANY_SLUG;
  return { user, plan, isMaster, access: studioAccess(plan, isMaster) };
}

/** Sends an R2 object with Range support (iPhone Safari will not play a video without it). */
async function sendObject(env: Env, request: Request, key: string, mime: string, size: number, cache: string, name?: string): Promise<Response> {
  const range = parseRange(request.headers.get("range"), size);
  const obj = await env.FILES!.get(key, range ? { range } : undefined);
  if (!obj) return new Response("Not found.", { status: 404 });
  const h: Record<string, string> = { "content-type": mime, "cache-control": cache, "accept-ranges": "bytes", "x-content-type-options": "nosniff" };
  if (name) h["content-disposition"] = `inline; filename="${name.replace(/"/g, "")}"`;
  if (range) {
    h["content-range"] = `bytes ${range.offset}-${range.offset + range.length - 1}/${size}`;
    h["content-length"] = String(range.length);
    return new Response(obj.body, { status: 206, headers: h });
  }
  h["content-length"] = String(size);
  return new Response(obj.body, { headers: h });
}

/**
 * /api/media-studio (signed in, paid plans)
 *  GET                          access, limits, storage, media (studio + My files pictures + job photos), projects, links, brand
 *  GET  ?project=<id>           one project
 *  GET  ?file=<id>              one media file (range requests)
 *  POST multipart file, name, ai, made  save a file (upload, mic recording or a finished export)
 *  POST json {action}: saveProject {id?, project} | deleteProject {id} | deleteFile {id} | rename {id, name}
 *                      publish {id, title} | unpublish {token}
 */
export async function handleMediaStudio(request: Request, env: Env): Promise<Response> {
  const w = await who(env, request);
  if (!w) return json({ error: "Not signed in." }, 401);
  const { user, plan, isMaster, access } = w;
  const c = user.companyId;
  const u = new URL(request.url);

  if (request.method === "GET" && u.searchParams.has("file")) {
    if (!access.allowed) return new Response("Not in your plan.", { status: 403 });
    const id = Number(u.searchParams.get("file"));
    const row = Number.isInteger(id)
      ? await env.DB.prepare("SELECT r2_key AS k, mime, bytes, name FROM job_files WHERE id = ? AND company_id = ? AND r2_key != '' AND (kind IN ('studio','marketing') OR (kind = 'photo' AND uploaded_by = 'painter'))").bind(id, c).first<{ k: string; mime: string; bytes: number; name: string }>()
      : null;
    if (!row || !env.FILES) return new Response("Not found.", { status: 404 });
    return sendObject(env, request, row.k, row.mime, row.bytes, "private, max-age=3600", row.name);
  }

  if (request.method === "GET" && u.searchParams.has("project")) {
    if (!access.allowed) return json({ error: "Media Studio is part of the Local Pro, Contractor and Commercial plans." }, 403);
    const id = String(u.searchParams.get("project")).replace(/[^a-z0-9]/gi, "").slice(0, 16);
    const p = await readBlob(env, projKey(c, id), (r) => r as any);
    return p ? json({ id, project: p }) : json({ error: "Project not found." }, 404);
  }

  if (request.method === "GET") {
    const used = await storageUsed(env, c);
    const base = { allowed: access.allowed, plan, isMaster, limits: access.limits, storage: storageNotice(used, storageLimitFor(plan), plan), enabled: !!env.FILES, company: user.companyName };
    if (!access.allowed) return json(base);
    const [studio, pictures, photos, idx, shares] = await Promise.all([
      env.DB.prepare("SELECT id, name, mime, bytes, note, created_at AS at FROM job_files WHERE company_id = ? AND kind = 'studio' AND r2_key != '' ORDER BY id DESC LIMIT 300").bind(c).all<any>(),
      env.DB.prepare("SELECT id, name, mime, bytes, note, created_at AS at FROM job_files WHERE company_id = ? AND kind = 'marketing' AND r2_key != '' AND mime LIKE 'image/%' ORDER BY id DESC LIMIT 100").bind(c).all<any>(),
      env.DB.prepare("SELECT f.id, f.name, f.mime, f.bytes, f.created_at AS at, j.title AS job FROM job_files f LEFT JOIN jobs j ON j.id = f.job_id AND j.company_id = f.company_id WHERE f.company_id = ? AND f.kind = 'photo' AND f.uploaded_by = 'painter' AND f.r2_key != '' ORDER BY f.id DESC LIMIT 120").bind(c).all<any>().catch(() => ({ results: [] as any[] })),
      readBlob(env, idxKey(c), readIndex),
      readBlob(env, sharesKey(c), readShares),
    ]);
    const meta = (note: unknown) => {
      try {
        const m = JSON.parse(String(note ?? "{}"));
        return { ai: !!m.ai, made: !!m.made };
      } catch {
        return { ai: false, made: false };
      }
    };
    const media = [
      ...(studio.results ?? []).map((r: any) => ({ kind: "studio", id: r.id, name: r.name, mime: r.mime, type: STUDIO_MIMES[r.mime]?.type ?? "image", bytes: r.bytes, at: r.at, ...meta(r.note) })),
      ...(pictures.results ?? []).map((r: any) => ({ kind: "marketing", id: r.id, name: r.name, mime: r.mime, type: "image", bytes: r.bytes, at: r.at, ai: false, made: false })),
      ...(photos.results ?? []).map((r: any) => ({ kind: "photo", id: r.id, name: r.job ? `${r.job}` : r.name, mime: r.mime, type: "image", bytes: r.bytes, at: r.at, ai: false, made: false })),
    ];
    return json({ ...base, media, projects: idx.projects, links: shares.links.map((s) => ({ ...s, url: `${u.origin}/m/${s.token}` })) });
  }

  if (request.method !== "POST") return json({ error: "Not found." }, 404);
  if (!access.allowed) {
    if (request.method === "POST") await recordMedia(env, c, "studio_file", "blocked");
    return json({ error: "Media Studio is part of the Local Pro, Contractor and Commercial plans.", upgrade: true }, 403);
  }
  const ct = request.headers.get("content-type") ?? "";

  if (ct.includes("multipart/form-data")) {
    if (!env.FILES) return json({ error: "File storage is not set up yet." }, 503);
    const fd = await request.formData();
    const file = fd.get("file");
    if (!(file instanceof File)) return json({ error: "Choose a file." }, 400);
    const mime = cleanMime(file.type);
    if (!mime) return json({ error: "That file type is not supported. Use JPG, PNG, WebP, GIF, MP4, MOV, WebM, MP3, M4A, WAV or OGG." }, 400);
    const info = STUDIO_MIMES[mime];
    if (file.size < 1 || file.size > STUDIO_MAX_BYTES[info.type]) return json({ error: `That file is too large. The limit for ${info.type === "video" ? "videos" : info.type === "audio" ? "sound" : "pictures"} is ${Math.round(STUDIO_MAX_BYTES[info.type] / MB)} MB.` }, 400);
    const used = await storageUsed(env, c);
    const limit = storageLimitFor(plan);
    if (used + file.size > limit) return json({ error: storageNotice(limit, limit, plan).message ?? "Your storage is full.", storage: storageNotice(used, limit, plan) }, 413);
    const key = `studio/${c}/${randomToken().slice(0, 24)}.${info.ext}`;
    await env.FILES.put(key, file.stream(), { httpMetadata: { contentType: mime } });
    await recordMedia(env, c, "studio_file", "ok");
    const name = cleanName(String(fd.get("name") ?? "") || file.name);
    const note = JSON.stringify({ ai: fd.get("ai") === "1", made: fd.get("made") === "1" });
    const r = await env.DB.prepare("INSERT INTO job_files (company_id, job_id, worker_id, kind, r2_key, name, mime, bytes, uploaded_by, note) VALUES (?, NULL, NULL, 'studio', ?, ?, ?, ?, 'painter', ?)").bind(c, key, name, mime, file.size, note).run();
    return json({ ok: true, item: { kind: "studio", id: Number(r.meta.last_row_id), name, mime, type: info.type, bytes: file.size, ai: fd.get("ai") === "1", made: fd.get("made") === "1" }, storage: storageNotice(used + file.size, limit, plan) });
  }

  let b: any;
  try {
    b = await request.json();
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }

  if (b?.action === "saveProject") {
    const chk = cleanProject(b.project, access.limits.maxSeconds);
    if (!chk.ok) return json({ error: chk.error }, 400);
    let id = String(b.id ?? "").replace(/[^a-z0-9]/gi, "").slice(0, 16);
    const isNew = !id;
    if (isNew) id = randomToken().slice(0, 12);
    const updated = new Date().toISOString();
    const r = await updateBlob(env, idxKey(c), readIndex, (cur) => {
      const rest = cur.projects.filter((p) => p.id !== id);
      if (isNew && rest.length >= access.limits.projects) return { error: `Your plan keeps up to ${access.limits.projects} projects. Delete an old one first.` };
      if (!isNew && rest.length === cur.projects.length) return { error: "Project not found." };
      return { value: { projects: [{ id, updated, ...chk.meta }, ...rest] } };
    });
    if (!r.ok) return json({ error: r.error }, 400);
    await writeBlob(env, projKey(c, id), chk.project);
    return json({ ok: true, id, updated });
  }

  if (b?.action === "deleteProject") {
    const id = String(b.id ?? "").replace(/[^a-z0-9]/gi, "").slice(0, 16);
    await updateBlob(env, idxKey(c), readIndex, (cur) => ({ value: { projects: cur.projects.filter((p) => p.id !== id) } }));
    await env.DB.prepare("DELETE FROM app_settings WHERE key = ?").bind(projKey(c, id)).run();
    return json({ ok: true });
  }

  if (b?.action === "rename") {
    const r = await env.DB.prepare("UPDATE job_files SET name = ? WHERE id = ? AND company_id = ? AND kind = 'studio'").bind(cleanName(b.name), Number(b.id), c).run();
    return r.meta.changes ? json({ ok: true }) : json({ error: "Not found." }, 404);
  }

  if (b?.action === "deleteFile") {
    const id = Number(b.id);
    const row = await env.DB.prepare("SELECT r2_key AS k FROM job_files WHERE id = ? AND company_id = ? AND kind = 'studio'").bind(id, c).first<{ k: string }>();
    if (!row) return json({ error: "Not found." }, 404);
    if (row.k && env.FILES) await env.FILES.delete(row.k);
    await env.DB.prepare("DELETE FROM job_files WHERE id = ? AND company_id = ? AND kind = 'studio'").bind(id, c).run();
    // Any publish link to this file stops working.
    const sh = await readBlob(env, sharesKey(c), readShares);
    for (const s of sh.links.filter((s) => s.fileId === id)) await env.DB.prepare("DELETE FROM app_settings WHERE key = ?").bind(shareKey(s.token)).run();
    await updateBlob(env, sharesKey(c), readShares, (cur) => ({ value: { links: cur.links.filter((s) => s.fileId !== id) } }));
    return json({ ok: true });
  }

  if (b?.action === "publish") {
    const id = Number(b.id);
    const row = await env.DB.prepare("SELECT id, mime FROM job_files WHERE id = ? AND company_id = ? AND kind = 'studio' AND r2_key != ''").bind(id, c).first<{ id: number; mime: string }>();
    if (!row) return json({ error: "Save the video to your Studio first, then publish it." }, 404);
    const token = randomToken().slice(0, 20);
    const title = String(b.title ?? "").trim().slice(0, 100) || user.companyName;
    const r = await updateBlob(env, sharesKey(c), readShares, (cur) => {
      const have = cur.links.find((s) => s.fileId === id);
      if (have) return { value: cur, result: have.token };
      if (cur.links.length >= access.limits.links) return { error: `Your plan keeps up to ${access.limits.links} published links. Turn an old one off first.` };
      return { value: { links: [{ token, fileId: id, title, at: new Date().toISOString() }, ...cur.links] }, result: token };
    });
    if (!r.ok) return json({ error: r.error }, 400);
    const t = String(r.result);
    if (t === token) await writeBlob(env, shareKey(token), { c, fileId: id, title });
    return json({ ok: true, token: t, url: `${u.origin}/m/${t}` });
  }

  if (b?.action === "unpublish") {
    const token = String(b.token ?? "").replace(/[^a-z0-9]/gi, "");
    const r = await updateBlob(env, sharesKey(c), readShares, (cur) => ({ value: { links: cur.links.filter((s) => s.token !== token) } }));
    await env.DB.prepare("DELETE FROM app_settings WHERE key = ?").bind(shareKey(token)).run();
    return r.ok ? json({ ok: true }) : json({ error: r.error }, 400);
  }

  return json({ error: "Unknown action." }, 400);
}

/**
 * Public publish link: /m/<token> shows the video or picture on a plain page (noindex, the company's name),
 * /m/<token>/file sends the file itself. Turning the link off in the Studio stops both at once.
 */
export async function handleMediaShare(request: Request, env: Env, pathname: string): Promise<Response> {
  const m = pathname.match(/^\/m\/([a-z0-9]{8,40})(\/file)?$/i);
  const notFound = () => new Response("<!doctype html><meta charset=utf-8><meta name=robots content=noindex><title>Not found</title><p style=\"font-family:system-ui;padding:24px\">This link was turned off or does not exist.</p>", { status: 404, headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex" } });
  if (!m || !env.FILES) return notFound();
  const s = await readBlob(env, shareKey(m[1]), (r) => (r && typeof r === "object" ? (r as { c: number; fileId: number; title: string }) : null));
  if (!s) return notFound();
  const row = await env.DB.prepare("SELECT f.r2_key AS k, f.mime, f.bytes, c.name AS company FROM job_files f JOIN companies c ON c.id = f.company_id WHERE f.id = ? AND f.company_id = ? AND f.kind = 'studio' AND f.r2_key != ''").bind(s.fileId, s.c).first<{ k: string; mime: string; bytes: number; company: string }>();
  if (!row) return notFound();
  if (m[2]) {
    const res = await sendObject(env, request, row.k, row.mime, row.bytes, "public, max-age=300");
    res.headers.set("x-robots-tag", "noindex");
    return res;
  }
  const type = STUDIO_MIMES[row.mime]?.type;
  const src = `/m/${m[1]}/file`;
  const body = type === "video" ? `<video src="${src}" controls playsinline preload="metadata"></video>` : type === "image" ? `<img src="${src}" alt="${e(s.title)}">` : `<audio src="${src}" controls></audio>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${e(s.title)}</title>
<meta property="og:title" content="${e(s.title)}"><meta property="og:${type === "video" ? "video" : "image"}" content="${e(new URL(src, request.url).href)}">
<style>body{margin:0;background:#0F1B2D;color:#fff;font-family:Inter,system-ui,sans-serif;display:flex;flex-direction:column;align-items:center;min-height:100vh}main{width:100%;max-width:720px;padding:16px;box-sizing:border-box}h1{font-family:Newsreader,Georgia,serif;font-weight:500;font-size:22px;margin:8px 0 12px}video,img{width:100%;max-height:78vh;object-fit:contain;background:#000;border-radius:10px}audio{width:100%}p{color:#cbd5e1;font-size:14px}a{color:#E8A33D}</style></head>
<body><main><h1>${e(s.title)}</h1>${body}<p>${e(row.company)}</p></main></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=60", "x-robots-tag": "noindex" } });
}

/** Used by tests and the admin: every published link of a company. */
export async function studioLinks(env: Env, c: number) {
  return (await readBlob(env, sharesKey(c), readShares)).links;
}
