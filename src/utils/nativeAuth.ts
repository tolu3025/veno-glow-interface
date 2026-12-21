import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { supabase } from '@/integrations/supabase/client';
import { PUBLIC_WEB_ORIGIN } from '@/utils/publicUrl';
import { toast } from 'sonner';

export const NATIVE_APP_SCHEME = 'com.ng.venobot.app';
export const NATIVE_OAUTH_REDIRECT_URL = `${NATIVE_APP_SCHEME}://auth-callback`;
export const WEB_MOBILE_AUTH_BRIDGE_URL = `${PUBLIC_WEB_ORIGIN}/mobile-auth-callback`;
const RETURN_TO_STORAGE_KEY = 'veno_oauth_return_to';

/**
 * Returns the appropriate auth redirect URL for email signup/reset links.
 */
export function getAuthRedirectUrl(webPath: string): string {
  if (Capacitor.isNativePlatform()) {
    return WEB_MOBILE_AUTH_BRIDGE_URL;
  }
  return `${window.location.origin}${webPath}`;
}

/**
 * Initiates Google OAuth sign-in.
 * - On web: uses standard browser redirect to window.location.origin + returnTo.
 * - On native Android (Capacitor): opens Google OAuth in a Chrome Custom Tab via
 *   our https://www.venobot.com.ng/mobile-auth-callback bridge so that even if
 *   Supabase redirects to the website origin, the browser hands tokens straight
 *   back into com.ng.venobot.app://auth-callback inside the Android app.
 */
export async function signInWithGoogle(returnTo: string = '/cbt'): Promise<{ error: Error | null }> {
  if (!Capacitor.isNativePlatform()) {
    const redirectUrl = `${window.location.origin}${returnTo}`;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: redirectUrl,
      },
    });
    return { error };
  }

  try {
    localStorage.setItem(RETURN_TO_STORAGE_KEY, returnTo);

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: WEB_MOBILE_AUTH_BRIDGE_URL,
        skipBrowserRedirect: true,
        queryParams: {
          access_type: 'offline',
          prompt: 'select_account',
        },
      },
    });

    if (error) {
      return { error };
    }

    if (!data?.url) {
      return { error: new Error('Unable to start Google sign-in. Please try again.') };
    }

    // Start via our mobile-auth-callback bridge on www.venobot.com.ng so
    // the browser marks this login as originating from the Android app.
    const bridgeStartUrl = `${WEB_MOBILE_AUTH_BRIDGE_URL}?start=${encodeURIComponent(data.url)}`;

    await Browser.open({
      url: bridgeStartUrl,
      presentationStyle: 'popover',
    });

    return { error: null };
  } catch (err) {
    return {
      error: err instanceof Error ? err : new Error('Failed to open Google sign-in'),
    };
  }
}

/**
 * Handles deep-link URLs returned to the Android app after OAuth / email verification
 * or Flutterwave payment checkout.
 */
export async function handleNativeAuthCallbackUrl(rawUrl: string): Promise<boolean> {
  if (!rawUrl || !rawUrl.startsWith(`${NATIVE_APP_SCHEME}://`)) {
    return false;
  }

  // Close the Chrome Custom Tab if it is still open
  Browser.close().catch(() => {});

  try {
    const parsedUrl = new URL(rawUrl);

    // Handle native payment return deep links (e.g. com.ng.venobot.app://app/payment/success?...)
    if (
      parsedUrl.pathname.startsWith('/payment/success') ||
      parsedUrl.pathname.startsWith('/payment/failed')
    ) {
      const targetRoute = `${parsedUrl.pathname}${parsedUrl.search}`;
      window.location.assign(targetRoute);
      return true;
    }

    const queryParams = parsedUrl.searchParams;
    const hashString = parsedUrl.hash.startsWith('#') ? parsedUrl.hash.slice(1) : parsedUrl.hash;
    const hashParams = new URLSearchParams(hashString);

    const oauthError =
      queryParams.get('error_description') ||
      hashParams.get('error_description') ||
      queryParams.get('error') ||
      hashParams.get('error');

    if (oauthError) {
      toast.error(decodeURIComponent(oauthError.replace(/\+/g, ' ')));
      return true;
    }

    const code = queryParams.get('code');
    const accessToken = hashParams.get('access_token') || queryParams.get('access_token');
    const refreshToken = hashParams.get('refresh_token') || queryParams.get('refresh_token');

    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        console.error('OAuth code exchange error:', error);
        toast.error(error.message || 'Failed to complete Google sign-in');
        return true;
      }
    } else if (accessToken && refreshToken) {
      const { error } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      if (error) {
        console.error('OAuth setSession error:', error);
        toast.error(error.message || 'Failed to complete Google sign-in');
        return true;
      }
    } else {
      return false;
    }

    const savedReturnTo = localStorage.getItem(RETURN_TO_STORAGE_KEY) || '/cbt';
    localStorage.removeItem(RETURN_TO_STORAGE_KEY);
    toast.success('Signed in with Google!');

    const currentPath = window.location.pathname;
    if (currentPath !== savedReturnTo && !['/auth', '/signup', '/pwa/auth'].includes(currentPath)) {
      window.location.assign(savedReturnTo);
    }

    return true;
  } catch (err) {
    console.error('Error handling native auth callback URL:', err);
    toast.error('Failed to complete sign-in. Please try again.');
    return true;
  }
}
