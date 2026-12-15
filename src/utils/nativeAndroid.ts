import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import { handleNativeAuthCallbackUrl } from '@/utils/nativeAuth';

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

  // Handle cold-start deep links (e.g. returning from Google OAuth)
  CapacitorApp.getLaunchUrl()
    .then((launch) => {
      if (launch?.url) {
        handleNativeAuthCallbackUrl(launch.url);
      }
    })
    .catch(() => {});

  // Handle warm deep links while app is already running
  let urlListenerHandle: { remove: () => Promise<void> } | null = null;
  CapacitorApp.addListener('appUrlOpen', ({ url }) => {
    if (url) {
      handleNativeAuthCallbackUrl(url);
    }
  })
    .then((handle) => {
      urlListenerHandle = handle;
    })
    .catch(() => {});

  // Handle Android hardware / gesture back button gracefully
  let backListenerHandle: { remove: () => Promise<void> } | null = null;
  CapacitorApp.addListener('backButton', ({ canGoBack }) => {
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
