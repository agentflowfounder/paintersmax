import { adminActor } from "./adminroles.ts";
import type { Env } from "./types.ts";

/**
 * Keys and settings page (Rogelio 12/16/2026: "one page for each variable and secret that the tier subscriber is paying").
 * One card per Cloudflare variable, secret and storage the app uses: what it does, which plans use it, how it is billed,
 * where to set it, and whether it is set right now. A secret's value is NEVER sent: only "set" or "missing".
 * Prices are not written here (they live in the cost log, D43); the page says how each one is billed.
 */

export type KeyKind = "secret" | "variable" | "storage";
export interface KeyInfo {
  name: string;
  kind: KeyKind;
  group: "Money" | "Email and texts" | "AI" | "Google" | "Website and domains" | "Storage and tools" | "Safety switches";
  what: string;
  plans: string; // who uses what it powers
  billed: string; // how it costs money (no invented prices)
  where: string; // where Rogelio sets it
  needed: boolean; // the app is missing something important without it
  showValue?: boolean; // plain, non-secret settings may show their value
}

const CF_SECRET = "Cloudflare > Workers & Pages > paintersmax-site > Settings > Variables and Secrets > Add (type Secret)";
const CF_VAR = "wrangler.jsonc \"vars\" in the paintersmax repo (Claude changes it in a PR)";
const ALL = "Every account: Free, Local Pro, Contractor, Commercial";
const PAID = "Local Pro, Contractor, Commercial";
const AI_ALL = "AI tools on every plan, inside each plan's monthly limits and AI credits";

export const KEYS: KeyInfo[] = [
  { name: "STRIPE_SECRET_KEY", kind: "secret", group: "Money", what: "Takes payments: plan sign-ups, move-ups, credit top-ups and monthly credit allowances.", plans: PAID + " (anyone who pays)", billed: "Stripe keeps a fee from each card payment. No monthly fee.", where: CF_SECRET, needed: true },
  { name: "STRIPE_WEBHOOK_SECRET", kind: "secret", group: "Money", what: "Lets Stripe tell PaintersMax a payment went through, so the plan and credits turn on by themselves.", plans: PAID, billed: "Free.", where: CF_SECRET, needed: true },
  { name: "RESEND_API_KEY", kind: "secret", group: "Email and texts", what: "Sends every email: sign-in links, lead alerts, estimates, receipts, reminders.", plans: ALL, billed: "Resend plan, by emails sent per month.", where: CF_SECRET, needed: true },
  { name: "FROM_EMAIL", kind: "variable", group: "Email and texts", what: "The address emails come from.", plans: ALL, billed: "Free.", where: CF_VAR, needed: true, showValue: true },
  { name: "NOTIFY_EMAIL", kind: "variable", group: "Email and texts", what: "Where PaintersMax sends its own alerts (new sign-ups, call requests).", plans: "Master admin only", billed: "Free.", where: CF_VAR, needed: false, showValue: true },
  { name: "TWILIO_ACCOUNT_SID", kind: "secret", group: "Email and texts", what: "Customer text messages (built, off until A2P approval).", plans: PAID, billed: "Twilio, per text and per phone number each month.", where: CF_SECRET, needed: false },
  { name: "TWILIO_AUTH_TOKEN", kind: "secret", group: "Email and texts", what: "Password for the Twilio account above.", plans: PAID, billed: "Free.", where: CF_SECRET, needed: false },
  { name: "TWILIO_FROM", kind: "secret", group: "Email and texts", what: "The phone number texts come from.", plans: PAID, billed: "Twilio phone number, monthly.", where: CF_SECRET, needed: false },
  { name: "TEXTS_ON", kind: "variable", group: "Email and texts", what: "\"1\" turns customer texts on. Off by default.", plans: PAID, billed: "Free (the texts themselves cost money).", where: CF_VAR, needed: false, showValue: true },
  { name: "ANTHROPIC_API_KEY", kind: "secret", group: "AI", what: "Claude writes words: estimates, invoices, the assistant, website text.", plans: AI_ALL, billed: "Anthropic, per use (words in and out).", where: CF_SECRET, needed: true },
  { name: "OPENAI_API_KEY", kind: "secret", group: "AI", what: "ChatGPT for some text tools and the Color Studio color mentor.", plans: AI_ALL, billed: "OpenAI, per use.", where: CF_SECRET, needed: false },
  { name: "GEMINI_API_KEY", kind: "secret", group: "AI", what: "Google Gemini: reads documents and photos, color preview pictures, live talk.", plans: AI_ALL, billed: "Google AI, per use.", where: CF_SECRET, needed: true },
  { name: "FAL_KEY", kind: "secret", group: "AI", what: "fal.ai: website pictures, AI voices (ElevenLabs voices through fal).", plans: AI_ALL, billed: "fal credits, per picture, second of video or letters of voice.", where: CF_SECRET, needed: false },
  { name: "AI", kind: "storage", group: "AI", what: "Cloudflare Workers AI: the natural AI voice for Local Pro.", plans: "Local Pro (natural voice)", billed: "Cloudflare Workers AI, per use on the Cloudflare account.", where: "wrangler.jsonc ai (already set)", needed: false },
  { name: "MODEL_ANTHROPIC", kind: "variable", group: "AI", what: "Which Claude model writes the bigger texts.", plans: AI_ALL, billed: "Changes the per-use price.", where: CF_VAR, needed: false, showValue: true },
  { name: "MODEL_ANTHROPIC_FAST", kind: "variable", group: "AI", what: "The small Claude model for everyday text tools.", plans: AI_ALL, billed: "Changes the per-use price.", where: CF_VAR, needed: false, showValue: true },
  { name: "MODEL_OPENAI", kind: "variable", group: "AI", what: "Which ChatGPT model the text tools use. gpt-4.1-mini retires 01/14/2027 and must be replaced.", plans: AI_ALL, billed: "Changes the per-use price.", where: CF_VAR, needed: false, showValue: true },
  { name: "MODEL_OPENAI_MENTOR", kind: "variable", group: "AI", what: "The model behind the Color Studio color mentor.", plans: ALL + " (visitors on painters' websites)", billed: "Changes the per-use price.", where: CF_VAR, needed: false, showValue: true },
  { name: "MODEL_GEMINI", kind: "variable", group: "AI", what: "Which Gemini model reads documents and photos.", plans: AI_ALL, billed: "Changes the per-use price.", where: CF_VAR, needed: false, showValue: true },
  { name: "MODEL_GEMINI_IMAGE", kind: "variable", group: "AI", what: "The Gemini picture model for color previews.", plans: AI_ALL, billed: "Changes the per-use price.", where: CF_VAR, needed: false, showValue: true },
  { name: "GEMINI_LIVE_MODEL", kind: "variable", group: "AI", what: "The Gemini model for live talk.", plans: PAID, billed: "Changes the per-use price.", where: CF_VAR, needed: false, showValue: true },
  { name: "GEMINI_TRANSCRIBE_MODEL", kind: "variable", group: "AI", what: "The Gemini model that turns voice notes into text.", plans: AI_ALL, billed: "Changes the per-use price.", where: CF_VAR, needed: false, showValue: true },
  { name: "GOOGLE_MAPS_SERVER_KEY", kind: "secret", group: "Google", what: "Addresses, drive distance and weather for estimates and jobs.", plans: ALL, billed: "Google Maps Platform, per lookup (free monthly amount first).", where: CF_SECRET, needed: true },
  { name: "GOOGLE_MAPS_BROWSER_KEY", kind: "variable", group: "Google", what: "Address search box and maps on the page. Public by design, locked to our websites in Google Cloud.", plans: ALL, billed: "Google Maps Platform, per use.", where: CF_SECRET, needed: false },
  { name: "PLACES_DAILY_LIMIT", kind: "variable", group: "Google", what: "Address lookups allowed per company per day (default 150). Protects the Google bill.", plans: ALL, billed: "Free (it limits cost).", where: CF_VAR, needed: false, showValue: true },
  { name: "GOOGLE_CLIENT_ID", kind: "secret", group: "Google", what: "\"Sign in with Google\".", plans: ALL, billed: "Free.", where: CF_SECRET, needed: false },
  { name: "GOOGLE_CLIENT_SECRET", kind: "secret", group: "Google", what: "Password for \"Sign in with Google\".", plans: ALL, billed: "Free.", where: CF_SECRET, needed: false },
  { name: "YOUTUBE_API_KEY", kind: "secret", group: "Google", what: "Search YouTube when adding a video to a website. Playing a pasted video needs no key.", plans: PAID, billed: "Free (daily YouTube limit).", where: CF_SECRET, needed: false },
  { name: "TURNSTILE_SITE_KEY", kind: "secret", group: "Website and domains", what: "Bot check on the estimate form (public half).", plans: ALL + " (their estimate forms)", billed: "Free.", where: CF_SECRET, needed: false },
  { name: "TURNSTILE_SECRET", kind: "secret", group: "Website and domains", what: "Bot check on the estimate form (private half).", plans: ALL + " (their estimate forms)", billed: "Free.", where: CF_SECRET, needed: false },
  { name: "SITE_TOKEN", kind: "secret", group: "Website and domains", what: "Shared password client websites (like dfwpainters.pro) use to count AI use.", plans: PAID, billed: "Free.", where: CF_SECRET, needed: false },
  { name: "CF_REGISTRAR_TOKEN", kind: "secret", group: "Website and domains", what: "Search for website addresses in Admin (read only, no purchases).", plans: "Master admin; addresses go to paid plans", billed: "Search is free. Addresses cost what Cloudflare charges, no markup.", where: CF_SECRET, needed: false },
  { name: "CF_ACCOUNT_ID", kind: "secret", group: "Website and domains", what: "Which Cloudflare account the address search runs in.", plans: "Master admin", billed: "Free.", where: CF_SECRET, needed: false },
  { name: "FILES", kind: "storage", group: "Storage and tools", what: "Cloudflare R2: photos, videos, receipts, Media Studio files, logos. Each plan has its own storage size.", plans: ALL + " (0.5 / 2 / 10 / 50 GB)", billed: "Cloudflare R2, per GB stored each month (10 GB free). Downloads are free.", where: "wrangler.jsonc r2_buckets (already set)", needed: true },
  { name: "DB", kind: "storage", group: "Storage and tools", what: "Cloudflare D1: the database with every account, job and setting.", plans: ALL, billed: "Included in Workers Paid up to 5 GB.", where: "wrangler.jsonc d1_databases (already set)", needed: true },
  { name: "BROWSER", kind: "storage", group: "Storage and tools", what: "Turns estimates, invoices and contracts into real PDF files.", plans: ALL, billed: "Cloudflare Browser Rendering, part of Workers Paid.", where: "wrangler.jsonc browser (already set)", needed: false },
  { name: "AI_KILL_SWITCH", kind: "variable", group: "Safety switches", what: "\"1\" stops every AI call at once (if a bill runs away).", plans: ALL, billed: "Free (it stops cost).", where: CF_VAR + ", or Cloudflare Variables for a fast stop", needed: false, showValue: true },
  { name: "VOICE_OFF", kind: "variable", group: "Safety switches", what: "\"1\" turns every paid AI voice off. The phone's own voice keeps working.", plans: PAID, billed: "Free (it stops cost).", where: CF_VAR + ", or Cloudflare Variables for a fast stop", needed: false, showValue: true },
];

/** What the page may send for one key. Secrets: only whether they are set. */
export function keyStatus(env: Record<string, unknown>, k: KeyInfo): { set: boolean; value?: string } {
  const v = env[k.name];
  const set = k.kind === "storage" ? !!v : typeof v === "string" ? v.trim() !== "" : !!v;
  if (k.showValue && k.kind === "variable" && typeof v === "string") return { set, value: v.slice(0, 80) };
  return { set };
}

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** GET /api/admin/keys: master admin only. */
export async function handleKeysPage(request: Request, env: Env): Promise<Response> {
  const actor = await adminActor(env, request);
  if (!actor) return json({ error: "Not found." }, 404);
  const e = env as unknown as Record<string, unknown>;
  const keys = KEYS.map((k) => ({ ...k, ...keyStatus(e, k) }));
  const missing = keys.filter((k) => k.needed && !k.set).map((k) => k.name);
  return json({ keys, missing });
}
