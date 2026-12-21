import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  Banknote,
  Trophy,
  Wallet,
  Users,
  Clock,
  Crown,
  BookOpen,
  Plus,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  ArrowUpRight,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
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
    claimableNgn: 0,
    pendingWithdrawalNgn: 0,
    paidOutNgn: 0,
    totalWonNgn: 0,
    allocations: [],
    withdrawals: [],
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);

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
      {/* Open House Cash Prize Hero Banner */}
      <Card className="overflow-hidden border-amber-500/40 bg-gradient-to-br from-amber-500/15 via-emerald-500/10 to-background">
        <CardContent className="p-5 sm:p-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 text-xs font-bold">
                <ShieldCheck className="w-3.5 h-3.5" />
                Verified Escrow Cash Prizes
              </div>
              <h2 className="text-2xl font-extrabold flex items-center gap-2">
                <Banknote className="w-7 h-7 text-emerald-500 shrink-0" />
                Open House Money Prize Arena
              </h2>
              <p className="text-sm text-muted-foreground max-w-xl">
                Hosts deposit real Naira prize pools via Flutterwave and configure payout splits (Winner Takes All, Top 2, Top 3, or Custom). Top finishers automatically receive claimable cash they can withdraw to any Nigerian bank!
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <Button
                variant="outline"
                size="icon"
                onClick={() => loadAll(false)}
                disabled={isRefreshing}
                title="Refresh prize rooms"
              >
                <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
              </Button>
              <Button
                onClick={onHostPrizeRoomClick}
                className="bg-gradient-to-r from-amber-500 to-emerald-600 hover:from-amber-600 hover:to-emerald-700 text-white font-bold"
              >
                <Plus className="w-4 h-4 mr-1.5" />
                Deposit & Host Prize Room
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Winner Prize Wallet & Withdrawal Card */}
      <Card className="veno-card border-emerald-500/30">
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Wallet className="w-5 h-5 text-emerald-500" />
                Your Cash Prize Wallet
              </CardTitle>
              <CardDescription>
                Redeem your Open House quiz winnings directly to your Nigerian bank account.
              </CardDescription>
            </div>
            <Button
              onClick={() => setShowWithdrawModal(true)}
              disabled={wallet.claimableNgn < 100}
              className="bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
            >
              <ArrowUpRight className="w-4 h-4 mr-1.5" />
              Request Withdrawal ({formatNaira(wallet.claimableNgn)})
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-center">
              <div className="text-xs text-muted-foreground">Claimable Cash</div>
              <div className="text-lg sm:text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
                {formatNaira(wallet.claimableNgn)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-center">
              <div className="text-xs text-muted-foreground">Pending Payout</div>
              <div className="text-lg sm:text-xl font-extrabold text-amber-600 dark:text-amber-400 mt-0.5">
                {formatNaira(wallet.pendingWithdrawalNgn)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-muted/50 border text-center">
              <div className="text-xs text-muted-foreground">Total Paid Out</div>
              <div className="text-lg sm:text-xl font-extrabold mt-0.5">
                {formatNaira(wallet.paidOutNgn)}
              </div>
            </div>
          </div>

          {/* Recent Won Prizes */}
          {wallet.allocations.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Your Prize Winnings
              </h4>
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {wallet.allocations.map((alloc) => (
                  <div
                    key={alloc.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg border bg-muted/20 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">
                        {ordinalRank(alloc.rank)} Place — {alloc.room_title}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {alloc.room_subject ? `${alloc.room_subject} • ` : ''}
                        {alloc.share_percent}% share • {new Date(alloc.created_at).toLocaleDateString()}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-bold text-emerald-600 dark:text-emerald-400">
                        +{formatNaira(alloc.amount_ngn)}
                      </div>
                      <Badge variant="outline" className="text-[10px] capitalize">
                        {alloc.status.replace('_', ' ')}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Withdrawal Request History */}
          {wallet.withdrawals.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-border/60">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Your Withdrawal Requests
              </h4>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {wallet.withdrawals.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg border bg-card text-sm"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold flex items-center gap-2">
                        <span>{formatNaira(req.amount_ngn)}</span>
                        <span className="text-xs font-normal text-muted-foreground">
                          → {req.bank_name} ({req.account_number})
                        </span>
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {req.account_name} • {new Date(req.created_at).toLocaleString()}
                      </div>
                      {req.payout_reference && req.status === 'paid' && (
                        <div className="text-xs text-emerald-600 dark:text-emerald-400 mt-0.5 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Ref: {req.payout_reference}
                        </div>
                      )}
                      {req.admin_note && req.status === 'rejected' && (
                        <div className="text-xs text-destructive mt-0.5 flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5" />
                          Note: {req.admin_note} (amount refunded to claimable balance)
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

      {/* Live Funded Cash Prize Rooms */}
      <Card className="veno-card">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Trophy className="w-5 h-5 text-amber-500" />
            Live Funded Cash Prize Rooms
            <Badge className="bg-amber-500/20 text-amber-600 dark:text-amber-400 border-amber-500/40 ml-1">
              {prizeRooms.length} Live
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {setupNeeded ? (
            <div className="text-center py-8 px-4 rounded-xl border border-dashed border-amber-500/40 bg-amber-500/5">
              <Banknote className="w-10 h-10 mx-auto mb-2 text-amber-500" />
              <h3 className="font-semibold mb-1">Prize Pool Database Setup Needed</h3>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                Run the updated Supabase SQL script to activate Open House Cash Prize Pools and Winner Withdrawals.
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
              <Trophy className="w-12 h-12 mx-auto mb-3 text-amber-500/80" />
              <h3 className="font-semibold text-base mb-1">No Funded Prize Rooms Active Right Now</h3>
              <p className="text-sm text-muted-foreground mb-4 max-w-sm mx-auto">
                Sponsor the next Open House Cash Challenge! Deposit any prize from ₦500, set your payout split, and watch players compete live.
              </p>
              <Button
                onClick={onHostPrizeRoomClick}
                className="bg-gradient-to-r from-amber-500 to-emerald-600 hover:from-amber-600 hover:to-emerald-700 text-white"
              >
                <Plus className="w-4 h-4 mr-1.5" />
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
                    className="p-4 rounded-xl border-2 border-amber-500/40 bg-gradient-to-b from-amber-500/10 via-card to-card flex flex-col justify-between gap-3 shadow-sm"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500 text-white text-xs font-extrabold mb-1.5">
                            <Banknote className="w-3.5 h-3.5" />
                            {formatNaira(prizePool)} PRIZE POOL
                          </div>
                          <h3 className="font-bold text-base leading-snug break-words">
                            {room.title}
                          </h3>
                          <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                            <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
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

                      {/* Payout Split Chips */}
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
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-veno-primary/10 text-veno-primary font-medium">
                          <BookOpen className="w-3 h-3" />
                          {room.subject}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-muted text-muted-foreground capitalize">
                          {room.difficulty}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-muted text-muted-foreground">
                          <Clock className="w-3 h-3" />
                          {formatDurationLabel(room.duration_seconds)} • {qCount} Qs
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2.5 border-t border-border/60 gap-2">
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Users className="w-4 h-4 text-amber-500" />
                        <span className="font-semibold text-foreground">
                          {room.participantCount} / {room.max_players}
                        </span>
                        <span>players</span>
                      </div>
                      <Button
                        size="sm"
                        disabled={isFull}
                        onClick={() => navigate(`/cbt/room/${room.room_code}`)}
                        className="bg-gradient-to-r from-amber-500 to-emerald-600 hover:from-amber-600 hover:to-emerald-700 text-white font-semibold shrink-0"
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

      <PrizeWithdrawalModal
        isOpen={showWithdrawModal}
        onClose={() => setShowWithdrawModal(false)}
        claimableNgn={wallet.claimableNgn}
        onSuccess={() => loadAll(true)}
      />
    </div>
  );
};
