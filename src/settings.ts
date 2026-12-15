import { parseYouTube } from "./ytcore.ts";
import type { JobType } from "./types.ts";

/** Per-company options stored as JSON in companies.settings. Everything is optional. */
export interface CompanySettings {
  brandColor?: string; // "#RRGGBB"
  logoUrl?: string; // https URL
  tagline?: string;
  /** The estimate form's look (2026-12-13): a background photo (one of the painter's own site photos, or an https link), */
  formBg?: string;
  /** a welcome video (YouTube id; the painter films it on their phone and uploads it unlisted), */
  formVideo?: string;
  /** and a short welcome line the assistant says first. */
  formWelcome?: string;
  /** The AI voice the painter picked (src/voice.ts VOICES id, e.g. "el:Sarah"). Their plan decides if it plays. */
  voice?: string;
  /** Price per sq ft: [low, high] for each job type. Missing types use the platform defaults. */
  rates?: Partial<Record<JobType, [number, number]>>;
}

const JOB_TYPES: JobType[] = ["interior", "exterior", "both", "commercial", "multifamily"];

/** Reads stored JSON safely. Bad or missing data gives an empty object. */
export function readSettings(raw: unknown): CompanySettings {
  try {
    const j = typeof raw === "string" ? JSON.parse(raw) : raw;
    return j && typeof j === "object" ? sanitize(j) : {};
  } catch {
    return {};
  }
}

/** Keeps only valid values, so nothing unexpected is ever stored or shown on a public page. */
export function sanitize(input: any): CompanySettings {
  const out: CompanySettings = {};
  if (typeof input?.brandColor === "string" && /^#[0-9a-fA-F]{6}$/.test(input.brandColor)) out.brandColor = input.brandColor;
  if (typeof input?.logoUrl === "string" && /^https:\/\/[^\s"'<>]{3,300}$/.test(input.logoUrl)) out.logoUrl = input.logoUrl;
  if (typeof input?.tagline === "string" && input.tagline.trim()) out.tagline = input.tagline.trim().slice(0, 140);
  if (typeof input?.formBg === "string" && (/^\/site-photo\/\d{1,9}\/[a-f0-9]{12,32}$/.test(input.formBg) || /^https:\/\/[^\s"'<>()]{3,300}$/.test(input.formBg))) out.formBg = input.formBg;
  const yt = parseYouTube(input?.formVideo);
  if (yt) out.formVideo = yt.id;
  if (typeof input?.voice === "string" && /^(aura|el):[A-Za-z]{2,20}$/.test(input.voice)) out.voice = input.voice;
  if (typeof input?.formWelcome === "string" && input.formWelcome.trim()) out.formWelcome = input.formWelcome.replace(/\s+/g, " ").trim().slice(0, 200);
  if (input?.rates && typeof input.rates === "object") {
    const rates: NonNullable<CompanySettings["rates"]> = {};
    for (const t of JOB_TYPES) {
      const r = input.rates[t];
      if (Array.isArray(r) && r.length === 2) {
        const lo = Number(r[0]);
        const hi = Number(r[1]);
        if (Number.isFinite(lo) && Number.isFinite(hi) && lo >= 0.25 && hi <= 50 && lo <= hi) rates[t] = [lo, hi];
      }
    }
    if (Object.keys(rates).length) out.rates = rates;
  }
  return out;
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Fills the public quote page template for one company. */
/** A service page's own form look (sitebuilder pageFormLook): a muted looping YouTube background, the service picked first, and a "Sample photo" note for an AI background. */
export interface FormLook { bgVideo?: string; job?: string; sample?: boolean; phone?: string; email?: string }
const LOOK_JOBS = ["interior", "exterior", "both", "commercial", "multifamily"];

/** The painter's public phone and email, for the "call or email us" screens (limits reached, request already sent). */
function contactHtml(look: FormLook): string {
  const tel = (look.phone ?? "").replace(/[^\d+]/g, "");
  const mail = /^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i.test(look.email ?? "") ? look.email! : "";
  const parts = [tel.length >= 10 ? `<a class="btn" href="tel:${escapeHtml(tel)}">Call ${escapeHtml(look.phone!.slice(0, 30))}</a>` : "", mail ? `<a class="btn sec" href="mailto:${escapeHtml(mail)}">Email ${escapeHtml(mail)}</a>` : ""].filter(Boolean);
  return parts.join("");
}

export function renderQuotePage(template: string, c: { slug: string; name: string }, s: CompanySettings, proofUrl?: string | null, turnstileKey = "", look: FormLook = {}): string {
  const e = escapeHtml;
  const bgv = look.bgVideo && /^[A-Za-z0-9_-]{11}$/.test(look.bgVideo) ? look.bgVideo : "";
  const logo = s.logoUrl ? `<img class="logo" src="${e(s.logoUrl)}" alt="${e(c.name)}">` : "";
  return template
    .replaceAll("{{NAME}}", e(c.name))
    .replaceAll("{{SLUG}}", e(c.slug))
    .replaceAll("{{COLOR}}", s.brandColor ?? "#E8A33D")
    .replaceAll("{{LOGO}}", logo)
    .replaceAll("{{INSURED}}", proofUrl ? `<p class="insured">&#10003; Insured &middot; <a href="${e(proofUrl)}" target="_blank" rel="noopener">View proof of insurance</a></p>` : "")
    .replaceAll("{{BG}}", s.formBg ? `background-image:linear-gradient(rgba(15,27,45,.55),rgba(15,27,45,.55)),url('${e(s.formBg)}')` : "")
    .replaceAll("{{VIDEO}}", s.formVideo ? e(s.formVideo) : "")
    .replaceAll("{{WELCOME}}", e(s.formWelcome ?? `Hi, thanks for stopping by ${c.name}. A few quick questions and you will see a price range right away.`))
    .replaceAll("{{BGVIDEO}}", bgv ? `<div class="bgv" aria-hidden="true"><iframe tabindex="-1" title="" src="https://www.youtube-nocookie.com/embed/${bgv}?autoplay=1&amp;mute=1&amp;loop=1&amp;playlist=${bgv}&amp;controls=0&amp;playsinline=1&amp;rel=0&amp;disablekb=1" allow="autoplay; encrypted-media"></iframe></div>` : "")
    .replaceAll("{{CONTACT}}", contactHtml(look))
    .replaceAll("{{JOB}}", look.job && LOOK_JOBS.includes(look.job) ? look.job : "")
    .replaceAll("{{SAMPLE}}", look.sample && s.formBg ? `<p class="sample">Sample photo</p>` : "")
    .replaceAll("{{TURNSTILE}}", /^[\w-]{10,100}$/.test(turnstileKey) ? turnstileKey : "")
    .replaceAll("{{TAGLINE}}", e(s.tagline ?? "Tell us about the job and see a price range in seconds. Add photos for a more accurate estimate."));
}

/** Names that must never be a client's address (they are ours, or look official). */
export const RESERVED_SLUGS = new Set([
  "www", "app", "api", "mail", "email", "smtp", "imap", "ftp", "admin", "root", "support", "help", "billing", "status", "docs", "blog", "news", "login", "signin", "signup", "start",
  "dashboard", "portal", "static", "assets", "cdn", "dev", "test", "staging", "demo", "security", "abuse", "postmaster", "hostmaster", "webmaster", "noreply", "no-reply", "info", "sales", "legal", "privacy", "terms", "paintersmax",
]);

/** For a host like "rivera-painting.paintersmax.app" returns "rivera-painting". Returns null for the main site, app., www. and any other host. */
export function tenantFromHost(hostname: string, base = "paintersmax.app"): string | null {
  const h = hostname.toLowerCase();
  if (!h.endsWith("." + base)) return null;
  const label = h.slice(0, -(base.length + 1));
  if (!/^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$/.test(label) || RESERVED_SLUGS.has(label)) return null;
  return label;
}
