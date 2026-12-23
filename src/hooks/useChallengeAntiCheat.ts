import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { toast } from '@/hooks/use-toast';
import { setChallengeLockActive } from '@/utils/nativeAndroid';

declare global {
  interface Window {
    VenoAndroidSecurity?: {
      setSecureScreen?: (enabled: boolean) => void;
    };
  }
}

export interface UseChallengeAntiCheatOptions {
  /** Whether anti-cheat lock is currently enforced (active match only) */
  active: boolean;
  /** Number of leave/app-switch strikes before auto-submitting (default: 3) */
  maxViolations?: number;
  /** Called automatically when the user hits maxViolations */
  onForceSubmit: () => void;
}

export interface ChallengeAntiCheatState {
  violations: number;
  maxViolations: number;
  warningVisible: boolean;
  warningMessage: string;
  wasForceSubmitted: boolean;
  dismissWarning: () => void;
}

/**
 * Enforces strict anti-cheat rules during an active challenge match:
 *  - Blocks text selection, copying, cutting, long-press menus, drag, and copy/inspect shortcuts
 *  - Enables Android WindowManager.LayoutParams.FLAG_SECURE to block screenshots & screen recording
 *  - Locks Android hardware/gesture Back Button and browser Back / unload navigation
 *  - Detects app backgrounding, switching apps, split-screen, and tab switches
 *  - Issues 2 warnings and auto-submits the match on the 3rd leave violation
 */
export function useChallengeAntiCheat({
  active,
  maxViolations = 3,
  onForceSubmit,
}: UseChallengeAntiCheatOptions): ChallengeAntiCheatState {
  const [violations, setViolations] = useState(0);
  const [warningVisible, setWarningVisible] = useState(false);
  const [warningMessage, setWarningMessage] = useState('');
  const [wasForceSubmitted, setWasForceSubmitted] = useState(false);

  const violationsRef = useRef(0);
  const forceSubmitRef = useRef(onForceSubmit);
  const lastLeaveEventAtRef = useRef(0);
  const lastCopyToastAtRef = useRef(0);
  const activatedAtRef = useRef(0);
  const forcedRef = useRef(false);

  useEffect(() => {
    forceSubmitRef.current = onForceSubmit;
  }, [onForceSubmit]);

  const showBlockedActionToast = useCallback((message: string) => {
    const now = Date.now();
    if (now - lastCopyToastAtRef.current < 1800) return;
    lastCopyToastAtRef.current = now;
    toast({
      title: 'Anti-Cheat Active',
      description: message,
      variant: 'destructive',
    });
  }, []);

  const recordLeaveViolation = useCallback(
    (reason: string) => {
      if (!active || forcedRef.current) return;

      const now = Date.now();
      // Ignore transient focus flickers immediately after countdown ends
      if (now - activatedAtRef.current < 1200) return;
      // Deduplicate simultaneous blur + visibilitychange + appStateChange for one leave
      if (now - lastLeaveEventAtRef.current < 1500) return;
      lastLeaveEventAtRef.current = now;

      const nextCount = violationsRef.current + 1;
      violationsRef.current = nextCount;
      setViolations(nextCount);

      if (nextCount >= maxViolations) {
        forcedRef.current = true;
        setWasForceSubmitted(true);
        setWarningVisible(false);
        toast({
          title: 'Challenge Auto-Submitted',
          description: `You left the challenge screen ${nextCount} times. Your current answers have been submitted.`,
          variant: 'destructive',
        });
        forceSubmitRef.current();
        return;
      }

      const remaining = maxViolations - nextCount;
      const msg =
        remaining === 1
          ? `FINAL WARNING (${nextCount}/${maxViolations}): ${reason}. Leaving the app one more time will immediately end and submit your challenge!`
          : `Warning ${nextCount} of ${maxViolations}: ${reason}. Stay inside Veno — ${remaining} more leave${remaining > 1 ? 's' : ''} will auto-submit your challenge.`;

      setWarningMessage(msg);
      setWarningVisible(true);
      toast({
        title: `Leave Warning (${nextCount}/${maxViolations})`,
        description: 'Do not leave the app or switch tabs while a challenge is running.',
        variant: 'destructive',
      });
    },
    [active, maxViolations]
  );

  useEffect(() => {
    if (!active) {
      document.body.classList.remove('veno-anticheat-lock');
      setChallengeLockActive(false);
      try {
        window.VenoAndroidSecurity?.setSecureScreen?.(false);
      } catch {
        // Ignore if native bridge unavailable
      }
      return;
    }

    activatedAtRef.current = Date.now();
    document.body.classList.add('veno-anticheat-lock');

    // 1. Native Android FLAG_SECURE (blocks screenshots, screen recording, Circle to Search)
    try {
      window.VenoAndroidSecurity?.setSecureScreen?.(true);
    } catch {
      // Ignore on web
    }

    // 2. Native Android hardware/gesture Back Button lock
    setChallengeLockActive(true, () => {
      showBlockedActionToast('You cannot leave or press Back while a challenge is in progress.');
    });

    // 3. Block copy, cut, context menu, text selection, drag
    const blockCopyEvent = (e: Event) => {
      e.preventDefault();
      try {
        window.getSelection()?.removeAllRanges();
      } catch {
        // Ignore
      }
      showBlockedActionToast('Copying or selecting challenge questions is disabled.');
    };

    const blockSelectOrDrag = (e: Event) => {
      e.preventDefault();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = (e.key || '').toLowerCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;

      const blockedCombo =
        (ctrlOrMeta && ['c', 'x', 'a', 'p', 's', 'u'].includes(key)) ||
        (ctrlOrMeta && e.shiftKey && ['i', 'j', 'c', 's'].includes(key)) ||
        key === 'f12' ||
        key === 'printscreen';

      if (blockedCombo) {
        e.preventDefault();
        e.stopPropagation();
        showBlockedActionToast('Keyboard shortcuts and copying are disabled during challenges.');
      }
    };

    document.addEventListener('copy', blockCopyEvent, true);
    document.addEventListener('cut', blockCopyEvent, true);
    document.addEventListener('contextmenu', blockCopyEvent, true);
    document.addEventListener('selectstart', blockSelectOrDrag, true);
    document.addEventListener('dragstart', blockSelectOrDrag, true);
    window.addEventListener('keydown', handleKeyDown, true);

    // 4. Web Back button & tab close guard
    let pushedHistoryGuard = false;
    try {
      window.history.pushState({ venoChallengeLock: true }, '', window.location.href);
      pushedHistoryGuard = true;
    } catch {
      // Ignore
    }

    const handlePopState = () => {
      if (!active || forcedRef.current) return;
      try {
        window.history.pushState({ venoChallengeLock: true }, '', window.location.href);
      } catch {
        // Ignore
      }
      showBlockedActionToast('Navigation is locked until you finish and submit the challenge.');
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (forcedRef.current) return;
      e.preventDefault();
      e.returnValue = 'Your challenge is still active. Leaving will forfeit your progress.';
      return e.returnValue;
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('beforeunload', handleBeforeUnload);

    // 5. App leave / tab switch detection
    const handleVisibilityChange = () => {
      if (document.hidden) {
        recordLeaveViolation('You switched away from the challenge screen');
      }
    };

    const handleWindowBlur = () => {
      // On native Android, visibilitychange + appStateChange accurately detect leaving
      // without false-triggering on system volume buttons or notification peeks.
      if (!Capacitor.isNativePlatform()) {
        recordLeaveViolation('You clicked outside the challenge window');
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);

    let appStateHandle: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) {
          recordLeaveViolation('You minimized or left the Veno app');
        }
      })
        .then((handle) => {
          appStateHandle = handle;
        })
        .catch(() => {});
    }

    return () => {
      document.body.classList.remove('veno-anticheat-lock');
      setChallengeLockActive(false);
      try {
        window.VenoAndroidSecurity?.setSecureScreen?.(false);
      } catch {
        // Ignore
      }

      document.removeEventListener('copy', blockCopyEvent, true);
      document.removeEventListener('cut', blockCopyEvent, true);
      document.removeEventListener('contextmenu', blockCopyEvent, true);
      document.removeEventListener('selectstart', blockSelectOrDrag, true);
      document.removeEventListener('dragstart', blockSelectOrDrag, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      appStateHandle?.remove().catch(() => {});

      // Clean up the synthetic history state entry when the challenge ends cleanly
      if (pushedHistoryGuard && window.history.state?.venoChallengeLock) {
        try {
          window.history.replaceState(null, '', window.location.href);
        } catch {
          // Ignore
        }
      }
    };
  }, [active, recordLeaveViolation, showBlockedActionToast]);

  const dismissWarning = useCallback(() => {
    setWarningVisible(false);
  }, []);

  return {
    violations,
    maxViolations,
    warningVisible,
    warningMessage,
    wasForceSubmitted,
    dismissWarning,
  };
}
