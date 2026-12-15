export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  BROWSER?: Fetcher;
  FILES?: R2Bucket; // optional: where painters keep the original of their insurance policy
  TEXTS_ON?: string; // "1" turns customer texts on (off by default)
  TWILIO_ACCOUNT_SID?: string;
  TWILIO_AUTH_TOKEN?: string;
  TWILIO_FROM?: string;
  PLACES_DAILY_LIMIT?: string; // Google address lookups per company per day (default 150)
  PLACES_API_BASE?: string; // tests only: a mock for Google Places
  GEMINI_API_BASE?: string; // tests only: points the document reader at a mock server
  // Secrets (set in Cloudflare: Settings -> Variables and Secrets). All optional: missing = demo mode.
  ANTHROPIC_API_KEY?: string;
  /** fal.ai key for the website image tool. A Cloudflare secret; never stored in the code. */
  FAL_KEY?: string;
  AI?: Ai; // Cloudflare Workers AI (natural voice for Local Pro, src/voice.ts)
  VOICE_OFF?: string; // "1" turns every paid AI voice off; the phone voice keeps working (D52 switch)
  YOUTUBE_API_KEY?: string; // secret: YouTube Data API v3 (search only; playing a pasted video needs no key)
  OPENAI_API_KEY?: string;
  GEMINI_API_KEY?: string;
  GEMINI_LIVE_MODEL?: string;
  GEMINI_TRANSCRIBE_MODEL?: string;
  RESEND_API_KEY?: string;
  // Plain variables (wrangler.jsonc "vars")
  NOTIFY_EMAIL?: string;
  FROM_EMAIL?: string;
  MODEL_ANTHROPIC?: string;
  MODEL_ANTHROPIC_FAST?: string; // the small Claude model for everyday text tools (default claude-haiku-5-5)
  ANTHROPIC_API_BASE?: string; // tests and local runs can point this at a mock
  MODEL_OPENAI?: string;
  /** Color mentor model (src/colormentor.ts); default gpt-6-luna. */
  MODEL_OPENAI_MENTOR?: string;
  /** Test override for the OpenAI address. */
  OPENAI_API_BASE?: string;
  MODEL_GEMINI?: string;
  MODEL_GEMINI_IMAGE?: string; // optional: the Gemini image model for color previews (tried first)
  SITE_TOKEN?: string; // shared secret that client websites send to /api/usage/consume
  AI_KILL_SWITCH?: string; // set to "1" to stop all metered AI features at once
  STRIPE_SECRET_KEY?: string; // sk_test_... while testing; secret, never in the repo
  STRIPE_WEBHOOK_SECRET?: string; // whsec_... from the Stripe webhook endpoint; secret
  GOOGLE_MAPS_BROWSER_KEY?: string; // public by design; locked to our websites in Google Cloud
  /** Cloudflare Turnstile bot check on the estimate form (D49). Site key is public; the secret is a Cloudflare secret. Unset = off. */
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
  GOOGLE_MAPS_SERVER_KEY?: string; // secret: geocoding and weather, never sent to a browser
  GOOGLE_CLIENT_ID?: string; // from Google Cloud Console (OAuth client)
  GOOGLE_CLIENT_SECRET?: string; // secret, never in the repo
  GOOGLE_REDIRECT_BASE?: string; // canonical site address, default https://paintersmax.app
  GOOGLE_TOKEN_URL?: string; // local testing only
  DEV_LOG_LINKS?: string; // local development only
  CF_REGISTRAR_TOKEN?: string; // secret: Cloudflare API token with "Registrar Domains Read" only (domain search, D42)
  CF_ACCOUNT_ID?: string; // secret: the Cloudflare account the domain search runs in
  CF_API_BASE?: string; // tests only: a mock for the Cloudflare API
  PREVIEW_SIGNIN?: string; // "1" on branch previews only: show the sign-in link on the page because previews send no email
}

export type JobType = "interior" | "exterior" | "both" | "commercial" | "multifamily";
export type Provider = "gemini" | "openai" | "anthropic";

export interface QuoteRequest {
  name: string;
  email: string;
  phone?: string;
  zip?: string;
  jobType: JobType;
  sqft: number;
  details?: string;
  photoUrls?: string[];
  /** Customer photos as base64 (no data: prefix), already resized by the website. */
  photos?: { mime: string; data: string }[];
  companySlug: string;
}
