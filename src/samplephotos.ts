import type { Site } from "./sitecore.ts";

/**
 * Gate 2 in code (D37, Rogelio 2026-12-13): a site can't publish while any picture is still a "Sample photo".
 * A sample photo is either a template's stock photo (admin's default for a photo space, drawn with data-template-photo)
 * or a picture made with the AI image tool (site.photos[].ai). The check reads the pages as they would be published,
 * so a photo space that is turned off or covered by the painter's own photo does not count.
 */

export interface SampleHits { slots: string[]; ai: string[] }

export function findSamplePhotos(htmls: string[], site: Pick<Site, "photos">, companyId: number): SampleHits {
  const slots = new Set<string>();
  const ai = new Set<string>();
  const aiIds = site.photos.filter((p) => p.ai).map((p) => p.id);
  for (const h of htmls) {
    for (const m of h.matchAll(/data-template-photo="([^"]+)"/g)) slots.add(m[1]);
    for (const id of aiIds) if (h.includes(`/site-photo/${companyId}/${id}`)) ai.add(id);
  }
  return { slots: [...slots].sort(), ai: [...ai] };
}

/** Plain sentences for the editor (fixed wording so the Spanish screen can translate them). */
export function sampleBlockers(h: SampleHits): string[] {
  const out: string[] = [];
  if (h.slots.length) out.push("Some photo spaces still show a sample photo. Add your own job photo to each one under Look and Google, Photo spaces.", `(${h.slots.join(", ")})`);
  if (h.ai.length) out.push("Your site still uses pictures made with AI (sample photos). Replace them with your own job photos before you publish.");
  return out;
}
