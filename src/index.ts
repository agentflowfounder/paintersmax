import { handleExplain } from "./explain.ts";
import { handleQuoteFormAdmin } from "./quoteformadmin.ts";
import { handleQuoteProgress } from "./quotelive.ts";
import { BLOCK_TEXT, checkQuote, cleanAnswers, logActivity, sizeFlag, turnstileOk } from "./quoteguard.ts";
import { driveFrom, driveText, homeBase } from "./drive.ts";
import { showcaseAllows, SHOWCASE_BUSY } from "./showcase.ts";
import { closedRobots, isMarketingHost, NOINDEX, isOpenSite, isPreviewHost, marketingRobots, publishedRobots, robotsResponse, tenantFacts, withNoindex } from "./crawl.ts";
import { coverageLine } from "./insurance.ts";
import { geminiModel } from "./gemini.ts";
import { handleHome } from "./home.ts";
import { coiLink, handleInsurance, handlePublicInsurance, sendInsuranceReminders, showsCustomers } from "./insurance.ts";
import { handlePublicTicker } from "./ticker.ts";
import { handleEsign, handleSign } from "./esign.ts";
import { writeSummary } from "./ai.ts";
import { ownerBriefText, writeBrief } from "./brief.ts";
import { addJobEvent, ensureCustomerAndJob, tradeFor } from "./crm.ts";
import { cleanRequest } from "./fieldnotes.ts";
import { handleAdmin } from "./admin.ts";
import { handleAuthConfig, handleGoogleCallback, handleGoogleStart } from "./google.ts";
import { handleBilling, handleCheckout, handleStripeWebhook } from "./stripe.ts";
import { handleStripeCheck } from "./stripecheck.ts";
import { handleAssistant, handleBidTools, handleContract, handleDoc, handleJobDoc, handleJobNote, handleEstimate, handleJob, handleJobs, handleLang, handleProfile, handleRateCard } from "./wizard-api.ts";
import { handleAddress } from "./address.ts";
import { handleVoiceSession } from "./voicesession.ts";
import { handleAskChats } from "./askhistory.ts";
import { handleJobReport } from "./jobreport.ts";
import { handleBidCheck, handleCompareJobs } from "./bidcheck.ts";
import { handleJobSummaryApi, handleJobSummaryFile } from "./jobsummary.ts";
import { handleVendors } from "./vendors.ts";
import { handleWordList } from "./wordlist.ts";
import { handleSamples } from "./samples.ts";
import { syncTierDemos } from "./tierdemos.ts";
import { adminActor } from "./adminroles.ts";
import { endSession, getSessionUser, hasSessionCookie, peekLoginLink, pickLang, requestLoginLink, signInLinkPage, verifyLoginLink } from "./auth.ts";
import { clientIp, crossSiteWrite, visitorKey } from "./guard.ts";
import { companyInbox, sendCustomerEmail, sendLeadEmail } from "./email.ts";
import { priceRange } from "./pricing.ts";
import { readSettings, renderQuotePage, sanitize, tenantFromHost } from "./settings.ts";
import { serveColorStudioPage } from "./colorpage.ts";
import { handleImport } from "./import.ts";
import { handleSchedule, scheduledJobs } from "./schedule.ts";
import { handleCalSettings, handleFeed } from "./calfeed.ts";
import { slugForHost } from "./domains.ts";
import { handleCatalog } from "./ratecatalog.ts";
import { handleCities, refreshStaleCities } from "./cities.ts";
import { handleWorkOrders, handleWoPublic } from "./workorders.ts";
import { handleJobPay } from "./payments.ts";
import { handleRecords } from "./records.ts";
import { handleCrew } from "./crew.ts";
import { handleAnalysis } from "./analysis.ts";
import { handleJobFile } from "./jobfile.ts";
import { handleLessons } from "./lessons.ts";
import { handleCertPublic, handleWarranty } from "./warranty.ts";
import { handlePhotoAnalysis } from "./photoanalysis.ts";
import { handleHelp } from "./helplib.ts";
import { handleHelpVideos, handleHelpVideosAdmin, handleYoutubeSearch } from "./youtube.ts";
import { forecastFor, handleWeather } from "./weather.ts";
import { handleLogoActive, handleLogoFile, handleLogoPublic, handleLogos } from "./logos.ts";
import { handleLogoSettings, handleLandingAdmin, handleLandingPage, handleLpEvent } from "./landing.ts";
import { handleMediaShare, handleMediaStudio } from "./mediastudio.ts";
import { handleKeysPage } from "./keyspage.ts";
import { handlePublicMedia, handleSandbox, handleSandboxCatalog, handleSandboxFile, handleSandboxImport, handleSandboxItem, handleSandboxJob, handleSandboxLibrary, handleSandboxModel, handleSandboxModels, handleSandboxRun, sandboxCleanup } from "./sandbox.ts";
import { handleTemplatePacks } from "./sitepacks.ts";
import { handleImageAi, handleImageAiSettings, handleTemplateSlotImage, handleTemplateSlotImageGet, handleTemplateThumb, handleTemplateThumbGet, handleTemplatesAdmin } from "./sitetemplatesapi.ts";
import { handleDemo } from "./demo.ts";
import { requireAgreement } from "./agreement.ts";
import { handleFreeSignup } from "./freesignup.ts";
import { todayLocal } from "./dates.ts";
import { sendDay3Emails } from "./day3email.ts";
import { sendWeeklySummary } from "./weeklysummary.ts";
import { checkAiSpend } from "./aialert.ts";
import { handleStarterPublic, releaseHeldWelcome } from "./starter.ts";
import { handleBrand } from "./brand.ts";
import { visionAsk } from "./vision.ts";
import { handleFiles, companyPlan, saveFile } from "./files.ts";
import { handleProfileImage } from "./profileimage.ts";
import { handleJobLost } from "./joblost.ts";
import { handleJobChat } from "./jobchat.ts";
import { handleEstimatePreview } from "./estimate-preview.ts";
import { handleCityPage, handleCityPagesApi, citySitemap } from "./citypages.ts";
import { handleMaterials, loadMaterials, renderPublicMaterials } from "./materials.ts";
import { handleRateCardDoc } from "./ratecardpdf.ts";
import { handleRateSheetPage, handleRateSheets } from "./ratesheets.ts";
import { handlePortalManage, handlePortalPage, portalLink, portalNote, renderLookupPage, handleProjectLookup } from "./portal.ts";
import { sendInvoiceReminders } from "./reminders.ts";
import { bookedVisits, handleVisit, sendVisitReminders } from "./visit.ts";
import { sendStartNotices } from "./startnotice.ts";
import { handlePulse } from "./pulse.ts";
import { handleCredits } from "./creditsapi.ts";
import { handleFeedback } from "./feedback.ts";
import { handleSignIn } from "./signinapi.ts";
import { handlePasskey } from "./passkeys.ts";
import { handleAccess } from "./access.ts";
import { handleCallUs, handleCallUsAdmin, purgeOldCallFiles } from "./callus.ts";
import { handleBroadcastsApi } from "./broadcasts.ts";
import { handleNotices, sendOwnerDigests } from "./notices.ts";
import { handleColors } from "./colors.ts";
import { handleStudioHd } from "./colorstudio.ts";
import { handleMentor } from "./colormentor.ts";
import { handleStudioPassAdmin } from "./studiopass.ts";
import { handleVehicles } from "./vehicles.ts";
import { handleSignoff } from "./signoff.ts";
import { rateAiAnswer } from "./ailog.ts";
import { consume, dailyCap, isFeature, refund, usageSummary } from "./usage.ts";
import { handleSiteAdmin, handleSiteApi, handleSitePhoto, handleSitePhotoUpload, handleSitePreview, handleSiteReviews, pageFormLook, serveTenantSite } from "./sitebuilder.ts";
import { handleDirAdmin, handleDirClaim, handleDirectory, handleDirLead, handleDirMe } from "./directory.ts";
import { DIR_HOST, isDirHost } from "./dircore.ts";
import { handleReviewPage, handleReviewSubmit } from "./reviews.ts";
import type { Env } from "./types.ts";
import { handleVoiceLine, handleVoicePlan, handleVoiceSample } from "./voice.ts";
import { parsePhotos, parseQuoteRequest } from "./validate.ts";

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

async function handleQuote(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }
  // Honeypot: real people never fill this hidden field.
  if (body && typeof body.website === "string" && body.website.length > 0) return json({ ok: true });

  const parsed = parseQuoteRequest(body);
  if (!parsed.ok) return json({ error: parsed.error }, 400);
  const q = parsed.value;
  // The guided questions (rooms, stories, surfaces...) travel as short answers and are kept with the request.
  const answers = cleanAnswers(body?.answers);
  if (answers.length) q.details = [answers.map(([k, v]) => `${k}: ${v}`).join(". "), q.details].filter(Boolean).join(". ").slice(0, 2000);

  const company = await env.DB.prepare("SELECT id, name, notify_email, plan, settings, created_at AS createdAt FROM companies WHERE slug = ?")
    .bind(q.companySlug)
    .first<{ id: number; name: string; notify_email: string | null; plan: string; settings: string; createdAt?: string }>();
  if (!company) return json({ error: "Unknown company." }, 404);
  const visitor = await visitorKey(request, body?.visitor);
  const blocked = async (b: { status: number; error: string; code: string }) => {
    await logActivity(env, { company: q.companySlug, jobType: q.jobType, photos: q.photos?.length ?? 0, ai: false, result: b.code as any });
    return json({ error: b.error, code: b.code }, b.status);
  };
  // Safeguards (src/quoteguard.ts): bot check, paused form, same email + job in 24 hours, company caps, 2 per visitor a day.
  if (!(await turnstileOk(env, body?.turnstile, clientIp(request)))) return blocked({ status: 403, error: BLOCK_TEXT.bot, code: "bot" });
  const guard = await checkQuote(env, company, { email: q.email, jobType: q.jobType, visitor });
  if (guard) return blocked(guard);
  if (!(await showcaseAllows(env, { id: company.id, slug: q.companySlug }, "quote", visitor))) return json({ error: SHOWCASE_BUSY }, 429);

  const { lowCents, highCents } = priceRange(q.jobType, q.sqft, readSettings(company.settings).rates);
  // Code first: the price above and the code wording are always ready. The AI wording and photo notes run side by side,
  // each with a time limit (src/aiguard.ts); if either fails or is slow, the quote still goes out without it.
  // Photo brief: metered under ai_estimate. If the plan is used up or the AI fails, the use is given back.
  const photoBrief = async (): Promise<Awaited<ReturnType<typeof writeBrief>>> => {
    if (!q.photos?.length) return null;
    const use = await consume(env, company, "ai_estimate", visitor);
    if (!use.allowed) return null;
    const b = await writeBrief(env, q, lowCents, highCents).catch(() => null);
    if (!b) await refund(env, company, "ai_estimate", visitor);
    return b;
  };
  const [{ provider, summary }, brief] = await Promise.all([writeSummary(env, q, lowCents, highCents), photoBrief().catch(() => null)]);

  const lead = await env.DB.prepare("INSERT INTO leads (company_id, name, email, phone, zip) VALUES (?, ?, ?, ?, ?)")
    .bind(company.id, q.name, q.email, q.phone ?? null, q.zip ?? null)
    .run();
  const leadId = lead.meta.last_row_id;
  await env.DB.prepare(
    "INSERT INTO quotes (company_id, lead_id, job_type, sqft, details, low_cents, high_cents, provider, summary, brief, photo_count) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(company.id, leadId, q.jobType, q.sqft, q.details ?? null, lowCents, highCents, provider, summary, brief ? JSON.stringify(brief.brief) : null, q.photos?.length ?? 0)
    .run();

  // The lead becomes a customer and a job file the painter can work from.
  const fileIds = await ensureCustomerAndJob(env, {
    companyId: company.id,
    leadId: Number(leadId),
    name: q.name,
    email: q.email,
    phone: q.phone,
    zip: q.zip,
    title: `${q.jobType.replace(/_/g, " ")} painting, ${q.sqft} sq ft`,
    trade: tradeFor(q.jobType),
    firstEvent: `Instant quote: ${q.jobType}, ${q.sqft} sq ft. Range shown $${Math.round(lowCents / 100)} to $${Math.round(highCents / 100)}. Customer notes: ${q.details ?? "none"}`,
    request: cleanRequest({ description: q.details ?? "", preferredDate: body?.preferredDate, preferredTime: body?.preferredTime }, "instant quote"),
  });
  if (fileIds && brief) await addJobEvent(env, company.id, fileIds.jobId, "photo_brief", ownerBriefText(brief.brief, lowCents, highCents));
  // The customer's photos are kept with the job (private storage), so the painter sees them in Jobs and the customer on their project page.
  let photosSaved = 0;
  if (fileIds && q.photos?.length) {
    for (const [i, p] of q.photos.entries()) {
      const bytes = Uint8Array.from(atob(p.data), (ch) => ch.charCodeAt(0));
      const r = await saveFile(env, { companyId: company.id, jobId: fileIds.jobId, kind: "photo", file: new File([bytes], `estimate-photo-${i + 1}.${p.mime === "image/png" ? "png" : p.mime === "image/webp" ? "webp" : "jpg"}`, { type: p.mime }), by: "customer", note: "Sent with the online estimate" }).catch(() => null);
      if (r?.ok) photosSaved++;
    }
  }
  // Painting weather for outside work, and the drive from the painter's home base (painter only).
  const outside = q.jobType === "exterior" || q.jobType === "both";
  const [wx, drive] = await Promise.all([
    outside && q.zip ? forecastFor(env, q.zip).then((r) => (r.ok ? r.f.days.slice(0, 5) : null)).catch(() => null) : Promise.resolve(null),
    q.zip ? homeBase(env, company.id).then((b) => (b ? driveFrom(env, b, q.zip!) : null)).catch(() => null) : Promise.resolve(null),
  ]);
  const flag = sizeFlag(q.jobType, q.sqft);
  await logActivity(env, { company: q.companySlug, jobType: q.jobType, photos: q.photos?.length ?? 0, ai: !!brief, result: "sent" });

  const covQuote = await coverageLine(env, company.id, tradeFor(q.jobType));
  const inbox = await companyInbox(env, company.id, company.notify_email);
  ctx.waitUntil(
    sendLeadEmail(
      env,
      inbox,
      `New quote lead for ${company.name}: ${q.name}`,
      [
        `Name: ${q.name}`,
        `Email: ${q.email}`,
        `Phone: ${q.phone ?? "n/a"}`,
        `ZIP: ${q.zip ?? "n/a"}`,
        `Job: ${q.jobType}, ${q.sqft} sq ft`,
        `Range shown: $${Math.round(lowCents / 100)} to $${Math.round(highCents / 100)}`,
        `Notes: ${q.details ?? "none"}`,
        `Photos: ${q.photos?.length ?? 0}${photosSaved ? ` (saved to the job in PaintersMax: https://paintersmax.app/jobs)` : ""}`,
        ...(drive ? [`Drive from your base: ${driveText(drive)}`] : []),
        ...(flag ? [flag] : []),
        ...(wx?.length ? [`Painting weather (${q.zip}): ${wx.map((d) => `${d.date.slice(5).replace("-", "/")} ${d.good ? "good" : "poor"}`).join(", ")}`] : []),
        ...(covQuote ? [covQuote] : []),
        ...(brief ? ["", ownerBriefText(brief.brief, lowCents, highCents)] : q.photos?.length ? ["", "(Photos attached. The AI brief was not generated, so review them by hand.)"] : []),
      ].join("\n"),
      q.photos?.map((p, i) => ({ filename: `customer-photo-${i + 1}.${p.mime.split("/")[1] === "jpeg" ? "jpg" : p.mime.split("/")[1]}`, content: p.data })),
    ),
  );

  // Confirmation to the customer (replies go to the company).
  const portalTxt = await portalNote(env, company.id, fileIds?.jobId, false);
  const lowD = Math.round(lowCents / 100).toLocaleString("en-US");
  const highD = Math.round(highCents / 100).toLocaleString("en-US");
  ctx.waitUntil(
    sendCustomerEmail(
      env,
      q.email,
      company.name,
      inbox || env.NOTIFY_EMAIL,
      `Your painting estimate from ${company.name}`,
      [
        `Hi ${q.name.split(" ")[0]},`,
        "",
        `Thanks for requesting an estimate from ${company.name}.`,
        "",
        `Your ballpark range for ${q.jobType.replace(/_/g, " ")} (${q.sqft} sq ft): $${lowD} to $${highD}.`,
        "",
        summary,
        ...(brief ? ["", "What we saw in your photos:", brief.brief.projectSummary] : []),
        "",
        "This is a ballpark only. We will follow up to confirm details and give you a firm written quote.",
        "You can reply to this email with questions or photos.",
        "",
        company.name,
      ].join("\n") + portalTxt,
    ),
  );

  const portal = fileIds ? await portalLink(env, company.id, fileIds.jobId).catch(() => null) : null;
  return json({
    ok: true, lowCents, highCents, summary, photosSaved, portal,
    sizeCheck: !!flag,
    weather: wx?.map((d) => ({ date: d.date, hiF: d.hiF, loF: d.loF, rain: d.rain, good: d.good, why: d.why, whyEs: d.whyEs })) ?? null,
    photoNotes: brief ? brief.brief.projectSummary : null,
  });
}

/** Adds a note (for example from the website chat) to the newest lead with this email, and alerts the owner. */
async function handleLeadNote(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const email = str(body?.email, 200).toLowerCase();
  const note = str(body?.note, 1500);
  if (!note || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Email and note are required." }, 400);
  const company = await env.DB.prepare("SELECT id, name, notify_email FROM companies WHERE slug = ?")
    .bind(str(body?.companySlug, 60) || "dfw-painters")
    .first<{ id: number; name: string; notify_email: string | null }>();
  if (!company) return json({ error: "Unknown company." }, 404);
  // One answer whether or not the email is known, so nobody can use this to list a painter's customers.
  const noteVisitor = await visitorKey(request);
  if (!(await dailyCap(env, company.id, `leadnote:v:${noteVisitor}`, 30))) return json({ ok: true });
  if (!(await showcaseAllows(env, { id: company.id, slug: str(body?.companySlug, 60) || "dfw-painters" }, "note", noteVisitor))) return json({ ok: true });
  const lead = await env.DB.prepare(
    "SELECT id, name, phone, notes, job_id FROM leads WHERE company_id = ? AND lower(email) = ? ORDER BY id DESC LIMIT 1",
  )
    .bind(company.id, email)
    .first<{ id: number; name: string; phone: string | null; notes: string | null; job_id: number | null }>();
  if (!lead) return json({ ok: true });
  if (lead.job_id) await addJobEvent(env, company.id, lead.job_id, "chat", note);
  const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
  const merged = `${lead.notes ? lead.notes + "\n\n" : ""}[Chat ${stamp} UTC] ${note}`.slice(0, 6000);
  // Saved now, emailed later: the scheduled digest sends ONE email after the chat has been quiet for a while.
  await env.DB.prepare("UPDATE leads SET notes = ?, notes_updated_at = datetime('now') WHERE id = ?").bind(merged, lead.id).run();
  return json({ ok: true });
}

async function handleLead(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const name = str(body?.name, 120);
  const email = str(body?.email, 200);
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Name and a valid email are required." }, 400);
  const company = await env.DB.prepare("SELECT id, name, notify_email FROM companies WHERE slug = ?")
    .bind(str(body?.companySlug, 60) || "dfw-painters")
    .first<{ id: number; name: string; notify_email: string | null }>();
  if (!company) return json({ error: "Unknown company." }, 404);
  // A flood from one address is accepted quietly and dropped, like the honeypot, so the script learns nothing.
  const leadVisitor = await visitorKey(request);
  if (!(await dailyCap(env, company.id, `lead:v:${leadVisitor}`, 20))) return json({ ok: true });
  if (!(await showcaseAllows(env, { id: company.id, slug: str(body?.companySlug, 60) || "dfw-painters" }, "lead", leadVisitor))) return json({ error: SHOWCASE_BUSY }, 429);
  const source = str(body?.source, 60) || "website";
  const leadIns = await env.DB.prepare("INSERT INTO leads (company_id, name, email, phone, zip, source, notes) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(company.id, name, email, str(body?.phone, 40) || null, str(body?.zip, 10) || null, source, str(body?.details, 2000) || null)
    .run();
  const detailsText = str(body?.details, 2000);
  await ensureCustomerAndJob(env, {
    companyId: company.id,
    leadId: Number(leadIns.meta.last_row_id),
    name,
    email,
    phone: str(body?.phone, 40) || null,
    zip: str(body?.zip, 10) || null,
    title: detailsText.slice(0, 80) || `Request from ${name}`,
    trade: tradeFor(detailsText.match(/Service:\s*([^.]*)/i)?.[1] ?? detailsText),
    firstEvent: `${source}: ${detailsText || "(no details)"}`,
    request: cleanRequest({ description: detailsText, preferredDate: body?.preferredDate, preferredTime: body?.preferredTime }, source),
  });
  // The contact form emails the owner itself; other sources (like the chat) are alerted here.
  if (ctx && source !== "website-contact-form") {
    const covChat = await coverageLine(env, company.id, tradeFor(detailsText.match(/Service:\s*([^.]*)/i)?.[1] ?? detailsText));
    const inbox = await companyInbox(env, company.id, company.notify_email);
    ctx.waitUntil(
      sendLeadEmail(
        env,
        inbox,
        `New ${source} lead for ${company.name}: ${name}`,
        [`Name: ${name}`, `Email: ${email}`, `Phone: ${str(body?.phone, 40) || "n/a"}`, `ZIP: ${str(body?.zip, 10) || "n/a"}`, "", str(body?.details, 2000), covChat].join("\n"),
      ),
    );
  }
  return json({ ok: true });
}

/** Client websites call this (server to server) before running a metered AI feature. */
async function handleConsume(request: Request, env: Env): Promise<Response> {
  const token = request.headers.get("x-site-token") ?? "";
  if (!env.SITE_TOKEN) return json({ error: "Not configured." }, 503);
  if (token.length !== env.SITE_TOKEN.length || token !== env.SITE_TOKEN) return json({ error: "Forbidden." }, 403);
  let body: any;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }
  if (!isFeature(body?.feature)) return json({ error: "Unknown feature." }, 400);
  const company = await env.DB.prepare("SELECT id, plan, created_at AS createdAt FROM companies WHERE slug = ?")
    .bind(typeof body?.companySlug === "string" ? body.companySlug.slice(0, 60) : "")
    .first<{ id: number; plan: string; createdAt?: string }>();
  if (!company) return json({ error: "Unknown company." }, 404);
  const visitor = typeof body?.visitor === "string" && body.visitor ? body.visitor.slice(0, 64) : undefined;
  if (body.refund === true) {
    await refund(env, company, body.feature, visitor);
    return json({ ok: true });
  }
  // The showcase site (D44) has its own tighter limits on AI tools.
  if (!(await showcaseAllows(env, { id: company.id, slug: String(body.companySlug ?? "") }, "ai", visitor))) return json({ allowed: false, reason: "visitor_limit", used: 0, limit: 0 }, 429);
  const result = await consume(env, company, body.feature, visitor);
  return json(result, result.allowed ? 200 : 429);
}

/** Photo analysis for forms that have no price tool (for example a website's contact form). Token-gated, metered. */
async function handleBrief(request: Request, env: Env): Promise<Response> {
  const token = request.headers.get("x-site-token") ?? "";
  if (!env.SITE_TOKEN) return json({ error: "Not configured." }, 503);
  if (token.length !== env.SITE_TOKEN.length || token !== env.SITE_TOKEN) return json({ error: "Forbidden." }, 403);
  let body: any;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }
  const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  const photos = parsePhotos(body?.photos);
  if (!photos.length) return json({ error: "No usable photos." }, 400);
  const company = await env.DB.prepare("SELECT id, plan, created_at AS createdAt FROM companies WHERE slug = ?")
    .bind(str(body?.companySlug, 60))
    .first<{ id: number; plan: string; createdAt?: string }>();
  if (!company) return json({ error: "Unknown company." }, 404);
  const visitor = str(body?.visitor, 64) || undefined;
  if (!(await showcaseAllows(env, { id: company.id, slug: str(body?.companySlug, 60) }, "brief", visitor))) return json({ error: "limit", reason: "visitor_limit" }, 429);
  const use = await consume(env, company, "ai_estimate", visitor);
  if (!use.allowed) return json({ error: "limit", reason: use.reason }, 429);
  const service = str(body?.service, 100);
  const jobType = service.toLowerCase().includes("exterior") ? "exterior" : "interior";
  const out = await writeBrief(env, {
    name: "",
    email: "",
    jobType,
    sqft: 0,
    zip: str(body?.zip, 10),
    details: `${service}. ${str(body?.details, 1500)}`,
    photos,
    companySlug: str(body?.companySlug, 60),
  });
  if (!out) {
    await refund(env, company, "ai_estimate", visitor);
    return json({ error: "ai_unavailable" }, 502);
  }
  return json({ ok: true, provider: out.provider, text: ownerBriefText(out.brief), summary: out.brief.projectSummary });
}

/** Minutes of quiet after the last chat note before the owner gets the conversation summary. */
const CHAT_QUIET_MINUTES = 10;

/** Runs every few minutes (see wrangler.jsonc triggers). Sends one chat summary email per finished conversation. */
async function sendChatDigests(env: Env): Promise<number> {
  const rows = await env.DB.prepare(
    `SELECT l.id, l.name, l.email, l.phone, l.zip, l.notes, c.id AS companyId, c.name AS company, c.notify_email AS notifyEmail
       FROM leads l JOIN companies c ON c.id = l.company_id
      WHERE l.notes_updated_at IS NOT NULL
        AND (l.notes_emailed_at IS NULL OR l.notes_emailed_at < l.notes_updated_at)
        AND l.notes_updated_at < datetime('now', ?)
      LIMIT 25`,
  )
    .bind(`-${CHAT_QUIET_MINUTES} minutes`)
    .all<{ id: number; name: string; email: string; phone: string | null; zip: string | null; notes: string | null; companyId: number; company: string; notifyEmail: string | null }>();
  let sent = 0;
  for (const r of rows.results) {
    const result = await sendLeadEmail(
      env,
      await companyInbox(env, r.companyId, r.notifyEmail),
      `Chat summary: ${r.name}`,
      [
        `${r.name} finished a chat with the website assistant.`,
        `Email: ${r.email}`,
        `Phone: ${r.phone ?? "n/a"}`,
        `ZIP: ${r.zip ?? "n/a"}`,
        "",
        "WHAT WE LEARNED (saved by the assistant during the chat)",
        r.notes ?? "(no notes)",
      ].join("\n"),
    );
    // Mark as emailed only when it really went out, so a failed send is retried on the next run.
    if (result === "sent" || !env.RESEND_API_KEY) {
      await env.DB.prepare("UPDATE leads SET notes_emailed_at = datetime('now') WHERE id = ?").bind(r.id).run();
      sent++;
    }
  }
  return sent;
}

/** Public quote page for one company: /q/their-slug. Works as a link and inside an iframe. */
/**
 * The address the visitor sees. A client's own Worker forwards /areas/* here and sends X-Forwarded-Host with their domain,
 * so the page names their domain as canonical. Only a plain hostname is accepted.
 */
/** A public page that fails shows the friendly error instead of a crash; null means "not one of these pages". */
async function safePage(fn: () => Promise<Response | null>): Promise<Response | null> {
  try {
    return await fn();
  } catch (err) {
    console.error("page failed", String(err));
    return new Response(BUSY_PAGE, { status: 503, headers: { "content-type": "text/html; charset=utf-8", "retry-after": "60", "cache-control": "no-store" } });
  }
}

/** The friendly page a visitor sees when a page cannot load right now (English and Spanish, no scripts). */
// Not exported: a Worker entry file may only export handlers, a string export stops the Worker from starting.
const BUSY_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Back in a minute - PaintersMax</title><style>body{font-family:Inter,system-ui,sans-serif;background:#F7F5F1;color:#0F1B2D;margin:0;padding:48px 16px}main{max-width:460px;margin:0 auto;background:#fff;padding:28px;border-radius:8px;border:1px solid rgba(15,27,45,.1);text-align:center}h1{font-family:Newsreader,Georgia,serif;font-weight:500;margin:0 0 8px}p{color:#4A5568;line-height:1.5}a{display:inline-block;margin-top:14px;padding:12px 18px;border-radius:6px;background:#0F1B2D;color:#fff;font-weight:600;text-decoration:none}</style></head><body><main><div style="font-size:44px" aria-hidden="true">&#127912;</div><h1>We are busy for a minute</h1><p>Lots of painters are using PaintersMax right now. Nothing was lost. Please try again in about a minute.</p><p lang="es">Hay mucha gente usando PaintersMax en este momento. No se perdi&oacute; nada. Intenta de nuevo en un minuto.</p><a href="">Try again / Reintentar</a></main></body></html>`;

function visitorOrigin(request: Request): string {
  const fwd = (request.headers.get("x-forwarded-host") ?? "").toLowerCase().trim();
  if (/^[a-z0-9]([a-z0-9.-]{0,120}[a-z0-9])?\.[a-z]{2,}$/.test(fwd)) return `https://${fwd}`;
  return new URL(request.url).origin;
}

/** The business phone and email the painter put in their profile (shown to customers who hit a limit). */
async function publicContact(env: Env, companyId: number): Promise<{ phone?: string; email?: string }> {
  const row = await env.DB.prepare("SELECT json_extract(data, '$.company.phone') AS phone, json_extract(data, '$.company.email') AS email FROM company_profiles WHERE company_id = ?")
    .bind(companyId)
    .first<{ phone: string | null; email: string | null }>()
    .catch(() => null);
  return { ...(row?.phone ? { phone: String(row.phone) } : {}), ...(row?.email ? { email: String(row.email) } : {}) };
}

async function handleQuotePage(request: Request, env: Env, slug: string): Promise<Response> {
  const c = await env.DB.prepare("SELECT id, slug, name, settings FROM companies WHERE slug = ?")
    .bind(slug)
    .first<{ id: number; slug: string; name: string; settings: string }>();
  if (!c) return new Response("Not found.", { status: 404 });
  const tpl = await env.ASSETS.fetch(new URL("/q-template.html", request.url));
  // Optional "Insured" badge, only when the painter chose to show their coverage and has a valid proof page.
  const proof = (await showsCustomers(env, c.id)) ? await coiLink(env, c.id, new URL(request.url).origin) : null;
  // A service page sends ?page=<its id>: that page's own background, video and service (paid plans; demos set by Agent Flow).
  const settings = readSettings(c.settings);
  const look = await pageFormLook(env, c.id, new URL(request.url).searchParams.get("page") ?? "").catch(() => null);
  if (look?.bg) settings.formBg = look.bg;
  const contact = await publicContact(env, c.id);
  const html = renderQuotePage(await tpl.text(), c, settings, proof, env.TURNSTILE_SITE_KEY ?? "", { ...(look ? { bgVideo: look.yt, job: look.job, sample: !!look.bg && look.sample } : {}), ...contact });
  // The quote page is a private link a painter texts to customers (D33), never a search result (D36).
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=60", "x-robots-tag": NOINDEX } });
}

/** Signed-in owner reads and updates their company's settings. */
async function handleSettings(request: Request, env: Env): Promise<Response> {
  const user = await getSessionUser(env, request);
  if (!user) return json({ error: "Not signed in." }, 401);
  const row = await env.DB.prepare("SELECT slug, name, notify_email, settings FROM companies WHERE id = ?")
    .bind(user.companyId)
    .first<{ slug: string; name: string; notify_email: string | null; settings: string }>();
  if (!row) return json({ error: "Not found." }, 404);
  if (request.method === "POST") {
    let body: any;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Invalid JSON." }, 400);
    }
    const name = typeof body?.name === "string" ? body.name.trim().slice(0, 80) : "";
    const email = typeof body?.notifyEmail === "string" ? body.notifyEmail.trim().slice(0, 200) : "";
    if (!name) return json({ error: "Company name is required." }, 400);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Enter a valid notification email." }, 400);
    const settings = sanitize(body?.settings);
    await env.DB.prepare("UPDATE companies SET name = ?, notify_email = ?, settings = ? WHERE id = ?")
      .bind(name, email || null, JSON.stringify(settings), user.companyId)
      .run();
    return json({ ok: true });
  }
  return json({ slug: row.slug, name: row.name, notifyEmail: row.notify_email, settings: readSettings(row.settings) });
}

export default {
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(sendChatDigests(env).catch((err) => console.error("chat digest failed", String(err))));
    ctx.waitUntil(sendInvoiceReminders(env).catch((err) => console.error("invoice reminders failed", String(err))));
    ctx.waitUntil(sendVisitReminders(env).catch((err) => console.error("visit reminders failed", String(err))));
    ctx.waitUntil(sendStartNotices(env).catch((err) => console.error("start notices failed", String(err))));
    ctx.waitUntil(sendOwnerDigests(env).catch((err) => console.error("owner digest failed", String(err))));
    ctx.waitUntil(sendInsuranceReminders(env).catch((err) => console.error("insurance reminders failed", String(err))));
    ctx.waitUntil(refreshStaleCities(env).catch((err) => console.error("city refresh failed", String(err))));
    // Once a day (the 09:00 UTC run): AI sandbox items past their keep window.
    const at = new Date(_event.scheduledTime);
    if (at.getUTCHours() === 9 && at.getUTCMinutes() < 5) ctx.waitUntil(sandboxCleanup(env).catch((err) => console.error("sandbox cleanup failed", String(err))));
    if (at.getUTCHours() === 9 && at.getUTCMinutes() < 5) ctx.waitUntil(purgeOldCallFiles(env).catch((err) => console.error("call file cleanup failed", String(err))));
    if (at.getUTCHours() === 9 && at.getUTCMinutes() < 5) ctx.waitUntil(syncTierDemos(env).catch((err) => console.error("tier demo sync failed", String(err))));
    // Once a day (the 12:00 UTC run, 6 AM in Texas): welcome credits that waited because yesterday's sign-ups were over the ceiling.
    // Once a day (the 15:00 UTC run, 9 AM in Texas): the day-3 welcome email, when the owner has switched it on.
    if (at.getUTCHours() === 15 && at.getUTCMinutes() < 5) ctx.waitUntil(sendDay3Emails(env, _event.scheduledTime).catch((err) => console.error("day 3 emails failed", String(err))));
    // Mondays at 14:00 UTC (8 AM in Texas): the weekly sign-ups summary to the owner.
    if (at.getUTCDay() === 1 && at.getUTCHours() === 14 && at.getUTCMinutes() < 5) ctx.waitUntil(sendWeeklySummary(env, _event.scheduledTime).catch((err) => console.error("weekly summary failed", String(err))));
    ctx.waitUntil(checkAiSpend(env).catch((err) => console.error("ai spend alert failed", String(err))));
    if (at.getUTCHours() === 12 && at.getUTCMinutes() < 5) ctx.waitUntil(releaseHeldWelcome(env, todayLocal()).catch((err) => console.error("held welcome failed", String(err))));
  },
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const res = withSecurityHeaders(await friendly404(request, env, await handle(request, env, ctx)));
    // Preview builds are never indexed (D36).
    return isPreviewHost(new URL(request.url).hostname) ? withNoindex(res) : res;
  },
} satisfies ExportedHandler<Env>;

/**
 * Headers every answer carries: browsers must not guess a file's type, links to other sites send no full address,
 * and the site is only reachable over https. Client websites embed our quote pages, so framing is left open.
 */
function withSecurityHeaders(res: Response): Response {
  if (res.status === 101 || res.headers.has("x-content-type-options")) return res;
  const out = new Response(res.body, res);
  out.headers.set("x-content-type-options", "nosniff");
  if (!out.headers.has("referrer-policy")) out.headers.set("referrer-policy", "strict-origin-when-cross-origin");
  out.headers.set("strict-transport-security", "max-age=15552000");
  return out;
}

/**
 * A browser that lands on a plain-text "Not found." (an old customer link, a mistyped address) sees the friendly
 * public/404.html instead. API calls, calendar feeds and downloads keep their plain or JSON answers.
 */
async function friendly404(request: Request, env: Env, res: Response): Promise<Response> {
  if (res.status !== 404 || request.method !== "GET") return res;
  if (!(res.headers.get("content-type") ?? "").startsWith("text/plain")) return res;
  if (!(request.headers.get("accept") ?? "").includes("text/html")) return res;
  try {
    const page = await env.ASSETS.fetch(new URL("/404", request.url));
    if (page.ok) return new Response(page.body, { status: 404, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  } catch {
    // fall through to the plain answer
  }
  return res;
}

async function handle(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { pathname, hostname } = new URL(request.url);
    // A client's own address: rivera-painting.paintersmax.app shows their quote page. Owners sign in on the main site.
    // A client's own domain (managed in Cloudflare and mapped to a company in the admin page) behaves like their subdomain.
    // Site photos are served the same way on every address (painter sites, the directory, the app).
    if (pathname.startsWith("/site-photo/") && request.method === "GET") return handleSitePhoto(env, pathname);
    if (pathname.startsWith("/site-template-thumb/") && request.method === "GET") return handleTemplateThumbGet(env, pathname);
    if (pathname.startsWith("/logo-file/") && request.method === "GET") return handleLogoFile(env, pathname);
    if (pathname.startsWith("/l/") && request.method === "GET") return handleLandingPage(request, env);
    if (pathname.startsWith("/media/ai/") && request.method === "GET") return handlePublicMedia(request, env);
    if (pathname.startsWith("/m/") && (request.method === "GET" || request.method === "HEAD")) return handleMediaShare(request, env, pathname);
    if (pathname.startsWith("/site-template-image/") && request.method === "GET") return handleTemplateSlotImageGet(env, pathname);
    // PainterSelect, the homeowner directory, lives on its own domain. Its form posts go to the /api/dir routes below.
    if (isDirHost(hostname) && !pathname.startsWith("/api/")) {
      if (hostname !== DIR_HOST) return Response.redirect(`https://${DIR_HOST}${pathname}`, 301);
      return (await safePage(() => handleDirectory(request, env, "", pathname))) ?? new Response("Not found.", { status: 404 });
    }
    const tenant = tenantFromHost(hostname) ?? (await slugForHost(env, hostname).catch(() => null));
    // One crawler rule (D36): on a painter's address only a published, paid, non-demo site is open. Everything else there is closed.
    let closed = false;
    if (tenant) {
      const facts = await tenantFacts(env, tenant).catch(() => null);
      const open = !!facts && isOpenSite(facts);
      closed = !open;
      if (pathname === "/robots.txt") return robotsResponse(open ? publishedRobots(visitorOrigin(request), facts!.aiTrain) : closedRobots());
      if (!open && pathname === "/sitemap.xml") return new Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>', { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
      const res = await tenantAnswer(request, env, ctx, tenant, pathname);
      if (res) return open ? res : withNoindex(res);
    }
    const res = await mainAnswer(request, env, ctx, pathname, hostname);
    return closed ? withNoindex(res) : res;
}

/** What a painter's own address answers. null: not one of these pages (the main routes take over). */
async function tenantAnswer(request: Request, env: Env, ctx: ExecutionContext, tenant: string, pathname: string): Promise<Response | null> {
    {
      // A published website answers its own pages (and its sitemap). Unpublished: the quote page as before.
      const sitePage = request.method === "GET" ? await safePage(() => serveTenantSite(env, tenant, pathname, visitorOrigin(request), new URL(request.url).search)) : null;
      if (sitePage) return sitePage;
      const ao = pathname.match(/^\/areas\/([a-z0-9-]{3,70})\/?$/);
      if (ao) return handleCityPage(request, env, tenant, ao[1], visitorOrigin(request));
      if (pathname === "/check-project") {
        const co = await env.DB.prepare("SELECT name, settings FROM companies WHERE slug = ?").bind(tenant).first<{ name: string; settings: string }>();
        return co ? new Response(renderLookupPage(co.name, readSettings(co.settings).brandColor), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }) : new Response("Not found.", { status: 404 });
      }
      // Every company's Color Studio on its own page, published website or not (test links land here too).
      if (pathname === "/color-studio" && request.method === "GET") {
        const cs = await safePage(() => serveColorStudioPage(env, tenant, new URL(request.url)));
        if (cs) return cs;
      }
      if (pathname === "/api/portal/lookup") return handleProjectLookup(request, env, tenant);
      if (pathname === "/sitemap.xml" || pathname === "/sitemap-areas.xml") return citySitemap(env, tenant, visitorOrigin(request));
      // /q and /estimate are the short links painters text to customers (Leo opened /q and got a 404, 12-13).
      if (["/", "/quote", "/q", "/q/", "/estimate"].includes(pathname)) return handleQuotePage(request, env, tenant);
      if (["/login", "/dashboard", "/app", "/jobs", "/insurance", "/materials", "/admin", "/start"].includes(pathname)) {
        return Response.redirect(`https://paintersmax.app${pathname}`, 302);
      }
    }
    return null;
}

/** paintersmax.app (and preview builds): the marketing pages, the app and every API. */
async function mainAnswer(request: Request, env: Env, ctx: ExecutionContext, pathname: string, hostname: string): Promise<Response> {
    if (pathname === "/robots.txt" && request.method === "GET") return robotsResponse(isMarketingHost(hostname) ? marketingRobots() : closedRobots());
    // A signed-in browser's writes must come from our own pages. Public forms (no session cookie) are not affected.
    if (pathname.startsWith("/api/") && crossSiteWrite(request, hasSessionCookie(request))) return json({ error: "This request came from another site and was not applied." }, 403);
    if (pathname === "/api/health") {
      // ?probe=1 (signed in only): one tiny photo question per AI provider, so a failing key, quota or model name shows up here.
      if (new URL(request.url).searchParams.get("probe") === "1") {
        // Admins only: each probe makes three paid AI calls, so a painter's login must not be able to repeat it.
        if (!(await adminActor(env, request).catch(() => null))) return json({ error: "Sign in as an admin first, then open this address again." }, 401);
        const px = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
        const result: Record<string, string> = {};
        for (const p of ["gemini", "openai", "anthropic"] as const) {
          const out = await visionAsk(env, { system: "Reply with the single word OK.", user: "Reply OK.", mime: "image/png", data: px, maxTokens: 20 }, { json: false, prefer: [p] });
          result[p] = out.ok ? "works" : out.why;
        }
        return json({ ok: true, models: { gemini: geminiModel(env), openai: env.MODEL_OPENAI ?? "gpt-4.1-mini", anthropic: env.MODEL_ANTHROPIC ?? "claude-sonnet-5-5" }, photoQuestion: result });
      }
      return json({
        ok: true,
        providers: {
          gemini: !!env.GEMINI_API_KEY,
          openai: !!env.OPENAI_API_KEY,
          anthropic: !!env.ANTHROPIC_API_KEY,
          resend: !!env.RESEND_API_KEY,
        },
      });
    }
    if (pathname === "/api/quote/progress" && request.method === "POST") return await handleQuoteProgress(request, env).catch(() => new Response(null, { status: 204 }));
    if (pathname === "/api/quote") {
      if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
      try {
        return await handleQuote(request, env, ctx);
      } catch (err) {
        console.error("quote failed", String(err));
        return json({ error: "Something went wrong. Please try again." }, 500);
      }
    }
    if (pathname === "/api/lead" && request.method === "POST") {
      try {
        return await handleLead(request, env, ctx);
      } catch (err) {
        console.error("lead failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/lead/note" && request.method === "POST") {
      try {
        return await handleLeadNote(request, env, ctx);
      } catch (err) {
        console.error("lead note failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/auth/request" && request.method === "POST") {
      let body: any = {};
      try {
        body = await request.json();
      } catch {}
      let testLink: string | undefined;
      try {
        testLink = await requestLoginLink(env, new URL(request.url).origin, body?.email, { lang: body?.lang });
      } catch (err) {
        console.error("login link failed", String(err));
      }
      return json(testLink ? { ok: true, testLink } : { ok: true }); // same answer whether or not the email exists
    }
    if (pathname === "/api/auth/config") return handleAuthConfig(env);
    if (pathname === "/api/auth/google") {
      try {
        return await handleGoogleStart(request, env);
      } catch (err) {
        console.error("google start failed", String(err));
        return Response.redirect(new URL("/login?error=google_failed", request.url).toString(), 302);
      }
    }
    if (pathname === "/api/auth/google/callback") {
      try {
        return await handleGoogleCallback(request, env);
      } catch (err) {
        console.error("google callback failed", String(err));
        return Response.redirect(new URL("/login?error=google_failed", request.url).toString(), 302);
      }
    }
    if (pathname === "/api/auth/verify") {
      // Opening the link shows a "Sign in" button; only pressing it (a POST) uses the link. See signInLinkPage.
      const accept = request.headers.get("accept-language");
      if (request.method !== "POST") {
        const q = new URL(request.url).searchParams;
        return signInLinkPage(q.get("token"), "ready", pickLang(q.get("lang"), accept), await peekLoginLink(env, q.get("token")));
      }
      let token: string | null = null;
      let formLang: unknown = null;
      let keep = false;
      try {
        const fd = await request.formData();
        const v = fd.get("token");
        token = typeof v === "string" ? v : null;
        formLang = fd.get("lang");
        keep = fd.get("keep") === "1";
      } catch {}
      const result = await verifyLoginLink(env, token, keep, request);
      if (!result) return signInLinkPage(null, "bad", pickLang(formLang, accept));
      return new Response(null, { status: 303, headers: { location: "/dashboard", "set-cookie": result.cookie } });
    }
    if (pathname === "/api/auth/logout" && request.method === "POST") {
      return new Response(JSON.stringify({ ok: true }), {
        headers: { "content-type": "application/json", "set-cookie": await endSession(env, request) },
      });
    }
    if (pathname === "/api/ai/feedback" && request.method === "POST") {
      const user = await getSessionUser(env, request);
      if (!user) return json({ error: "Not signed in." }, 401);
      let b: any;
      try {
        b = await request.json();
      } catch {
        return json({ error: "Invalid request." }, 400);
      }
      const tool = typeof b?.tool === "string" ? b.tool : "";
      const model = typeof b?.model === "string" ? b.model : "";
      if (!/^[a-z_]{2,30}$/.test(tool) || !/^[a-z0-9._-]{2,40}$/i.test(model) || (b?.rating !== "up" && b?.rating !== "down")) return json({ error: "Invalid request." }, 400);
      if (!(await dailyCap(env, user.companyId, "aifb", 100))) return json({ ok: true });
      await rateAiAnswer(env, { tool, model, rating: b.rating, reason: typeof b.reason === "string" ? b.reason : "" });
      return json({ ok: true });
    }
    if (pathname === "/api/me") {
      const user = await getSessionUser(env, request);
      if (!user) return json({ error: "Not signed in." }, 401);
      const res = json({ email: user.email, company: user.companyName, admin: !!(await adminActor(env, request).catch(() => null)), plan: await companyPlan(env, user.companyId).catch(() => "free") });
      return res;
    }
    if (pathname === "/api/usage/consume" && request.method === "POST") {
      try {
        return await handleConsume(request, env);
      } catch (err) {
        console.error("consume failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    // Same for the sign-in page: already signed in means straight to Home or the ?next page (/login?stay=1 shows the form).
    if (pathname === "/login" && request.method === "GET" && hasSessionCookie(request) && !new URL(request.url).searchParams.has("stay")) {
      const who = await getSessionUser(env, request).catch(() => null);
      const nx = new URL(request.url).searchParams.get("next") ?? "";
      const to = /^\/[a-z0-9\-\/]*$/i.test(nx) && !nx.startsWith("//") && !nx.startsWith("/login") ? nx : "/dashboard";
      if (who) return new Response(null, { status: 302, headers: { location: to, "cache-control": "no-store" } });
    }
    // Phone first (Rogelio 12/15): a signed-in painter who opens paintersmax.app lands in the app, not on the sales page
    // with its "Sign in" button (that felt like a sign-in loop). /?site=1 still shows the sales page. No cookie: unchanged.
    if (pathname === "/" && request.method === "GET" && hasSessionCookie(request) && !new URL(request.url).searchParams.has("site")) {
      const who = await getSessionUser(env, request).catch(() => null);
      if (who) return new Response(null, { status: 302, headers: { location: "/dashboard", "cache-control": "no-store" } });
    }
    // The Wizard lives at app.<domain>: its home page is the wizard app.
    if (pathname === "/" && new URL(request.url).hostname.startsWith("app.")) {
      return env.ASSETS.fetch(new URL("/app", request.url));
    }
    if (pathname === "/api/profile") {
      try {
        return await handleProfile(request, env);
      } catch (err) {
        console.error("profile failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/lang") {
      try {
        return await handleLang(request, env);
      } catch (err) {
        console.error("lang failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/portal") {
      try {
        return await handlePortalManage(request, env);
      } catch (err) {
        console.error("portal manage failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname.startsWith("/portal/")) {
      try {
        return await handlePortalPage(request, env);
      } catch (err) {
        console.error("portal page failed", String(err));
        return new Response("Something went wrong.", { status: 500 });
      }
    }
    if (pathname.startsWith("/rates/")) {
      try {
        return await handleRateSheetPage(request, env, pathname);
      } catch (err) {
        console.error("rate sheet page failed", String(err));
        return new Response("Something went wrong.", { status: 500 });
      }
    }
    if (pathname === "/api/calsettings") {
      try {
        return await handleCalSettings(request, env);
      } catch (err) {
        console.error("calsettings failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname.startsWith("/cal/")) {
      try {
        return await handleFeed(request, env, async (id) => [...(await scheduledJobs(env, id)), ...(await bookedVisits(env, id).catch(() => [])).map((v) => ({ jobId: v.jobId, title: v.title, customer: v.customer, address: v.address, start: v.date, end: v.date, startTime: v.time, crew: [] as string[], notes: v.notes, visit: true }))]);
      } catch (err) {
        console.error("calendar feed failed", String(err));
        return new Response("Something went wrong.", { status: 500 });
      }
    }
    if (pathname === "/api/vehicles") {
      try {
        return await handleVehicles(request, env);
      } catch (err) {
        console.error("vehicles failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/find" || pathname.startsWith("/find/")) {
      // The directory on the main address, for testing before painterselect.com is connected. Hidden from search engines.
      const r = await safePage(() => handleDirectory(request, env, "/find", pathname.slice(5) || "/"));
      if (r) return r;
    }
    if (pathname.startsWith("/review/") && request.method === "GET") return handleReviewPage(env, pathname, "en");
    const siteRoutes: Record<string, (r: Request, e: Env, c: ExecutionContext) => Promise<Response>> = {
      "/api/site": handleSiteApi, "/api/site/photo": handleSitePhotoUpload, "/api/site/preview": handleSitePreview, "/api/site/admin": handleSiteAdmin,
      "/api/site/templates/admin": handleTemplatesAdmin, "/api/site/templates/packs": handleTemplatePacks, "/api/site/templates/thumb": handleTemplateThumb, "/api/site/templates/slot-image": handleTemplateSlotImage, "/api/site/image-ai": handleImageAi, "/api/site/image-ai/settings": handleImageAiSettings,
      "/api/weather": handleWeather, "/api/logos": handleLogos, "/api/logos/active": handleLogoActive, "/api/logos/public": handleLogoPublic, "/api/lp/event": handleLpEvent, "/api/admin/landing": handleLandingAdmin, "/api/admin/pm-logo": handleLogoSettings, "/api/help-videos": handleHelpVideos, "/api/admin/help-videos": handleHelpVideosAdmin, "/api/youtube/search": handleYoutubeSearch,
      "/api/admin/sandbox": handleSandbox, "/api/admin/sandbox/models": handleSandboxModels, "/api/admin/sandbox/model": handleSandboxModel, "/api/admin/sandbox/run": (r, e) => handleSandboxRun(r, e),
      "/api/admin/sandbox/job": (r, e) => handleSandboxJob(r, e), "/api/admin/sandbox/library": handleSandboxLibrary, "/api/admin/sandbox/item": handleSandboxItem, "/api/admin/sandbox/file": handleSandboxFile, "/api/admin/sandbox/import": (r, e) => handleSandboxImport(r, e), "/api/admin/sandbox/catalog": handleSandboxCatalog,
      "/api/reviews": handleSiteReviews, "/api/review/submit": handleReviewSubmit,
      "/api/dir/lead": handleDirLead, "/api/dir/claim": handleDirClaim, "/api/dir/me": handleDirMe, "/api/dir/admin": handleDirAdmin,
    };
    if (siteRoutes[pathname]) {
      try {
        return await siteRoutes[pathname](request, env, ctx);
      } catch (err) {
        console.error(`${pathname} failed`, String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/admin/studio-pass") {
      try {
        return await handleStudioPassAdmin(request, env);
      } catch (err) {
        console.error("studio pass failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/studio/mentor") {
      try {
        return await handleMentor(request, env);
      } catch (err) {
        console.error("studio mentor failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/studio/hd") {
      try {
        return await handleStudioHd(request, env);
      } catch (err) {
        console.error("studio hd failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/colors") {
      try {
        return await handleColors(request, env);
      } catch (err) {
        console.error("colors failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/notices") {
      try {
        return await handleNotices(request, env);
      } catch (err) {
        console.error("notices failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/credits") {
      try {
        return await handleCredits(request, env);
      } catch (err) {
        console.error("credits failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/pulse") {
      try {
        return await handlePulse(request, env);
      } catch (err) {
        console.error("pulse failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/signoff") {
      try {
        return await handleSignoff(request, env);
      } catch (err) {
        console.error("signoff failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/visit") {
      try {
        return await handleVisit(request, env);
      } catch (err) {
        console.error("visit failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/schedule") {
      try {
        return await handleSchedule(request, env);
      } catch (err) {
        console.error("schedule failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/import/customers") {
      try {
        return await handleImport(request, env);
      } catch (err) {
        console.error("import failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/ratecard/doc") {
      try {
        return await handleRateCardDoc(request, env);
      } catch (err) {
        console.error("ratecard doc failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/ratesheets") {
      try {
        return await handleRateSheets(request, env);
      } catch (err) {
        console.error("ratesheets failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/materials") {
      try {
        return await handleMaterials(request, env);
      } catch (err) {
        console.error("materials failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/painting-materials" && request.method === "GET") {
      return new Response(renderPublicMaterials(await loadMaterials(env)), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" } });
    }
    const am = pathname.match(/^\/areas\/([a-z0-9-]{1,40})\/([a-z0-9-]{3,70})\/?$/);
    if (am) return handleCityPage(request, env, am[1], am[2], `https://${am[1]}.paintersmax.app`);
    if (pathname === "/api/citypages") {
      try {
        return await handleCityPagesApi(request, env);
      } catch (err) {
        console.error("citypages failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/estimate-preview") {
      try {
        return await handleEstimatePreview(request, env);
      } catch (err) {
        console.error("estimate preview failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/cities") {
      try {
        return await handleCities(request, env);
      } catch (err) {
        console.error("cities failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/catalog") {
      try {
        return await handleCatalog(request, env);
      } catch (err) {
        console.error("catalog failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/ratecard") {
      try {
        return await handleRateCard(request, env);
      } catch (err) {
        console.error("ratecard failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/samples") {
      try {
        return await handleSamples(request, env);
      } catch (err) {
        console.error("samples failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    // Round 7 tools: one table of routes, each wrapped so a failure answers JSON.
    const R7: Record<string, (r: Request, e: Env) => Promise<Response>> = { "/api/bidcheck": handleBidCheck, "/api/comparejobs": handleCompareJobs, "/api/jobsummary": handleJobSummaryApi, "/jobsummary": handleJobSummaryFile, "/api/vendors": handleVendors };
    if (R7[pathname]) {
      try {
        return await R7[pathname](request, env);
      } catch (err) {
        console.error(pathname, "failed", String(err));
        if (/no such table/i.test(String(err))) return json({ error: "This page is still being switched on. Please try again later." }, 503);
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/jobreport") {
      try {
        return await handleJobReport(request, env);
      } catch (err) {
        console.error("jobreport failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/askchats" || pathname === "/api/wordlist") {
      try {
        return await (pathname === "/api/askchats" ? handleAskChats : handleWordList)(request, env);
      } catch (err) {
        console.error(pathname, "failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/voice/line" || pathname === "/api/voice/sample" || pathname === "/api/voice/plan") {
      try {
        return await (pathname === "/api/voice/line" ? handleVoiceLine : pathname === "/api/voice/sample" ? handleVoiceSample : handleVoicePlan)(request, env);
      } catch (err) {
        console.error(pathname, "failed", String(err));
        return pathname === "/api/voice/plan" ? json({ error: "Something went wrong." }, 500) : new Response(null, { status: 204 });
      }
    }
    if (pathname === "/api/voice/session") {
      try {
        return await handleVoiceSession(request, env);
      } catch (err) {
        console.error("voice session failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/bidtools" || pathname === "/api/address") {
      try {
        return await (pathname === "/api/bidtools" ? handleBidTools : handleAddress)(request, env);
      } catch (err) {
        console.error(pathname, "failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/jobs") {
      try {
        return await handleJobs(request, env);
      } catch (err) {
        console.error("handleJobs failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/job") {
      try {
        return await handleJob(request, env);
      } catch (err) {
        console.error("handleJob failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/estimate") {
      try {
        return await handleEstimate(request, env);
      } catch (err) {
        console.error("handleEstimate failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/contract") {
      try {
        return await handleContract(request, env);
      } catch (err) {
        console.error("handleContract failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/jobdoc") {
      try {
        return await handleJobDoc(request, env);
      } catch (err) {
        console.error("handleJobDoc failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname.startsWith("/wo/")) return handleWoPublic(request, env);
    if (pathname.startsWith("/cert/")) return handleCertPublic(request, env);
    if (pathname === "/api/warranty") {
      try {
        return await handleWarranty(request, env);
      } catch (err) {
        console.error("warranty failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/analysis") {
      try {
        return await handleAnalysis(request, env);
      } catch (err) {
        console.error("analysis failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/jobfile") {
      try {
        return await handleJobFile(request, env);
      } catch (err) {
        console.error("jobfile failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/lessons") {
      try {
        return await handleLessons(request, env);
      } catch (err) {
        console.error("lessons failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/crew") {
      try {
        return await handleCrew(request, env);
      } catch (err) {
        console.error("crew failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/records") {
      try {
        return await handleRecords(request, env);
      } catch (err) {
        console.error("records failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/jobpay") {
      try {
        return await handleJobPay(request, env);
      } catch (err) {
        console.error("jobpay failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/workorders") {
      try {
        return await handleWorkOrders(request, env);
      } catch (err) {
        console.error("workorders failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/brand") {
      try {
        return await handleBrand(request, env);
      } catch (err) {
        console.error("brand failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname.startsWith("/api/demo/")) {
      try {
        return await handleDemo(request, env);
      } catch (err) {
        console.error("demo failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/explain") {
      try {
        return await handleExplain(request, env);
      } catch (err) {
        console.error("explain failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/help") {
      try {
        return await handleHelp(request, env);
      } catch (err) {
        console.error("help failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/photoanalysis") {
      try {
        return await handlePhotoAnalysis(request, env);
      } catch (err) {
        console.error("photoanalysis failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/profile-image") {
      try {
        return await handleProfileImage(request, env);
      } catch (err) {
        console.error("profile image failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/admin/keys") {
      try {
        return await handleKeysPage(request, env);
      } catch (err) {
        console.error("keys page failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/media-studio") {
      try {
        return await handleMediaStudio(request, env);
      } catch (err) {
        console.error("media studio failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/files") {
      try {
        return await handleFiles(request, env);
      } catch (err) {
        console.error("files failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/joblost") {
      try {
        return await handleJobLost(request, env);
      } catch (err) {
        console.error("joblost failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/jobchat") {
      try {
        return await handleJobChat(request, env);
      } catch (err) {
        console.error("jobchat failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/assistant") {
      try {
        return await handleAssistant(request, env);
      } catch (err) {
        console.error("handleAssistant failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/jobnote") {
      try {
        return await handleJobNote(request, env);
      } catch (err) {
        console.error("handleJobNote failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/starter" && request.method === "GET") {
      try {
        return await handleStarterPublic(env, todayLocal());
      } catch (err) {
        console.error("starter info failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/start/free") {
      try {
        if (request.method === "POST") {
          const stop = await requireAgreement(request, env);
          if (stop) return stop;
        }
        return await handleFreeSignup(request, env);
      } catch (err) {
        console.error("free signup failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    // Retired 2026-11: the old monthly plans. It only points to /start now (see stripe.ts).
    if (pathname === "/api/checkout") return handleCheckout(request, env);
    if (pathname === "/api/admin/stripe-check") {
      try {
        return await handleStripeCheck(request, env);
      } catch (err) {
        console.error("stripe check failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    // The Stripe dashboard destination was created as /api/stripe-webhook (hyphen); both addresses work.
    if (pathname === "/api/stripe/webhook" || pathname === "/api/stripe-webhook") {
      try {
        return await handleStripeWebhook(request, env);
      } catch (err) {
        console.error("handleStripeWebhook failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/billing") {
      try {
        return await handleBilling(request, env);
      } catch (err) {
        console.error("handleBilling failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/feedback") {
      try {
        return await handleFeedback(request, env);
      } catch (err) {
        console.error("handleFeedback failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/passkey" || pathname.startsWith("/api/passkey/")) {
      try {
        return await handlePasskey(request, env);
      } catch (err) {
        console.error("passkey failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/recovery/request" || pathname.startsWith("/api/claim/") || pathname === "/api/admin/access") {
      try {
        return await handleAccess(request, env);
      } catch (err) {
        console.error("access failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/signin") {
      try {
        return await handleSignIn(request, env);
      } catch (err) {
        console.error("sign-in page failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/callus" || pathname === "/api/admin/callus") {
      try {
        return await (pathname === "/api/callus" ? handleCallUs(request, env) : handleCallUsAdmin(request, env));
      } catch (err) {
        console.error("call us failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/admin/quote-forms") {
      try {
        return await handleQuoteFormAdmin(request, env);
      } catch (err) {
        console.error("quote form admin failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/broadcasts" || pathname === "/api/unsubscribe") {
      try {
        return await handleBroadcastsApi(request, env, pathname);
      } catch (err) {
        console.error("handleBroadcastsApi failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/admin") {
      try {
        return await handleAdmin(request, env);
      } catch (err) {
        console.error("handleAdmin failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/home") {
      try {
        return await handleHome(request, env);
      } catch (err) {
        console.error("handleHome failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/insurance/public" || pathname === "/api/insurance/public/file") {
      try {
        return await handlePublicInsurance(request, env);
      } catch (err) {
        console.error("handlePublicInsurance failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname.startsWith("/explain/") && request.method === "GET") return env.ASSETS.fetch(new URL("/explain", request.url));
    if (pathname.startsWith("/coi/") && request.method === "GET") return env.ASSETS.fetch(new URL("/coi", request.url));
    if (pathname === "/api/insurance") {
      try {
        return await handleInsurance(request, env);
      } catch (err) {
        console.error("handleInsurance failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/ticker" && request.method === "GET") {
      try {
        return await handlePublicTicker(env);
      } catch (err) {
        console.error("ticker failed", String(err));
        return json({ enabled: false });
      }
    }
    if (pathname === "/api/esign" || pathname === "/api/esign/record") {
      try {
        return await handleEsign(request, env);
      } catch (err) {
        console.error("handleEsign failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/sign/view" || pathname === "/api/sign/submit") {
      try {
        return await handleSign(request, env);
      } catch (err) {
        console.error("handleSign failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname.startsWith("/sign/") && request.method === "GET") {
      return env.ASSETS.fetch(new URL("/sign", request.url));
    }
    if (pathname === "/api/doc") {
      try {
        return await handleDoc(request, env);
      } catch (err) {
        console.error("handleDoc failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/quote") return Response.redirect(new URL("/q/dfw-painters", request.url).toString(), 302);
    if (pathname.startsWith("/q/") && request.method === "GET") {
      return await handleQuotePage(request, env, decodeURIComponent(pathname.slice(3)).slice(0, 60));
    }
    if (pathname === "/api/settings") {
      try {
        return await handleSettings(request, env);
      } catch (err) {
        console.error("settings failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/brief" && request.method === "POST") {
      try {
        return await handleBrief(request, env);
      } catch (err) {
        console.error("brief failed", String(err));
        return json({ error: "Something went wrong." }, 500);
      }
    }
    if (pathname === "/api/usage") {
      const user = await getSessionUser(env, request);
      if (!user) return json({ error: "Not signed in." }, 401);
      const c = await env.DB.prepare("SELECT id, plan, created_at AS createdAt FROM companies WHERE id = ?").bind(user.companyId).first<{ id: number; plan: string; createdAt?: string }>();
      return c ? json(await usageSummary(env, c)) : json({ error: "Not found." }, 404);
    }
    if (pathname === "/api/leads") {
      const user = await getSessionUser(env, request);
      if (!user) return json({ error: "Not signed in." }, 401);
      const rows = await env.DB.prepare(
        `SELECT l.id, l.name, l.email, l.phone, l.zip, l.status, l.source, l.notes, l.created_at AS createdAt,
                q.job_type AS jobType, q.sqft, q.low_cents AS lowCents, q.high_cents AS highCents, q.provider
           FROM leads l LEFT JOIN quotes q ON q.lead_id = l.id
          WHERE l.company_id = ? ORDER BY l.id DESC LIMIT 200`,
      )
        .bind(user.companyId)
        .all();
      return json({ company: user.companyName, leads: rows.results });
    }
    if (pathname.startsWith("/api/")) return json({ error: "Not found." }, 404);
    return env.ASSETS.fetch(request);
}

