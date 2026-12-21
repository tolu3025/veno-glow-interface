import React, { useEffect, useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  Trophy,
  Crown,
  Medal,
  Coins,
  Home,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Clock,
  ChevronDown,
  ChevronUp,
  BookOpen,
  Flag,
  Banknote,
  Wallet,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { CoinService, COIN_REWARDS } from '@/services/coinService';
import { PrizeRoomService } from '@/services/prizeRoomService';
import { supabase } from '@/integrations/supabase/client';
import { PrizeWithdrawalModal } from '@/components/challenge/PrizeWithdrawalModal';
import {
  ChallengeRoom,
  PrizePayoutAllocation,
  RoomParticipant,
  formatMathForMarkdown,
  formatNaira,
  sortParticipants,
} from '@/types/challengeRoom';

interface RoomLeaderboardResultsProps {
  room: ChallengeRoom;
  participants: RoomParticipant[];
  currentUserId: string;
  isHost: boolean;
  userAnswers: (number | null)[];
  onForceComplete: () => void;
  onCreateNewRoom: () => void;
  onBackToHub: () => void;
}

export const RoomLeaderboardResults: React.FC<RoomLeaderboardResultsProps> = ({
  room,
  participants,
  currentUserId,
  isHost,
  userAnswers,
  onForceComplete,
  onCreateNewRoom,
  onBackToHub,
}) => {
  const [coinsAwarded, setCoinsAwarded] = useState(0);
  const [showReview, setShowReview] = useState(false);
  const [allocations, setAllocations] = useState<PrizePayoutAllocation[]>([]);
  const [claimableWalletNgn, setClaimableWalletNgn] = useState(0);
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);

  const sorted = useMemo(() => sortParticipants(participants), [participants]);
  const myRank = sorted.findIndex((p) => p.user_id === currentUserId) + 1;
  const myRecord = sorted.find((p) => p.user_id === currentUserId);
  const totalQuestions = Array.isArray(room.questions) ? room.questions.length : 0;
  const stillPlayingCount = sorted.filter((p) => !p.finished).length;
  const isCompleted = room.status === 'completed' || stillPlayingCount === 0;
  const isWinner = isCompleted && myRank === 1 && sorted.length >= 2;
  const isTopThree = myRank >= 1 && myRank <= 3;

  // Load distributed cash prize allocations for this room + current user's claimable wallet balance
  useEffect(() => {
    if (!room.has_prize_pool) return;

    const loadPrizes = async () => {
      const [{ data: roomAllocs }, walletBal] = await Promise.all([
        (supabase as any)
          .from('prize_payout_allocations')
          .select('*')
          .eq('room_id', room.id)
          .order('rank', { ascending: true }),
        PrizeRoomService.getAvailableWalletBalance(currentUserId),
      ]);

      if (Array.isArray(roomAllocs)) {
        setAllocations(roomAllocs as PrizePayoutAllocation[]);
      }
      if (walletBal > 0) {
        setClaimableWalletNgn(walletBal);
      } else {
        const { data: myClaimable } = await (supabase as any)
          .from('prize_payout_allocations')
          .select('amount_ngn')
          .eq('user_id', currentUserId)
          .eq('status', 'claimable');
        if (Array.isArray(myClaimable)) {
          setClaimableWalletNgn(
            myClaimable.reduce((s: number, r: any) => s + Number(r.amount_ngn || 0), 0)
          );
        }
      }
    };

    loadPrizes();

    const ch = supabase
      .channel(`room-prizes-${room.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'prize_payout_allocations', filter: `room_id=eq.${room.id}` },
        () => loadPrizes()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [room.id, room.has_prize_pool, room.prize_status, isCompleted, currentUserId]);

  const allocationByUser = useMemo(() => {
    const map = new Map<string, PrizePayoutAllocation>();
    allocations.forEach((a) => map.set(a.user_id, a));
    return map;
  }, [allocations]);

  const myPrizeAllocation = allocationByUser.get(currentUserId);

  // Confetti + coin award for multiplayer room winner
  useEffect(() => {
    if (!isCompleted) return;

    if (isTopThree) {
      confetti({
        particleCount: isWinner ? 90 : 45,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#22c55e', '#f59e0b', '#10b981', '#eab308'],
      });
    }

    if (isWinner) {
      const storageKey = `veno_room_coin_awarded_${room.id}`;
      if (!localStorage.getItem(storageKey)) {
        localStorage.setItem(storageKey, '1');
        CoinService.awardChallengeWin(room.id).then((ok) => {
          if (ok) setCoinsAwarded(COIN_REWARDS.challenge_win);
        });
      }
    }
  }, [isCompleted, isWinner, isTopThree, room.id]);

  const topThree = sorted.slice(0, 3);

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
      {/* Banner Header */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="text-center space-y-2"
      >
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-amber-500/15 mb-1">
          {myRank === 1 ? (
            <Crown className="w-9 h-9 text-amber-500" />
          ) : (
            <Trophy className="w-9 h-9 text-veno-primary" />
          )}
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold">
          {myRank === 1
            ? sorted.length >= 2
              ? 'Champion of the Arena!'
              : 'Great Warmup Run!'
            : myRank === 2
              ? '2nd Place Finish!'
              : myRank === 3
                ? '3rd Place Podium!'
                : `Finished #${myRank} of ${sorted.length}`}
        </h1>
        <p className="text-sm text-muted-foreground">
          {room.title} • {room.subject}
        </p>

        <div className="flex flex-wrap justify-center gap-2 pt-1">
          {myRecord && (
            <>
              <Badge className="bg-veno-primary text-white text-sm px-3 py-1">
                {myRecord.score} pts
              </Badge>
              <Badge variant="secondary" className="text-sm px-3 py-1">
                {myRecord.correct_count}/{totalQuestions} Correct (
                {totalQuestions > 0
                  ? Math.round((myRecord.correct_count / totalQuestions) * 100)
                  : 0}
                %)
              </Badge>
            </>
          )}
          {coinsAwarded > 0 && (
            <Badge className="bg-amber-500/20 text-amber-600 dark:text-amber-400 border-amber-500/40 text-sm px-3 py-1 gap-1">
              <Coins className="w-4 h-4" /> +{coinsAwarded} Coins Earned!
            </Badge>
          )}
        </div>
      </motion.div>

      {/* Cash Prize Winner Banner & Instant Withdrawal CTA */}
      {myPrizeAllocation && (
        <Card className="p-5 border-2 border-emerald-500/60 bg-gradient-to-r from-emerald-500/15 via-amber-500/10 to-background">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                <Banknote className="w-4 h-4" />
                OPEN HOUSE CASH PRIZE WON!
              </div>
              <h3 className="text-xl font-extrabold">
                You won {formatNaira(myPrizeAllocation.amount_ngn)} ({myPrizeAllocation.share_percent}% share)!
              </h3>
              <p className="text-xs text-muted-foreground">
                {myPrizeAllocation.status === 'claimable'
                  ? 'Credited directly to your Student Cash Wallet! Withdrawals land in your bank account within 10 mins to 1 hr.'
                  : myPrizeAllocation.status === 'withdrawal_requested'
                    ? 'Your withdrawal request is being processed (lands between 10 mins and 1 hr).'
                    : 'Your prize has been paid out!'}
              </p>
            </div>
            {myPrizeAllocation.status === 'claimable' && claimableWalletNgn >= 100 && (
              <Button
                onClick={() => setShowWithdrawModal(true)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold shrink-0"
              >
                <Wallet className="w-4 h-4 mr-2" />
                Withdraw {formatNaira(claimableWalletNgn)}
              </Button>
            )}
          </div>
        </Card>
      )}

      {/* Live status notice if other players are still answering */}
      {stillPlayingCount > 0 && room.status !== 'completed' && (
        <Card className="p-4 border-amber-500/40 bg-amber-500/5 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm">
            <Clock className="w-4 h-4 text-amber-500 animate-pulse shrink-0" />
            <span>
              <strong>{stillPlayingCount}</strong>{' '}
              {stillPlayingCount === 1 ? 'player is' : 'players are'} still
              answering — leaderboard updates live!
            </span>
          </div>
          {isHost && (
            <Button size="sm" variant="outline" onClick={onForceComplete}>
              <Flag className="w-3.5 h-3.5 mr-1.5" />
              End Match Now
            </Button>
          )}
        </Card>
      )}

      {/* Top 3 Podium */}
      {topThree.length >= 2 && (
        <div className="grid grid-cols-3 gap-2 sm:gap-4 items-end pt-4">
          {/* 2nd Place */}
          {topThree[1] && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="text-center p-3 sm:p-4 rounded-xl border bg-slate-500/10 border-slate-400/40"
            >
              <Medal className="w-6 h-6 mx-auto text-slate-400 mb-1" />
              <div className="text-xs font-bold text-slate-400">#2</div>
              <div className="font-bold text-sm truncate mt-1">
                {topThree[1].display_name}
              </div>
              <div className="font-mono text-sm font-extrabold text-veno-primary mt-1">
                {topThree[1].score} pts
              </div>
              <div className="text-[11px] text-muted-foreground">
                {topThree[1].correct_count}/{totalQuestions} right
              </div>
            </motion.div>
          )}

          {/* 1st Place */}
          {topThree[0] && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-center p-4 sm:p-5 rounded-xl border-2 bg-gradient-to-b from-amber-500/20 to-amber-500/5 border-amber-500/60 -mt-3 shadow-md"
            >
              <Crown className="w-8 h-8 mx-auto text-amber-500 mb-1" />
              <div className="text-xs font-extrabold text-amber-500">#1 WINNER</div>
              <div className="font-extrabold text-base truncate mt-1">
                {topThree[0].display_name}
              </div>
              <div className="font-mono text-lg font-black text-amber-500 mt-1">
                {topThree[0].score} pts
              </div>
              <div className="text-xs text-muted-foreground">
                {topThree[0].correct_count}/{totalQuestions} right
              </div>
            </motion.div>
          )}

          {/* 3rd Place */}
          {topThree[2] ? (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="text-center p-3 sm:p-4 rounded-xl border bg-orange-700/10 border-orange-500/30"
            >
              <Medal className="w-6 h-6 mx-auto text-orange-500 mb-1" />
              <div className="text-xs font-bold text-orange-500">#3</div>
              <div className="font-bold text-sm truncate mt-1">
                {topThree[2].display_name}
              </div>
              <div className="font-mono text-sm font-extrabold text-veno-primary mt-1">
                {topThree[2].score} pts
              </div>
              <div className="text-[11px] text-muted-foreground">
                {topThree[2].correct_count}/{totalQuestions} right
              </div>
            </motion.div>
          ) : (
            <div />
          )}
        </div>
      )}

      {/* Full Room Standings Table */}
      <Card className="veno-card">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-500" />
            Room Leaderboard ({sorted.length}{' '}
            {sorted.length === 1 ? 'Player' : 'Players'})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {sorted.map((p, index) => {
            const isMe = p.user_id === currentUserId;
            return (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-3 p-3 rounded-xl border ${
                  isMe
                    ? 'border-veno-primary/60 bg-veno-primary/10'
                    : 'border-border bg-muted/30'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 ${
                      index === 0
                        ? 'bg-amber-500 text-white'
                        : index === 1
                          ? 'bg-slate-400 text-white'
                          : index === 2
                            ? 'bg-orange-500 text-white'
                            : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {index + 1}
                  </div>
                  <Avatar className="w-8 h-8 shrink-0">
                    <AvatarFallback className="bg-veno-primary/20 text-veno-primary text-xs font-bold">
                      {p.display_name.charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <div className="font-semibold text-sm flex items-center gap-1.5 truncate">
                      <span className="truncate">{p.display_name}</span>
                      {isMe && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-veno-primary text-white font-semibold shrink-0">
                          You
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground flex items-center gap-2">
                      <span>
                        {p.correct_count}/{totalQuestions} correct
                      </span>
                      <span>•</span>
                      <span>
                        {p.finished
                          ? `${Math.max(1, Math.round(p.time_taken_ms / 1000))}s`
                          : 'Playing...'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="font-mono font-bold text-base text-veno-primary">
                    {p.score}
                  </div>
                  {allocationByUser.get(p.user_id) ? (
                    <div className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                      +{formatNaira(allocationByUser.get(p.user_id)!.amount_ngn)}
                    </div>
                  ) : (
                    <div className="text-[11px] text-muted-foreground">pts</div>
                  )}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Expandable Answer Review & Explanations */}
      {Array.isArray(room.questions) && room.questions.length > 0 && (
        <Card className="veno-card">
          <CardHeader
            className="cursor-pointer select-none pb-3"
            onClick={() => setShowReview((v) => !v)}
          >
            <div className="flex items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-veno-primary" />
                Review Verified Answers & Explanations ({room.questions.length})
              </CardTitle>
              {showReview ? (
                <ChevronUp className="w-5 h-5 text-muted-foreground" />
              ) : (
                <ChevronDown className="w-5 h-5 text-muted-foreground" />
              )}
            </div>
          </CardHeader>

          {showReview && (
            <CardContent className="space-y-4 pt-1">
              {room.questions.map((q, idx) => {
                const picked = userAnswers[idx] ?? null;
                const gotRight = picked === q.answer;
                return (
                  <div
                    key={idx}
                    className="p-4 rounded-xl border border-border bg-muted/20 space-y-2.5"
                  >
                    <div className="flex items-start gap-2">
                      {gotRight ? (
                        <CheckCircle2 className="w-5 h-5 text-green-500 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
                      )}
                      <div className="flex-1 min-w-0 prose prose-sm dark:prose-invert max-w-none break-words [&>p]:m-0">
                        <span className="font-bold mr-1">Q{idx + 1}.</span>
                        <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
                          {formatMathForMarkdown(q.question)}
                        </ReactMarkdown>
                      </div>
                    </div>

                    <div className="pl-7 space-y-1 text-xs sm:text-sm">
                      {picked !== null && !gotRight && (
                        <div className="text-destructive">
                          <strong>Your answer:</strong> {String.fromCharCode(65 + picked)}.{' '}
                          {q.options[picked]}
                        </div>
                      )}
                      <div className="text-green-600 dark:text-green-400">
                        <strong>Correct answer:</strong> {String.fromCharCode(65 + q.answer)}.{' '}
                        {q.options[q.answer]}
                      </div>
                      {q.explanation && (
                        <div className="mt-2 p-2.5 rounded-lg bg-background/80 border text-xs text-muted-foreground prose prose-xs dark:prose-invert max-w-none break-words [&>p]:m-0">
                          <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
                            {formatMathForMarkdown(q.explanation)}
                          </ReactMarkdown>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </CardContent>
          )}
        </Card>
      )}

      {/* Action Buttons */}
      <div className="flex flex-col sm:flex-row gap-3 pb-6">
        <Button variant="outline" onClick={onBackToHub} className="flex-1">
          <Home className="w-4 h-4 mr-2" />
          Back to Open Rooms
        </Button>
        <Button
          onClick={onCreateNewRoom}
          className="flex-1 bg-veno-primary hover:bg-veno-primary/90"
        >
          <RotateCcw className="w-4 h-4 mr-2" />
          Host Another Room
        </Button>
      </div>

      <PrizeWithdrawalModal
        isOpen={showWithdrawModal}
        onClose={() => setShowWithdrawModal(false)}
        claimableNgn={claimableWalletNgn}
        onSuccess={() => {
          setClaimableWalletNgn(0);
          setAllocations((prev) =>
            prev.map((a) =>
              a.user_id === currentUserId && a.status === 'claimable'
                ? { ...a, status: 'withdrawal_requested' }
                : a
            )
          );
        }}
      />
    </div>
  );
};
