import { randomToken } from "./auth.ts";
import { addJobEvent } from "./crm.ts";
import { companyInbox, sendLeadEmail } from "./email.ts";
import { baseMime, CUSTOMER_MAX_FILES, MAX_FILE_BYTES, MEDIA_MIMES, recordFile, saveFile, storageLimitFor, storageUsed, companyPlan } from "./files.ts";
import { hourlyCap } from "./usage.ts";
import type { Env } from "./types.ts";

/**
 * "Add more to your project": after sending an estimate, the customer can add photos, a short video, a voice note
 * and written notes from their private project page. Everything is saved to the job and counts toward the painter's storage.
 * The painter gets at most one email an hour per job about new files; notes are emailed as they come (3 an hour at most).
 */

const MB = 1024 * 1024;
/** What one customer can add to one job (⚠ proposed caps, editable here). */
export const ADD_LIMITS = { photo: CUSTOMER_MAX_FILES, video: 2, voice: 3, note: 10 } as const;
export const VIDEO_MAX_BYTES = 150 * MB;
export const VIDEO_MAX_SECONDS = 60;
export const VOICE_MAX_SECONDS = 120;
/** A video goes up in parts of this size (R2 needs 5 MB or more for every part but the last). */
export const PART_BYTES = 8 * MB;
export const NOTE_MAX = 1000;

export type AddKind = "photo" | "video" | "voice";

/** Which kind a customer file is, from its type, or null if we do not take it. */
export function mediaKind(mime: string): AddKind | null {
  const t = baseMime(mime);
  if (t === "image/jpeg" || t === "image/png" || t === "image/webp") return "photo";
  if (t.startsWith("audio/") && MEDIA_MIMES[t]) return "voice";
  if (t.startsWith("video/") && MEDIA_MIMES[t]) return "video";
  return null;
}

/** The message when this job already holds the most of one kind, or null while there is room. */
export function limitMessage(kind: AddKind | "note", count: number): string | null {
  const max = ADD_LIMITS[kind];
  if (count < max) return null;
  const what = { photo: `${max} photos`, video: `${max} videos`, voice: `${max} voice notes`, note: `${max} notes` }[kind];
  return `You have sent ${what}, the most for one project. Please call or email your painter for anything more.`;
}

/** A video part key must sit in this job's own folder and look like one we made. */
export function ownsKey(key: string, companyId: number, jobId: number): boolean {
  return new RegExp(`^co/${companyId}/${jobId}/v[a-f0-9]{24}\\.(mp4|mov|webm)$`).test(key);
}

export function cleanNote(v: unknown): string {
  return String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, NOTE_MAX);
}

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

async function countKind(env: Env, companyId: number, jobId: number, kind: AddKind): Promise<number> {
  const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM job_files WHERE company_id = ? AND job_id = ? AND uploaded_by = 'customer' AND kind = ?").bind(companyId, jobId, kind).first<{ n: number }>();
  return r?.n ?? 0;
}

async function countNotes(env: Env, companyId: number, jobId: number): Promise<number> {
  const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM job_events WHERE company_id = ? AND job_id = ? AND text LIKE 'Customer note: %'").bind(companyId, jobId).first<{ n: number }>();
  return r?.n ?? 0;
}

/** The customer's own notes, oldest first, for their project page. */
export async function customerNotes(env: Env, companyId: number, jobId: number): Promise<{ text: string; at: string }[]> {
  const r = await env.DB.prepare("SELECT text, created_at AS at FROM job_events WHERE company_id = ? AND job_id = ? AND text LIKE 'Customer note: %' ORDER BY id LIMIT 20").bind(companyId, jobId).all<{ text: string; at: string }>().catch(() => ({ results: [] as { text: string; at: string }[] }));
  return (r.results ?? []).map((x) => ({ text: x.text.slice("Customer note: ".length), at: x.at }));
}

/** The customer's own files on this job, by kind, for their project page. */
export async function customerFiles(env: Env, companyId: number, jobId: number): Promise<{ id: number; kind: AddKind; mime: string }[]> {
  const r = await env.DB.prepare("SELECT id, kind, mime FROM job_files WHERE job_id = ? AND company_id = ? AND uploaded_by = 'customer' AND kind IN ('photo','video','voice') AND r2_key != '' ORDER BY id LIMIT 40").bind(jobId, companyId).all<{ id: number; kind: AddKind; mime: string }>().catch(() => ({ results: [] as { id: number; kind: AddKind; mime: string }[] }));
  return r.results ?? [];
}

/** Tells the painter, once an hour per job for files, and for every note (3 an hour at most). Never throws. */
async function tellPainter(env: Env, companyId: number, jobId: number, what: string, noteText?: string): Promise<void> {
  try {
    const ok = await hourlyCap(env, companyId, noteText ? `paddn:${jobId}` : `paddf:${jobId}`, noteText ? 3 : 1);
    if (!ok) return;
    const row = await env.DB.prepare("SELECT j.title, cu.name AS customer, co.notify_email FROM jobs j JOIN customers cu ON cu.id = j.customer_id JOIN companies co ON co.id = j.company_id WHERE j.id = ? AND j.company_id = ?").bind(jobId, companyId).first<{ title: string; customer: string; notify_email: string | null }>();
    if (!row) return;
    const to = await companyInbox(env, companyId, row.notify_email);
    if (!to) return;
    const subject = `${row.customer} added ${what} to their project`;
    const body = `${row.customer} added ${what} to "${row.title}".${noteText ? `\n\n"${noteText}"` : ""}\n\nOpen the job to see it: https://paintersmax.app/jobs`;
    await sendLeadEmail(env, to, subject, body);
  } catch (err) {
    console.error("portal add notice failed", String(err));
  }
}

/**
 * POST /portal/<token>/upload        multipart file: a photo (shrunk in the browser) or a voice note
 * POST /portal/<token>/note          {text}
 * POST /portal/<token>/video/start   {size, type}         -> {key, uploadId, partBytes}
 * PUT  /portal/<token>/video/part?k=&u=&n=   body = one part  -> {etag}
 * POST /portal/<token>/video/done    {key, uploadId, parts:[{n, etag}], type}
 * POST /portal/<token>/video/abort   {key, uploadId}
 * Returns null when the path is not one of these.
 */
export async function handlePortalAdd(request: Request, env: Env, f: { companyId: number; jobId: number }, parts: string[]): Promise<Response | null> {
  const { companyId, jobId } = f;
  const action = parts.slice(2).join("/");
  // A burst cap for all adds on one job: stops a script, never a real customer.
  const burst = () => hourlyCap(env, companyId, `padd:${jobId}`, 120);

  if (request.method === "POST" && action === "upload") {
    if (!(await burst())) return json({ error: "Too many uploads at once. Please wait a few minutes." }, 429);
    const fd = await request.formData().catch(() => null);
    const file = fd?.get("file");
    const kind = file instanceof File ? mediaKind(file.type) : null;
    if (!(file instanceof File) || (kind !== "photo" && kind !== "voice")) return json({ error: "Please choose a photo." }, 400);
    const n = await countKind(env, companyId, jobId, kind);
    const full = limitMessage(kind, n);
    if (full) return json({ error: full }, 400);
    if (file.size > MAX_FILE_BYTES) return json({ error: kind === "voice" ? "That voice note is too long. Keep it under 2 minutes." : "That photo is too large." }, 400);
    const r = await saveFile(env, { companyId, jobId, kind, file, by: "customer", note: kind === "voice" ? "Voice note from the customer" : "Added by the customer" });
    if (!r.ok) return json({ error: r.status === 413 ? "Your painter's storage is full. Please call or email them instead." : r.error }, r.status);
    await addJobEvent(env, companyId, jobId, "note", kind === "voice" ? "The customer sent a voice note from their project page." : "The customer added a photo from their project page.");
    await tellPainter(env, companyId, jobId, kind === "voice" ? "a voice note" : "photos");
    return json({ ok: true, id: r.id, left: Math.max(0, ADD_LIMITS[kind] - n - 1) });
  }

  if (request.method === "POST" && action === "note") {
    if (!(await burst())) return json({ error: "Too many messages at once. Please wait a few minutes." }, 429);
    const b: any = await request.json().catch(() => null);
    const text = cleanNote(b?.text);
    if (!text) return json({ error: "Please write your note first." }, 400);
    const full = limitMessage("note", await countNotes(env, companyId, jobId));
    if (full) return json({ error: full }, 400);
    await addJobEvent(env, companyId, jobId, "note", `Customer note: ${text}`);
    await tellPainter(env, companyId, jobId, "a note", text);
    return json({ ok: true });
  }

  if (!parts[2] || parts[2] !== "video") return null;
  if (!env.FILES) return json({ error: "File storage is not available yet." }, 503);

  if (request.method === "POST" && action === "video/start") {
    if (!(await burst())) return json({ error: "Too many uploads at once. Please wait a few minutes." }, 429);
    const b: any = await request.json().catch(() => null);
    const size = Number(b?.size);
    const type = baseMime(String(b?.type ?? ""));
    if (mediaKind(type) !== "video") return json({ error: "Please choose a video (MP4 or MOV)." }, 400);
    if (!(size > 0)) return json({ error: "Please choose a video." }, 400);
    if (size > VIDEO_MAX_BYTES) return json({ error: `That video is too large. Please send one under ${VIDEO_MAX_SECONDS} seconds.` }, 400);
    const full = limitMessage("video", await countKind(env, companyId, jobId, "video"));
    if (full) return json({ error: full }, 400);
    const plan = await companyPlan(env, companyId);
    const used = await storageUsed(env, companyId);
    if (used + size > storageLimitFor(plan)) return json({ error: "Your painter's storage is full. Please call or email them instead." }, 413);
    const key = `co/${companyId}/${jobId}/v${randomToken().slice(0, 24)}.${MEDIA_MIMES[type]}`;
    const up = await env.FILES.createMultipartUpload(key, { httpMetadata: { contentType: type } });
    return json({ key, uploadId: up.uploadId, partBytes: PART_BYTES });
  }

  if (request.method === "PUT" && action === "video/part") {
    const u = new URL(request.url);
    const key = u.searchParams.get("k") ?? "";
    const uploadId = u.searchParams.get("u") ?? "";
    const n = Number(u.searchParams.get("n"));
    const most = Math.ceil(VIDEO_MAX_BYTES / PART_BYTES);
    if (!ownsKey(key, companyId, jobId) || !uploadId || !Number.isInteger(n) || n < 1 || n > most) return json({ error: "Invalid request." }, 400);
    const len = Number(request.headers.get("content-length") ?? "0");
    if (len > PART_BYTES || !request.body) return json({ error: "Invalid request." }, 400);
    const body = await request.arrayBuffer();
    if (body.byteLength < 1 || body.byteLength > PART_BYTES) return json({ error: "Invalid request." }, 400);
    const part = await env.FILES.resumeMultipartUpload(key, uploadId).uploadPart(n, body);
    return json({ etag: part.etag });
  }

  if (request.method === "POST" && (action === "video/done" || action === "video/abort")) {
    const b: any = await request.json().catch(() => null);
    const key = String(b?.key ?? "");
    const uploadId = String(b?.uploadId ?? "");
    if (!ownsKey(key, companyId, jobId) || !uploadId) return json({ error: "Invalid request." }, 400);
    const mp = env.FILES.resumeMultipartUpload(key, uploadId);
    if (action === "video/abort") {
      await mp.abort().catch(() => undefined);
      return json({ ok: true });
    }
    const list: { partNumber: number; etag: string }[] = (Array.isArray(b?.parts) ? b.parts : []).map((p: any) => ({ partNumber: Number(p?.n), etag: String(p?.etag ?? "") })).filter((p: { partNumber: number; etag: string }) => Number.isInteger(p.partNumber) && p.partNumber > 0 && p.etag);
    if (!list.length) return json({ error: "Invalid request." }, 400);
    const full = limitMessage("video", await countKind(env, companyId, jobId, "video"));
    if (full) {
      await mp.abort().catch(() => undefined);
      return json({ error: full }, 400);
    }
    const obj = await mp.complete(list);
    if (obj.size > VIDEO_MAX_BYTES) {
      await env.FILES.delete(key).catch(() => undefined);
      return json({ error: `That video is too large. Please send one under ${VIDEO_MAX_SECONDS} seconds.` }, 400);
    }
    const type = baseMime(String(b?.type ?? "video/mp4"));
    const id = await recordFile(env, { companyId, jobId, kind: "video", key, name: `video.${MEDIA_MIMES[type] ?? "mp4"}`, mime: mediaKind(type) === "video" ? type : "video/mp4", bytes: obj.size, by: "customer", note: "Video from the customer" });
    await addJobEvent(env, companyId, jobId, "note", "The customer sent a video from their project page.");
    await tellPainter(env, companyId, jobId, "a video");
    return json({ ok: true, id });
  }
  return null;
}

