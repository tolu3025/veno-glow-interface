import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { getDeterministicFunnyAvatar } from '@/data/funnyAvatars';
import { FaIcon } from '@/components/ui/fa-icon';
import { toast } from '@/hooks/use-toast';
import { getPublicOrigin, shareLink } from '@/utils/publicUrl';
import {
  ChallengeRoom,
  RoomParticipant,
  calculatePrizeBreakdown,
  formatDurationLabel,
  formatNaira,
  ordinalRank,
} from '@/types/challengeRoom';
import { PrizeRoomService } from '@/services/prizeRoomService';

interface RoomLobbyProps {
  room: ChallengeRoom;
  participants: RoomParticipant[];
  currentUserId: string;
  isHost: boolean;
  isStarting: boolean;
  onStartGame: () => void;
  onLeaveRoom: () => void;
  onCancelRoom: () => void;
}

export const RoomLobby: React.FC<RoomLobbyProps> = ({
  room,
  participants,
  currentUserId,
  isHost,
  isStarting,
  onStartGame,
  onLeaveRoom,
  onCancelRoom,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [isDepositing, setIsDepositing] = useState(false);
  const [hostWalletNgn, setHostWalletNgn] = useState(0);

  const roomUrl = `${getPublicOrigin()}/cbt/room/${room.room_code}`;
  const questionCount = Array.isArray(room.questions) ? room.questions.length : 0;
  const hasPrize = Boolean(room.has_prize_pool && Number(room.prize_pool_ngn || 0) > 0);
  const isPrizePending = hasPrize && room.prize_status === 'pending_deposit';
  const isPrizeFunded = hasPrize && room.prize_status === 'funded';
  const prizeAmount = Number(room.prize_pool_ngn || 0);
  const prizeBreakdown = calculatePrizeBreakdown(prizeAmount, room.prize_splits);

  useEffect(() => {
    if (isPrizePending && isHost && currentUserId) {
      PrizeRoomService.getAvailableWalletBalance(currentUserId).then(setHostWalletNgn);
    }
  }, [isPrizePending, isHost, currentUserId]);

  const handlePayFromWallet = async () => {
    setIsDepositing(true);
    try {
      await PrizeRoomService.fundPrizeRoomFromWallet(room.id);
      toast({
        title: 'Prize Pool Funded from Wallet!',
        description: `${formatNaira(prizeAmount)} is now locked in escrow. You can start the match!`,
      });
    } catch (err: any) {
      toast({
        title: 'Wallet Payment Error',
        description: err?.message || 'Could not fund from wallet.',
        variant: 'destructive',
      });
    } finally {
      setIsDepositing(false);
    }
  };

  const handleCompleteDeposit = async () => {
    setIsDepositing(true);
    try {
      await PrizeRoomService.initiatePrizeDeposit(room.id);
    } catch (err: any) {
      toast({
        title: 'Deposit Error',
        description: err?.message || 'Could not launch Flutterwave checkout.',
        variant: 'destructive',
      });
    } finally {
      setIsDepositing(false);
    }
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.room_code);
      setCopiedCode(true);
      toast({
        title: 'Room code copied!',
        description: `Share code ${room.room_code} with friends to join.`,
      });
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      toast({ title: 'Could not copy code', variant: 'destructive' });
    }
  };

  const handleShareRoom = async () => {
    const result = await shareLink({
      title: `Join "${room.title}" on Veno!`,
      text: `Join my live ${room.subject} multiplayer quiz room on Veno! Room Code: ${room.room_code}`,
      url: roomUrl,
    });

    if (result === 'copied') {
      toast({
        title: 'Room link copied!',
        description: 'Share the link anywhere so friends can join your room.',
      });
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
      {/* Top Room Banner (Flat, No Gradients) */}
      <Card className="veno-card border-veno-primary/30 overflow-hidden">
        <div className="bg-muted/40 p-5 sm:p-6 border-b border-border/60">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <Badge
              variant="secondary"
              className="bg-veno-primary/15 text-veno-primary border-veno-primary/30 gap-1.5"
            >
              <FaIcon icon={room.is_public ? 'fa-globe' : 'fa-lock'} className="text-[11px]" />
              {room.is_public ? 'Open Public Room' : 'Private Room'}
            </Badge>
            <Badge variant="outline" className="gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Waiting for Players
            </Badge>
          </div>

          <h1 className="text-2xl sm:text-3xl font-bold break-words">{room.title}</h1>

          <div className="flex flex-wrap gap-2 mt-3 text-xs sm:text-sm">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-background border">
              <FaIcon icon="fa-book-open" className="text-veno-primary text-xs" />
              {room.subject}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-background border capitalize">
              <FaIcon icon="fa-wand-magic-sparkles" className="text-amber-500 text-xs" />
              {room.difficulty}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-background border">
              <FaIcon icon="fa-clock" className="text-blue-500 text-xs" />
              {formatDurationLabel(room.duration_seconds)} • {questionCount} Questions
            </span>
          </div>
        </div>

        {/* Shareable Room Code Bar */}
        <CardContent className="p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-center sm:text-left">
            <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
              Room Code
            </p>
            <div className="text-3xl font-mono font-extrabold tracking-[0.2em] text-veno-primary mt-0.5">
              {room.room_code}
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-2 w-full sm:w-auto">
            <Button variant="outline" onClick={handleCopyCode} className="flex-1 sm:flex-initial">
              <FaIcon
                icon={copiedCode ? 'fa-check' : 'fa-copy'}
                className={`mr-1.5 text-xs ${copiedCode ? 'text-emerald-500' : ''}`}
              />
              {copiedCode ? 'Copied' : 'Copy Code'}
            </Button>
            <Button
              onClick={handleShareRoom}
              className="bg-veno-primary hover:bg-veno-primary/90 text-white flex-1 sm:flex-initial"
            >
              <FaIcon icon="fa-share-nodes" className="mr-1.5 text-xs" />
              Share Room Link
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Open House Cash Prize Pool Status Banner */}
      {hasPrize && (
        <Card
          className={`p-5 border-2 ${
            isPrizeFunded
              ? 'border-amber-500/60 bg-amber-500/5'
              : 'border-amber-500/50 bg-amber-500/10'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 font-extrabold text-lg">
                <FaIcon
                  icon={isPrizeFunded ? 'fa-shield-halved' : 'fa-triangle-exclamation'}
                  className={isPrizeFunded ? 'text-emerald-500' : 'text-amber-500'}
                />
                <span>{formatNaira(prizeAmount)} Open House Cash Prize</span>
                <Badge className={isPrizeFunded ? 'bg-emerald-600 text-white' : 'bg-amber-600 text-white'}>
                  {isPrizeFunded ? 'Escrow Funded' : 'Deposit Required'}
                </Badge>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {prizeBreakdown.map((tier) => (
                  <span
                    key={tier.rank}
                    className="text-xs px-2.5 py-0.5 rounded-md bg-background border border-amber-500/30 font-semibold"
                  >
                    {ordinalRank(tier.rank)}: {formatNaira(tier.amountNgn)} ({tier.percent}%)
                  </span>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Minimum {room.prize_min_players || 2} players required for prize distribution. Withdrawals land in your bank account between 10 minutes and 1 hour!
              </p>
            </div>

            {isPrizePending && isHost && (
              <div className="flex flex-col gap-2 shrink-0">
                {hostWalletNgn >= prizeAmount && (
                  <Button
                    onClick={handlePayFromWallet}
                    disabled={isDepositing}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                  >
                    <FaIcon
                      icon={isDepositing ? 'fa-spinner' : 'fa-wallet'}
                      className={`mr-2 text-xs ${isDepositing ? 'fa-spin' : ''}`}
                    />
                    Pay {formatNaira(prizeAmount)} from Wallet
                  </Button>
                )}
                <Button
                  onClick={handleCompleteDeposit}
                  disabled={isDepositing}
                  className="bg-amber-600 hover:bg-amber-700 text-white font-bold"
                >
                  <FaIcon
                    icon={isDepositing ? 'fa-spinner' : 'fa-money-bill-wave'}
                    className={`mr-2 text-xs ${isDepositing ? 'fa-spin' : ''}`}
                  />
                  Deposit via Flutterwave
                </Button>
              </div>
            )}
          </div>
        </Card>
      )}

      {/* Live Players Roster */}
      <Card className="veno-card">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-lg">
              <FaIcon icon="fa-users" className="text-veno-primary" />
              <span>Players in Lobby</span>
            </CardTitle>
            <Badge variant="secondary" className="font-mono text-sm">
              {participants.length} / {room.max_players}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {participants.map((p, index) => {
              const isRoomHost = p.user_id === room.host_id;
              const isMe = p.user_id === currentUserId;
              return (
                <motion.div
                  key={p.id}
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: index * 0.03 }}
                  className={`flex items-center justify-between p-3 rounded-xl border ${
                    isMe
                      ? 'border-veno-primary/50 bg-veno-primary/5'
                      : 'border-border bg-muted/30'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar className="w-10 h-10 border border-veno-primary/30 shrink-0">
                      <AvatarImage
                        src={p.avatar_url || getDeterministicFunnyAvatar(p.user_id).url}
                        alt={p.display_name}
                        className="object-cover"
                      />
                      <AvatarFallback
                        className={
                          isRoomHost
                            ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400 font-bold'
                            : 'bg-veno-primary/20 text-veno-primary font-bold'
                        }
                      >
                        {p.display_name.replace(/^@/, '').charAt(0).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <div className="font-semibold text-sm flex items-center gap-1.5 truncate">
                        <span className="truncate">{p.display_name}</span>
                        {isMe && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-veno-primary/15 text-veno-primary font-semibold shrink-0">
                            You
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {isRoomHost ? 'Room Host' : 'Ready to play'}
                      </p>
                    </div>
                  </div>
                  {isRoomHost && <FaIcon icon="fa-crown" className="text-amber-500 shrink-0" />}
                </motion.div>
              );
            })}
          </div>

          {participants.length < 2 && (
            <p className="text-xs text-center text-muted-foreground mt-4 p-2.5 rounded-lg bg-muted/40">
              Share the room code or wait for players from Open Rooms! Rooms with 2+ players award streak wins and +5 coins to the winner.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Bottom Controls */}
      {isHost ? (
        <div className="flex flex-col sm:flex-row gap-3">
          <Button
            variant="outline"
            onClick={onCancelRoom}
            disabled={isStarting}
            className="sm:w-auto text-destructive hover:text-destructive"
          >
            <FaIcon icon="fa-trash" className="mr-2 text-xs" />
            {isPrizeFunded ? `Cancel & Refund ${formatNaira(prizeAmount)}` : 'Close Room'}
          </Button>
          <Button
            size="lg"
            onClick={onStartGame}
            disabled={isStarting || isPrizePending}
            className="flex-1 bg-veno-primary hover:bg-veno-primary/90 text-white font-bold text-base h-12"
          >
            {isStarting ? (
              <>
                <FaIcon icon="fa-spinner" className="mr-2 fa-spin text-sm" />
                Launching Arena...
              </>
            ) : isPrizePending ? (
              <>
                <FaIcon icon="fa-money-bill-wave" className="mr-2 text-sm" />
                Complete Prize Deposit to Start
              </>
            ) : (
              <>
                <FaIcon icon="fa-play" className="mr-2 text-sm" />
                Start Match ({participants.length}{' '}
                {participants.length === 1 ? 'Player' : 'Players'})
              </>
            )}
          </Button>
        </div>
      ) : (
        <Card className="p-5 text-center border-dashed">
          <div className="flex items-center justify-center gap-2 text-veno-primary font-semibold mb-1">
            <FaIcon icon="fa-spinner" className="fa-spin text-sm" />
            Waiting for {room.host_name} to start the match...
          </div>
          <p className="text-xs text-muted-foreground mb-4">
            The arena will launch automatically on your screen the moment the host hits Start!
          </p>
          <Button variant="outline" size="sm" onClick={onLeaveRoom}>
            <FaIcon icon="fa-right-from-bracket" className="mr-1.5 text-xs" />
            Leave Lobby
          </Button>
        </Card>
      )}
    </div>
  );
};
