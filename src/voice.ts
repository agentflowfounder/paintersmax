import { getSessionUser } from "./auth.ts";
import { logAiCall } from "./ailog.ts";
import { clientIp } from "./guard.ts";
import { readSettings } from "./settings.ts";
import type { Env } from "./types.ts";
import { dailyCap, normalizePlan, trialDaysLeft, type Plan } from "./usage.ts";

/**
 * AI voices by plan (D50-D53, voice plan https://claude.ai/artifact/UKwAN4LoDhx422Upcx2HxB).
 *  device  = the visitor's own browser voice (public/speak.js), free.        Free plan.
 *  natural = Cloudflare Workers AI (Deepgram Aura-2), English and Spanish.     Local Pro.
 *  premium = ElevenLabs v4 voices (through fal for now, FAL_KEY).              Contractor.
 *  own     = the owner's own cloned voice (live mic only, D53) - coming next; plays premium until then. Commercial.
 * Every new account gets ALL levels during its 30-day start-up trial (Rogelio 12/15: try everything, then upgrade).
 * Safety (D53): the voice only reads the site's own lines (lineAllowed); each line is made once, saved in R2 and replayed;
 * caps per company and per visitor; AI_KILL_SWITCH=1 or VOICE_OFF=1 turns every paid voice off (back to the device voice).
 */
export type VoiceLevel = "device" | "natural" | "premium" | "own";
export const LEVEL_ORDER: VoiceLevel[] = ["device", "natural", "premium", "own"];
export const LEVEL_BY_PLAN: Record<Plan, VoiceLevel> = { free: "device", starter: "natural", basic: "premium", pro: "own" };

export const LEVELS: { level: VoiceLevel; title: string; plan: string; what: string }[] = [
  { level: "device", title: "Phone voice", plan: "Free", what: "The voice built into the visitor's phone or computer. We pick the most natural one it has." },
  { level: "natural", title: "Natural AI voice", plan: "Local Pro", what: "A clear, human-sounding AI voice in English and Spanish." },
  { level: "premium", title: "Premium voice", plan: "Contractor", what: "Our most lifelike voices (ElevenLabs). Pick the one that fits your company." },
  { level: "own", title: "Your own voice", plan: "Commercial", what: "Your site speaks in your own voice, recorded live with your phone's mic. Coming next." },
];

export interface Voice { id: string; name: string; level: VoiceLevel; note: string }
export const VOICES: Voice[] = [
  { id: "aura:thalia", name: "Thalia", level: "natural", note: "Warm, friendly" },
  { id: "aura:orion", name: "Orion", level: "natural", note: "Calm, steady" },
  { id: "el:Sarah", name: "Sarah", level: "premium", note: "Warm and clear" },
  { id: "el:Brian", name: "Brian", level: "premium", note: "Deep and steady" },
  { id: "el:Jessica", name: "Jessica", level: "premium", note: "Bright and upbeat" },
  { id: "el:Will", name: "Will", level: "premium", note: "Relaxed and friendly" },
];
// Spanish speakers for the Cloudflare voice (ElevenLabs voices speak Spanish themselves).
const AURA_ES: Record<string, string> = { thalia: "carina", orion: "javier" };

export const isVoiceId = (v: unknown): v is string => typeof v === "string" && VOICES.some((x) => x.id === v);
export const atLeast = (have: VoiceLevel, need: VoiceLevel) => LEVEL_ORDER.indexOf(have) >= LEVEL_ORDER.indexOf(need);

export interface VoiceAccess { level: VoiceLevel; planLevel: VoiceLevel; trial: boolean; trialDaysLeft: number }
/** What a company may use now: its plan's level, or every level while its start-up trial lasts. */
export function voiceAccess(company: { plan: string; createdAt?: string | null }, now = Date.now()): VoiceAccess {
  const planLevel = LEVEL_BY_PLAN[normalizePlan(company.plan)];
  const left = trialDaysLeft(company, now);
  return left > 0 ? { level: "own", planLevel, trial: true, trialDaysLeft: left } : { level: planLevel, planLevel, trial: false, trialDaysLeft: 0 };
}

/** The voice that speaks: the painter's pick if their level allows it, else the best default for their level. */
export function pickVoice(chosen: string | undefined, level: VoiceLevel): Voice | null {
  if (level === "device") return null;
  const pick = VOICES.find((v) => v.id === chosen);
  if (pick && atLeast(level, pick.level)) return pick;
  return VOICES.find((v) => v.id === (atLeast(level, "premium") ? "el:Sarah" : "aura:thalia")) ?? null;
}

const squash = (s: string) => s.replace(/\s+/g, " ").trim();
/**
 * D53 "no type-anything box": a line may be spoken only if it is the painter's own welcome line, or if every part of it
 * (split around the company name) is written in the estimate form's own page. Price ranges and other changing words are
 * refused, so the page reads those with the phone voice instead.
 */
export function lineAllowed(text: string, ctx: { template: string; name: string; welcome?: string; defaultWelcome: string }): boolean {
  const t = squash(text);
  if (!t || t.length > 400) return false;
  if (t === squash(ctx.welcome ?? "") || t === squash(ctx.defaultWelcome)) return true;
  const tpl = squash(ctx.template);
  const name = squash(ctx.name);
  const parts = name ? t.split(name) : [t];
  return parts.every((p) => p === "" || tpl.includes(p));
}

async function sha(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
}

/** Makes speech for one line. Returns mp3 bytes, or null if the provider is not set up or fails. */
export async function synthesize(env: Env, voice: Voice, text: string, lang: "en" | "es", f: typeof fetch = fetch): Promise<ArrayBuffer | null> {
  const t0 = Date.now();
  let out: ArrayBuffer | null = null;
  let model = "";
  try {
    if (voice.id.startsWith("aura:")) {
      if (!env.AI) return null;
      const speaker = voice.id.slice(5);
      model = lang === "es" ? "@cf/deepgram/aura-2-es" : "@cf/deepgram/aura-2-en";
      const r: any = await env.AI.run(model, { text, speaker: lang === "es" ? AURA_ES[speaker] ?? "carina" : speaker, encoding: "mp3" });
      out = r instanceof ArrayBuffer ? r : await new Response(r).arrayBuffer();
    } else if (voice.id.startsWith("el:")) {
      if (!env.FAL_KEY) return null;
      model = "elevenlabs/tts/eleven-v4";
      const r = await f(`https://fal.run/${model}`, {
        method: "POST",
        headers: { authorization: `Key ${env.FAL_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({ text, voice: voice.id.slice(3), language_code: lang }),
      });
      if (!r.ok) throw new Error(`fal ${r.status}`);
      const j: any = await r.json();
      const url = j?.audio?.url;
      if (typeof url !== "string" || !/^https:\/\/[a-z0-9.-]*fal\.media\//.test(url)) throw new Error("no audio url");
      const a = await f(url);
      if (!a.ok) throw new Error(`audio ${a.status}`);
      out = await a.arrayBuffer();
    }
  } catch (err) {
    console.error("voice synth failed", voice.id, String(err));
    out = null;
  }
  // Characters are logged as "tokens in" so Admin > AI health prices them per character (AI_PRICES in ailog.ts).
  if (model) await logAiCall(env, { tool: "voice", model: model.split("/").pop() || model, ms: Date.now() - t0, tokensIn: text.length, tokensOut: 0, ok: !!out });
  return out && out.byteLength > 200 ? out : null;
}

/** Starting caps (⚠ to review against the cost log): new lines made per company per day, and per visitor per day. Saved lines replay free. */
export const NEW_LINES_PER_COMPANY_DAY = 150;
export const NEW_LINES_PER_VISITOR_DAY = 25;
export const SAMPLES_PER_COMPANY_DAY = 20;

const audio = (buf: ArrayBuffer | ReadableStream, label: string) =>
  new Response(buf, { headers: { "content-type": "audio/mpeg", "cache-control": "public, max-age=604800", "x-voice": label } });
const none = () => new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
const voiceOff = (env: Env) => env.AI_KILL_SWITCH === "1" || env.VOICE_OFF === "1";

async function cached(env: Env, key: string, make: () => Promise<ArrayBuffer | null>, label: string, canMake: () => Promise<boolean>): Promise<Response> {
  if (!env.FILES) return none();
  const hit = await env.FILES.get(key).catch(() => null);
  if (hit) return audio(hit.body, label);
  if (!(await canMake())) return none();
  const buf = await make();
  if (!buf) return none();
  await env.FILES.put(key, buf, { httpMetadata: { contentType: "audio/mpeg" } }).catch(() => {});
  return audio(buf, label);
}

/**
 * GET /api/voice/line?c=<slug>&lang=en&t=<line>  (public, used by the estimate form)
 * 200 = mp3 to play. 204 = use the phone voice (Free plan, line not allowed, cap reached, voice off, provider down).
 */
export async function handleVoiceLine(request: Request, env: Env): Promise<Response> {
  if (voiceOff(env)) return none();
  const u = new URL(request.url);
  const slug = (u.searchParams.get("c") ?? "").slice(0, 80);
  const text = squash(u.searchParams.get("t") ?? "");
  const lang = u.searchParams.get("lang") === "es" ? "es" : "en";
  if (!slug || !text) return none();
  const c = await env.DB.prepare("SELECT id, name, plan, created_at AS createdAt, settings FROM companies WHERE slug = ?")
    .bind(slug)
    .first<{ id: number; name: string; plan: string; createdAt: string | null; settings: string }>();
  if (!c) return none();
  const access = voiceAccess(c);
  const s = readSettings(c.settings);
  const voice = pickVoice(s.voice, access.level);
  if (!voice) return none();
  const tpl = await env.ASSETS.fetch(new URL("/q-template.html", request.url)).then((r) => r.text()).catch(() => "");
  const defaultWelcome = `Hi, thanks for stopping by ${c.name}. A few quick questions and you will see a price range right away.`;
  if (!lineAllowed(text, { template: tpl, name: c.name, welcome: s.formWelcome, defaultWelcome })) return none();
  const key = `voice/lines/${voice.id.replace(":", "-")}/${lang}/${await sha(text)}.mp3`;
  return cached(env, key, () => synthesize(env, voice, text, lang), `${voice.name} (AI voice)`, async () =>
    (await dailyCap(env, c.id, "voice_line", NEW_LINES_PER_COMPANY_DAY)) && (await dailyCap(env, c.id, `voice_v:${clientIp(request).slice(0, 45)}`, NEW_LINES_PER_VISITOR_DAY)));
}

export const SAMPLE_LINE = {
  en: "Hi, thanks for stopping by. Picking colors can feel like a lot, so take your time. We're here to help.",
  es: "Hola, gracias por visitarnos. Escoger colores puede ser mucho, así que tómese su tiempo. Estamos aquí para ayudarle.",
};

/** GET /api/voice/sample?v=<voice id>&lang=en  (signed in) - every painter can hear every voice, so they know what an upgrade sounds like. */
export async function handleVoiceSample(request: Request, env: Env): Promise<Response> {
  const user = await getSessionUser(env, request);
  if (!user) return new Response(JSON.stringify({ error: "Not signed in." }), { status: 401, headers: { "content-type": "application/json" } });
  if (voiceOff(env)) return none();
  const u = new URL(request.url);
  const voice = VOICES.find((v) => v.id === u.searchParams.get("v"));
  const lang = u.searchParams.get("lang") === "es" ? "es" : "en";
  if (!voice) return none();
  const key = `voice/samples/${voice.id.replace(":", "-")}-${lang}-v1.mp3`;
  return cached(env, key, () => synthesize(env, voice, SAMPLE_LINE[lang], lang), voice.name, () => dailyCap(env, user.companyId, "voice_sample", SAMPLES_PER_COMPANY_DAY));
}

/**
 * GET /api/voice/plan (signed in): the painter's voice level, trial days, every level and voice (with locks), and their pick.
 * POST {voice} saves the pick (any voice may be saved; it plays only while their plan or trial includes it).
 */
export async function handleVoicePlan(request: Request, env: Env): Promise<Response> {
  const user = await getSessionUser(env, request);
  const j = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  if (!user) return j({ error: "Not signed in." }, 401);
  const c = await env.DB.prepare("SELECT plan, created_at AS createdAt, settings FROM companies WHERE id = ?")
    .bind(user.companyId)
    .first<{ plan: string; createdAt: string | null; settings: string }>();
  if (!c) return j({ error: "Not found." }, 404);
  if (request.method === "POST") {
    const body: any = await request.json().catch(() => null);
    if (!isVoiceId(body?.voice)) return j({ error: "Pick one of the voices in the list." }, 400);
    const s = readSettings(c.settings);
    s.voice = body.voice;
    await env.DB.prepare("UPDATE companies SET settings = ? WHERE id = ?").bind(JSON.stringify(s), user.companyId).run();
    return j({ ok: true, voice: body.voice });
  }
  const access = voiceAccess(c);
  const chosen = pickVoice(readSettings(c.settings).voice, access.level);
  return j({
    ...access,
    voiceOff: voiceOff(env),
    chosen: chosen?.id ?? null,
    levels: LEVELS.map((l) => ({ ...l, open: atLeast(access.level, l.level), inPlan: atLeast(access.planLevel, l.level) })),
    voices: VOICES.map((v) => ({ ...v, open: atLeast(access.level, v.level), inPlan: atLeast(access.planLevel, v.level) })),
  });
}
