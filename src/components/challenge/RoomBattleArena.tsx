import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Clock,
  Check,
  X,
  Trophy,
  Zap,
  Loader2,
  ArrowRight,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/integrations/supabase/client';
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import {
  ChallengeQuestion,
  ChallengeRoom,
  RoomParticipant,
  formatMathForMarkdown,
  sortParticipants,
} from '@/types/challengeRoom';

interface RoomBattleArenaProps {
  room: ChallengeRoom;
  participants: RoomParticipant[];
  currentUserId: string;
  onFinished: (summary: {
    score: number;
    correctCount: number;
    totalAnswered: number;
    timeTakenMs: number;
    userAnswers: (number | null)[];
  }) => void;
}

export const RoomBattleArena: React.FC<RoomBattleArenaProps> = ({
  room,
  participants,
  currentUserId,
  onFinished,
}) => {
  const safeQuestions: ChallengeQuestion[] = Array.isArray(room.questions)
    ? room.questions
    : [];

  // Compute remaining match time based on room.started_at if available so late joiners stay synchronized
  const initialRemaining = useMemo(() => {
    if (!room.started_at) return room.duration_seconds;
    const elapsedSec = Math.floor(
      (Date.now() - new Date(room.started_at).getTime()) / 1000
    );
    return Math.max(15, room.duration_seconds - Math.max(0, elapsedSec));
  }, [room.started_at, room.duration_seconds]);

  const [countdown, setCountdown] = useState<number>(3);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [timeRemaining, setTimeRemaining] = useState(initialRemaining);
  const [score, setScore] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [streakInMatch, setStreakInMatch] = useState(0);
  const [lastPointsEarned, setLastPointsEarned] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Refs to eliminate stale closures on final question or timer expiry
  const answersRef = useRef<(number | null)[]>(
    new Array(safeQuestions.length).fill(null)
  );
  const scoreRef = useRef(0);
  const correctRef = useRef(0);
  const answeredRef = useRef(0);
  const startedAtMsRef = useRef<number>(Date.now());
  const questionStartMsRef = useRef<number>(Date.now());
  const submittedRef = useRef(false);
  const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 3-2-1 launch countdown
  useEffect(() => {
    if (countdown <= 0) {
      startedAtMsRef.current = Date.now();
      questionStartMsRef.current = Date.now();
      return;
    }
    const t = setTimeout(() => setCountdown((c) => c - 1), 850);
    return () => clearTimeout(t);
  }, [countdown]);

  const finishMatch = useCallback(async () => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setIsSubmitting(true);

    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }

    const totalTimeMs = Math.max(500, Date.now() - startedAtMsRef.current);
    const finalScore = scoreRef.current;
    const finalCorrect = correctRef.current;
    const finalAnswered = answeredRef.current;

    try {
      await (supabase as any)
        .from('challenge_room_participants')
        .update({
          score: finalScore,
          correct_count: finalCorrect,
          total_answered: finalAnswered,
          time_taken_ms: totalTimeMs,
          finished: true,
          finished_at: new Date().toISOString(),
        })
        .eq('room_id', room.id)
        .eq('user_id', currentUserId);

      // Trigger atomic ranking + room completion check
      await (supabase as any).rpc('finalize_challenge_room', {
        p_room_id: room.id,
        p_force_complete: false,
      });
    } catch (err) {
      console.error('Failed to finalize room participant score:', err);
    }

    onFinished({
      score: finalScore,
      correctCount: finalCorrect,
      totalAnswered: finalAnswered,
      timeTakenMs: totalTimeMs,
      userAnswers: [...answersRef.current],
    });
  }, [room.id, currentUserId, onFinished]);

  // Match countdown timer (runs after 3-2-1 intro)
  useEffect(() => {
    if (countdown > 0 || submittedRef.current) return;
    if (timeRemaining <= 0) {
      finishMatch();
      return;
    }
    const interval = setInterval(() => {
      setTimeRemaining((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [countdown, timeRemaining, finishMatch]);

  // Cleanup advance timer on unmount
  useEffect(() => {
    return () => {
      if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
    };
  }, []);

  const goToNextQuestion = useCallback(() => {
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    if (currentIdx < safeQuestions.length - 1) {
      setCurrentIdx((prev) => prev + 1);
      setSelectedOption(null);
      setLastPointsEarned(null);
      questionStartMsRef.current = Date.now();
    } else {
      finishMatch();
    }
  }, [currentIdx, safeQuestions.length, finishMatch]);

  const handleSelectOption = async (optionIndex: number) => {
    if (selectedOption !== null || submittedRef.current) return;

    const currentQ = safeQuestions[currentIdx];
    if (!currentQ) return;

    setSelectedOption(optionIndex);
    answersRef.current[currentIdx] = optionIndex;
    answeredRef.current += 1;

    const isCorrect = optionIndex === currentQ.answer;
    const responseMs = Date.now() - questionStartMsRef.current;

    let earned = 0;
    if (isCorrect) {
      // Base 100 pts + speed bonus up to 50 pts (faster answers earn more) + small streak bonus
      const speedBonus = Math.max(0, Math.min(50, Math.round(50 - responseMs / 350)));
      const nextStreak = streakInMatch + 1;
      const streakBonus = nextStreak >= 3 ? 15 : 0;
      earned = 100 + speedBonus + streakBonus;

      scoreRef.current += earned;
      correctRef.current += 1;
      setScore(scoreRef.current);
      setCorrectCount(correctRef.current);
      setStreakInMatch(nextStreak);
    } else {
      setStreakInMatch(0);
    }
    setLastPointsEarned(earned);

    // Broadcast live progress to everyone in the room
    const elapsedMs = Date.now() - startedAtMsRef.current;
    (supabase as any)
      .from('challenge_room_participants')
      .update({
        score: scoreRef.current,
        correct_count: correctRef.current,
        total_answered: answeredRef.current,
        time_taken_ms: elapsedMs,
      })
      .eq('room_id', room.id)
      .eq('user_id', currentUserId)
      .then(({ error }: any) => {
        if (error) console.warn('Live score sync warning:', error);
      });

    advanceTimerRef.current = setTimeout(() => {
      goToNextQuestion();
    }, 1150);
  };

  // Live sorted standings with local player's optimistic score
  const liveStandings = useMemo(() => {
    const merged = participants.map((p) =>
      p.user_id === currentUserId
        ? {
            ...p,
            score: Math.max(p.score, score),
            correct_count: Math.max(p.correct_count, correctCount),
          }
        : p
    );
    return sortParticipants(merged);
  }, [participants, currentUserId, score, correctCount]);

  const myLiveRank =
    liveStandings.findIndex((p) => p.user_id === currentUserId) + 1;

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  if (safeQuestions.length === 0) {
    return (
      <div className="max-w-xl mx-auto p-6 text-center">
        <Card className="p-8">
          <h2 className="text-xl font-bold text-destructive mb-2">
            No Questions Loaded
          </h2>
          <p className="text-muted-foreground mb-4">
            This room does not have any valid questions.
          </p>
          <Button onClick={finishMatch} variant="outline">
            Continue to Standings
          </Button>
        </Card>
      </div>
    );
  }

  // 3-2-1 Game Launch Countdown
  if (countdown > 0) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-4 text-center">
        <Badge variant="secondary" className="mb-4 text-sm px-3 py-1">
          {room.subject} • {safeQuestions.length} Questions
        </Badge>
        <AnimatePresence mode="wait">
          <motion.div
            key={countdown}
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 1.6, opacity: 0 }}
            transition={{ duration: 0.35 }}
            className="text-8xl font-black text-veno-primary"
          >
            {countdown}
          </motion.div>
        </AnimatePresence>
        <p className="text-lg font-semibold mt-4">Get Ready!</p>
        <p className="text-sm text-muted-foreground mt-1">
          Answer fast and accurately for speed bonus points!
        </p>
      </div>
    );
  }

  const question = safeQuestions[currentIdx];
  const isTimeCritical = timeRemaining <= 15;

  return (
    <div className="max-w-3xl mx-auto px-3 sm:px-4 py-4 space-y-4">
      {/* Live Multiplayer Scoreboard Strip */}
      <Card className="p-3 bg-muted/40 border-veno-primary/25">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Trophy className="w-4 h-4 text-amber-500" />
            <span>Live Room Standings</span>
            <span className="text-muted-foreground font-normal flex items-center gap-1">
              <Users className="w-3.5 h-3.5" /> {liveStandings.length}
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <Badge variant="outline" className="font-mono">
              Rank #{myLiveRank || 1}
            </Badge>
            <Badge className="bg-veno-primary text-white font-mono">
              {score} pts
            </Badge>
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {liveStandings.slice(0, 5).map((p, idx) => {
            const isMe = p.user_id === currentUserId;
            return (
              <div
                key={p.id}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs shrink-0 border ${
                  isMe
                    ? 'bg-veno-primary/15 border-veno-primary/50 text-veno-primary font-semibold'
                    : 'bg-background/80 border-border text-foreground'
                }`}
              >
                <span className="font-bold">#{idx + 1}</span>
                <span className="max-w-[90px] truncate">{p.display_name}</span>
                <span className="font-mono font-semibold">{p.score}</span>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Progress & Timer Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <span className="text-sm font-semibold whitespace-nowrap">
            Q{currentIdx + 1}/{safeQuestions.length}
          </span>
          <Progress
            value={((currentIdx + (selectedOption !== null ? 1 : 0)) / safeQuestions.length) * 100}
            className="flex-1 h-2.5"
          />
          {streakInMatch >= 2 && (
            <Badge className="bg-orange-500/15 text-orange-500 border-orange-500/30 shrink-0 gap-1">
              <Zap className="w-3 h-3" /> {streakInMatch}x
            </Badge>
          )}
        </div>

        <motion.div
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-mono text-base font-bold shrink-0 ${
            isTimeCritical
              ? 'bg-destructive/20 text-destructive'
              : 'bg-muted text-foreground'
          }`}
          animate={isTimeCritical ? { scale: [1, 1.06, 1] } : {}}
          transition={{ duration: 0.6, repeat: Infinity }}
        >
          <Clock className="w-4 h-4" />
          {formatTime(timeRemaining)}
        </motion.div>
      </div>

      {/* Question Card */}
      <Card className="p-4 sm:p-6">
        <div className="prose prose-sm sm:prose-base dark:prose-invert max-w-none mb-5 break-words overflow-x-auto">
          <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
            {formatMathForMarkdown(question.question)}
          </ReactMarkdown>
        </div>

        {/* Options */}
        <div className="space-y-2.5">
          {question.options.map((opt, idx) => {
            const isSelected = selectedOption === idx;
            const isCorrectOption = idx === question.answer;
            const showResult = selectedOption !== null;

            return (
              <motion.button
                key={idx}
                type="button"
                whileTap={selectedOption === null ? { scale: 0.99 } : {}}
                onClick={() => handleSelectOption(idx)}
                disabled={selectedOption !== null}
                className={`w-full p-3.5 rounded-xl border-2 text-left transition-all whitespace-normal ${
                  showResult
                    ? isCorrectOption
                      ? 'border-green-500 bg-green-500/15'
                      : isSelected
                        ? 'border-destructive bg-destructive/15'
                        : 'border-border opacity-50'
                    : 'border-border hover:border-veno-primary/60 hover:bg-muted/30'
                }`}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 ${
                      showResult && isCorrectOption
                        ? 'bg-green-500 text-white'
                        : showResult && isSelected
                          ? 'bg-destructive text-white'
                          : 'bg-muted text-foreground'
                    }`}
                  >
                    {showResult && isCorrectOption ? (
                      <Check className="w-4 h-4" />
                    ) : showResult && isSelected ? (
                      <X className="w-4 h-4" />
                    ) : (
                      String.fromCharCode(65 + idx)
                    )}
                  </span>
                  <div className="flex-1 min-w-0 prose prose-sm dark:prose-invert max-w-none break-words overflow-x-auto [&>p]:m-0">
                    <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
                      {formatMathForMarkdown(opt)}
                    </ReactMarkdown>
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>

        {/* Instant feedback toast bar inside card */}
        <AnimatePresence>
          {selectedOption !== null && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className={`mt-4 p-3 rounded-lg flex items-center justify-between gap-2 text-sm ${
                selectedOption === question.answer
                  ? 'bg-green-500/15 text-green-600 dark:text-green-400 border border-green-500/30'
                  : 'bg-destructive/15 text-destructive border border-destructive/30'
              }`}
            >
              <span className="font-semibold">
                {selectedOption === question.answer
                  ? `Correct! +${lastPointsEarned ?? 100} pts`
                  : `Incorrect — Correct option is ${String.fromCharCode(65 + question.answer)}`}
              </span>
              <Button size="sm" variant="ghost" onClick={goToNextQuestion} className="h-7 px-2">
                Next <ArrowRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </Card>

      {/* Bottom Actions */}
      <div className="flex items-center justify-between gap-3">
        <Button
          variant="outline"
          onClick={goToNextQuestion}
          disabled={selectedOption !== null || currentIdx >= safeQuestions.length - 1}
        >
          Skip
        </Button>
        <Button
          onClick={finishMatch}
          disabled={isSubmitting}
          className="bg-veno-primary hover:bg-veno-primary/90"
        >
          {isSubmitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
          Finish & Submit
        </Button>
      </div>
    </div>
  );
};
