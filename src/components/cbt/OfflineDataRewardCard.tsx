import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Wifi, Clock, BookOpen, CheckCircle2, Smartphone, Loader2, History, RefreshCw } from 'lucide-react';
import { useAuth } from '@/providers/AuthProvider';
import {
  formatStudyDuration,
  MIN_CLAIMABLE_DATA_MB,
  NETWORK_DATA_RATE_MB_PER_HOUR,
  NetworkDataClaim,
  NetworkProvider,
  OfflineDataBalance,
  OfflineStudyRewardService,
  STUDY_IDLE_TIMEOUT_MS,
  StudyActivityType,
  StudyPageType,
} from '@/services/offlineStudyRewardService';
import { toast } from 'sonner';

interface OfflineDataRewardCardProps {
  page: StudyPageType;
  activityType: StudyActivityType;
  courseId?: string | null;
  courseCode?: string | null;
  isOnline?: boolean;
  /** When false, displays collated balance & Claim button without ticking new study seconds. */
  trackSession?: boolean;
}

export const OfflineDataRewardCard: React.FC<OfflineDataRewardCardProps> = ({
  page,
  activityType,
  courseId,
  courseCode,
  isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true,
  trackSession = true,
}) => {
  const { user } = useAuth();
  const [balance, setBalance] = useState<OfflineDataBalance>(() => ({
    readingSeconds: 0,
    testingSeconds: 0,
    totalSeconds: 0,
    totalHours: 0,
    rateMbPerHour: NETWORK_DATA_RATE_MB_PER_HOUR,
    earnedMb: 0,
    claimedMb: 0,
    claimableMb: 0,
    pendingSyncSeconds: 0,
    progressToNext500MbPercent: 0,
  }));
  const [activeLiveSeconds, setActiveLiveSeconds] = useState(0);
  const [claims, setClaims] = useState<NetworkDataClaim[]>([]);
  const [claimDialogOpen, setClaimDialogOpen] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [networkProvider, setNetworkProvider] = useState<NetworkProvider>('MTN');
  const [isClaiming, setIsClaiming] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isIdle, setIsIdle] = useState(false);

  const sessionIdRef = useRef<string>(`sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const startedAtRef = useRef<string>(new Date().toISOString());
  const chunkSecondsRef = useRef<number>(0);
  const lastActivityAtRef = useRef<number>(Date.now());
  const interactionCountRef = useRef<number>(1);
  const lastPointerMoveRef = useRef<number>(0);

  const flushChunk = useCallback(async () => {
    if (!trackSession || !user?.id || chunkSecondsRef.current < 5) return;
    if (interactionCountRef.current <= 0) return;
    const duration = chunkSecondsRef.current;
    await OfflineStudyRewardService.recordStudyChunk({
      userId: user.id,
      clientSessionId: sessionIdRef.current,
      page,
      activityType,
      durationSeconds: duration,
      verifiedInteractions: interactionCountRef.current,
      startedAt: startedAtRef.current,
      endedAt: new Date().toISOString(),
      courseId,
      courseCode,
    });
  }, [trackSession, user?.id, page, activityType, courseId, courseCode]);

  const refreshBalance = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const [nextBalance, history] = await Promise.all([
        OfflineStudyRewardService.getOfflineDataBalance(
          user?.id,
          trackSession ? chunkSecondsRef.current : 0,
          activityType
        ),
        user?.id ? OfflineStudyRewardService.getClaimHistory(user.id) : Promise.resolve([]),
      ]);
      setBalance(nextBalance);
      setClaims(history);
    } finally {
      setIsRefreshing(false);
    }
  }, [user?.id, trackSession, activityType]);

  // Reset session chunk when switching between reading/testing or course
  useEffect(() => {
    if (!trackSession) return;
    void flushChunk();
    sessionIdRef.current = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    startedAtRef.current = new Date().toISOString();
    chunkSecondsRef.current = 0;
    lastActivityAtRef.current = Date.now();
    interactionCountRef.current = 1;
    setIsIdle(false);
    setActiveLiveSeconds(0);
  }, [trackSession, page, activityType, courseId, flushChunk]);

  // Track real user interactions (click, scroll, keyboard, touch, throttled pointermove)
  // so idle users leaving the screen open cannot farm data.
  useEffect(() => {
    if (!trackSession || typeof window === 'undefined') return;

    const markActive = () => {
      lastActivityAtRef.current = Date.now();
      interactionCountRef.current += 1;
      setIsIdle(false);
    };

    const handlePointerMove = () => {
      const now = Date.now();
      if (now - lastPointerMoveRef.current >= 2000) {
        lastPointerMoveRef.current = now;
        markActive();
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        lastActivityAtRef.current = Date.now();
        setIsIdle(false);
      } else {
        void flushChunk();
      }
    };

    const events: (keyof WindowEventMap)[] = [
      'pointerdown',
      'keydown',
      'wheel',
      'scroll',
      'touchstart',
      'click',
      'input',
      'change',
    ];

    events.forEach((evt) => window.addEventListener(evt, markActive, { passive: true }));
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, markActive));
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [trackSession, flushChunk]);

  // Active 1s ticker only while tab is visible AND user was recently active (within STUDY_IDLE_TIMEOUT_MS)
  useEffect(() => {
    void refreshBalance();

    if (!trackSession) return;

    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }

      const idleForMs = Date.now() - lastActivityAtRef.current;
      if (idleForMs >= STUDY_IDLE_TIMEOUT_MS) {
        setIsIdle((wasIdle) => {
          if (!wasIdle) {
            void flushChunk();
          }
          return true;
        });
        return;
      }

      setIsIdle(false);
      chunkSecondsRef.current += 1;
      setActiveLiveSeconds(chunkSecondsRef.current);

      if (chunkSecondsRef.current % 15 === 0) {
        void flushChunk().then(() => refreshBalance());
      } else {
        setBalance((prev) => {
          const totalSecs = prev.totalSeconds + 1;
          const earnedMb = Math.floor((totalSecs / 3600) * NETWORK_DATA_RATE_MB_PER_HOUR);
          return {
            ...prev,
            readingSeconds: activityType === 'reading' ? prev.readingSeconds + 1 : prev.readingSeconds,
            testingSeconds: activityType === 'testing' ? prev.testingSeconds + 1 : prev.testingSeconds,
            totalSeconds: totalSecs,
            totalHours: Number((totalSecs / 3600).toFixed(2)),
            earnedMb,
            claimableMb: Math.max(0, earnedMb - prev.claimedMb),
            progressToNext500MbPercent: Math.min(100, Math.round(((totalSecs % 3600) / 3600) * 100)),
          };
        });
      }
    }, 1000);

    return () => {
      clearInterval(interval);
      void flushChunk();
    };
  }, [trackSession, activityType, flushChunk, refreshBalance]);

  const handleClaimSubmit = async () => {
    if (!user?.id) {
      toast.error('Please sign in to claim your network data');
      return;
    }

    setIsClaiming(true);
    try {
      await flushChunk();
      const result = await OfflineStudyRewardService.claimNetworkData({
        userId: user.id,
        phoneNumber,
        networkProvider,
      });

      if (!result.success) {
        toast.error(result.message);
        return;
      }

      toast.success(result.message);
      setClaimDialogOpen(false);
      await refreshBalance();
    } finally {
      setIsClaiming(false);
    }
  };

  const canClaim = Boolean(user?.id) && isOnline && balance.claimableMb >= MIN_CLAIMABLE_DATA_MB;

  return (
    <>
      <Card className="border-emerald-500/30 bg-gradient-to-r from-emerald-500/5 via-background to-veno-primary/5">
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base sm:text-lg flex items-center gap-2">
                <Wifi className="h-5 w-5 text-emerald-500" />
                Offline Study Data Collated ({NETWORK_DATA_RATE_MB_PER_HOUR} MB / Hour)
              </CardTitle>
              <CardDescription className="mt-0.5">
                Check how much mobile data you have collated from offline reading &amp; CBT tests, and claim it to your number.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {trackSession && (
                <>
                  <Badge
                    variant="outline"
                    className={
                      isIdle
                        ? 'border-amber-500/50 text-amber-600 dark:text-amber-400'
                        : 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                    }
                  >
                    <Clock className="h-3.5 w-3.5 mr-1" />
                    {activityType === 'testing' ? 'Testing' : 'Reading'}: {formatStudyDuration(activeLiveSeconds)}
                  </Badge>
                  <Badge
                    variant="outline"
                    className={
                      isIdle
                        ? 'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                        : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    }
                  >
                    {isIdle ? 'Paused (Idle — scroll/click to resume)' : 'Active • Tracking'}
                  </Badge>
                </>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => void refreshBalance()}
                disabled={isRefreshing}
                aria-label="Refresh collated data"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  void flushChunk().then(() => refreshBalance());
                  setClaimDialogOpen(true);
                }}
                disabled={!user}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <Smartphone className="h-4 w-4 mr-1.5" />
                Claim {balance.claimableMb} MB Data
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-3 pt-0">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs sm:text-sm">
            <div className="p-2.5 rounded-lg border bg-card/70">
              <div className="text-muted-foreground flex items-center gap-1 text-xs">
                <BookOpen className="h-3.5 w-3.5" /> Reading Time
              </div>
              <div className="font-semibold mt-0.5">{formatStudyDuration(balance.readingSeconds)}</div>
            </div>
            <div className="p-2.5 rounded-lg border bg-card/70">
              <div className="text-muted-foreground flex items-center gap-1 text-xs">
                <CheckCircle2 className="h-3.5 w-3.5" /> Test Time
              </div>
              <div className="font-semibold mt-0.5">{formatStudyDuration(balance.testingSeconds)}</div>
            </div>
            <div className="p-2.5 rounded-lg border bg-card/70">
              <div className="text-muted-foreground text-xs">Total Collated</div>
              <div className="font-semibold mt-0.5">
                {balance.earnedMb} MB ({balance.totalHours.toFixed(2)} hrs)
              </div>
            </div>
            <div className="p-2.5 rounded-lg border bg-card/70">
              <div className="text-muted-foreground text-xs">Available to Claim</div>
              <div className="font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                {balance.claimableMb} MB
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Progress toward next 500 MB (1 hour)</span>
              <span>{balance.progressToNext500MbPercent}% • Claimed: {balance.claimedMb} MB</span>
            </div>
            <Progress value={balance.progressToNext500MbPercent} className="h-2" />
          </div>
        </CardContent>
      </Card>

      <Dialog open={claimDialogOpen} onOpenChange={setClaimDialogOpen}>
        <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Smartphone className="h-5 w-5 text-emerald-500" />
              Claim Collated Network Data
            </DialogTitle>
            <DialogDescription>
              Convert your offline reading &amp; test hours into mobile data at {NETWORK_DATA_RATE_MB_PER_HOUR} MB per hour.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="p-3 rounded-lg bg-muted/50 border space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Verified Hours Spent:</span>
                <span className="font-semibold">{balance.totalHours.toFixed(2)} hrs</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Total Data Collated:</span>
                <span className="font-semibold">{balance.earnedMb} MB</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Already Claimed:</span>
                <span>{balance.claimedMb} MB</span>
              </div>
              <div className="flex justify-between pt-1 border-t">
                <span className="font-medium">Available to Claim:</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">{balance.claimableMb} MB</span>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="claim-network">Mobile Network</Label>
              <Select value={networkProvider} onValueChange={(v) => setNetworkProvider(v as NetworkProvider)}>
                <SelectTrigger id="claim-network">
                  <SelectValue placeholder="Select network" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="MTN">MTN</SelectItem>
                  <SelectItem value="AIRTEL">Airtel</SelectItem>
                  <SelectItem value="GLO">Glo</SelectItem>
                  <SelectItem value="9MOBILE">9mobile</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="claim-phone">Phone Number</Label>
              <Input
                id="claim-phone"
                type="tel"
                placeholder="e.g., 08012345678"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                disabled={isClaiming}
              />
              <p className="text-xs text-muted-foreground">
                Minimum claim: {MIN_CLAIMABLE_DATA_MB} MB (12 minutes of active offline reading or test time).
              </p>
              {!isOnline && (
                <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                  Connect to the internet to sync your study hours and submit your data claim.
                </p>
              )}
              {isOnline && balance.claimableMb < MIN_CLAIMABLE_DATA_MB && (
                <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                  You need {MIN_CLAIMABLE_DATA_MB - balance.claimableMb} MB more (about{' '}
                  {Math.max(1, Math.ceil(((MIN_CLAIMABLE_DATA_MB - balance.claimableMb) / NETWORK_DATA_RATE_MB_PER_HOUR) * 60))}{' '}
                  more mins of active reading or testing) to unlock claiming.
                </p>
              )}
            </div>

            {claims.length > 0 && (
              <div className="space-y-2 pt-2 border-t">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <History className="h-3.5 w-3.5" /> Claim History
                </div>
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {claims.slice(0, 5).map((claim) => (
                    <div key={claim.id} className="flex items-center justify-between text-xs p-2 rounded border">
                      <div>
                        <span className="font-medium">{claim.data_mb} MB</span> ({claim.network_provider}) → {claim.phone_number}
                      </div>
                      <Badge variant={claim.status === 'fulfilled' ? 'default' : 'secondary'} className="capitalize text-[10px]">
                        {claim.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setClaimDialogOpen(false)} disabled={isClaiming}>
              Cancel
            </Button>
            <Button
              onClick={handleClaimSubmit}
              disabled={!canClaim || !phoneNumber.trim() || isClaiming}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {isClaiming ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Claiming...
                </>
              ) : (
                `Claim ${balance.claimableMb} MB`
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
