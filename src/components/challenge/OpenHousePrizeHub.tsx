import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { FaIcon } from '@/components/ui/fa-icon';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/providers/AuthProvider';
import {
  ChallengeRoom,
  calculatePrizeBreakdown,
  formatDurationLabel,
  formatNaira,
  ordinalRank,
} from '@/types/challengeRoom';
import { PrizeRoomService, UserPrizeWalletSummary } from '@/services/prizeRoomService';
import { PrizeWithdrawalModal } from '@/components/challenge/PrizeWithdrawalModal';
import { WalletDepositModal } from '@/components/challenge/WalletDepositModal';

interface OpenHousePrizeHubProps {
  onHostPrizeRoomClick: () => void;
}

interface FundedRoomCard extends ChallengeRoom {
  participantCount: number;
  userJoined: boolean;
}

const WITHDRAWAL_BADGE: Record<string, string> = {
  pending: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40',
  processing: 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/40',
  paid: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/40',
  rejected: 'bg-destructive/15 text-destructive border-destructive/40',
};

export const OpenHousePrizeHub: React.FC<OpenHousePrizeHubProps> = ({
  onHostPrizeRoomClick,
}) => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [prizeRooms, setPrizeRooms] = useState<FundedRoomCard[]>([]);
  const [wallet, setWallet] = useState<UserPrizeWalletSummary>({
    availableBalanceNgn: 0,
    claimableNgn: 0,
    pendingWithdrawalNgn: 0,
    totalDepositedNgn: 0,
    paidOutNgn: 0,
    totalWonNgn: 0,
    allocations: [],
    withdrawals: [],
    transactions: [],
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [showDepositModal, setShowDepositModal] = useState(false);

  const loadAll = useCallback(
    async (silent = false) => {
      if (!silent) setIsRefreshing(true);
      try {
        const nowIso = new Date().toISOString();
        const { data: roomRows, error: roomErr } = await (supabase as any)
          .from('challenge_rooms')
          .select('*')
          .eq('has_prize_pool', true)
          .eq('prize_status', 'funded')
          .eq('is_public', true)
          .in('status', ['waiting', 'in_progress'])
          .gt('expires_at', nowIso)
          .order('prize_pool_ngn', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(20);

        if (roomErr) {
          if (
            roomErr.code === '42P01' ||
            roomErr.code === '42703' ||
            roomErr.message?.includes('prize_pool_ngn') ||
            roomErr.message?.includes('challenge_rooms')
          ) {
            setSetupNeeded(true);
            setIsLoading(false);
            setIsRefreshing(false);
            return;
          }
          throw roomErr;
        }

        setSetupNeeded(false);
        const list = (roomRows || []) as ChallengeRoom[];

        if (list.length > 0) {
          const roomIds = list.map((r) => r.id);
          const { data: pRows } = await (supabase as any)
            .from('challenge_room_participants')
            .select('room_id, user_id')
            .in('room_id', roomIds);

          const countMap = new Map<string, number>();
          const joinedSet = new Set<string>();
          (pRows || []).forEach((p: { room_id: string; user_id: string }) => {
            countMap.set(p.room_id, (countMap.get(p.room_id) || 0) + 1);
            if (user && p.user_id === user.id) joinedSet.add(p.room_id);
          });

          setPrizeRooms(
            list.map((room) => ({
              ...room,
              participantCount: countMap.get(room.id) || 0,
              userJoined: joinedSet.has(room.id),
            }))
          );
        } else {
          setPrizeRooms([]);
        }

        if (user) {
          try {
            // Automatically refund any expired or previously cancelled funded prize rooms
            await PrizeRoomService.claimExpiredRefunds();
            const summary = await PrizeRoomService.getMyPrizeWallet(user.id);
            setWallet(summary);
          } catch (walletErr) {
            console.warn('Wallet query warning:', walletErr);
          }
        }
      } catch (err) {
        console.error('Error loading Open House Prize Hub:', err);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [user]
  );

  useEffect(() => {
    loadAll();

    const channel = supabase
      .channel('open-house-prize-hub')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'challenge_rooms' },
        () => loadAll(true)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'student_wallets' },
        () => loadAll(true)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'wallet_transactions' },
        () => loadAll(true)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'prize_payout_allocations' },
        () => loadAll(true)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'prize_withdrawal_requests' },
        () => loadAll(true)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadAll]);

  return (
    <div className="space-y-6">
      {/* Personal Student Cash Wallet Card (Flat, No Gradients) */}
      <Card className="veno-card border-emerald-500/40 overflow-hidden">
        <div className="bg-emerald-500/10 p-5 border-b border-border/60">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                <FaIcon icon="fa-wallet" />
                <span>MY STUDENT CASH WALLET</span>
              </div>
              <div className="text-3xl sm:text-4xl font-black tracking-tight text-foreground">
                {formatNaira(wallet.availableBalanceNgn)}
              </div>
              <p className="text-xs text-muted-foreground">
                Deposit funds to host instant prize rooms, receive cash winnings automatically, and withdraw to any Nigerian bank.
              </p>
            </div>

            <div className="flex flex-wrap gap-2 shrink-0">
              <Button
                onClick={() => setShowDepositModal(true)}
                className="bg-veno-primary hover:bg-veno-primary/90 text-white font-semibold"
              >
                <FaIcon icon="fa-circle-plus" className="mr-1.5 text-sm" />
                Deposit (₦)
              </Button>
              <Button
                onClick={() => setShowWithdrawModal(true)}
                disabled={wallet.availableBalanceNgn < 100}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
              >
                <FaIcon icon="fa-arrow-up-right-from-square" className="mr-1.5 text-xs" />
                Withdraw
              </Button>
              <Button
                variant="outline"
                size="icon"
                onClick={() => loadAll(false)}
                disabled={isRefreshing}
                title="Refresh wallet & rooms"
              >
                <FaIcon
                  icon="fa-arrows-rotate"
                  className={`text-sm ${isRefreshing ? 'fa-spin' : ''}`}
                />
              </Button>
            </div>
          </div>

          {/* Clear 10 min - 1 hr Withdrawal Notice */}
          <div className="mt-4 p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/35 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
            <FaIcon icon="fa-clock" className="text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              <strong>Withdrawal Notice:</strong> Withdrawals land in your Nigerian bank account between <strong>10 minutes and 1 hour</strong> after request.
            </span>
          </div>
        </div>

        <CardContent className="p-5 space-y-5">
          {/* Wallet Stats Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-center">
              <div className="text-xs text-muted-foreground">Available Balance</div>
              <div className="text-base sm:text-lg font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
                {formatNaira(wallet.availableBalanceNgn)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-center">
              <div className="text-xs text-muted-foreground">Pending Payout</div>
              <div className="text-base sm:text-lg font-extrabold text-amber-600 dark:text-amber-400 mt-0.5">
                {formatNaira(wallet.pendingWithdrawalNgn)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-muted/40 border text-center">
              <div className="text-xs text-muted-foreground">Total Won</div>
              <div className="text-base sm:text-lg font-extrabold mt-0.5">
                {formatNaira(wallet.totalWonNgn)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-muted/40 border text-center">
              <div className="text-xs text-muted-foreground">Total Withdrawn</div>
              <div className="text-base sm:text-lg font-extrabold mt-0.5">
                {formatNaira(wallet.paidOutNgn)}
              </div>
            </div>
          </div>

          {/* Recent Wallet Transactions Ledger */}
          {wallet.transactions.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Wallet Activity
              </h4>
              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {wallet.transactions.slice(0, 12).map((tx) => {
                  const isCredit = tx.direction === 'credit';
                  return (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg border bg-muted/20 text-sm"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                            isCredit
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : 'bg-orange-500/15 text-orange-600 dark:text-orange-400'
                          }`}
                        >
                          <FaIcon
                            icon={isCredit ? 'fa-arrow-down' : 'fa-arrow-up'}
                            className="text-xs"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium text-xs sm:text-sm truncate">
                            {tx.description}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {new Date(tx.created_at).toLocaleString()}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div
                          className={`font-bold text-sm ${
                            isCredit
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-foreground'
                          }`}
                        >
                          {isCredit ? '+' : '-'}
                          {formatNaira(tx.amount_ngn)}
                        </div>
                        <span className="text-[10px] capitalize text-muted-foreground">
                          {tx.status}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Withdrawal Request History */}
          {wallet.withdrawals.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-border/60">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Your Bank Withdrawal Requests
              </h4>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {wallet.withdrawals.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg border bg-card text-sm"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold flex flex-wrap items-center gap-2">
                        <span>{formatNaira(req.amount_ngn)}</span>
                        <span className="text-xs font-normal text-muted-foreground">
                          → {req.bank_name} ({req.account_number})
                        </span>
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {req.account_name} • {new Date(req.created_at).toLocaleString()}
                      </div>
                      {(req.status === 'pending' || req.status === 'processing') && (
                        <div className="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5 flex items-center gap-1.5">
                          <FaIcon icon="fa-clock" className="text-[10px]" />
                          Expected arrival: 10 mins – 1 hr
                        </div>
                      )}
                      {req.payout_reference && req.status === 'paid' && (
                        <div className="text-xs text-emerald-600 dark:text-emerald-400 mt-0.5 flex items-center gap-1.5">
                          <FaIcon icon="fa-circle-check" className="text-xs" />
                          Ref: {req.payout_reference}
                        </div>
                      )}
                      {req.admin_note && req.status === 'rejected' && (
                        <div className="text-xs text-destructive mt-0.5 flex items-center gap-1.5">
                          <FaIcon icon="fa-circle-exclamation" className="text-xs" />
                          Note: {req.admin_note} (refunded to wallet)
                        </div>
                      )}
                    </div>
                    <Badge
                      variant="outline"
                      className={`capitalize shrink-0 self-start sm:self-center ${
                        WITHDRAWAL_BADGE[req.status] || ''
                      }`}
                    >
                      {req.status}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Open House Cash Prize Hero Banner (Flat, No Gradients) */}
      <Card className="overflow-hidden border-amber-500/40 bg-amber-500/5">
        <CardContent className="p-5 sm:p-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-bold">
                <FaIcon icon="fa-shield-halved" className="text-xs" />
                Verified Escrow Cash Prizes
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold flex items-center gap-2">
                <FaIcon icon="fa-money-bill-wave" className="text-emerald-500 shrink-0" />
                <span>Open House Money Prize Arena</span>
              </h2>
              <p className="text-sm text-muted-foreground max-w-xl">
                Host a cash prize room using your wallet balance or direct Flutterwave deposit. Winners receive their share straight into their Cash Wallet automatically!
              </p>
            </div>
            <Button
              onClick={onHostPrizeRoomClick}
              className="bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0"
            >
              <FaIcon icon="fa-plus" className="mr-1.5 text-xs" />
              Host Cash Prize Room
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Live Funded Cash Prize Rooms */}
      <Card className="veno-card">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-lg">
            <FaIcon icon="fa-trophy" className="text-amber-500" />
            <span>Live Funded Cash Prize Rooms</span>
            <Badge className="bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40 ml-1">
              {prizeRooms.length} Live
            </Badge>
          </CardTitle>
          <CardDescription>
            Every room below has verified escrow funds locked and ready to pay out automatically when the match ends.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {setupNeeded ? (
            <div className="text-center py-8 px-4 rounded-xl border border-dashed border-amber-500/40 bg-amber-500/5">
              <FaIcon icon="fa-money-bill-wave" className="text-3xl mb-2 text-amber-500" />
              <h3 className="font-semibold mb-1">Database Setup Needed</h3>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                Run the updated Supabase SQL script to activate Student Wallets and Open House Cash Prize Rooms.
              </p>
            </div>
          ) : isLoading ? (
            <div className="grid sm:grid-cols-2 gap-3">
              {[1, 2].map((n) => (
                <div key={n} className="h-40 rounded-xl bg-muted/50 animate-pulse" />
              ))}
            </div>
          ) : prizeRooms.length === 0 ? (
            <div className="text-center py-10 px-4 rounded-xl border border-dashed border-amber-500/30 bg-amber-500/5">
              <FaIcon icon="fa-trophy" className="text-4xl mb-3 text-amber-500/80" />
              <h3 className="font-semibold text-base mb-1">No Funded Prize Rooms Active Right Now</h3>
              <p className="text-sm text-muted-foreground mb-4 max-w-sm mx-auto">
                Sponsor the next Open House Cash Challenge from your Student Wallet or Flutterwave (from ₦500)!
              </p>
              <Button
                onClick={onHostPrizeRoomClick}
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                <FaIcon icon="fa-plus" className="mr-1.5 text-xs" />
                Host a Cash Prize Room
              </Button>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-4">
              {prizeRooms.map((room, idx) => {
                const prizePool = Number(room.prize_pool_ngn || 0);
                const breakdown = calculatePrizeBreakdown(prizePool, room.prize_splits);
                const qCount = Array.isArray(room.questions) ? room.questions.length : 0;
                const isFull = room.participantCount >= room.max_players && !room.userJoined;

                return (
                  <motion.div
                    key={room.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.04 }}
                    className="p-4 rounded-xl border-2 border-amber-500/40 bg-card flex flex-col justify-between gap-3 shadow-sm"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-600 text-white text-xs font-extrabold mb-1.5">
                            <FaIcon icon="fa-money-bill-wave" className="text-[11px]" />
                            {formatNaira(prizePool)} PRIZE POOL
                          </div>
                          <h3 className="font-bold text-base leading-snug break-words">
                            {room.title}
                          </h3>
                          <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
                            <FaIcon icon="fa-crown" className="text-amber-500 text-[11px] shrink-0" />
                            <span className="truncate">Sponsored by {room.host_name}</span>
                          </p>
                        </div>
                        <Badge
                          variant="outline"
                          className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/40 shrink-0"
                        >
                          {room.status === 'in_progress' ? 'Live Now' : 'Open Lobby'}
                        </Badge>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {breakdown.map((tier) => (
                          <span
                            key={tier.rank}
                            className="text-[11px] px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold border border-amber-500/25"
                          >
                            {ordinalRank(tier.rank)}: {formatNaira(tier.amountNgn)} ({tier.percent}%)
                          </span>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-veno-primary/10 text-veno-primary font-medium">
                          <FaIcon icon="fa-book-open" className="text-[10px]" />
                          {room.subject}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-muted text-muted-foreground capitalize">
                          {room.difficulty}
                        </span>
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-muted text-muted-foreground">
                          <FaIcon icon="fa-clock" className="text-[10px]" />
                          {formatDurationLabel(room.duration_seconds)} • {qCount} Qs
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2.5 border-t border-border/60 gap-2">
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <FaIcon icon="fa-users" className="text-amber-500" />
                        <span className="font-semibold text-foreground">
                          {room.participantCount} / {room.max_players}
                        </span>
                        <span>players</span>
                      </div>
                      <Button
                        size="sm"
                        disabled={isFull}
                        onClick={() => navigate(`/cbt/room/${room.room_code}`)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shrink-0"
                      >
                        {room.userJoined ? 'Re-enter' : isFull ? 'Full' : 'Join & Win Cash'}
                      </Button>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <WalletDepositModal
        isOpen={showDepositModal}
        onClose={() => setShowDepositModal(false)}
        currentBalanceNgn={wallet.availableBalanceNgn}
      />

      <PrizeWithdrawalModal
        isOpen={showWithdrawModal}
        onClose={() => setShowWithdrawModal(false)}
        claimableNgn={wallet.availableBalanceNgn}
        onSuccess={() => loadAll(true)}
      />
    </div>
  );
};
