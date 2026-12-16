import { recordMedia } from "./mediatabs.ts";
import { getSessionUser, randomToken } from "./auth.ts";
import { sendCustomerEmail } from "./email.ts";
import { effectivePlan, normalizePlan, type Plan } from "./usage.ts";
import type { Env } from "./types.ts";

/**
 * Files on a job (photos, receipts, documents, worker photos, W-9s). Kept in R2; one row per file in job_files.
 * Storage is limited by plan. Nothing is ever deleted for going over: new uploads pause until the painter downloads
 * and frees space or upgrades. Photos are shrunk in the phone before upload so storage and AI cost stay small.
 */

const MB = 1024 * 1024;
const GB = 1024 * MB;
/** Storage per plan (editable here). */
export const STORAGE_LIMIT: Record<Plan, number> = { free: Math.round(0.5 * GB), starter: 2 * GB, basic: 10 * GB, pro: 50 * GB };
export const MAX_FILE_BYTES = 8 * MB;
export const CUSTOMER_MAX_FILES = 12; // photos a customer may add to one job through their portal link
export const KINDS = ["photo", "receipt", "document", "worker_photo", "w9", "marketing", "video", "voice"] as const;
export type FileKind = (typeof KINDS)[number];
const MIMES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
/** Customer voice notes (recorded in the browser) and short videos (sent from the project page). */
export const MEDIA_MIMES: Record<string, string> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/aac": "aac", "audio/wav": "wav", "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" };
/** "audio/webm;codecs=opus" -> "audio/webm". */
export const baseMime = (t: string) => String(t ?? "").split(";")[0]!.trim().toLowerCase();

export const storageLimitFor = (plan: Plan) => STORAGE_LIMIT[plan];

export interface StorageNotice {
  used: number;
  limit: number;
  percent: number;
  level: "ok" | "warn" | "high" | "full";
  message: string | null;
  upgrade: boolean;
}

const fmt = (b: number) => (b >= GB ? `${(b / GB).toFixed(1)} GB` : `${Math.max(0.1, b / MB).toFixed(b >= 10 * MB ? 0 : 1)} MB`);

/** What to tell the painter about their storage. Warns at 80%, urgent at 95%, blocks at 100%. */
export function storageNotice(used: number, limit: number, plan: Plan): StorageNotice {
  const percent = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 100;
  const level = percent >= 100 ? "full" : percent >= 95 ? "high" : percent >= 80 ? "warn" : "ok";
  const base = `You are using ${fmt(used)} of ${fmt(limit)} (${percent}%).`;
  const free = "Download older project ZIP files and remove their photos to free space.";
  const message =
    level === "ok" ? null
    : level === "full" ? `${base} New uploads are paused. ${free}${plan === "pro" ? "" : " Upgrading gives you more room."}`
    : level === "high" ? `${base} You are almost out of room. ${free}${plan === "pro" ? "" : " Upgrading gives you more room."}`
    : `${base} ${free}${plan === "pro" ? "" : " Or upgrade for more room."}`;
  return { used, limit, percent, level, message, upgrade: level !== "ok" && plan !== "pro" };
}

/** Base64 for an email attachment, in chunks so a big file does not overflow the call stack. */
export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export const extFor = (mime: string) => MIMES[mime] ?? null;
/** Extension for a customer file: photos and PDFs, plus voice and video. */
export const customerExt = (mime: string) => MIMES[baseMime(mime)] ?? MEDIA_MIMES[baseMime(mime)] ?? null;
export const cleanName = (n: unknown) => String(n ?? "file").replace(/[^\w.\- ]+/g, "_").slice(0, 80) || "file";

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export async function companyPlan(env: Env, companyId: number): Promise<Plan> {
  const co = await env.DB.prepare("SELECT plan, created_at AS createdAt FROM companies WHERE id = ?").bind(companyId).first<{ plan: string; createdAt: string }>();
  return co ? effectivePlan({ plan: co.plan, createdAt: co.createdAt }) : normalizePlan("free");
}

/** Remembers when the painter last downloaded their records, for the gentle "download and free up space" reminders. */
export async function markDownload(env: Env, companyId: number) {
  await env.DB.prepare("INSERT INTO app_settings (key, value, updated_at) VALUES (?, datetime('now'), datetime('now')) ON CONFLICT(key) DO UPDATE SET value = datetime('now'), updated_at = datetime('now')").bind(`lastdl:${companyId}`).run();
}

export async function storageUsed(env: Env, companyId: number): Promise<number> {
  const r = await env.DB.prepare("SELECT COALESCE(SUM(bytes),0) AS n FROM job_files WHERE company_id = ?").bind(companyId).first<{ n: number }>();
  return r?.n ?? 0;
}

/** Saves one file to R2 and records it. Returns an error text when it cannot. */
/** Adds the row for a file already put in R2 (a video sent in parts). Returns the new file id. */
export async function recordFile(env: Env, o: { companyId: number; jobId: number; kind: FileKind; key: string; name: string; mime: string; bytes: number; by: "painter" | "customer"; note?: string }): Promise<number> {
  const r = await env.DB.prepare("INSERT INTO job_files (company_id, job_id, worker_id, kind, r2_key, name, mime, bytes, uploaded_by, note) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)")
    .bind(o.companyId, o.jobId, o.kind, o.key, cleanName(o.name), baseMime(o.mime), o.bytes, o.by, (o.note ?? "").slice(0, 300) || null).run();
  return Number(r.meta.last_row_id);
}

/**
 * Sends an R2 file, honoring a Range header so phones (iPhone Safari above all) can play video and audio.
 */
export async function serveFile(env: Env, request: Request, key: string, mime: string, headers: Record<string, string>): Promise<Response> {
  if (!env.FILES) return new Response("Not found.", { status: 404 });
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (m && (m[1] || m[2])) {
    const head = await env.FILES.head(key);
    if (!head) return new Response("Not found.", { status: 404 });
    const size = head.size;
    let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    let end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (!(start >= 0 && start <= end && start < size)) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    const obj = await env.FILES.get(key, { range: { offset: start, length: end - start + 1 } });
    if (!obj) return new Response("Not found.", { status: 404 });
    return new Response(obj.body, { status: 206, headers: { ...headers, "content-type": mime, "accept-ranges": "bytes", "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) } });
  }
  const obj = await env.FILES.get(key);
  if (!obj) return new Response("Not found.", { status: 404 });
  return new Response(obj.body, { headers: { ...headers, "content-type": mime, "accept-ranges": "bytes", "content-length": String(obj.size) } });
}

export async function saveFile(env: Env, o: { companyId: number; jobId: number | null; workerId?: number | null; kind: FileKind; file: File; by: "painter" | "customer"; note?: string }): Promise<{ ok: true; id: number; notice: StorageNotice } | { ok: false; error: string; status: number }> {
  if (!env.FILES) return { ok: false, error: "File storage is not available yet.", status: 503 };
  const ext = o.by === "customer" ? customerExt(o.file.type) : extFor(o.file.type);
  if (!ext) return { ok: false, error: "Use a photo (JPG, PNG, WebP) or a PDF.", status: 400 };
  if (o.file.size < 1 || o.file.size > MAX_FILE_BYTES) return { ok: false, error: "That file is too large. Photos are shrunk automatically; for other files the limit is 8 MB.", status: 400 };
  const plan = await companyPlan(env, o.companyId);
  const used = await storageUsed(env, o.companyId);
  const limit = storageLimitFor(plan);
  if (used + o.file.size > limit) return { ok: false, error: storageNotice(used, limit, plan).message ?? "Storage is full.", status: 413 };
  const key = `co/${o.companyId}/${o.jobId ?? "company"}/${randomToken().slice(0, 24)}.${ext}`;
  await env.FILES.put(key, await o.file.arrayBuffer(), { httpMetadata: { contentType: o.file.type } });
  const r = await env.DB.prepare("INSERT INTO job_files (company_id, job_id, worker_id, kind, r2_key, name, mime, bytes, uploaded_by, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(o.companyId, o.jobId, o.workerId ?? null, o.kind, key, cleanName(o.file.name), baseMime(o.file.type), o.file.size, o.by, (o.note ?? "").slice(0, 300) || null).run();
  await recordMedia(env, o.companyId, "job_photo", "ok");
  return { ok: true, id: Number(r.meta.last_row_id), notice: storageNotice(used + o.file.size, limit, plan) };
}

export async function deleteFile(env: Env, companyId: number, id: number): Promise<boolean> {
  const row = await env.DB.prepare("SELECT r2_key FROM job_files WHERE id = ? AND company_id = ?").bind(id, companyId).first<{ r2_key: string }>();
  if (!row) return false;
  await env.FILES?.delete(row.r2_key).catch(() => undefined);
  await env.DB.prepare("DELETE FROM job_files WHERE id = ? AND company_id = ?").bind(id, companyId).run();
  await env.DB.prepare("DELETE FROM job_photo_findings WHERE file_id = ? AND company_id = ?").bind(id, companyId).run();
  await env.DB.prepare("UPDATE workers SET photo_file_id = NULL WHERE photo_file_id = ? AND company_id = ?").bind(id, companyId).run();
  await env.DB.prepare("UPDATE workers SET w9_file_id = NULL WHERE w9_file_id = ? AND company_id = ?").bind(id, companyId).run();
  await env.DB.prepare("UPDATE expenses SET file_id = NULL WHERE file_id = ? AND company_id = ?").bind(id, companyId).run();
  return true;
}

/**
 * GET  /api/files?jobId=        list a job's files and the storage meter
 * GET  /api/files?id=           download or show one file (owner only)
 * POST /api/files (multipart)   file, jobId, kind, note  upload
 * POST /api/files (json)        {action:"delete", id}
 */
export async function handleFiles(request: Request, env: Env): Promise<Response> {
  const user = await getSessionUser(env, request);
  if (!user) return json({ error: "Not signed in." }, 401);
  const u = new URL(request.url);
  const c = user.companyId;
  if (request.method === "GET") {
    const id = Number(u.searchParams.get("id"));
    if (u.searchParams.has("id")) {
      const row = Number.isInteger(id) ? await env.DB.prepare("SELECT r2_key, mime, name FROM job_files WHERE id = ? AND company_id = ?").bind(id, c).first<{ r2_key: string; mime: string; name: string }>() : null;
      if (!row || !row.r2_key) return new Response(row ? "This file was removed from storage after you downloaded it." : "Not found.", { status: 404 });
      return serveFile(env, request, row.r2_key, row.mime, { "cache-control": "private, max-age=3600", "content-disposition": `inline; filename="${row.name.replace(/"/g, "")}"`, "x-content-type-options": "nosniff" });
    }
    // The painter's business file cabinet: designs from Canva or AI Studio, letterheads, business cards, fliers and so on.
    if (u.searchParams.get("kind") === "marketing") {
      const rows = (await env.DB.prepare("SELECT id, name, mime, bytes, note, created_at AS at FROM job_files WHERE company_id = ? AND kind = 'marketing' AND r2_key != '' ORDER BY id DESC LIMIT 200").bind(c).all()).results ?? [];
      const plan = await companyPlan(env, c);
      return json({ files: rows, storage: storageNotice(await storageUsed(env, c), storageLimitFor(plan), plan), enabled: !!env.FILES });
    }
    const jobId = Number(u.searchParams.get("jobId"));
    const plan = await companyPlan(env, c);
    const files = Number.isInteger(jobId)
      ? (await env.DB.prepare("SELECT id, kind, name, mime, bytes, uploaded_by AS by, note, created_at AS at, (r2_key = '') AS removed FROM job_files WHERE company_id = ? AND job_id = ? ORDER BY id DESC").bind(c, jobId).all()).results
      : [];
    return json({ files, storage: storageNotice(await storageUsed(env, c), storageLimitFor(plan), plan), enabled: !!env.FILES });
  }
  if (request.method !== "POST") return json({ error: "Not found." }, 404);
  const ct = request.headers.get("content-type") ?? "";
  if (ct.includes("multipart/form-data")) {
    const fd = await request.formData();
    const file = fd.get("file");
    const jobId = Number(fd.get("jobId"));
    const kind = String(fd.get("kind") ?? "photo") as FileKind;
    if (!(file instanceof File)) return json({ error: "Choose a file." }, 400);
    if (!(KINDS as readonly string[]).includes(kind)) return json({ error: "Unknown file type." }, 400);
    // Receipts, worker photos and W-9 files may belong to the company or a worker instead of a job.
    const companyLevel = ["receipt", "worker_photo", "w9", "marketing"].includes(kind) && !fd.get("jobId");
    const workerId = Number(fd.get("workerId")) || null;
    if (workerId && !(await env.DB.prepare("SELECT id FROM workers WHERE id = ? AND company_id = ?").bind(workerId, c).first())) return json({ error: "Worker not found." }, 404);
    if ((kind === "worker_photo" || kind === "w9") && !workerId) return json({ error: "Choose a worker." }, 400);
    if (!companyLevel && (!Number.isInteger(jobId) || !(await env.DB.prepare("SELECT id FROM jobs WHERE id = ? AND company_id = ?").bind(jobId, c).first()))) return json({ error: "Job not found." }, 404);
    const r = await saveFile(env, { companyId: c, jobId: companyLevel ? null : jobId, workerId, kind, file, by: "painter", note: String(fd.get("note") ?? "") });
    if (r.ok && workerId && kind === "worker_photo") await env.DB.prepare("UPDATE workers SET photo_file_id = ? WHERE id = ? AND company_id = ?").bind(r.id, workerId, c).run();
    if (r.ok && workerId && kind === "w9") await env.DB.prepare("UPDATE workers SET w9_file_id = ? WHERE id = ? AND company_id = ?").bind(r.id, workerId, c).run();
    return r.ok ? json({ ok: true, id: r.id, storage: r.notice }) : json({ error: r.error }, r.status);
  }
  let b: any;
  try {
    b = await request.json();
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }
  if (b?.action === "describe") {
    // Rename a file in the cabinet and say what it is (business card, letterhead, flier...).
    const r = await env.DB.prepare("UPDATE job_files SET name = ?, note = ? WHERE id = ? AND company_id = ? AND kind = 'marketing'").bind(cleanName(b.name), String(b.note ?? "").slice(0, 40) || null, Number(b.id), c).run();
    return r.meta.changes ? json({ ok: true }) : json({ error: "Not found." }, 404);
  }
  if (b?.action === "email") {
    // One tap: email a file from the cabinet (a business card, flier...) to the painter, or to a customer they type.
    const row = await env.DB.prepare("SELECT r2_key, mime, name FROM job_files WHERE id = ? AND company_id = ? AND kind = 'marketing' AND r2_key != ''").bind(Number(b.id), c).first<{ r2_key: string; mime: string; name: string }>();
    const obj = row && env.FILES ? await env.FILES.get(row.r2_key) : null;
    if (!row || !obj) return json({ error: "Not found." }, 404);
    const to = String(b.to ?? "").trim() || user.email;
    if (!/^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(to) || to.length > 120) return json({ error: "Type a valid email address." }, 400);
    const content = toBase64(new Uint8Array(await obj.arrayBuffer()));
    const mine = to.toLowerCase() === user.email.toLowerCase();
    const text = mine ? `Here is your file "${row.name}" from My files.` : `Hello,\n\nPlease find ${row.name} attached.\n\n${user.companyName}`;
    const res = await sendCustomerEmail(env, to, user.companyName, user.email, mine ? `Your file: ${row.name}` : `${user.companyName}: ${row.name}`, text, [{ filename: row.name, content }]);
    return res === "sent" ? json({ ok: true, to }) : json({ error: "The email could not be sent right now. Try again in a few minutes." }, 502);
  }
  if (b?.action === "delete") {
    const ok = await deleteFile(env, c, Number(b.id));
    return ok ? json({ ok: true }) : json({ error: "Not found." }, 404);
  }
  return json({ error: "Unknown action." }, 400);
}
