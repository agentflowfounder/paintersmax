# CLAUDE.md: rules for every Claude Code session in this repo

Repo: `paintersmax` (the product). Part of AgentFlow HQ: Agent Flow sells, PaintersMax is the product.
Owner: Rogelio "Leo" Rios. He is a painter learning software: talk plainly, short steps, exact clicks.
Read first: STATUS.md in the AgentFlow HQ project, then this file. Prices: PRICING.md. Past decisions: DECISIONS.md.
Marks: **Verified** = checked in this repo on 2026-12-13. **Inferred** = from project notes, not checked live.

## Workflow (every change)
1. Work on a temporary branch, never on `main`.
2. `npm test` and `npm run typecheck` must both be green before you ask for review.
3. Open a PR. Give Leo the stable preview link: `https://pr-<number>-paintersmax-site.agentflowfounder.workers.dev`
   (posted by `.github/workflows/preview.yml`). Old preview links freeze on old builds; always share the stable one.
4. Merge only when Leo says so ("merge"). Push to `main` deploys paintersmax.app (Inferred).
5. Nothing is done until it is live, tested on a phone, and written in STATUS.md.

## Database and deploy
- No production migration until Leo types **"run it"**. Then `npm run db:remote` or the D1 console.
- Every new migration also goes to the preview DB `paintersmax-db-preview` (test data, no approval needed).
- Prefer new data in `app_settings` JSON blobs (`src/kv.ts`, `updateBlob` is compare-and-swap); they need no migration.
- Never turn on Cloudflare "Builds for Preview branches": it builds against the live database.
- One host (Cloudflare), one email sender (Resend). No new platform or service without a numbered decision in DECISIONS.md.

## Hard rules
- No secrets in code, chat or docs. Keys live only in Cloudflare secrets. Keep `keep_vars: true` in `wrangler.jsonc`.
- Never store bank, routing, card, Social Security or tax ID numbers. Payment refs are a check number or last 4 (`src/payments.ts`).
- The AI never sets prices; code calculates every number, AI only writes words. Prices come only from PRICING.md.
  Never invent a price, partner term or add-on price: ask Leo, and mark proposals ⚠.
- Current plan names only: **Local Pro, Contractor, Commercial** (code names `launch`, `grow`, `signature`).
  Retired: Launch / Grow / Signature as shown names, "Basic and Pro", $99/$199/$349 monthly, $299 setup.
- Write "Agent Flow", never "Agent Flow LLC" (no LLC is filed yet).
- Dates stored `YYYY-MM-DD`, shown `MM/DD/YYYY`.
- Plain-language UI. One language per screen (English or Spanish, never side by side). Spanish uses "usted"
  and the app's own words (presupuesto, cotización, Pintor fundador).
- Full links in every message (`https://paintersmax.app/admin`, not `/admin`).
- AI images are labeled "Sample photo" until swapped for the client's real photos.
- Never store Google Places content (photos, reviews). Link to it or use the owner's own photos.
- Client sites use one-level subdomains only: `<slug>.paintersmax.app` (two levels break Cloudflare free SSL).
- Legal pages (terms, privacy, agreement) are plain statements of how we operate, written from approved facts and
  decisions (D29, Leo). No "not reviewed by an attorney" lines. Attorney review is optional and later.
  Keep "not legal advice" notes on templates painters use for their own customers (contracts, warranties).
- No claims like "best", "#1", "guaranteed", "licensed". No fake reviews. Facts come from Leo.
- Don't block setup choices by plan; protect cost with credits, page caps, rate limits and review before publish.
- dfwpainters.pro is a labeled sample: never present its demo facts as a real company's claims.

## Agent Flow link-up (approved architecture)
- Every "Start" button on agentflowllc.com goes to `https://paintersmax.app/start?src=agentflow`.
- Demo sites are draft PaintersMax sites made by Agent Flow staff, tagged `src=agentflow`, shared by a private
  noindex preview link, then claimed by the owner into a Free account with Booked by Spring credits.
- Payments go through PaintersMax Stripe. Plans use app checkout; Agent Flow add-ons use Stripe payment links
  until the Agency view exists.

## Repo map (Verified 2026-12-13, main at 3d9b4a4)
| Path | What it is |
| --- | --- |
| `wrangler.jsonc` | One Worker `paintersmax-site`; D1 `paintersmax-db`; R2 `paintersmax-files`; cron every 5 min; `previews` block uses `paintersmax-db-preview` and `paintersmax-files-preview` |
| `src/index.ts` | The router for everything (large; split by area when you touch it) |
| `src/*.ts` | About 140 feature modules, one per feature (`subscriptions.ts`, `credits.ts`, `growth.ts`, `stripe*`, `pricing.ts`, `ai.ts`, `assistant.ts`, `payments.ts`, ...) |
| `public/` | Static pages, vanilla JS, no framework. Menu `public/nav.js`, language strings `public/i18n.js` |
| `test/*.test.ts` | Node's built-in test runner. `npm test` (570 passing per the 2026-12-13 handoff) |
| `migrations/` | D1 schema, `0001` to `0016` |
| `templates/` | Client website templates (`sunset-sand`, shared parts) |
| `tools/` | Site build script and helpers |
| `.github/workflows/preview.yml` | PR preview build: runs tests + typecheck, then `wrangler preview`, comments the link |

Commands: `npm test`, `npm run typecheck`, `npm run dev`, `npm run db:local`, `npm run db:remote` (only after "run it").

## Known state (Inferred from notes; confirm before relying on it)
- Stripe is sandbox only; live keys and webhook events are a Leo dashboard step.
- Wildcard DNS for `*.paintersmax.app` was missing on 2026-11-22.
- Customer texts (Twilio) are built but off (`TEXTS_ON`) until A2P approval.
- Email footer address is a placeholder until the LLC is filed.
- `AI_KILL_SWITCH=1` stops all AI calls. `gpt-4.1-mini` retires 2027-01-14 and must be replaced.

## How to report to Leo
Start with the outcome in plain words. Then: what changed, how to test it on a phone, the updated STATUS.md
lines, and 2 to 4 concrete suggestions. New ideas go to the STATUS.md parking lot, not into the current work.
