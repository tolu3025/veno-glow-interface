import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FaIcon } from '@/components/ui/fa-icon';
import { useAuth } from '@/providers/AuthProvider';
import { supabase } from '@/integrations/supabase/client';
import { toast } from '@/hooks/use-toast';
import { BattleArena } from '@/components/challenge/BattleArena';
import { WaitingForOpponent } from '@/components/challenge/WaitingForOpponent';
import { ChallengeResults } from '@/components/challenge/ChallengeResults';
import { OpponentWaitingRoom } from '@/components/challenge/OpponentWaitingRoom';
import { OpenInAppBanner } from '@/components/challenge/OpenInAppBanner';

const JoinChallenge = () => {
  const { shareCode } = useParams<{ shareCode: string }>();
  const navigate = useNavigate();
  const { user, isLoading: authLoading } = useAuth();
  
  const [challenge, setChallenge] = useState<any>(null);
  const [hostProfile, setHostProfile] = useState<{ display_name?: string; email?: string } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isJoining, setIsJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeChallenge, setActiveChallenge] = useState<any>(null);
  const [waitingState, setWaitingState] = useState<{ challengeId: string; yourScore: number; totalQuestions: number; isHost: boolean } | null>(null);
  const [battleResult, setBattleResult] = useState<any>(null);
  const [waitingForHost, setWaitingForHost] = useState<any>(null);

  useEffect(() => {
    // Don't fetch until we know the auth state
    if (authLoading) return;
    
    const fetchChallenge = async () => {
      if (!shareCode) {
        setError('Invalid challenge link');
        setIsLoading(false);
        return;
      }

      try {
        const { data: challengeData, error: challengeError } = await supabase
          .from('streak_challenges')
          .select('*')
          .eq('share_code', shareCode)
          .single();

        if (challengeError || !challengeData) {
          setError('Challenge not found');
          setIsLoading(false);
          return;
        }

        // Check if challenge has expired
        if (challengeData.expires_at && new Date(challengeData.expires_at) < new Date()) {
          setError('This challenge has expired');
          setIsLoading(false);
          return;
        }

        // Check if challenge is already taken
        if (challengeData.opponent_id && challengeData.status !== 'pending') {
          setError('This challenge has already been accepted by someone else');
          setIsLoading(false);
          return;
        }

        // Check if user is the host (can't challenge yourself)
        if (user && challengeData.host_id === user.id) {
          setError('You cannot join your own challenge');
          setIsLoading(false);
          return;
        }

        // Check if this user already joined
        if (user && challengeData.opponent_id === user.id) {
          // User already joined, check status
          if (challengeData.status === 'in_progress') {
            setActiveChallenge(challengeData);
          }
          setChallenge(challengeData);
          setIsLoading(false);
          return;
        }

        setChallenge(challengeData);

        // Fetch host profile
        const { data: profile } = await supabase
          .from('profiles')
          .select('display_name, email')
          .eq('id', challengeData.host_id)
          .single();

        setHostProfile(profile);
      } catch (err) {
        console.error('Error fetching challenge:', err);
        setError('Failed to load challenge');
      } finally {
        setIsLoading(false);
      }
    };

    fetchChallenge();
  }, [shareCode, user, authLoading]);

  const handleJoinChallenge = async () => {
    if (!user || !challenge) return;

    setIsJoining(true);
    try {
      // Update challenge with opponent_id but DON'T set started_at
      // The host will set started_at when they click "Join Battle"
      const { data: updatedChallenge, error: updateError } = await supabase
        .from('streak_challenges')
        .update({
          opponent_id: user.id,
          status: 'in_progress',
          // NOTE: Do NOT set started_at here - host sets it when they join
        })
        .eq('id', challenge.id)
        .eq('status', 'pending')
        .select()
        .single();

      if (updateError) {
        if (updateError.code === 'PGRST116') {
          setError('This challenge has already been accepted by someone else');
        } else {
          throw updateError;
        }
        return;
      }

      // Get current user's display name for notification
      const { data: userProfile } = await supabase
        .from('profiles')
        .select('display_name, email')
        .eq('id', user.id)
        .single();

      const opponentName = userProfile?.display_name || userProfile?.email?.split('@')[0] || 'Someone';

      // Notify the host that their challenge was accepted
      try {
        await supabase.functions.invoke('send-challenge-notification', {
          body: {
            type: 'challenge_accepted',
            challengeId: challenge.id,
            hostId: challenge.host_id,
            opponentUsername: opponentName,
            subject: challenge.subject,
            shareCode: shareCode,
          },
        });
      } catch (notifError) {
        console.error('Failed to send acceptance notification:', notifError);
        // Don't block the challenge if notification fails
      }

      toast({
        title: 'Challenge accepted!',
        description: 'Waiting for host to join...',
      });

      // Show waiting room for opponent instead of going directly to battle
      setWaitingForHost(updatedChallenge);
    } catch (err) {
      console.error('Error joining challenge:', err);
      toast({
        title: 'Error',
        description: 'Failed to join challenge. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsJoining(false);
    }
  };

  const handleBothReady = (readyChallenge: any) => {
    setWaitingForHost(null);
    setActiveChallenge(readyChallenge);
  };

  const handleBattleComplete = async (score: number) => {
    if (!activeChallenge || !user) return;
    
    const isHost = activeChallenge.host_id === user.id;
    const totalQuestions = (activeChallenge.questions as any[])?.length || 0;
    
    const updateData = isHost 
      ? { host_score: score, host_finished: true }
      : { opponent_score: score, opponent_finished: true };
    
    await supabase
      .from('streak_challenges')
      .update(updateData)
      .eq('id', activeChallenge.id);

    setWaitingState({
      challengeId: activeChallenge.id,
      yourScore: score,
      totalQuestions,
      isHost,
    });
    setActiveChallenge(null);
  };

  const handleBothFinished = async (result: {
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
    });
    setWaitingState(null);
  };

  const handleTimeout = () => {
    setWaitingForHost(null);
    navigate('/cbt/streak-challenge');
  };

  // Render opponent waiting room (after accepting, waiting for host)
  if (waitingForHost) {
    return (
      <OpponentWaitingRoom
        challenge={waitingForHost}
        hostName={hostProfile?.display_name || hostProfile?.email?.split('@')[0] || 'Host'}
        onBothReady={handleBothReady}
        onTimeout={handleTimeout}
      />
    );
  }

  // Render battle arena if challenge is active
  if (activeChallenge) {
    const isHost = activeChallenge.host_id === user?.id;
    return (
      <BattleArena
        challengeId={activeChallenge.id}
        questions={activeChallenge.questions as any[]}
        durationSeconds={activeChallenge.duration_seconds}
        isHost={isHost}
        opponentName={hostProfile?.display_name || hostProfile?.email?.split('@')[0] || 'Challenger'}
        onComplete={handleBattleComplete}
      />
    );
  }

  // Render waiting state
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

  // Render results
  if (battleResult) {
    return (
      <ChallengeResults
        {...battleResult}
        opponentName={hostProfile?.display_name || hostProfile?.email?.split('@')[0] || 'Challenger'}
        onRematch={() => setBattleResult(null)}
        onGoHome={() => navigate('/cbt/streak-challenge')}
      />
    );
  }

  // Wait for auth to finish loading before checking user
  if (authLoading || isLoading) {
    return (
      <div className="min-h-screen bg-background">
        {shareCode && <OpenInAppBanner appPath={`/cbt/challenge/${shareCode}`} />}
        <div className="min-h-[70vh] flex items-center justify-center">
          <FaIcon icon="fa-spinner" className="text-3xl fa-spin text-veno-primary" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-background">
        {shareCode && <OpenInAppBanner appPath={`/cbt/challenge/${shareCode}`} />}
        <div className="min-h-[75vh] flex items-center justify-center p-4">
          <Card className="max-w-md w-full">
            <CardContent className="pt-6 text-center">
              <FaIcon icon="fa-circle-exclamation" className="text-5xl mx-auto mb-4 text-destructive" />
              <h2 className="text-xl font-bold mb-2">Challenge Error</h2>
              <p className="text-muted-foreground mb-6">{error}</p>
              <Button onClick={() => navigate('/cbt/streak-challenge')} className="bg-veno-primary text-white">
                <FaIcon icon="fa-arrow-left" className="mr-2 text-xs" />
                Go to Streak Challenge
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  if (!user) {
    // Preserve the challenge URL so user returns here after login
    const currentPath = `/cbt/challenge/${shareCode}`;
    
    return (
      <div className="min-h-screen bg-background">
        <OpenInAppBanner
          appPath={currentPath}
          label="Open this Challenge in the Veno App"
        />
        <div className="min-h-[75vh] flex items-center justify-center p-4">
          <Card className="max-w-md w-full">
            <CardContent className="pt-6 text-center">
              <FaIcon icon="fa-fire" className="text-5xl mx-auto mb-4 text-orange-500" />
              <h2 className="text-xl font-bold mb-2">Sign in to Accept Challenge</h2>
              <p className="text-muted-foreground mb-4">
                You need to be logged in to accept this challenge from{' '}
                <span className="font-semibold text-foreground">
                  {hostProfile?.display_name || hostProfile?.email?.split('@')[0] || 'a challenger'}
                </span>
              </p>
              <div className="p-3 rounded-lg bg-muted/50 border mb-4">
                <p className="text-sm font-medium">{challenge?.subject}</p>
                <p className="text-xs text-muted-foreground">
                  {challenge?.duration_seconds} seconds • {(challenge?.questions as any[])?.length || 0} questions
                </p>
              </div>
              <Button 
                onClick={() => navigate(`/auth?returnTo=${encodeURIComponent(currentPath)}`)} 
                className="w-full bg-veno-primary text-white"
              >
                Sign In to Accept
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  const hostName = hostProfile?.display_name || hostProfile?.email?.split('@')[0] || 'Someone';
  const durationLabel = challenge?.duration_seconds === 30 ? '30 seconds' :
    challenge?.duration_seconds === 60 ? '1 minute' :
    challenge?.duration_seconds === 120 ? '2 minutes' :
    challenge?.duration_seconds === 240 ? '4 minutes' : `${challenge?.duration_seconds}s`;

  return (
    <div className="min-h-screen bg-background">
      {shareCode && (
        <OpenInAppBanner
          appPath={`/cbt/challenge/${shareCode}`}
          label="Open this Challenge in the Veno App"
        />
      )}
      <div className="container max-w-md mx-auto px-4 py-8">
        <Button variant="ghost" onClick={() => navigate('/cbt/streak-challenge')} className="mb-4">
          <FaIcon icon="fa-arrow-left" className="mr-2 text-xs" /> Back
        </Button>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center mb-6"
        >
          <div className="w-20 h-20 mx-auto mb-4 rounded-full bg-orange-600 flex items-center justify-center">
            <FaIcon icon="fa-fire" className="text-3xl text-white" />
          </div>
          <h1 className="text-2xl font-bold">Challenge Received!</h1>
          <p className="text-muted-foreground mt-2">
            <span className="font-semibold text-foreground">{hostName}</span> challenges you!
          </p>
        </motion.div>

        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="text-lg">Challenge Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-veno-primary/10 flex items-center justify-center">
                <FaIcon icon="fa-book-open" className="text-veno-primary" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Subject</p>
                <p className="font-medium">{challenge?.subject}</p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-orange-500/10 flex items-center justify-center">
                <FaIcon icon="fa-clock" className="text-orange-500" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Duration</p>
                <p className="font-medium">{durationLabel}</p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center">
                <FaIcon icon="fa-bolt" className="text-blue-500" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Questions</p>
                <p className="font-medium">{(challenge?.questions as any[])?.length || 0} shuffled questions</p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-purple-500/10 flex items-center justify-center">
                <FaIcon icon="fa-fire" className="text-purple-500" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Difficulty</p>
                <p className="font-medium capitalize">{challenge?.difficulty}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-3">
          <Button
            onClick={handleJoinChallenge}
            disabled={isJoining}
            className="w-full bg-orange-600 hover:bg-orange-700 text-white"
            size="lg"
          >
            {isJoining ? (
              <FaIcon icon="fa-spinner" className="mr-2 fa-spin text-sm" />
            ) : (
              <FaIcon icon="fa-bolt" className="mr-2 text-sm" />
            )}
            Accept Challenge
          </Button>

          <Button
            variant="outline"
            onClick={() => navigate('/cbt/streak-challenge')}
            className="w-full"
          >
            Decline
          </Button>
        </div>
      </div>
    </div>
  );
};

export default JoinChallenge;
