import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { SplashScreen } from '@capacitor/splash-screen';
import { handleNativeAuthCallbackUrl, NATIVE_APP_SCHEME } from '@/utils/nativeAuth';

const TRUSTED_WEB_HOSTS = new Set(['www.venobot.com.ng', 'venobot.com.ng']);

let challengeLockActive = false;
let onChallengeBackBlocked: (() => void) | null = null;

/**
 * Locks or unlocks Android hardware/gesture back button navigation
 * while a live challenge match is active.
 */
export function setChallengeLockActive(active: boolean, onBlockedBack?: () => void): void {
  challengeLockActive = active;
  onChallengeBackBlocked = active ? onBlockedBack ?? null : null;
}

/**
 * Extracts an internal app route from either:
 *  - Android App Link: https://www.venobot.com.ng/cbt/room/ABC123
 *  - Custom scheme:    com.ng.venobot.app://app/cbt/room/ABC123
 *                      com.ng.venobot.app://cbt/room/ABC123
 */
export function extractInternalRouteFromDeepLink(rawUrl: string): string | null {
  if (!rawUrl) return null;

  try {
    const parsed = new URL(rawUrl);

    if (parsed.protocol === `${NATIVE_APP_SCHEME}:`) {
      const host = (parsed.hostname || '').replace(/^\/+|\/+$/g, '');
      const pathname = parsed.pathname || '';
      let routePath = pathname;

      if (host && host !== 'app' && host !== 'auth-callback') {
        routePath = `/${host}${pathname.startsWith('/') ? pathname : `/${pathname}`}`;
      }

      if (!routePath || routePath === '/' || routePath === '/auth-callback') {
        return null;
      }

      return `${routePath}${parsed.search}${parsed.hash}`;
    }

    if (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      TRUSTED_WEB_HOSTS.has(parsed.hostname.toLowerCase())
    ) {
      const routePath = parsed.pathname || '/';
      if (
        routePath.startsWith('/cbt/room') ||
        routePath.startsWith('/cbt/challenge') ||
        routePath.startsWith('/cbt/streak-challenge') ||
        routePath.startsWith('/payment/')
      ) {
        return `${routePath}${parsed.search}${parsed.hash}`;
      }
    }
  } catch (err) {
    console.warn('Could not parse deep link URL:', rawUrl, err);
  }

  return null;
}

/**
 * Handles all incoming native deep-link URLs (OAuth, payment callbacks, challenge rooms, 1v1 links).
 */
export async function handleNativeDeepLinkUrl(rawUrl: string): Promise<boolean> {
  if (!rawUrl) return false;

  // 1. Check OAuth / payment callback handler first
  const handledAuth = await handleNativeAuthCallbackUrl(rawUrl);
  if (handledAuth) return true;

  // 2. Route challenge/room/app deep links into the Capacitor WebView
  const internalRoute = extractInternalRouteFromDeepLink(rawUrl);
  if (!internalRoute) return false;

  Browser.close().catch(() => {});

  const currentFull = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (currentFull !== internalRoute) {
    window.location.assign(internalRoute);
  }
  return true;
}

/**
 * Initializes native Android behaviors when running inside Capacitor.
 * Status bar & edge-to-edge safe-area insets are managed natively in MainActivity.java.
 * Safely no-ops when running in a standard web browser.
 */
export function initNativeAndroid(): () => void {
  if (!Capacitor.isNativePlatform()) {
    return () => {};
  }

  // Ensure splash screen hides smoothly once the React app mounts
  SplashScreen.hide().catch(() => {});

  // Handle cold-start deep links (OAuth, challenge links, room links)
  CapacitorApp.getLaunchUrl()
    .then((launch) => {
      if (launch?.url) {
        handleNativeDeepLinkUrl(launch.url);
      }
    })
    .catch(() => {});

  // Handle warm deep links while app is already running
  let urlListenerHandle: { remove: () => Promise<void> } | null = null;
  CapacitorApp.addListener('appUrlOpen', ({ url }) => {
    if (url) {
      handleNativeDeepLinkUrl(url);
    }
  })
    .then((handle) => {
      urlListenerHandle = handle;
    })
    .catch(() => {});

  // Handle Android hardware / gesture back button gracefully
  let backListenerHandle: { remove: () => Promise<void> } | null = null;
  CapacitorApp.addListener('backButton', ({ canGoBack }) => {
    if (challengeLockActive) {
      onChallengeBackBlocked?.();
      return;
    }

    if (canGoBack && window.location.pathname !== '/' && window.location.pathname !== '/dashboard') {
      window.history.back();
    } else {
      CapacitorApp.exitApp();
    }
  })
    .then((handle) => {
      backListenerHandle = handle;
    })
    .catch(() => {});

  return () => {
    urlListenerHandle?.remove().catch(() => {});
    backListenerHandle?.remove().catch(() => {});
  };
}
