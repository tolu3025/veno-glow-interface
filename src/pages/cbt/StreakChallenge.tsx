import React, { useState, useCallback, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { FaIcon } from '@/components/ui/fa-icon';
import { useAuth } from '@/providers/AuthProvider';
import { useOnlineUsers } from '@/hooks/useOnlineUsers';
import { useChallengeSubscription, Challenge } from '@/hooks/useChallengeSubscription';
import { OnlineUsersList } from '@/components/challenge/OnlineUsersList';
import { ChallengeSetupModal } from '@/components/challenge/ChallengeSetupModal';
import { CreateChallengeLinkModal } from '@/components/challenge/CreateChallengeLinkModal';
import { CreateRoomModal } from '@/components/challenge/CreateRoomModal';
import { OpenRoomsList } from '@/components/challenge/OpenRoomsList';
import { OpenHousePrizeHub } from '@/components/challenge/OpenHousePrizeHub';
import { IncomingChallengePopup } from '@/components/challenge/IncomingChallengePopup';
import { BattleArena } from '@/components/challenge/BattleArena';
import { ChallengeResults } from '@/components/challenge/ChallengeResults';
import { WaitingForOpponent } from '@/components/challenge/WaitingForOpponent';
import { PendingChallenges } from '@/components/challenge/PendingChallenges';
import { HostJoinPrompt } from '@/components/challenge/HostJoinPrompt';
import { CoinHistoryModal } from '@/components/coins/CoinHistoryModal';
import { CoinService } from '@/services/coinService';
import { PrizeRoomService } from '@/services/prizeRoomService';
import { formatNaira } from '@/types/challengeRoom';
import { supabase } from '@/integrations/supabase/client';

const StreakChallenge = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { onlineUsers, isConnected } = useOnlineUsers();
  const { incomingChallenge, activeChallenge, setActiveChallenge, acceptChallenge, declineChallenge } =
    useChallengeSubscription();

  const [activeTab, setActiveTab] = useState<string>(
    searchParams.get('tab') === 'prize-house' ? 'prize-house' : 'open-rooms'
  );
  const [showSetupModal, setShowSetupModal] = useState(false);
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [showCreateRoomModal, setShowCreateRoomModal] = useState(false);
  const [createRoomWithPrize, setCreateRoomWithPrize] = useState(false);
  const [selectedOpponent, setSelectedOpponent] = useState<{ id: string; username: string } | null>(null);
  const [userStats, setUserStats] = useState({ currentStreak: 0, highestStreak: 0, totalWins: 0 });
  const [battleResult, setBattleResult] = useState<any>(null);
  const [waitingState, setWaitingState] = useState<{
    challengeId: string;
    yourScore: number;
    totalQuestions: number;
    isHost: boolean;
  } | null>(null);
  const [pendingJoinChallenge, setPendingJoinChallenge] = useState<Challenge | null>(null);
  const [showCoinHistory, setShowCoinHistory] = useState(false);
  const [coinBalance, setCoinBalance] = useState(0);
  const [walletBalanceNgn, setWalletBalanceNgn] = useState(0);

  useEffect(() => {
    if (user) {
      supabase
        .from('user_challenge_stats')
        .select('*')
        .eq('user_id', user.id)
        .single()
        .then(({ data }) => {
          if (data) {
            setUserStats({
              currentStreak: data.current_streak,
              highestStreak: data.highest_streak,
              totalWins: data.total_wins,
            });
          }
        });

      CoinService.getCoinBalance().then(setCoinBalance);
      PrizeRoomService.getAvailableWalletBalance(user.id).then(setWalletBalanceNgn);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;

    const checkForAcceptedChallenges = async () => {
      const { data: challenges } = await supabase
        .from('streak_challenges')
        .select('*')
        .eq('host_id', user.id)
        .eq('status', 'in_progress')
        .not('share_code', 'is', null)
        .is('started_at', null)
        .not('opponent_id', 'is', null);

      if (challenges && challenges.length > 0) {
        setPendingJoinChallenge(challenges[0] as Challenge);
      }
    };

    checkForAcceptedChallenges();
  }, [user]);

  const handleChallengeUser = (userId: string, username: string) => {
    setSelectedOpponent({ id: userId, username });
    setShowSetupModal(true);
  };

  const handleAcceptChallenge = async () => {
    if (!incomingChallenge) return;
    const challenge = await acceptChallenge(incomingChallenge.challenge.id);
    if (challenge) setActiveChallenge(challenge);
  };

  const handleLinkChallengeAccepted = useCallback((challenge: Challenge) => {
    setPendingJoinChallenge(challenge);
  }, []);

  const handleHostJoinBattle = useCallback(
    (challenge: Challenge) => {
      setPendingJoinChallenge(null);
      setActiveChallenge(challenge);
    },
    [setActiveChallenge]
  );

  const handleBattleComplete = async (score: number) => {
    if (!activeChallenge || !user) return;
    const isHost = activeChallenge.host_id === user.id;
    const totalQuestions = (activeChallenge.questions as any[])?.length || 0;

    const updateData = isHost
      ? { host_score: score, host_finished: true }
      : { opponent_score: score, opponent_finished: true };

    await supabase.from('streak_challenges').update(updateData).eq('id', activeChallenge.id);

    setWaitingState({
      challengeId: activeChallenge.id,
      yourScore: score,
      totalQuestions,
      isHost,
    });
    setActiveChallenge(null);
  };

  const handleBothFinished = useCallback(
    async (result: {
      hostScore: number;
      opponentScore: number;
      winnerId: string | null;
      isDraw: boolean;
    }) => {
      if (!user || !waitingState) return;

      const { data: stats } = await supabase
        .from('user_challenge_stats')
        .select('*')
        .eq('user_id', user.id)
        .single();

      setBattleResult({
        isWinner: result.winnerId === user.id,
        isDraw: result.isDraw,
        yourScore: waitingState.yourScore,
        opponentScore: waitingState.isHost ? result.opponentScore : result.hostScore,
        totalQuestions: waitingState.totalQuestions,
        newStreak: stats?.current_streak || 0,
        streakChange: result.winnerId === user.id ? 1 : 0,
        challengeId: waitingState.challengeId,
      });
      setWaitingState(null);
    },
    [user, waitingState]
  );

  if (waitingState) {
    return (
      <WaitingForOpponent
        challengeId={waitingState.challengeId}
        yourScore={waitingState.yourScore}
        totalQuestions={waitingState.totalQuestions}
        onBothFinished={handleBothFinished}
      />
    );
  }

  if (pendingJoinChallenge) {
    return (
      <HostJoinPrompt
        challenge={pendingJoinChallenge}
        onJoin={handleHostJoinBattle}
        onDismiss={() => setPendingJoinChallenge(null)}
      />
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <Card className="p-8 text-center">
          <FaIcon icon="fa-fire" className="text-5xl mb-4 text-veno-primary" />
          <h2 className="text-xl font-bold mb-2">Sign in to Challenge</h2>
          <p className="text-muted-foreground mb-4">
            You need to be logged in to participate in challenges.
          </p>
          <Button onClick={() => navigate('/auth')} className="bg-veno-primary">
            Sign In
          </Button>
        </Card>
      </div>
    );
  }

  if (activeChallenge) {
    const isHost = activeChallenge.host_id === user.id;
    return (
      <BattleArena
        challengeId={activeChallenge.id}
        questions={activeChallenge.questions as any[]}
        durationSeconds={activeChallenge.duration_seconds}
        isHost={isHost}
        opponentName={isHost ? 'Opponent' : 'Host'}
        onComplete={handleBattleComplete}
      />
    );
  }

  if (battleResult) {
    return (
      <ChallengeResults
        {...battleResult}
        opponentName="Opponent"
        onRematch={() => setBattleResult(null)}
        onGoHome={() => {
          setBattleResult(null);
          navigate('/cbt/streak-challenge');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {incomingChallenge && (
        <IncomingChallengePopup
          challenge={incomingChallenge}
          onAccept={handleAcceptChallenge}
          onDecline={() => declineChallenge(incomingChallenge.challenge.id)}
        />
      )}

      {showSetupModal && selectedOpponent && (
        <ChallengeSetupModal
          isOpen={showSetupModal}
          onClose={() => setShowSetupModal(false)}
          opponentId={selectedOpponent.id}
          opponentUsername={selectedOpponent.username}
          onChallengeCreated={(id) => console.log('Challenge created:', id)}
          onChallengeAccepted={(challenge) => {
            setActiveChallenge(challenge);
            setShowSetupModal(false);
          }}
        />
      )}

      <CreateChallengeLinkModal isOpen={showLinkModal} onClose={() => setShowLinkModal(false)} />

      <CreateRoomModal
        isOpen={showCreateRoomModal}
        onClose={() => {
          setShowCreateRoomModal(false);
          setCreateRoomWithPrize(false);
        }}
        defaultEnablePrize={createRoomWithPrize}
      />

      <div className="container max-w-4xl mx-auto px-3 sm:px-4 py-6 sm:py-8">
        <Button variant="ghost" onClick={() => navigate('/cbt')} className="mb-4">
          <FaIcon icon="fa-arrow-left" className="mr-2 text-sm" /> Back to CBT
        </Button>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center mb-6 sm:mb-8"
        >
          <h1 className="text-2xl sm:text-3xl font-bold flex items-center justify-center gap-2.5">
            <FaIcon icon="fa-fire" className="text-orange-500 text-2xl sm:text-3xl" />
            <span>Challenge Arena</span>
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground mt-2">
            Join live multiplayer Open Game Rooms, compete for cash prizes, or duel 1v1!
          </p>
        </motion.div>

        {/* Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 mb-6 sm:mb-8">
          <Card className="veno-card p-3.5 text-center">
            <FaIcon icon="fa-fire" className="text-2xl mb-1.5 text-orange-500" />
            <div className="text-xl font-bold">{userStats.currentStreak}</div>
            <div className="text-xs text-muted-foreground">Streak</div>
          </Card>
          <Card className="veno-card p-3.5 text-center">
            <FaIcon icon="fa-trophy" className="text-2xl mb-1.5 text-amber-500" />
            <div className="text-xl font-bold">{userStats.highestStreak}</div>
            <div className="text-xs text-muted-foreground">Best Streak</div>
          </Card>
          <Card className="veno-card p-3.5 text-center">
            <FaIcon icon="fa-bolt" className="text-2xl mb-1.5 text-veno-primary" />
            <div className="text-xl font-bold">{userStats.totalWins}</div>
            <div className="text-xs text-muted-foreground">Wins</div>
          </Card>
          <Card
            className="veno-card p-3.5 text-center cursor-pointer hover:bg-muted/40 transition-colors"
            onClick={() => setShowCoinHistory(true)}
          >
            <FaIcon icon="fa-coins" className="text-2xl mb-1.5 text-amber-500" />
            <div className="text-xl font-bold text-amber-500">{coinBalance}</div>
            <div className="text-xs text-muted-foreground">Coins</div>
          </Card>
          <Card
            className="veno-card p-3.5 text-center cursor-pointer border-emerald-500/40 bg-emerald-500/5 hover:bg-emerald-500/10 transition-colors col-span-2 sm:col-span-2 md:col-span-1"
            onClick={() => {
              setActiveTab('prize-house');
              setSearchParams({ tab: 'prize-house' });
            }}
          >
            <FaIcon icon="fa-wallet" className="text-2xl mb-1.5 text-emerald-500" />
            <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400">
              {formatNaira(walletBalanceNgn)}
            </div>
            <div className="text-xs text-muted-foreground">Cash Wallet</div>
          </Card>
        </div>

        {/* Pending 1v1 Link Challenges */}
        <div className="mb-6">
          <PendingChallenges onChallengeAccepted={handleLinkChallengeAccepted} />
        </div>

        {/* Fully Responsive Tabs */}
        <Tabs
          value={activeTab}
          onValueChange={(val) => {
            setActiveTab(val);
            if (val === 'prize-house') setSearchParams({ tab: 'prize-house' });
            else setSearchParams({});
          }}
          className="space-y-6"
        >
          <TabsList className="flex flex-wrap sm:grid sm:grid-cols-3 w-full h-auto gap-1.5 p-1.5 rounded-xl bg-muted">
            <TabsTrigger
              value="open-rooms"
              className="flex-1 min-w-[120px] py-2.5 px-3 rounded-lg flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold whitespace-nowrap"
            >
              <FaIcon icon="fa-gamepad" className="text-sm" />
              <span>Open Rooms</span>
            </TabsTrigger>
            <TabsTrigger
              value="prize-house"
              className="flex-1 min-w-[130px] py-2.5 px-3 rounded-lg flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold whitespace-nowrap data-[state=active]:bg-emerald-600 data-[state=active]:text-white"
            >
              <FaIcon icon="fa-wallet" className="text-sm" />
              <span>Wallet &amp; Prizes</span>
            </TabsTrigger>
            <TabsTrigger
              value="duels"
              className="flex-1 min-w-[110px] py-2.5 px-3 rounded-lg flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold whitespace-nowrap"
            >
              <FaIcon icon="fa-shield-halved" className="text-sm" />
              <span>1v1 ({onlineUsers.length})</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="open-rooms" className="space-y-6">
            <OpenRoomsList
              onCreateRoomClick={() => {
                setCreateRoomWithPrize(false);
                setShowCreateRoomModal(true);
              }}
            />

            <div className="grid sm:grid-cols-2 gap-3">
              <Button
                className="w-full"
                variant="outline"
                onClick={() => navigate('/cbt/streak-leaderboard')}
              >
                <FaIcon icon="fa-trophy" className="mr-2 text-sm text-amber-500" />
                View Leaderboard
              </Button>
              <Button
                className="w-full"
                variant="outline"
                onClick={() => navigate('/streak-analytics')}
              >
                <FaIcon icon="fa-chart-line" className="mr-2 text-sm text-veno-primary" />
                Streak Analytics
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="prize-house" className="space-y-6">
            <OpenHousePrizeHub
              onHostPrizeRoomClick={() => {
                setCreateRoomWithPrize(true);
                setShowCreateRoomModal(true);
              }}
            />
          </TabsContent>

          <TabsContent value="duels" className="space-y-6">
            <div className="grid md:grid-cols-2 gap-6">
              <OnlineUsersList
                users={onlineUsers}
                isConnected={isConnected}
                onChallengeUser={handleChallengeUser}
              />
              <Card className="veno-card">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <FaIcon icon="fa-trophy" className="text-amber-500" />
                    <span>1v1 Quick Actions</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <Button
                    className="w-full bg-veno-primary hover:bg-veno-primary/90 text-white"
                    onClick={() => setShowLinkModal(true)}
                  >
                    <FaIcon icon="fa-link" className="mr-2 text-sm" />
                    Create 1v1 Challenge Link
                  </Button>
                  <Button
                    className="w-full"
                    variant="outline"
                    onClick={() => {
                      setCreateRoomWithPrize(true);
                      setShowCreateRoomModal(true);
                    }}
                  >
                    <FaIcon icon="fa-money-bill-wave" className="mr-2 text-sm text-emerald-500" />
                    Host Cash Prize Room
                  </Button>
                  <Button
                    className="w-full"
                    variant="outline"
                    onClick={() => navigate('/cbt/streak-leaderboard')}
                  >
                    <FaIcon icon="fa-trophy" className="mr-2 text-sm text-amber-500" />
                    View Leaderboard
                  </Button>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      <CoinHistoryModal open={showCoinHistory} onOpenChange={setShowCoinHistory} />
    </div>
  );
};

export default StreakChallenge;
