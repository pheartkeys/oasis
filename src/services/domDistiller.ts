export interface DistilledDomPayload {
  domain: string;
  rawHtmlBytes: number;
  rawHtmlTokens: number;
  distilledTokens: number;
  tokenSavingsPct: number;
  jsonLdRecords: Array<Record<string, unknown>>;
  extractedFacts: {
    resortFeeUsd?: number;
    parkingFeeUsd?: number;
    directPerks: string[];
    wifiMbps?: number;
    stepFreeInches?: number;
    rollInShower?: boolean;
    petPolicy?: string;
    aboundWindowNote?: string;
  };
  a11yLandmarks: string[];
  hasContradictoryFees: boolean;
  distilledText: string;
}

export const MAX_DISTILLED_TOKENS = 900;
const MAX_DISTILLED_CHARS = MAX_DISTILLED_TOKENS * 4; // 3,600 chars (~900 tokens)

const ALLOWED_JSONLD_TYPES = new Set([
  'Hotel',
  'LodgingBusiness',
  'Resort',
  'Flight',
  'Restaurant',
  'Offer',
  'Product',
]);

/**
 * DOM-to-A11y Low-Token Distiller:
 * 1. Extracts structured JSON-LD (Hotel, LodgingBusiness, Flight, Restaurant, Offer) BEFORE stripping scripts.
 * 2. Strips <script>, <style>, <noscript>, inline <svg>, tracking pixels, <nav>, <footer>, <aside>, and ad containers.
 * 3. Extracts fee disclosures, accessibility/pet/Wi-Fi specs, and condensed A11y landmarks.
 * 4. Strictly caps output payload at <= 900 estimated tokens (saving >95% of raw webpage tokens).
 */
export function distillHtmlToLowTokenPayload(
  rawHtml: string,
  domain = 'supplier.example.com',
): DistilledDomPayload {
  const rawHtmlBytes = rawHtml.length;
  const rawHtmlTokens = Math.max(1, Math.ceil(rawHtmlBytes / 4));

  // Step 1: Extract structured JSON-LD blocks before stripping <script>
  const jsonLdRecords: Array<Record<string, unknown>> = [];
  const jsonLdRe = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldMatch: RegExpExecArray | null;
  while ((ldMatch = jsonLdRe.exec(rawHtml)) !== null) {
    try {
      const parsed = JSON.parse(ldMatch[1].trim()) as Record<string, unknown> | Array<Record<string, unknown>>;
      const list = Array.isArray(parsed) ? parsed : [parsed];
      for (const rec of list) {
        const typeVal = String(rec['@type'] ?? '');
        if (ALLOWED_JSONLD_TYPES.has(typeVal)) {
          jsonLdRecords.push({
            '@type': typeVal,
            name: rec.name,
            priceRange: rec.priceRange,
            price: (rec.offers as Record<string, unknown> | undefined)?.price ?? rec.price,
            currency: (rec.offers as Record<string, unknown> | undefined)?.priceCurrency,
            amenityFeature: Array.isArray(rec.amenityFeature)
              ? (rec.amenityFeature as Array<Record<string, unknown>>)
                  .slice(0, 6)
                  .map((a) => a.name ?? a)
              : undefined,
          });
        }
      }
    } catch {
      // Skip malformed JSON-LD
    }
  }

  // Step 2: Strip scripts, styles, inline SVG paths, tracking pixels, nav/footer/aside, and ad containers
  const stripped = rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<aside[\s\S]*?<\/aside>/gi, ' ')
    .replace(/<img[^>]*(?:width=["']?1["']?|pixel|tracker|doubleclick|analytics)[^>]*>/gi, ' ')
    .replace(
      /<(?:div|section)[^>]*(?:class|id)=["'][^"']*(?:ad-|ads-|banner|cookie|promo-popup|sponsor|tracker|sidebar-ad)[^"']*["'][^>]*>[\s\S]*?<\/(?:div|section)>/gi,
      ' ',
    );

  // Step 3: Extract condensed A11y headings & landmark labels
  const a11yLandmarks: string[] = [];
  const headingRe = /<(?:h1|h2|h3)[^>]*>([\s\S]*?)<\/(?:h1|h2|h3)>/gi;
  let hMatch: RegExpExecArray | null;
  while ((hMatch = headingRe.exec(stripped)) !== null && a11yLandmarks.length < 10) {
    const clean = hMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (clean.length >= 3) a11yLandmarks.push(clean.slice(0, 90));
  }

  // Flatten remaining visible body text
  const plainText = stripped
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();

  // Extract structured facts via deterministic clause patterns
  const resortFeeMatches = Array.from(
    plainText.matchAll(/(?:resort|destination)\s+fee[^$]{0,24}\$(\d{1,3})/gi),
  ).map((m) => Number(m[1]));
  const hasZeroResortFee =
    /\b(?:no|\$0|zero|waived)\s+(?:mandatory\s+)?(?:resort|destination)\s+fee/i.test(plainText);
  const resortFeeUsd = hasZeroResortFee
    ? 0
    : resortFeeMatches.length > 0
      ? resortFeeMatches[0]
      : undefined;

  const uniqueResortFees = new Set([
    ...resortFeeMatches,
    ...(hasZeroResortFee ? [0] : []),
  ]);
  const hasContradictoryFees = uniqueResortFees.size > 1;

  const parkingMatch = plainText.match(/(?:valet|self[- ])?parking[^$]{0,20}\$(\d{1,3})/i);
  const freeParking = /\b(?:free|complimentary)\s+(?:owner\s+)?(?:valet\s+|self[- ])?parking/i.test(
    plainText,
  );
  const parkingFeeUsd = freeParking ? 0 : parkingMatch ? Number(parkingMatch[1]) : undefined;

  const wifiMatch = plainText.match(/(\d{2,4})\s*mbps/i);
  const wifiMbps = wifiMatch ? Number(wifiMatch[1]) : undefined;

  const stepFreeMatch = plainText.match(/(\d{2})\s*(?:"|in(?:ch|ches)?)\s*(?:door|clearance|step[- ]free|roll[- ]in)/i);
  const stepFreeInches = stepFreeMatch ? Number(stepFreeMatch[1]) : undefined;
  const rollInShower = /roll[- ]in\s+shower/i.test(plainText);

  const petMatch = plainText.match(/(?:pet|dog|cabin\s+pet)[^.]{0,90}/i);
  const petPolicy = petMatch ? petMatch[0].trim().slice(0, 80) : undefined;

  const aboundMatch = plainText.match(/(?:61[- ]day|60[- ]day|abound|holding\s+account)[^.]{0,110}/i);
  const aboundWindowNote = aboundMatch ? aboundMatch[0].trim().slice(0, 100) : undefined;

  const directPerks: string[] = [];
  if (/free\s+breakfast|complimentary\s+breakfast/i.test(plainText)) directPerks.push('Complimentary Breakfast');
  if (/late\s+checkout/i.test(plainText)) directPerks.push('Late Checkout');
  if (/\$100\s+(?:property|resort|dining)\s+credit/i.test(plainText)) directPerks.push('$100 Property Credit');
  if (/free\s+cancellation/i.test(plainText)) directPerks.push('Free Cancellation');

  // Extract high-signal sentences matching fee/accessibility/pet/wifi/abound keywords
  const sentences = plainText.split(/(?<=[.!?])\s+/);
  const keyClauses = sentences
    .filter((s) =>
      /(?:resort fee|destination fee|parking|wifi|mbps|roll-in|step-free|wheelchair|pet|kennel|abound|61-day|waitlist|breakfast|credit)/i.test(
        s,
      ),
    )
    .slice(0, 8)
    .map((s) => s.slice(0, 180));

  const compactObject = {
    domain,
    landmarks: a11yLandmarks.slice(0, 6),
    jsonLd: jsonLdRecords.slice(0, 3),
    facts: {
      resortFeeUsd,
      parkingFeeUsd,
      wifiMbps,
      stepFreeInches,
      rollInShower,
      petPolicy,
      directPerks,
      aboundWindowNote,
    },
    clauses: keyClauses,
  };

  let distilledText = JSON.stringify(compactObject);
  if (distilledText.length > MAX_DISTILLED_CHARS) {
    distilledText = distilledText.slice(0, MAX_DISTILLED_CHARS - 3) + '...';
  }

  const distilledTokens = Math.min(MAX_DISTILLED_TOKENS, Math.ceil(distilledText.length / 4));
  const tokenSavingsPct = Number(
    Math.max(0, Math.min(99.9, ((rawHtmlTokens - distilledTokens) / rawHtmlTokens) * 100)).toFixed(1),
  );

  return {
    domain,
    rawHtmlBytes,
    rawHtmlTokens,
    distilledTokens,
    tokenSavingsPct,
    jsonLdRecords,
    extractedFacts: {
      resortFeeUsd,
      parkingFeeUsd,
      directPerks,
      wifiMbps,
      stepFreeInches,
      rollInShower,
      petPolicy,
      aboundWindowNote,
    },
    a11yLandmarks,
    hasContradictoryFees,
    distilledText,
  };
}
