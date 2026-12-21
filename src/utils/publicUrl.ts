import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';

export const PUBLIC_WEB_ORIGIN = 'https://www.venobot.com.ng';

/**
 * Returns the public shareable website origin.
 * On native Android (Capacitor), window.location.origin is "https://localhost",
 * so we always return the public production domain for shared links and email links.
 */
export function getPublicOrigin(): string {
  if (Capacitor.isNativePlatform()) {
    return PUBLIC_WEB_ORIGIN;
  }
  if (typeof window !== 'undefined' && window.location.origin) {
    return window.location.origin;
  }
  return PUBLIC_WEB_ORIGIN;
}

/**
 * Shares a link using the native Android share sheet on Capacitor,
 * Web Share API where supported, or clipboard fallback.
 * Returns 'shared' | 'copied' | 'cancelled' | 'failed'.
 */
export async function shareLink(params: {
  title: string;
  text: string;
  url: string;
}): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  if (Capacitor.isNativePlatform()) {
    try {
      await Share.share({
        title: params.title,
        text: params.text,
        url: params.url,
        dialogTitle: params.title,
      });
      return 'shared';
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('cancel') || msg.includes('dismiss')) {
        return 'cancelled';
      }
      // Fall through to clipboard copy if share sheet fails
    }
  } else if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: params.title,
        text: params.text,
        url: params.url,
      });
      return 'shared';
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(params.url);
      return 'copied';
    }
  } catch {
    // Ignore clipboard error
  }
  return 'failed';
}
