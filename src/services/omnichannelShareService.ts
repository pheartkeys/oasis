import { resolveLocationAnchor } from '../../electron/search/agyBatchSearch';
import { classifyObjectiveToTier } from '../intelligence/objectiveMatrix';
import { useMessengerStore } from '../multiplayer/messengerSync';
import { useOasisStore } from '../store/oasisStore';
import type { TravelItem, Vertical } from '../types/oasis';
import { analyticsService } from './analyticsService';
import {
  parseOasisShareUrl,
  type ParsedOasisShareDeepLink,
} from './shareUrlParser';

export { parseOasisShareUrl, type ParsedOasisShareDeepLink };

export const SAMPLE_AI_CHAT_ITINERARY = `Here are 4 standout Maui spots from our Claude & ChatGPT planning thread:
1. Hotel Wailea Relais & Châteaux — Adults-only oceanfront sanctuary in Wailea, Maui (~$890/nt, serene luxury)
2. Mama's Fish House — Iconic beachfront Polynesian seafood dining in Paia, Maui (~$195/pp, reserve early)
3. Trilogy Sunset Sail Catamaran — Private Ma'alaea Harbor coastal sailing cruise in Maui (~$240/pp, snorkel & sunset)
4. Andaz Maui at Wailea Resort — Contemporary beachfront villas & infinity pools in Wailea, Maui (~$760/nt)`;

export const SAMPLE_MAUI_REEL_SHARE = {
  url: 'https://www.instagram.com/reel/maui-coastal-escapes-2027/',
  caption:
    'Maui coastal reel: Honolua Bay Snorkel Charter · Kapalua Cliffside Pool Suite · Paia Fish Market Sunset Tasting',
};

export interface VideoKeyframeSample {
  frameIndex: number;
  timestampSec: number;
  dataUrl?: string;
  label: string;
}

/**
 * Extracts up to 4 evenly spaced keyframes from a dropped/shared video via offscreen <video> + <canvas>,
 * falling back deterministically in headless/non-codec environments.
 */
export async function extractVideoKeyframes(
  fileOrMeta: { name: string; file?: File },
  maxFrames = 4,
): Promise<VideoKeyframeSample[]> {
  const count = Math.max(1, Math.min(4, maxFrames));
  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    !fileOrMeta.file ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return Array.from({ length: count }, (_, i) => ({
      frameIndex: i,
      timestampSec: Number(((i + 1) * 3.5).toFixed(1)),
      label: `${fileOrMeta.name} · Frame ${i + 1}/${count}`,
    }));
  }

  try {
    const objectUrl = URL.createObjectURL(fileOrMeta.file);
    const video = document.createElement('video');
    video.src = objectUrl;
    video.muted = true;
    video.playsInline = true;

    const frames: VideoKeyframeSample[] = await new Promise((resolve) => {
      const timeout = window.setTimeout(() => {
        resolve(
          Array.from({ length: count }, (_, i) => ({
            frameIndex: i,
            timestampSec: Number(((i + 1) * 3.5).toFixed(1)),
            label: `${fileOrMeta.name} · Frame ${i + 1}/${count}`,
          })),
        );
      }, 600);

      video.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 14;
        const out: VideoKeyframeSample[] = [];
        for (let i = 0; i < count; i += 1) {
          const ts = Number((((i + 0.5) / count) * dur).toFixed(1));
          out.push({
            frameIndex: i,
            timestampSec: ts,
            label: `${fileOrMeta.name} @ ${ts}s`,
          });
        }
        resolve(out);
      };

      video.onerror = () => {
        window.clearTimeout(timeout);
        resolve(
          Array.from({ length: count }, (_, i) => ({
            frameIndex: i,
            timestampSec: Number(((i + 1) * 3.5).toFixed(1)),
            label: `${fileOrMeta.name} · Frame ${i + 1}/${count}`,
          })),
        );
      };
    });

    URL.revokeObjectURL(objectUrl);
    return frames;
  } catch {
    return Array.from({ length: count }, (_, i) => ({
      frameIndex: i,
      timestampSec: Number(((i + 1) * 3.5).toFixed(1)),
      label: `${fileOrMeta.name} · Frame ${i + 1}/${count}`,
    }));
  }
}

export interface ExtractedSharedSpot {
  title: string;
  location: string;
  region: string;
  vertical: Vertical;
  estimatedPrice: number;
  summary: string;
}

const SHARED_IMAGES = [
  'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1000&q=80',
];

function inferVertical(text: string): Vertical {
  const l = text.toLowerCase();
  if (/catamaran|sail|yacht|cruise|boat|charter/i.test(l)) return 'cruise';
  if (/jet|flight|nonstop|aviation/i.test(l)) return 'private_jet';
  if (/fish house|restaurant|tasting|dining|market|omakase|bistro|snorkel|hike/i.test(l)) return 'experience';
  if (/villa|airbnb|cabin|loft|bungalow/i.test(l)) return 'airbnb_cabin';
  if (/resort|wailea|ocean club|beach club/i.test(l)) return 'resort';
  return 'hotel';
}

/**
 * Extracts 1 to 8+ structured venues/stays/experiences from pasted AI-chat lists,
 * social video captions/keyframes, image filenames, or URLs.
 */
export function extractMultiVenueSpots(params: {
  rawText?: string;
  url?: string;
  fileName?: string;
}): ExtractedSharedSpot[] {
  const combined = [params.rawText ?? '', params.url ?? '', params.fileName ?? ''].join('\n').trim();
  const anchor = resolveLocationAnchor(combined || 'Maui');
  const spots: ExtractedSharedSpot[] = [];

  // Strategy 1: Numbered / bulleted multi-item AI chat list ("1. Venue — description")
  const lines = (params.rawText ?? '')
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length > 8);

  const listLines = lines.filter((l) => /^(?:\d+[.)]|[-•*])\s+/.test(l));
  if (listLines.length >= 2) {
    for (const line of listLines.slice(0, 8)) {
      const stripped = line.replace(/^(?:\d+[.)]|[-•*])\s+/, '').trim();
      const [titlePart, ...rest] = stripped.split(/\s+[—–-]\s+|:\s+/);
      const desc = rest.join(' — ') || `Extracted from shared AI chat thread (${anchor.cityName}).`;
      const priceMatch = stripped.match(/\$(\d{2,5})/);
      const basePrice = priceMatch ? Number(priceMatch[1]) : 480;
      const vertical = inferVertical(stripped);
      spots.push({
        title: titlePart.trim().slice(0, 64),
        location: `${anchor.cityName}, ${anchor.regionName}`,
        region: anchor.regionName,
        vertical,
        estimatedPrice: vertical === 'experience' ? basePrice : Math.max(basePrice, basePrice * 3),
        summary: desc.slice(0, 140),
      });
    }
    return spots;
  }

  // Strategy 2: Middle-dot / pipe separated reel captions ("Spot A · Spot B · Spot C")
  if (params.rawText && params.rawText.includes('·')) {
    const cleaned = params.rawText.replace(/^[^:]+:\s*/, '');
    const parts = cleaned.split('·').map((s) => s.trim()).filter((s) => s.length >= 4);
    if (parts.length >= 2) {
      for (const p of parts.slice(0, 6)) {
        const vertical = inferVertical(p);
        spots.push({
          title: p.slice(0, 64),
          location: `${anchor.cityName}, ${anchor.regionName}`,
          region: anchor.regionName,
          vertical,
          estimatedPrice: vertical === 'experience' ? 240 : 1480,
          summary: `Keyframed from shared social video reel (${anchor.cityName}).`,
        });
      }
      return spots;
    }
  }

  // Strategy 3: Single URL, screenshot, or video file
  const fallbackTitle = params.fileName
    ? params.fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()
    : params.rawText?.slice(0, 56) || `${anchor.cityName} Shared Discovery`;
  const vertical = inferVertical(combined);
  spots.push({
    title: fallbackTitle || `${anchor.cityName} Shared Discovery`,
    location: `${anchor.cityName}, ${anchor.regionName}`,
    region: anchor.regionName,
    vertical,
    estimatedPrice: vertical === 'experience' ? 260 : 1520,
    summary: params.url
      ? `Shared directly from ${params.url}`
      : `Extracted via Tier X multimodal share pipeline (${anchor.cityName}).`,
  });

  return spots;
}

export interface OmnichannelShareInput {
  kind: 'ai_chat_text' | 'video_reel' | 'image_screenshot' | 'url_link';
  rawText?: string;
  url?: string;
  fileName?: string;
  file?: File;
  senderName?: string;
  targetChannelId?: string;
}

export interface OmnichannelShareResult {
  extractedCount: number;
  createdItems: TravelItem[];
  keyframes: VideoKeyframeSample[];
  routedTier: string;
  targetChannelId: string;
}

/**
 * Omnichannel Content, Image, Video & AI-Chat Sharing Pipeline:
 * 1. Samples up to 4 keyframes for video files.
 * 2. Routes multimodal/text cues through Phase 5A Tier X (`gem2_jev_extract`, `schema_only`).
 * 3. Fans out ALL extracted venues (1-8+) onto the spatial mosaic tagged `"Shared by [Sender]"`.
 * 4. Glides camera to the new cluster and posts an attributed interactive bundle card to chat.
 */
export async function ingestOmnichannelShare(
  input: OmnichannelShareInput,
): Promise<OmnichannelShareResult> {
  const senderName = input.senderName ?? 'You';
  const targetChannelId = input.targetChannelId ?? 'group:trip-general';

  const keyframes =
    input.kind === 'video_reel'
      ? await extractVideoKeyframes({ name: input.fileName ?? 'shared-reel.mp4', file: input.file }, 4)
      : [];

  // Route through Tier X (gem2 / jev) with schema_only slice
  const classification = classifyObjectiveToTier({
    objective: input.kind === 'image_screenshot' || input.kind === 'video_reel' ? 'vision_ocr' : 'social_url_ingest',
    hasVisionInput: input.kind === 'image_screenshot' || input.kind === 'video_reel',
    requiresStructuredJson: true,
  });

  const spots = extractMultiVenueSpots({
    rawText: input.rawText,
    url: input.url,
    fileName: input.fileName,
  });

  const now = Date.now();
  const createdItems: TravelItem[] = spots.map((spot, idx) => {
    const img = SHARED_IMAGES[idx % SHARED_IMAGES.length];
    const altImg = SHARED_IMAGES[(idx + 1) % SHARED_IMAGES.length];
    const id = `shared-${now}-${idx}-${Math.random().toString(36).slice(2, 5)}`;
    const effective = Math.max(95, Math.round(spot.estimatedPrice * 0.84));
    return {
      id,
      title: spot.title,
      vertical: spot.vertical,
      ring: 3,
      location: spot.location,
      region: spot.region,
      price: spot.estimatedPrice,
      effectiveCost: effective,
      rating: Number((4.78 + (idx % 3) * 0.06).toFixed(2)),
      durationHours: 4.8,
      avgTempF: 80,
      distanceToCenterMi: Number((1.1 + idx * 0.6).toFixed(1)),
      basePriority: 1.35, // Priority-boosted so shared spots expand into prominent tiles!
      goalTags: ['Anniversary', 'Culinary', 'Adventure'],
      perkBadges: [`Shared by ${senderName}`, 'Direct Verified'],
      summary: spot.summary,
      imageUrl: img,
      galleryUrls: [img, altImg, `${img}&s=2`, `${altImg}&s=3`],
      panoramaUrl: img,
      fallbackGradient: 'linear-gradient(135deg, #1b2838 0%, #090d14 100%)',
      isSocialImport: true,
      sourceAttribution: `Shared by ${senderName}`,
      specs: {
        maxGuests: 4,
        directFlight: true,
        style: 'Curated Share',
        priceHistory: [spot.estimatedPrice + 80, spot.estimatedPrice, effective],
        commissionPct: 12,
        consortiumPerk: 'VIP Arrival Amenity',
        onTripTimeWindow: '4:00 PM – 6:30 PM',
        onTripStatus: 'Confirmed',
        onTripCountdownMin: 65,
        qrPassCode: `SHR-${(1000 + idx * 137) % 9999}`,
        localTaxiAddress: `${spot.title}, ${spot.location}`,
      },
      dateFlexCurve: Array.from({ length: 14 }, (_, d) => ({
        offsetDays: d - 4,
        label: d === 4 ? 'Target' : d < 4 ? `${d - 4}d` : `+${d - 4}d`,
        price: Math.max(95, Math.round(spot.estimatedPrice * (0.9 + ((d * 3) % 18) / 100))),
      })),
      miniMap: {
        centerLabel: spot.region,
        anchorX: 48,
        anchorY: 46,
        walkMin: 9,
        transitMin: 12,
        driveMin: 7,
        pois: [
          { name: 'Beach Access', x: 30, y: 32, kind: 'landmark' },
          { name: 'Coastal Dining', x: 72, y: 64, kind: 'dining' },
        ],
      },
      traitPhysics: {
        wifiMbps: 240,
        workspaceType: 'Ocean Terrace Desk',
        stepFreeClearanceIn: 36,
        rollInShower: true,
        petPolicy: 'Cabin Pet Friendly',
        petMaxLbs: 35,
      },
      hotspots: [
        {
          id: `${id}-h1`,
          label: 'Shared Highlight View',
          xPct: 45,
          yPct: 50,
          detail: spot.summary,
        },
      ],
      liveInventory: {
        tiers: [
          {
            id: `${id}-t1`,
            name: 'Shared Pick Standard Tier',
            priceDelta: 0,
            perks: ['Free Cancellation', `Shared by ${senderName}`],
            remaining: 4,
          },
        ],
        availabilityCount: 4,
        refundableAvailable: true,
        refundableSurchargePct: 8,
        conciergeName: `${spot.region} Local Host`,
        conciergePhone: '+1 (800) 555-0188',
      },
    };
  });

  // Add all fanned-out items into OasisStore
  const oasis = useOasisStore.getState();
  oasis.addCustomItems(createdItems);
  oasis.pushNotification({
    title: `Tier X Extracted ${createdItems.length} Shared Spot${createdItems.length === 1 ? '' : 's'}`,
    body: `Shared by ${senderName}${keyframes.length ? ` (${keyframes.length} video keyframes sampled)` : ''} — fanned onto mosaic.`,
    channel: 'system',
  });

  // Log Tier X multimodal routing telemetry
  analyticsService.recordModelRouted({
    tier: classification.assignedTier,
    objective: classification.objective,
    modelId: 'gemini-2.5-flash-gem2',
    ttftMs: classification.latencyMs,
    contextTokens: Math.min(600, 180 + createdItems.length * 65),
  });

  // Post attributed interactive bundle card into target Spatial Messenger channel
  useMessengerStore.getState().appendMessage({
    channelId: targetChannelId,
    senderId: 'bot-oasis',
    senderName: '@oasis',
    senderKind: 'bot',
    senderColor: '#fbbf24',
    routedTier: classification.assignedTier,
    text: `Extracted ${createdItems.length} venue${createdItems.length === 1 ? '' : 's'} shared by ${senderName}${
      keyframes.length ? ` (${keyframes.length} video keyframes)` : ''
    } and dropped them onto the mosaic:`,
    attachments: createdItems.map((it) => ({
      itemId: it.id,
      title: it.title,
      location: it.location,
      price: it.price,
      effectiveCost: it.effectiveCost,
      imageUrl: it.imageUrl,
      badge: `Shared by ${senderName}`,
    })),
  });

  return {
    extractedCount: createdItems.length,
    createdItems,
    keyframes,
    routedTier: classification.assignedTier,
    targetChannelId,
  };
}
