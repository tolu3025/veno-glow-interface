import React from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { FaIcon } from '@/components/ui/fa-icon';
import type { ChallengeAntiCheatState } from '@/hooks/useChallengeAntiCheat';

interface AntiCheatStatusBarProps {
  state: ChallengeAntiCheatState;
}

/**
 * Compact flat status strip showing active anti-cheat protection
 * (no copying, no screenshots, no leaving the app) and current strikes.
 */
export const AntiCheatStatusBar: React.FC<AntiCheatStatusBarProps> = ({ state }) => {
  const hasStrikes = state.violations > 0;

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
        hasStrikes
          ? 'bg-destructive/10 border-destructive/40 text-destructive'
          : 'bg-muted/50 border-border text-muted-foreground'
      }`}
    >
      <div className="flex items-center gap-2 font-medium">
        <FaIcon
          icon={hasStrikes ? 'fa-triangle-exclamation' : 'fa-shield-halved'}
          className={hasStrikes ? 'text-destructive' : 'text-veno-primary'}
        />
        <span>
          {hasStrikes
            ? 'Anti-Cheat Warning: Stay inside the app until finished'
            : 'Anti-Cheat Lock Active • Shuffled • Copy & App Leave Blocked'}
        </span>
      </div>
      <Badge
        variant="outline"
        className={`font-mono text-[11px] ${
          hasStrikes ? 'border-destructive text-destructive' : 'border-border text-foreground'
        }`}
      >
        <FaIcon icon="fa-lock" className="mr-1 text-[10px]" />
        Strikes: {state.violations}/{state.maxViolations}
      </Badge>
    </div>
  );
};

interface AntiCheatWarningModalProps {
  state: ChallengeAntiCheatState;
}

/**
 * Full-screen flat warning overlay shown immediately when a user returns
 * after switching away from an active challenge.
 */
export const AntiCheatWarningModal: React.FC<AntiCheatWarningModalProps> = ({ state }) => {
  if (!state.warningVisible) return null;

  const isFinal = state.violations >= state.maxViolations - 1;

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="anticheat-warning-title"
    >
      <Card className="max-w-md w-full p-6 border-2 border-destructive bg-background space-y-4 text-center">
        <div className="w-14 h-14 mx-auto rounded-full bg-destructive/15 flex items-center justify-center">
          <FaIcon icon="fa-triangle-exclamation" className="text-2xl text-destructive" />
        </div>

        <div className="space-y-1.5">
          <Badge className="bg-destructive text-white font-mono">
            Strike {state.violations} of {state.maxViolations}
          </Badge>
          <h2 id="anticheat-warning-title" className="text-xl font-bold text-foreground">
            {isFinal ? 'Final Warning — Do Not Leave!' : 'Do Not Leave the Challenge!'}
          </h2>
          <p className="text-sm text-muted-foreground">{state.warningMessage}</p>
        </div>

        <div className="p-3 rounded-lg bg-muted/60 border border-border text-xs text-left space-y-1">
          <div className="flex items-center gap-2 font-semibold text-foreground">
            <FaIcon icon="fa-shield-halved" className="text-veno-primary" />
            <span>Active Fair-Play Rules</span>
          </div>
          <p className="text-muted-foreground">
            • Switching apps, minimizing Veno, or changing browser tabs counts as a strike.
          </p>
          <p className="text-muted-foreground">
            • Copying questions, screenshots, and Back navigation are locked until submission.
          </p>
        </div>

        <Button
          onClick={state.dismissWarning}
          className="w-full bg-veno-primary hover:bg-veno-primary/90 text-white font-bold"
          size="lg"
        >
          <FaIcon icon="fa-play" className="mr-2 text-xs" />
          Return to Challenge
        </Button>
      </Card>
    </div>
  );
};
