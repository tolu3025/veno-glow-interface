import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/providers/AuthProvider';
import { useStreak } from '@/providers/StreakProvider';
import { supabase } from '@/integrations/supabase/client';
import { ensureUserProfile } from '@/utils/activityHelpers';
import { PrizeRoomService } from '@/services/prizeRoomService';
import {
  ProfileIdentity,
  fetchProfileIdentity,
  resolvePlayerAvatarUrl,
  resolvePlayerDisplayName,
} from '@/services/profileIdentityService';
import { formatNaira } from '@/types/challengeRoom';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FaIcon } from '@/components/ui/fa-icon';

interface LiveHomeStats {
  testsCompleted: number;
  averageScore: number;
  studySeconds: number;
  dbPoints: number;
  challengeWinStreak: number;
  walletBalanceNgn: number;
}

const INITIAL_STATS: LiveHomeStats = {
  testsCompleted: 0,
  averageScore: 0,
  studySeconds: 0,
  dbPoints: 0,
  challengeWinStreak: 0,
  walletBalanceNgn: 0,
};

const QUICK_ACTIONS = [
  {
    label: 'CBT Tests',
    icon: 'fa-book-open',
    href: '/cbt',
    tileBg: 'bg-blue-600 hover:bg-blue-700',
  },
  {
    label: 'AI Assistant',
    icon: 'fa-robot',
    href: '/ai-assistant',
    tileBg: 'bg-rose-600 hover:bg-rose-700',
  },
  {
    label: 'Challenge',
    icon: 'fa-gamepad',
    href: '/cbt/streak-challenge',
    tileBg: 'bg-emerald-600 hover:bg-emerald-700',
  },
  {
    label: 'Cash Prizes',
    icon: 'fa-trophy',
    href: '/cbt/streak-challenge?tab=prize-house',
    tileBg: 'bg-amber-600 hover:bg-amber-700',
  },
  {
    label: 'Course Material',
    icon: 'fa-file-arrow-up',
    href: '/cbt/course-material-test',
    tileBg: 'bg-sky-600 hover:bg-sky-700',
  },
  {
    label: 'Offline Courses',
    icon: 'fa-graduation-cap',
    href: '/cbt/offline-courses',
    tileBg: 'bg-purple-600 hover:bg-purple-700',
  },
  {
    label: 'Offline Library',
    icon: 'fa-book-bookmark',
    href: '/cbt/library',
    tileBg: 'bg-teal-600 hover:bg-teal-700',
  },
  {
    label: 'Past Questions',
    icon: 'fa-circle-question',
    href: '/cbt/past-questions',
    tileBg: 'bg-indigo-600 hover:bg-indigo-700',
  },
  {
    label: 'Streak Stats',
    icon: 'fa-fire',
    href: '/streak-analytics',
    tileBg: 'bg-orange-600 hover:bg-orange-700',
  },
  {
    label: 'CBT Analytics',
    icon: 'fa-chart-line',
    href: '/cbt/analytics',
    tileBg: 'bg-green-600 hover:bg-green-700',
  },
  {
    label: 'Data Rewards',
    icon: 'fa-wifi',
    href: '/cbt/data-rewards',
    tileBg: 'bg-cyan-600 hover:bg-cyan-700',
  },
  {
    label: 'My Profile',
    icon: 'fa-user-gear',
    href: '/profile',
    tileBg: 'bg-slate-600 hover:bg-slate-700',
  },
];

function formatStudyTime(totalSeconds: number): string {
  if (!totalSeconds || totalSeconds < 60) return '0m';
  const totalMinutes = Math.round(totalSeconds / 60);
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = totalSeconds / 3600;
  return hours >= 10 ? `${Math.round(hours)}h` : `${hours.toFixed(1)}h`;
}

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export const AuthenticatedHome: React.FC = () => {
  const { user } = useAuth();
  const { streak } = useStreak();
  const navigate = useNavigate();

  const [identity, setIdentity] = useState<ProfileIdentity | null>(null);
  const [stats, setStats] = useState<LiveHomeStats>(INITIAL_STATS);
  const [loadingStats, setLoadingStats] = useState(true);

  const loadLiveHomeData = useCallback(async () => {
    if (!user?.id) {
      setLoadingStats(false);
      return;
    }

    try {
      const [
        profileIdentity,
        userProfileData,
        attemptsRes,
        studySessionsRes,
        roomPartsRes,
        challengeStatsRes,
        walletBalance,
      ] = await Promise.all([
        fetchProfileIdentity(user.id),
        ensureUserProfile(user.id, user.email),
        supabase
          .from('test_attempts')
          .select('score, total_questions')
          .eq('user_id', user.id),
        (supabase as any)
          .from('offline_study_sessions')
          .select('duration_seconds')
          .eq('user_id', user.id),
        (supabase as any)
          .from('challenge_room_participants')
          .select('time_taken_ms')
          .eq('user_id', user.id),
        supabase
          .from('user_challenge_stats')
          .select('current_streak')
          .eq('user_id', user.id)
          .maybeSingle(),
        PrizeRoomService.getAvailableWalletBalance(user.id).catch(() => 0),
      ]);

      if (profileIdentity) setIdentity(profileIdentity);

      const validAttempts = (attemptsRes.data || []).filter(
        (a: any) => Number(a.total_questions || 0) > 0
      );
      const testsCompleted = validAttempts.length;
      const averageScore =
        testsCompleted > 0
          ? Math.round(
              validAttempts.reduce(
                (sum: number, a: any) =>
                  sum + (Number(a.score || 0) / Number(a.total_questions || 1)) * 100,
                0
              ) / testsCompleted
            )
          : 0;

      const offlineSeconds = Array.isArray(studySessionsRes.data)
        ? studySessionsRes.data.reduce(
            (sum: number, s: any) => sum + Number(s.duration_seconds || 0),
            0
          )
        : 0;
      const roomSeconds = Array.isArray(roomPartsRes.data)
        ? Math.round(
            roomPartsRes.data.reduce(
              (sum: number, r: any) => sum + Number(r.time_taken_ms || 0),
              0
            ) / 1000
          )
        : 0;

      setStats({
        testsCompleted,
        averageScore,
        studySeconds: offlineSeconds + roomSeconds,
        dbPoints: Number(userProfileData?.points || 0),
        challengeWinStreak: Number(challengeStatsRes.data?.current_streak || 0),
        walletBalanceNgn: Number(walletBalance || 0),
      });
    } catch (err) {
      console.error('Error loading home dashboard stats:', err);
    } finally {
      setLoadingStats(false);
    }
  }, [user?.id, user?.email]);

  useEffect(() => {
    loadLiveHomeData();

    if (!user?.id) return;

    const channel = supabase
      .channel(`auth-home-live-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'test_attempts', filter: `user_id=eq.${user.id}` },
        () => loadLiveHomeData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_challenge_stats', filter: `user_id=eq.${user.id}` },
        () => loadLiveHomeData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'student_wallets', filter: `user_id=eq.${user.id}` },
        () => loadLiveHomeData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, loadLiveHomeData]);

  const displayName = resolvePlayerDisplayName(user, identity);
  const avatarUrl = resolvePlayerAvatarUrl(user, identity);
  const hasUsername = Boolean(identity?.username || user?.user_metadata?.username);
  const totalPoints = Math.max(streak.points || 0, stats.dbPoints || 0);
  const studyTimeLabel = formatStudyTime(stats.studySeconds);

  return (
    <div className="max-w-4xl mx-auto pb-16 pt-2 space-y-6">
      {/* Greeting & Profile Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/profile')}
          className="flex items-center gap-3 text-left group min-w-0"
        >
          <Avatar className="h-12 w-12 sm:h-14 sm:w-14 border-2 border-veno-primary/40 shrink-0">
            <AvatarImage src={avatarUrl} alt={displayName} className="object-cover" />
            <AvatarFallback className="bg-veno-primary/15 text-veno-primary font-bold text-lg">
              {displayName.replace(/^@/, '').charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="text-xs sm:text-sm text-muted-foreground leading-tight">
              {getTimeGreeting()}
            </p>
            <h1 className="text-lg sm:text-2xl font-bold text-foreground truncate group-hover:text-veno-primary transition-colors">
              {displayName}
            </h1>
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate('/cbt/streak-challenge?tab=prize-house')}
            className="gap-1.5 font-mono font-semibold border-emerald-600/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-600/10"
          >
            <FaIcon icon="fa-wallet" className="text-xs" />
            <span>{formatNaira(stats.walletBalanceNgn)}</span>
          </Button>
          {!hasUsername && (
            <Button
              type="button"
              size="sm"
              onClick={() => navigate('/profile')}
              className="bg-veno-primary hover:bg-veno-primary/90 text-white text-xs"
            >
              <FaIcon icon="fa-at" className="mr-1 text-[11px]" />
              Set Username
            </Button>
          )}
        </div>
      </div>

      {/* Live Streak & Live Stats Cards (Flat, No Gradients, 100% Real Data) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
        {/* Live Streak Card */}
        <Card className="p-0 overflow-hidden border-2 border-orange-500/30 bg-orange-500/10 hover:border-orange-500/60 transition-colors">
          <button
            type="button"
            onClick={() => navigate('/streak-analytics')}
            className="w-full p-4 sm:p-5 text-left flex flex-col justify-between h-full"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-full bg-orange-600 text-white flex items-center justify-center shrink-0">
                  <FaIcon icon="fa-fire" className="text-sm" />
                </div>
                <div>
                  <span className="text-sm font-bold text-foreground block leading-tight">
                    Streak
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    Tap for Streak Analytics
                  </span>
                </div>
              </div>
              <FaIcon icon="fa-arrow-trend-up" className="text-orange-600 dark:text-orange-400 text-sm" />
            </div>

            <div className="flex items-end justify-between gap-3">
              <div>
                <div className="text-3xl font-black tabular-nums leading-none text-foreground">
                  {streak.currentStreak}
                </div>
                <div className="text-xs text-muted-foreground mt-1">
                  {streak.currentStreak === 1 ? 'day' : 'days'}
                </div>
              </div>

              <div className="text-right">
                <div className="text-xs text-muted-foreground">Points</div>
                <div className="text-xl font-extrabold tabular-nums text-orange-600 dark:text-orange-400">
                  {totalPoints}
                </div>
                {stats.challengeWinStreak > 0 && (
                  <Badge className="mt-1 bg-orange-600 text-white text-[10px] px-1.5 py-0">
                    {stats.challengeWinStreak} win streak
                  </Badge>
                )}
              </div>
            </div>
          </button>
        </Card>

        {/* Live Your Stats Card */}
        <Card className="p-0 overflow-hidden border-2 border-veno-primary/30 bg-veno-primary/10 hover:border-veno-primary/60 transition-colors">
          <button
            type="button"
            onClick={() => navigate('/cbt/analytics')}
            className="w-full p-4 sm:p-5 text-left flex flex-col justify-between h-full"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-full bg-veno-primary text-white flex items-center justify-center shrink-0">
                  <FaIcon icon="fa-trophy" className="text-sm" />
                </div>
                <div>
                  <span className="text-sm font-bold text-foreground block leading-tight">
                    Your Stats
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    Live CBT &amp; study progress
                  </span>
                </div>
              </div>
              <FaIcon icon="fa-chevron-right" className="text-veno-primary text-xs" />
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1">
              <div className="text-center">
                <FaIcon icon="fa-bullseye" className="text-xs text-muted-foreground mb-1" />
                <div className="text-lg sm:text-xl font-extrabold tabular-nums text-foreground">
                  {loadingStats ? '—' : stats.testsCompleted}
                </div>
                <div className="text-[11px] text-muted-foreground">Tests</div>
              </div>

              <div className="text-center border-x border-border/60">
                <FaIcon icon="fa-award" className="text-xs text-muted-foreground mb-1" />
                <div className="text-lg sm:text-xl font-extrabold tabular-nums text-foreground">
                  {loadingStats ? '—' : `${stats.averageScore}%`}
                </div>
                <div className="text-[11px] text-muted-foreground">Avg</div>
              </div>

              <div className="text-center">
                <FaIcon icon="fa-clock" className="text-xs text-muted-foreground mb-1" />
                <div className="text-lg sm:text-xl font-extrabold tabular-nums text-foreground">
                  {loadingStats ? '—' : studyTimeLabel}
                </div>
                <div className="text-[11px] text-muted-foreground">Time</div>
              </div>
            </div>
          </button>
        </Card>
      </div>

      {/* Quick Actions Responsive Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm sm:text-base font-bold text-foreground flex items-center gap-2">
            <FaIcon icon="fa-grip" className="text-veno-primary text-sm" />
            <span>Quick Actions</span>
          </h2>
          <span className="text-xs text-muted-foreground">Jump straight in</span>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 sm:gap-4">
          {QUICK_ACTIONS.map((action) => (
            <button
              key={action.href}
              type="button"
              onClick={() => navigate(action.href)}
              className="group flex flex-col items-center gap-2 p-3 rounded-2xl bg-card border border-border hover:border-veno-primary/50 active:scale-95 transition-all text-center"
            >
              <div
                className={`w-12 h-12 sm:w-14 sm:h-14 rounded-2xl ${action.tileBg} text-white flex items-center justify-center transition-transform group-hover:scale-105`}
              >
                <FaIcon icon={action.icon} className="text-xl sm:text-2xl" />
              </div>
              <span className="text-xs sm:text-sm font-medium text-foreground leading-snug">
                {action.label}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
