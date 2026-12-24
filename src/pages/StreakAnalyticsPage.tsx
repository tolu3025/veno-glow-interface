import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStreak } from '@/providers/StreakProvider';
import { useAuth } from '@/providers/AuthProvider';
import { supabase } from '@/integrations/supabase/client';
import { ensureUserProfile, normalizeActivities } from '@/utils/activityHelpers';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { FaIcon } from '@/components/ui/fa-icon';
import { StreakCalendar, CalendarActivityEntry } from '@/components/streak/StreakCalendar';
import { StreakAchievements } from '@/components/streak/StreakAchievements';
import { format } from 'date-fns';

interface LiveAnalyticsState {
  challengeCurrentStreak: number;
  challengeBestStreak: number;
  challengeWins: number;
  challengeBattles: number;
  roomsPlayed: number;
  roomsWon: number;
  testsCompleted: number;
  averageTestScore: number;
  dbPoints: number;
  activityByDate: Record<string, CalendarActivityEntry>;
}

const INITIAL_ANALYTICS: LiveAnalyticsState = {
  challengeCurrentStreak: 0,
  challengeBestStreak: 0,
  challengeWins: 0,
  challengeBattles: 0,
  roomsPlayed: 0,
  roomsWon: 0,
  testsCompleted: 0,
  averageTestScore: 0,
  dbPoints: 0,
  activityByDate: {},
};

const StreakAnalyticsPage: React.FC = () => {
  const { streak, getStreakMessage } = useStreak();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [analytics, setAnalytics] = useState<LiveAnalyticsState>(INITIAL_ANALYTICS);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadLiveAnalytics = useCallback(
    async (silent = false) => {
      if (!user?.id) {
        setIsLoading(false);
        return;
      }

      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      try {
        const [
          challengeStatsRes,
          roomParticipantsRes,
          testAttemptsRes,
          userProfileData,
        ] = await Promise.all([
          supabase
            .from('user_challenge_stats')
            .select('current_streak, highest_streak, total_wins, total_challenges')
            .eq('user_id', user.id)
            .maybeSingle(),
          (supabase as any)
            .from('challenge_room_participants')
            .select('room_id, rank, finished, joined_at, finished_at')
            .eq('user_id', user.id),
          supabase
            .from('test_attempts')
            .select('score, total_questions, created_at')
            .eq('user_id', user.id),
          ensureUserProfile(user.id, user.email),
        ]);

        const cs = challengeStatsRes.data;
        const roomRows: any[] = Array.isArray(roomParticipantsRes.data)
          ? roomParticipantsRes.data
          : [];
        const attemptRows: any[] = Array.isArray(testAttemptsRes.data)
          ? testAttemptsRes.data
          : [];

        const validAttempts = attemptRows.filter((a) => (a.total_questions || 0) > 0);
        const testsCompleted = validAttempts.length;
        const averageTestScore =
          testsCompleted > 0
            ? Math.round(
                validAttempts.reduce(
                  (sum, a) => sum + (Number(a.score || 0) / Number(a.total_questions || 1)) * 100,
                  0
                ) / testsCompleted
              )
            : 0;

        const roomsPlayed = roomRows.length;
        const roomsWon = roomRows.filter((r) => r.rank === 1 && r.finished).length;

        // Combine legacy 1v1 challenge stats with live multiplayer room records
        const totalBattles = Math.max(cs?.total_challenges || 0, roomsPlayed);
        const totalWins = Math.max(cs?.total_wins || 0, roomsWon);

        // Build real 30-day activity calendar map from tests, challenge rooms, and profile activities
        const activityMap: Record<string, CalendarActivityEntry> = {};
        const addEntry = (iso: string | null | undefined, kind: 'tests' | 'challenges') => {
          if (!iso) return;
          try {
            const key = format(new Date(iso), 'yyyy-MM-dd');
            if (!activityMap[key]) {
              activityMap[key] = { tests: 0, challenges: 0, total: 0 };
            }
            activityMap[key][kind] += 1;
            activityMap[key].total += 1;
          } catch {
            // Ignore malformed date
          }
        };

        validAttempts.forEach((a) => addEntry(a.created_at, 'tests'));
        roomRows.forEach((r) => addEntry(r.finished_at || r.joined_at, 'challenges'));

        const activities = normalizeActivities(userProfileData?.activities);
        activities.forEach((act) => {
          if (act.timestamp) {
            const key = format(new Date(act.timestamp), 'yyyy-MM-dd');
            if (!activityMap[key]) {
              activityMap[key] = { tests: 0, challenges: 0, total: 0 };
            }
            if (activityMap[key].total === 0) {
              activityMap[key].total = 1;
            }
          }
        });

        setAnalytics({
          challengeCurrentStreak: cs?.current_streak || 0,
          challengeBestStreak: cs?.highest_streak || 0,
          challengeWins: totalWins,
          challengeBattles: totalBattles,
          roomsPlayed,
          roomsWon,
          testsCompleted,
          averageTestScore,
          dbPoints: Number(userProfileData?.points || 0),
          activityByDate: activityMap,
        });
      } catch (err) {
        console.error('Failed to load live streak analytics:', err);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [user?.id, user?.email]
  );

  useEffect(() => {
    loadLiveAnalytics(false);

    if (!user?.id) return;

    const channel = supabase
      .channel(`streak-analytics-live-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_challenge_stats', filter: `user_id=eq.${user.id}` },
        () => loadLiveAnalytics(true)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'challenge_room_participants', filter: `user_id=eq.${user.id}` },
        () => loadLiveAnalytics(true)
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'test_attempts', filter: `user_id=eq.${user.id}` },
        () => loadLiveAnalytics(true)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, loadLiveAnalytics]);

  const totalPoints = Math.max(streak.points || 0, analytics.dbPoints || 0);
  const winRate =
    analytics.challengeBattles > 0
      ? Math.round((analytics.challengeWins / analytics.challengeBattles) * 100)
      : 0;

  const nextCertLevel = [50, 100, 200, 500, 1000].find((lvl) => lvl > totalPoints) || 1000;
  const prevCertLevel =
    [0, 50, 100, 200, 500].find((_, i, arr) => (arr[i + 1] ?? 1000) > totalPoints) || 0;
  const milestonePct = Math.min(
    100,
    Math.max(0, Math.round(((totalPoints - prevCertLevel) / Math.max(1, nextCertLevel - prevCertLevel)) * 100))
  );
  const nextMilestoneName =
    nextCertLevel === 50
      ? 'Basic Scholar'
      : nextCertLevel === 100
        ? 'Rising Star'
        : nextCertLevel === 200
          ? 'Knowledge Seeker'
          : nextCertLevel === 500
            ? 'Expert Mind'
            : 'Grand Master';

  const tierInfo = (() => {
    const s = analytics.challengeCurrentStreak;
    if (s >= 30) return { tier: 'Legendary', badgeBg: 'bg-purple-600', icon: 'fa-crown' };
    if (s >= 14) return { tier: 'Epic', badgeBg: 'bg-blue-600', icon: 'fa-gem' };
    if (s >= 7) return { tier: 'Rare', badgeBg: 'bg-amber-600', icon: 'fa-bolt' };
    if (s >= 3) return { tier: 'Rising', badgeBg: 'bg-orange-600', icon: 'fa-fire' };
    return { tier: 'Starter', badgeBg: 'bg-veno-primary', icon: 'fa-star' };
  })();

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/cbt');
    }
  };

  return (
    <div className="min-h-screen bg-background pb-10">
      <div className="max-w-4xl mx-auto px-3 sm:px-4 py-4 sm:py-6 space-y-5">
        {/* Top Action Bar (Works cleanly inside MainLayout on both mobile & desktop) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleBack}
              className="shrink-0"
            >
              <FaIcon icon="fa-arrow-left" className="mr-1.5 text-xs" />
              Back
            </Button>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2 truncate">
                <FaIcon icon="fa-fire" className="text-orange-500 shrink-0" />
                <span className="truncate">Streak Analytics</span>
              </h1>
              <p className="text-xs sm:text-sm text-muted-foreground truncate">
                Live challenge wins, study streak &amp; milestones
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => loadLiveAnalytics(true)}
            disabled={isRefreshing || isLoading}
            className="shrink-0"
          >
            <FaIcon
              icon="fa-rotate"
              className={`mr-1.5 text-xs ${isRefreshing ? 'fa-spin' : ''}`}
            />
            Refresh
          </Button>
        </div>

        {/* Hero Live Streak Summary Card (Flat, No Gradients, Zero Blocking Overlays) */}
        <Card className="border-2 border-veno-primary/30 bg-card">
          <CardContent className="p-4 sm:p-6">
            <div className="flex flex-col lg:flex-row items-center gap-5 sm:gap-6">
              {/* Win Streak Ring */}
              <div className="w-32 h-32 sm:w-36 sm:h-36 rounded-full border-8 border-orange-500 bg-muted/40 flex flex-col items-center justify-center shrink-0">
                <FaIcon icon="fa-fire" className="text-2xl sm:text-3xl text-orange-500 mb-1" />
                <span className="text-3xl sm:text-4xl font-black tabular-nums text-foreground">
                  {analytics.challengeCurrentStreak}
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Win Streak
                </span>
              </div>

              {/* Live Metrics + Quick Actions */}
              <div className="flex-1 w-full text-center lg:text-left space-y-4">
                <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2">
                  <Badge className={`${tierInfo.badgeBg} text-white gap-1.5 px-2.5 py-0.5`}>
                    <FaIcon icon={tierInfo.icon} className="text-[11px]" />
                    {tierInfo.tier} Tier
                  </Badge>
                  <Badge variant="outline" className="gap-1.5 font-mono">
                    <FaIcon icon="fa-calendar-check" className="text-veno-primary text-[11px]" />
                    {streak.currentStreak} Day Study Streak
                  </Badge>
                  <Badge variant="secondary" className="gap-1.5 font-mono">
                    <FaIcon icon="fa-star" className="text-amber-500 text-[11px]" />
                    {totalPoints} pts
                  </Badge>
                </div>

                <p className="text-sm sm:text-base text-muted-foreground">{getStreakMessage()}</p>

                {/* Responsive 4-stat grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="bg-muted/50 border border-border rounded-xl p-3 text-center">
                    <FaIcon icon="fa-trophy" className="text-amber-500 text-base mb-1" />
                    <div className="text-lg sm:text-xl font-bold tabular-nums">
                      {analytics.challengeWins}
                    </div>
                    <div className="text-[11px] text-muted-foreground uppercase">Wins</div>
                  </div>

                  <div className="bg-muted/50 border border-border rounded-xl p-3 text-center">
                    <FaIcon icon="fa-gamepad" className="text-blue-500 text-base mb-1" />
                    <div className="text-lg sm:text-xl font-bold tabular-nums">
                      {analytics.challengeBattles}
                    </div>
                    <div className="text-[11px] text-muted-foreground uppercase">Battles</div>
                  </div>

                  <div className="bg-muted/50 border border-border rounded-xl p-3 text-center">
                    <FaIcon icon="fa-book-open" className="text-veno-primary text-base mb-1" />
                    <div className="text-lg sm:text-xl font-bold tabular-nums">
                      {analytics.testsCompleted}
                    </div>
                    <div className="text-[11px] text-muted-foreground uppercase">CBT Tests</div>
                  </div>

                  <div className="bg-muted/50 border border-border rounded-xl p-3 text-center">
                    <FaIcon icon="fa-bullseye" className="text-emerald-600 text-base mb-1" />
                    <div className="text-lg sm:text-xl font-bold tabular-nums">{winRate}%</div>
                    <div className="text-[11px] text-muted-foreground uppercase">Win Rate</div>
                  </div>
                </div>

                {/* Fully Responsive Working Action Buttons */}
                <div className="flex flex-wrap justify-center lg:justify-start gap-2 pt-1">
                  <Button
                    type="button"
                    onClick={() => navigate('/cbt/streak-challenge')}
                    className="bg-orange-600 hover:bg-orange-700 text-white font-semibold"
                  >
                    <FaIcon icon="fa-bolt" className="mr-1.5 text-xs" />
                    Start a Challenge
                  </Button>
                  <Button
                    type="button"
                    onClick={() => navigate('/cbt')}
                    className="bg-veno-primary hover:bg-veno-primary/90 text-white font-semibold"
                  >
                    <FaIcon icon="fa-pen-to-square" className="mr-1.5 text-xs" />
                    Take CBT Test
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => navigate('/cbt/streak-leaderboard')}
                  >
                    <FaIcon icon="fa-ranking-star" className="mr-1.5 text-xs" />
                    Leaderboard
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => navigate('/cbt/analytics')}
                  >
                    <FaIcon icon="fa-chart-line" className="mr-1.5 text-xs" />
                    CBT Analytics
                  </Button>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Responsive Tabs for Performance, Calendar, and Achievements */}
        <Tabs defaultValue="overview" className="w-full">
          <TabsList className="grid w-full grid-cols-3 h-auto p-1">
            <TabsTrigger value="overview" className="py-2 text-xs sm:text-sm gap-1.5">
              <FaIcon icon="fa-chart-simple" className="text-xs" />
              <span>Overview</span>
            </TabsTrigger>
            <TabsTrigger value="calendar" className="py-2 text-xs sm:text-sm gap-1.5">
              <FaIcon icon="fa-calendar-days" className="text-xs" />
              <span>30-Day Log</span>
            </TabsTrigger>
            <TabsTrigger value="achievements" className="py-2 text-xs sm:text-sm gap-1.5">
              <FaIcon icon="fa-award" className="text-xs" />
              <span>Milestones</span>
            </TabsTrigger>
          </TabsList>

          {/* Overview Tab */}
          <TabsContent value="overview" className="mt-4">
            <div className="grid gap-4 grid-cols-1 md:grid-cols-2">
              {/* Challenge Performance */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <FaIcon icon="fa-trophy" className="text-amber-500" />
                    <span>Challenge Performance</span>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Live open rooms &amp; 1v1 challenge battle record
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs font-medium">
                      <span className="text-muted-foreground">Win Rate</span>
                      <span className="font-mono font-bold text-veno-primary">{winRate}%</span>
                    </div>
                    <div className="h-3 bg-muted rounded-full overflow-hidden">
                      <div
                        className="h-full bg-veno-primary rounded-full transition-all duration-500"
                        style={{ width: `${winRate}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-2.5 rounded-lg bg-muted/40 border border-border">
                      <p className="text-base font-bold tabular-nums">{analytics.challengeBestStreak}</p>
                      <p className="text-[11px] text-muted-foreground">Best Streak</p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-muted/40 border border-border">
                      <p className="text-base font-bold tabular-nums">{analytics.roomsPlayed}</p>
                      <p className="text-[11px] text-muted-foreground">Open Rooms</p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-muted/40 border border-border">
                      <p className="text-base font-bold tabular-nums">{analytics.averageTestScore}%</p>
                      <p className="text-[11px] text-muted-foreground">CBT Avg</p>
                    </div>
                  </div>

                  <Button
                    type="button"
                    onClick={() => navigate('/cbt/streak-challenge')}
                    className="w-full bg-orange-600 hover:bg-orange-700 text-white font-semibold"
                  >
                    <FaIcon icon="fa-gamepad" className="mr-2 text-xs" />
                    Join or Host an Open Room
                  </Button>
                </CardContent>
              </Card>

              {/* Next Milestone Progress */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <FaIcon icon="fa-medal" className="text-purple-500" />
                    <span>Next Milestone: {nextMilestoneName}</span>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Earn {Math.max(0, nextCertLevel - totalPoints)} more points to unlock
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs font-medium">
                      <span className="text-muted-foreground">Progress</span>
                      <span className="font-mono font-bold text-foreground">
                        {totalPoints} / {nextCertLevel} pts ({milestonePct}%)
                      </span>
                    </div>
                    <div className="h-3 bg-muted rounded-full overflow-hidden">
                      <div
                        className="h-full bg-purple-600 rounded-full transition-all duration-500"
                        style={{ width: `${milestonePct}%` }}
                      />
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-muted/40 border border-border text-xs text-muted-foreground space-y-1">
                    <p className="font-semibold text-foreground flex items-center gap-1.5">
                      <FaIcon icon="fa-circle-info" className="text-veno-primary" />
                      Live Progress Sync
                    </p>
                    <p>
                      Every CBT test, JAMB session, and Challenge Room you finish automatically
                      updates your calendar, streak points, and unlockable certificates.
                    </p>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => navigate('/cbt/practice')}
                    className="w-full font-semibold"
                  >
                    <FaIcon icon="fa-book-open" className="mr-2 text-xs text-veno-primary" />
                    Practice Now to Earn Points
                  </Button>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* 30-Day Activity Calendar Tab */}
          <TabsContent value="calendar" className="mt-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <FaIcon icon="fa-calendar-days" className="text-veno-primary" />
                  <span>30-Day Activity Calendar</span>
                </CardTitle>
                <CardDescription className="text-xs">
                  Real tests and challenge rooms logged across the last 30 days
                </CardDescription>
              </CardHeader>
              <CardContent>
                <StreakCalendar activityByDate={analytics.activityByDate} />
              </CardContent>
            </Card>
          </TabsContent>

          {/* Achievements / Milestones Tab */}
          <TabsContent value="achievements" className="mt-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <FaIcon icon="fa-award" className="text-amber-500" />
                  <span>Your Achievements &amp; Milestones</span>
                </CardTitle>
                <CardDescription className="text-xs">
                  Track your points and jump right into earning your next badge
                </CardDescription>
              </CardHeader>
              <CardContent>
                <StreakAchievements livePoints={totalPoints} />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};

export default StreakAnalyticsPage;
