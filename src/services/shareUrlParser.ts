export interface ParsedOasisShareDeepLink {
  valid: boolean;
  url?: string;
  text?: string;
  channel?: string;
  sender?: string;
  error?: string;
}

/**
 * Pure isomorphic parser & sanitizer for custom `oasis://share?url=...&text=...&channel=...` deep links.
 * Rejects javascript:/file: payloads and caps query string sizes cleanly.
 */
export function parseOasisShareUrl(rawDeepLink: string): ParsedOasisShareDeepLink {
  try {
    const parsed = new URL(rawDeepLink.trim());
    if (parsed.protocol !== 'oasis:') {
      return { valid: false, error: `Unsupported protocol "${parsed.protocol}"` };
    }
    const rawUrl = parsed.searchParams.get('url')?.trim();
    if (rawUrl && !/^https?:\/\//i.test(rawUrl)) {
      return { valid: false, error: 'Shared URL parameter must use http:// or https://' };
    }
    const rawText = parsed.searchParams
      .get('text')
      ?.replace(/<[^>]*>/g, '')
      .trim()
      .slice(0, 2000);
    const channel = parsed.searchParams
      .get('channel')
      ?.replace(/[^a-zA-Z0-9:_-]/g, '')
      .slice(0, 64);
    const sender = parsed.searchParams
      .get('sender')
      ?.replace(/[^a-zA-Z0-9 _-]/g, '')
      .slice(0, 40);

    if (!rawUrl && !rawText) {
      return { valid: false, error: 'Deep link missing url or text payload' };
    }
    return {
      valid: true,
      url: rawUrl || undefined,
      text: rawText || undefined,
      channel: channel || 'group:trip-general',
      sender: sender || 'Shared Link',
    };
  } catch {
    return { valid: false, error: 'Malformed oasis:// deep link' };
  }
}
