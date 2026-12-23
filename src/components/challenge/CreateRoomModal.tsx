import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { FaIcon } from '@/components/ui/fa-icon';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/providers/AuthProvider';
import { toast } from '@/hooks/use-toast';
import {
  PrizeDistributionMode,
  calculatePrizeBreakdown,
  formatNaira,
  generateRoomCode,
  ordinalRank,
} from '@/types/challengeRoom';
import { PrizeRoomService } from '@/services/prizeRoomService';
import {
  resolvePlayerAvatarUrl,
  resolvePlayerDisplayName,
} from '@/services/profileIdentityService';

interface CreateRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultSubject?: string;
  defaultEnablePrize?: boolean;
}

const POPULAR_SUBJECTS = [
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'English Language',
  'Economics',
  'Government',
  'Computer Science',
  'Current Affairs',
];

const DURATION_OPTIONS = [
  { value: 60, label: '1 min', questions: 5 },
  { value: 120, label: '2 mins', questions: 10 },
  { value: 240, label: '4 mins', questions: 15, isHighStakes: true },
  { value: 300, label: '5 mins', questions: 20 },
];

const DIFFICULTY_OPTIONS: Array<{ value: 'easy' | 'medium' | 'hard' | 'expert'; label: string }> = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
  { value: 'expert', label: 'Expert' },
];

const MAX_PLAYER_OPTIONS = [5, 10, 20, 50];
const QUICK_PRIZE_AMOUNTS = [1000, 2500, 5000, 10000, 25000];

const DISTRIBUTION_PRESETS: Array<{
  mode: PrizeDistributionMode;
  label: string;
  desc: string;
  splits: number[];
}> = [
  { mode: 'winner_takes_all', label: 'Winner Takes All', desc: '100% to 1st', splits: [100] },
  { mode: 'top_2', label: 'Top 2 Split', desc: '70% / 30%', splits: [70, 30] },
  { mode: 'top_3', label: 'Top 3 Podium', desc: '50% / 30% / 20%', splits: [50, 30, 20] },
  { mode: 'custom', label: 'Custom Split', desc: 'Set your own %', splits: [60, 25, 15] },
];

export const CreateRoomModal: React.FC<CreateRoomModalProps> = ({
  isOpen,
  onClose,
  defaultSubject = '',
  defaultEnablePrize = false,
}) => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [roomTitle, setRoomTitle] = useState('');
  const [subjectInput, setSubjectInput] = useState(defaultSubject);
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard' | 'expert'>('medium');
  const [durationSeconds, setDurationSeconds] = useState<number>(120);
  const [maxPlayers, setMaxPlayers] = useState<number>(20);
  const [isPublic, setIsPublic] = useState<boolean>(true);

  const [enablePrizePool, setEnablePrizePool] = useState<boolean>(defaultEnablePrize);
  const [prizeAmountInput, setPrizeAmountInput] = useState<string>('5000');
  const [distributionMode, setDistributionMode] = useState<PrizeDistributionMode>('top_3');
  const [customSplits, setCustomSplits] = useState<[string, string, string]>(['60', '25', '15']);
  const [minPlayers, setMinPlayers] = useState<number>(2);
  const [walletBalanceNgn, setWalletBalanceNgn] = useState<number>(0);
  const [fundingSource, setFundingSource] = useState<'wallet' | 'flutterwave'>('flutterwave');

  const [isCreating, setIsCreating] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setEnablePrizePool(defaultEnablePrize);
      if (defaultSubject) setSubjectInput(defaultSubject);
      if (user) {
        PrizeRoomService.getAvailableWalletBalance(user.id).then((bal) => {
          setWalletBalanceNgn(bal);
        });
      }
    }
  }, [isOpen, defaultEnablePrize, defaultSubject, user]);

  const selectedDurationMeta =
    DURATION_OPTIONS.find((d) => d.value === durationSeconds) || DURATION_OPTIONS[1];

  const prizeAmountNgn = Math.max(0, parseInt(prizeAmountInput.replace(/\D/g, ''), 10) || 0);
  const canPayFromWallet = walletBalanceNgn >= prizeAmountNgn && prizeAmountNgn >= 500;

  useEffect(() => {
    if (canPayFromWallet) {
      setFundingSource('wallet');
    } else {
      setFundingSource('flutterwave');
    }
  }, [canPayFromWallet]);

  const resolvedSplits = useMemo(() => {
    if (distributionMode === 'winner_takes_all') return [100];
    if (distributionMode === 'top_2') return [70, 30];
    if (distributionMode === 'top_3') return [50, 30, 20];
    return customSplits
      .map((s) => Math.max(0, parseInt(s, 10) || 0))
      .filter((n) => n > 0);
  }, [distributionMode, customSplits]);

  const customSplitSum = useMemo(() => {
    if (distributionMode !== 'custom') return 100;
    return customSplits.reduce((sum, s) => sum + (parseInt(s, 10) || 0), 0);
  }, [distributionMode, customSplits]);

  const prizeBreakdown = useMemo(
    () => calculatePrizeBreakdown(prizeAmountNgn, resolvedSplits),
    [prizeAmountNgn, resolvedSplits]
  );

  const isPrizeConfigValid =
    !enablePrizePool ||
    (prizeAmountNgn >= 500 &&
      resolvedSplits.length >= 1 &&
      (distributionMode !== 'custom' || customSplitSum === 100));

  const handleCreateRoom = async () => {
    const cleanSubject = subjectInput.trim();
    if (!cleanSubject || !user || !isPrizeConfigValid) return;

    setIsCreating(true);
    try {
      const { data: profile } = await (supabase as any)
        .from('profiles')
        .select('username, display_name, avatar_url, email')
        .eq('id', user.id)
        .maybeSingle();

      const hostName = resolvePlayerDisplayName(user, profile);
      const hostAvatarUrl = resolvePlayerAvatarUrl(user, profile);

      const { data: questionsData, error: questionsError } = await supabase.functions.invoke(
        'generate-challenge-questions',
        {
          body: {
            subject: cleanSubject,
            durationSeconds,
            difficulty,
            questionCount: selectedDurationMeta.questions,
          },
        }
      );

      if (questionsError) throw questionsError;
      if (
        !questionsData?.questions ||
        !Array.isArray(questionsData.questions) ||
        questionsData.questions.length === 0
      ) {
        throw new Error(questionsData?.error || 'Could not generate questions for this room');
      }

      const roomCode = generateRoomCode();
      const finalTitle =
        roomTitle.trim() ||
        (enablePrizePool
          ? `${cleanSubject} ${formatNaira(prizeAmountNgn)} Prize Cup`
          : `${cleanSubject} Arena`);

      const insertPayload: Record<string, any> = {
        room_code: roomCode,
        title: finalTitle,
        host_id: user.id,
        host_name: hostName,
        subject: cleanSubject,
        difficulty: questionsData.difficulty || difficulty,
        duration_seconds: durationSeconds,
        max_players: maxPlayers,
        is_public: isPublic,
        status: 'waiting',
        questions: questionsData.questions,
        expires_at: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
        has_prize_pool: enablePrizePool,
        prize_pool_ngn: enablePrizePool ? prizeAmountNgn : 0,
        prize_status: enablePrizePool ? 'pending_deposit' : 'none',
        prize_distribution_mode: enablePrizePool ? distributionMode : 'winner_takes_all',
        prize_splits: enablePrizePool ? resolvedSplits : [100],
        prize_min_players: enablePrizePool ? Math.max(2, minPlayers) : 2,
      };

      const { data: room, error: roomError } = await (supabase as any)
        .from('challenge_rooms')
        .insert(insertPayload)
        .select()
        .single();

      if (roomError) throw roomError;

      const { error: joinError } = await (supabase as any)
        .from('challenge_room_participants')
        .insert({
          room_id: room.id,
          user_id: user.id,
          display_name: hostName,
          avatar_url: hostAvatarUrl,
        });

      if (joinError) throw joinError;

      if (enablePrizePool) {
        if (fundingSource === 'wallet' && canPayFromWallet) {
          await PrizeRoomService.fundPrizeRoomFromWallet(room.id);
          toast({
            title: 'Prize Room Funded from Wallet!',
            description: `${formatNaira(prizeAmountNgn)} locked in escrow. Room ${roomCode} is now LIVE!`,
          });
          onClose();
          navigate(`/cbt/room/${roomCode}`);
          return;
        }

        toast({
          title: 'Opening Flutterwave Deposit...',
          description: `Complete your ${formatNaira(prizeAmountNgn)} deposit to unlock room ${roomCode} live!`,
        });

        try {
          await PrizeRoomService.initiatePrizeDeposit(room.id);
          onClose();
          navigate(`/cbt/room/${roomCode}`);
        } catch (depositErr: any) {
          console.error('Deposit initiation failed, routing host to room lobby to retry:', depositErr);
          toast({
            title: 'Room created — deposit pending',
            description:
              depositErr?.message ||
              'You can complete the prize deposit inside your room lobby.',
            variant: 'destructive',
          });
          onClose();
          navigate(`/cbt/room/${roomCode}`);
        }
        return;
      }

      toast({
        title: isPublic ? 'Open Room Created!' : 'Private Room Created!',
        description: `Room code ${roomCode} is ready. Invite players or wait for them to join!`,
      });

      onClose();
      navigate(`/cbt/room/${roomCode}`);
    } catch (err: any) {
      console.error('Error creating game room:', err);
      const msg = err?.message || 'Failed to create room. Please try again.';
      toast({
        title: 'Could not create room',
        description:
          msg.includes('challenge_rooms') || msg.includes('prize_pool_ngn')
            ? 'Database update needed: please run the updated Supabase SQL setup script.'
            : msg,
        variant: 'destructive',
      });
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !isCreating && onClose()}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl">
            <FaIcon
              icon={enablePrizePool ? 'fa-money-bill-wave' : 'fa-gamepad'}
              className={enablePrizePool ? 'text-amber-500' : 'text-veno-primary'}
            />
            <span>
              {enablePrizePool ? 'Host Open House Prize Room' : 'Create Multiplayer Game Room'}
            </span>
          </DialogTitle>
          <DialogDescription>
            {enablePrizePool
              ? 'Deposit a Naira prize pool from your wallet or Flutterwave and configure how winners share the cash.'
              : 'Host an open multiplayer quiz arena where multiple players compete live on fresh questions.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-2">
          {/* Open House Cash Prize Pool Toggle & Settings */}
          <div
            className={`p-4 rounded-xl border-2 transition-all space-y-4 ${
              enablePrizePool
                ? 'border-amber-500/60 bg-amber-500/5'
                : 'border-border bg-muted/20'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="font-bold text-sm flex items-center gap-2">
                  <FaIcon icon="fa-money-bill-wave" className="text-amber-500" />
                  <span>Open House Cash Prize Pool (₦)</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Deposit real prize money that winners automatically receive in their wallet
                </p>
              </div>
              <Switch
                checked={enablePrizePool}
                onCheckedChange={setEnablePrizePool}
                aria-label="Enable Open House Cash Prize Pool"
              />
            </div>

            {enablePrizePool && (
              <div className="space-y-4 pt-2 border-t border-amber-500/25">
                {/* Prize Deposit Amount */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Prize Pool Deposit Amount (NGN • Min ₦500)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-amber-600 dark:text-amber-400">
                      ₦
                    </span>
                    <Input
                      inputMode="numeric"
                      value={prizeAmountInput}
                      onChange={(e) => setPrizeAmountInput(e.target.value.replace(/\D/g, ''))}
                      placeholder="5000"
                      className="pl-8 font-bold text-base"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_PRIZE_AMOUNTS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setPrizeAmountInput(String(amt))}
                        className={`text-xs px-2.5 py-1 rounded-full border font-semibold transition-colors ${
                          prizeAmountNgn === amt
                            ? 'bg-amber-600 text-white border-amber-600'
                            : 'bg-background hover:bg-muted border-border'
                        }`}
                      >
                        {formatNaira(amt)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Host Payout Split Rules */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <FaIcon icon="fa-trophy" className="text-amber-500 text-xs" />
                    Winner Payout Rule
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {DISTRIBUTION_PRESETS.map((preset) => (
                      <button
                        key={preset.mode}
                        type="button"
                        onClick={() => setDistributionMode(preset.mode)}
                        className={`p-2.5 rounded-lg border-2 text-left transition-all ${
                          distributionMode === preset.mode
                            ? 'border-amber-500 bg-amber-500/15'
                            : 'border-border bg-background hover:border-muted-foreground/50'
                        }`}
                      >
                        <div className="font-semibold text-xs sm:text-sm">{preset.label}</div>
                        <div className="text-[11px] text-muted-foreground">{preset.desc}</div>
                      </button>
                    ))}
                  </div>

                  {distributionMode === 'custom' && (
                    <div className="space-y-1.5 pt-1">
                      <div className="grid grid-cols-3 gap-2">
                        {(['1st %', '2nd %', '3rd %'] as const).map((label, idx) => (
                          <div key={label}>
                            <label className="text-[11px] text-muted-foreground">{label}</label>
                            <Input
                              inputMode="numeric"
                              value={customSplits[idx]}
                              onChange={(e) => {
                                const val = e.target.value.replace(/\D/g, '').slice(0, 3);
                                const next: [string, string, string] = [...customSplits] as [
                                  string,
                                  string,
                                  string
                                ];
                                next[idx] = val;
                                setCustomSplits(next);
                              }}
                              className="h-8 text-sm font-mono"
                            />
                          </div>
                        ))}
                      </div>
                      <p
                        className={`text-xs ${
                          customSplitSum === 100
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-destructive font-medium'
                        }`}
                      >
                        Total split: {customSplitSum}%{' '}
                        {customSplitSum !== 100 ? '(must equal 100%)' : '✓'}
                      </p>
                    </div>
                  )}
                </div>

                {/* Live Payout Breakdown Preview */}
                {prizeAmountNgn >= 500 && resolvedSplits.length > 0 && (
                  <div className="p-3 rounded-lg bg-background border border-amber-500/30 space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <FaIcon icon="fa-shield-halved" className="text-emerald-500 text-xs" />
                      Winner Redemption Preview
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {prizeBreakdown.map((tier) => (
                        <span
                          key={tier.rank}
                          className="text-xs px-2.5 py-1 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold"
                        >
                          {ordinalRank(tier.rank)}: {formatNaira(tier.amountNgn)} ({tier.percent}%)
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Funding Source Selector */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <FaIcon icon="fa-wallet" className="text-emerald-500 text-xs" />
                      Funding Source
                    </span>
                    <span className="text-emerald-600 dark:text-emerald-400">
                      Wallet: {formatNaira(walletBalanceNgn)}
                    </span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={!canPayFromWallet}
                      onClick={() => setFundingSource('wallet')}
                      className={`p-2 rounded-lg border-2 text-left text-xs transition-all ${
                        fundingSource === 'wallet' && canPayFromWallet
                          ? 'border-emerald-500 bg-emerald-500/15 font-semibold'
                          : 'border-border bg-background opacity-70'
                      }`}
                    >
                      <div className="font-semibold">Student Wallet</div>
                      <div className="text-[11px] text-muted-foreground">
                        {canPayFromWallet ? 'Instant 1-tap escrow' : 'Top up wallet first'}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFundingSource('flutterwave')}
                      className={`p-2 rounded-lg border-2 text-left text-xs transition-all ${
                        fundingSource === 'flutterwave'
                          ? 'border-amber-500 bg-amber-500/15 font-semibold'
                          : 'border-border bg-background'
                      }`}
                    >
                      <div className="font-semibold">Flutterwave Direct</div>
                      <div className="text-[11px] text-muted-foreground">Card / Transfer / USSD</div>
                    </button>
                  </div>
                </div>

                {/* Minimum Players */}
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-muted-foreground font-medium">
                    Minimum players required to pay out prize:
                  </span>
                  <div className="flex gap-1">
                    {[2, 3, 5, 10].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMinPlayers(m)}
                        className={`px-2 py-1 rounded border font-semibold ${
                          minPlayers === m
                            ? 'bg-amber-600 text-white border-amber-600'
                            : 'bg-background border-border'
                        }`}
                      >
                        {m}+
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Visibility Toggle */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Room Visibility</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsPublic(true)}
                className={`p-3 rounded-lg border-2 text-left transition-all ${
                  isPublic
                    ? 'border-veno-primary bg-veno-primary/10'
                    : 'border-border hover:border-muted-foreground/50'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <FaIcon icon="fa-globe" className="text-veno-primary text-xs shrink-0" />
                  Open Public Room
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Listed live in the lobby for anyone to join
                </p>
              </button>
              <button
                type="button"
                onClick={() => setIsPublic(false)}
                className={`p-3 rounded-lg border-2 text-left transition-all ${
                  !isPublic
                    ? 'border-veno-primary bg-veno-primary/10'
                    : 'border-border hover:border-muted-foreground/50'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <FaIcon icon="fa-lock" className="text-orange-500 text-xs shrink-0" />
                  Private Code Room
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Only friends with your room code or link
                </p>
              </button>
            </div>
          </div>

          {/* Subject / Topic */}
          <div className="space-y-2">
            <label className="text-sm font-medium flex items-center gap-2">
              <FaIcon icon="fa-book-open" className="text-veno-primary text-xs" />
              Subject / Topic
            </label>
            <Input
              value={subjectInput}
              onChange={(e) => setSubjectInput(e.target.value)}
              placeholder="e.g., Physics, Organic Chemistry, World Football, Algebra..."
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {POPULAR_SUBJECTS.map((subj) => (
                <button
                  key={subj}
                  type="button"
                  onClick={() => setSubjectInput(subj)}
                  className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                    subjectInput.toLowerCase() === subj.toLowerCase()
                      ? 'bg-veno-primary text-white border-veno-primary'
                      : 'bg-muted/50 hover:bg-muted text-muted-foreground border-border'
                  }`}
                >
                  {subj}
                </button>
              ))}
            </div>
          </div>

          {/* Optional Room Name */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Room Name (optional)</label>
            <Input
              value={roomTitle}
              onChange={(e) => setRoomTitle(e.target.value)}
              placeholder={
                subjectInput.trim()
                  ? enablePrizePool
                    ? `${subjectInput.trim()} ${formatNaira(prizeAmountNgn)} Prize Cup`
                    : `${subjectInput.trim()} Arena`
                  : 'e.g., Friday Night Cash Cup'
              }
              maxLength={60}
            />
          </div>

          {/* Difficulty */}
          <div className="space-y-2">
            <label className="text-sm font-medium flex items-center gap-2">
              <FaIcon icon="fa-wand-magic-sparkles" className="text-amber-500 text-xs" />
              Difficulty Level
            </label>
            <div className="grid grid-cols-4 gap-2">
              {DIFFICULTY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDifficulty(opt.value)}
                  className={`py-2 px-2 rounded-lg border-2 text-xs sm:text-sm font-medium transition-all ${
                    difficulty === opt.value
                      ? 'border-veno-primary bg-veno-primary/10 text-veno-primary'
                      : 'border-border hover:border-muted-foreground/50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Duration & Questions */}
          <div className="space-y-2">
            <label className="text-sm font-medium flex items-center gap-2">
              <FaIcon icon="fa-clock" className="text-veno-primary text-xs" />
              Match Length
            </label>
            <div className="grid grid-cols-2 gap-2">
              {DURATION_OPTIONS.map((opt) => (
                <motion.button
                  key={opt.value}
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setDurationSeconds(opt.value)}
                  className={`p-2.5 rounded-lg border-2 text-left transition-all ${
                    durationSeconds === opt.value
                      ? opt.isHighStakes
                        ? 'border-orange-500 bg-orange-500/10'
                        : 'border-veno-primary bg-veno-primary/10'
                      : 'border-border hover:border-muted-foreground/50'
                  }`}
                >
                  <div className="font-semibold text-sm flex items-center gap-1.5">
                    <span>{opt.label}</span>
                    {opt.isHighStakes && <FaIcon icon="fa-bolt" className="text-orange-500 text-xs" />}
                  </div>
                  <div className="text-xs text-muted-foreground">{opt.questions} fresh AI questions</div>
                </motion.button>
              ))}
            </div>
          </div>

          {/* Max Players */}
          <div className="space-y-2">
            <label className="text-sm font-medium flex items-center gap-2">
              <FaIcon icon="fa-users" className="text-veno-primary text-xs" />
              Max Players
            </label>
            <div className="grid grid-cols-4 gap-2">
              {MAX_PLAYER_OPTIONS.map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => setMaxPlayers(count)}
                  className={`py-2 rounded-lg border-2 text-sm font-semibold transition-all ${
                    maxPlayers === count
                      ? 'border-veno-primary bg-veno-primary/10 text-veno-primary'
                      : 'border-border hover:border-muted-foreground/50'
                  }`}
                >
                  {count}
                </button>
              ))}
            </div>
          </div>

          {/* Submit */}
          <div className="flex gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isCreating}
              className="flex-1"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleCreateRoom}
              disabled={!subjectInput.trim() || !isPrizeConfigValid || isCreating}
              className={`flex-1 text-white font-bold ${
                enablePrizePool
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-veno-primary hover:bg-veno-primary/90'
              }`}
            >
              {isCreating ? (
                <>
                  <FaIcon icon="fa-spinner" className="mr-2 fa-spin text-xs" />
                  {enablePrizePool ? 'Preparing Escrow...' : 'Generating Questions...'}
                </>
              ) : enablePrizePool ? (
                <>
                  <FaIcon
                    icon={fundingSource === 'wallet' && canPayFromWallet ? 'fa-wallet' : 'fa-money-bill-wave'}
                    className="mr-2 text-xs"
                  />
                  {fundingSource === 'wallet' && canPayFromWallet
                    ? `Pay ${formatNaira(prizeAmountNgn)} from Wallet`
                    : `Deposit ${formatNaira(prizeAmountNgn)} & Launch`}
                </>
              ) : (
                <>
                  <FaIcon icon="fa-bolt" className="mr-2 text-xs" />
                  Launch Room
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
