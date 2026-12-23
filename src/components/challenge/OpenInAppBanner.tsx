import React, { useEffect, useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Button } from '@/components/ui/button';
import { FaIcon } from '@/components/ui/fa-icon';
import { NATIVE_APP_SCHEME } from '@/utils/nativeAuth';

interface OpenInAppBannerProps {
  /** Path inside the Veno app, e.g. "/cbt/room/ABC123" or "/cbt/challenge/xyz" */
  appPath: string;
  label?: string;
}

/**
 * When a user opens a shared challenge/room URL on an Android mobile browser
 * (e.g. from WhatsApp, Telegram, or Chrome), this component automatically
 * bounces them into the installed Veno Android app via an Android intent URI
 * (with safe browser fallback) and renders a 1-tap "Open in Veno App" bar
 * for in-app browsers that require a user tap.
 */
export const OpenInAppBanner: React.FC<OpenInAppBannerProps> = ({
  appPath,
  label = 'Open this challenge in the Veno App',
}) => {
  const [dismissed, setDismissed] = useState(false);

  const isNative = Capacitor.isNativePlatform();
  const isAndroidBrowser = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return !isNative && /android/i.test(navigator.userAgent || '');
  }, [isNative]);

  const normalizedPath = appPath.startsWith('/') ? appPath : `/${appPath}`;

  const intentHref = useMemo(() => {
    if (typeof window === 'undefined') return '#';
    const fallbackUrl = encodeURIComponent(window.location.href);
    return `intent://app${normalizedPath}#Intent;scheme=${NATIVE_APP_SCHEME};package=${NATIVE_APP_SCHEME};S.browser_fallback_url=${fallbackUrl};end`;
  }, [normalizedPath]);

  const customSchemeHref = `${NATIVE_APP_SCHEME}://app${normalizedPath}`;

  useEffect(() => {
    if (!isAndroidBrowser || typeof window === 'undefined') return;

    const attemptKey = `veno_app_handoff:${normalizedPath}`;
    try {
      if (sessionStorage.getItem(attemptKey)) {
        return;
      }
      sessionStorage.setItem(attemptKey, '1');
    } catch {
      // Ignore private-mode storage restrictions
    }

    // Attempt automatic bounce into installed Veno Android app.
    // Because S.browser_fallback_url points back to the current web URL,
    // users without the app stay smoothly on this page with zero loops.
    const timer = window.setTimeout(() => {
      window.location.href = intentHref;
    }, 180);

    return () => window.clearTimeout(timer);
  }, [isAndroidBrowser, intentHref, normalizedPath]);

  if (isNative || !isAndroidBrowser || dismissed) {
    return null;
  }

  return (
    <div className="w-full bg-veno-primary text-white border-b border-emerald-700">
      <div className="max-w-3xl mx-auto px-3 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
            <FaIcon icon="fa-mobile-screen-button" className="text-sm text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-bold leading-tight truncate">{label}</p>
            <p className="text-[11px] text-white/85 truncate">
              Best experience with live sync &amp; anti-cheat lock
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            asChild
            size="sm"
            className="bg-white text-veno-primary hover:bg-white/90 font-bold h-8 px-3 text-xs"
          >
            <a
              href={intentHref}
              onClick={() => {
                // Secondary custom-scheme trigger for strict in-app webviews
                window.setTimeout(() => {
                  if (!document.hidden) {
                    window.location.href = customSchemeHref;
                  }
                }, 400);
              }}
            >
              <FaIcon icon="fa-arrow-up-right-from-square" className="mr-1.5 text-[11px]" />
              Open App
            </a>
          </Button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss open in app banner"
            className="w-7 h-7 rounded-md hover:bg-white/15 flex items-center justify-center text-white/80"
          >
            <FaIcon icon="fa-xmark" className="text-xs" />
          </button>
        </div>
      </div>
    </div>
  );
};
