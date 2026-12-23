import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { FaIcon } from '@/components/ui/fa-icon';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/providers/AuthProvider';
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { formatMathForMarkdown, shuffleQuestionsForUser } from '@/types/challengeRoom';
import { useChallengeAntiCheat } from '@/hooks/useChallengeAntiCheat';
import { AntiCheatStatusBar, AntiCheatWarningModal } from '@/components/challenge/AntiCheatOverlay';

interface Question {
  question: string;
  options: string[];
  answer: number;
  explanation?: string;
}

interface BattleArenaProps {
  challengeId: string;
  questions: Question[];
  durationSeconds: number;
  isHost: boolean;
  opponentName: string;
  onComplete: (score: number) => void;
}

export const BattleArena: React.FC<BattleArenaProps> = ({
  challengeId,
  questions,
  durationSeconds,
  isHost,
  opponentName,
  onComplete,
}) => {
  const { user } = useAuth();

  // Ensure questions is always a valid array and shuffle deterministically per player
  const rawQuestions = useMemo(
    () => (Array.isArray(questions) && questions.length > 0 ? questions : []),
    [questions]
  );

  const safeQuestions = useMemo(
    () => shuffleQuestionsForUser(rawQuestions, `${challengeId}:${user?.id || 'player'}`),
    [rawQuestions, challengeId, user?.id]
  );

  const [currentQuestion, setCurrentQuestion] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [answers, setAnswers] = useState<(number | null)[]>(new Array(safeQuestions.length).fill(null));
  const [timeRemaining, setTimeRemaining] = useState(durationSeconds);
  const [opponentProgress, setOpponentProgress] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const answersRef = useRef<(number | null)[]>(new Array(safeQuestions.length).fill(null));
  const submittedRef = useRef(false);

  const handleSubmit = useCallback(async () => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setIsSubmitting(true);

    // Calculate score from ref so the final answer is never lost to a stale closure
    const score = answersRef.current.reduce((acc, answer, idx) => {
      if (answer === safeQuestions[idx]?.answer) return acc + 1;
      return acc;
    }, 0);

    onComplete(score);
  }, [safeQuestions, onComplete]);

  const antiCheat = useChallengeAntiCheat({
    active: !isSubmitting && safeQuestions.length > 0,
    maxViolations: 3,
    onForceSubmit: handleSubmit,
  });

  // Timer
  useEffect(() => {
    if (safeQuestions.length === 0 || submittedRef.current) return;
    if (timeRemaining <= 0) {
      handleSubmit();
      return;
    }

    const timer = setInterval(() => {
      setTimeRemaining((prev) => prev - 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [timeRemaining, safeQuestions.length, handleSubmit]);

  // Subscribe to opponent's answers
  useEffect(() => {
    if (!challengeId || safeQuestions.length === 0) return;

    const channel = supabase
      .channel(`challenge-answers-${challengeId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'challenge_answers',
          filter: `challenge_id=eq.${challengeId}`,
        },
        (payload) => {
          const answer = payload.new as any;
          if (answer.user_id !== user?.id) {
            setOpponentProgress((prev) => prev + 1);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [challengeId, user?.id, safeQuestions.length]);

  // Handle case when questions are empty/invalid (placed AFTER hooks per Rules of Hooks)
  if (safeQuestions.length === 0) {
    return (
      <div className="max-w-2xl mx-auto p-4 text-center">
        <Card className="p-8">
          <h2 className="text-xl font-bold mb-4 text-destructive">Error Loading Battle</h2>
          <p className="text-muted-foreground mb-4">Questions could not be loaded for this challenge.</p>
          <Button onClick={() => onComplete(0)} variant="outline">
            Return to Challenge
          </Button>
        </Card>
      </div>
    );
  }

  const handleAnswerSelect = async (answerIndex: number) => {
    if (selectedAnswer !== null || submittedRef.current) return;

    setSelectedAnswer(answerIndex);
    const newAnswers = [...answersRef.current];
    newAnswers[currentQuestion] = answerIndex;
    answersRef.current = newAnswers;
    setAnswers(newAnswers);

    const currentQ = safeQuestions[currentQuestion];
    const isCorrect = answerIndex === currentQ.answer;

    // Save answer to database using canonical question & option indices
    await supabase.from('challenge_answers').insert({
      challenge_id: challengeId,
      user_id: user?.id,
      question_index: currentQ.originalIndex,
      selected_answer: currentQ.optionOrder[answerIndex] ?? answerIndex,
      is_correct: isCorrect,
    });

    // Auto-advance after delay
    setTimeout(() => {
      if (currentQuestion < safeQuestions.length - 1) {
        setCurrentQuestion((prev) => prev + 1);
        setSelectedAnswer(null);
      } else {
        handleSubmit();
      }
    }, 600);
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const question = safeQuestions[currentQuestion];
  const isTimeCritical = timeRemaining <= 10;

  return (
    <div className="max-w-2xl mx-auto p-4 space-y-4 select-none veno-anticheat-lock">
      <AntiCheatWarningModal state={antiCheat} />
      <AntiCheatStatusBar state={antiCheat} />

      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="text-sm text-muted-foreground">
            Question {currentQuestion + 1}/{safeQuestions.length}
          </div>
          <Progress value={(currentQuestion / safeQuestions.length) * 100} className="w-24" />
        </div>

        <motion.div
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-mono text-lg font-bold ${
            isTimeCritical ? 'bg-destructive/20 text-destructive' : 'bg-muted'
          }`}
          animate={isTimeCritical ? { scale: [1, 1.05, 1] } : {}}
          transition={{ duration: 0.5, repeat: Infinity }}
        >
          <FaIcon icon="fa-clock" className="text-base" />
          {formatTime(timeRemaining)}
        </motion.div>
      </div>

      {/* Opponent progress */}
      <div className="mb-4 p-3 rounded-lg bg-muted/50 flex items-center justify-between">
        <span className="text-sm text-muted-foreground">{opponentName}'s progress</span>
        <div className="flex items-center gap-2">
          <Progress value={(opponentProgress / safeQuestions.length) * 100} className="w-20" />
          <span className="text-sm font-medium">
            {opponentProgress}/{safeQuestions.length}
          </span>
        </div>
      </div>

      {/* Question Card */}
      <Card className="p-6 mb-6">
        <div className="prose prose-sm dark:prose-invert max-w-none mb-6 break-words overflow-x-auto">
          <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
            {formatMathForMarkdown(question.question)}
          </ReactMarkdown>
        </div>

        {/* Options */}
        <div className="space-y-3">
          {question.options.map((option, idx) => {
            const isSelected = selectedAnswer === idx;
            const isCorrect = idx === question.answer;
            const showResult = selectedAnswer !== null;

            return (
              <motion.button
                key={idx}
                whileHover={selectedAnswer === null ? { scale: 1.01 } : {}}
                whileTap={selectedAnswer === null ? { scale: 0.99 } : {}}
                onClick={() => handleAnswerSelect(idx)}
                disabled={selectedAnswer !== null}
                className={`w-full p-4 rounded-lg border-2 text-left transition-all whitespace-normal ${
                  showResult
                    ? isCorrect
                      ? 'border-green-500 bg-green-500/10'
                      : isSelected
                        ? 'border-destructive bg-destructive/10'
                        : 'border-border opacity-50'
                    : isSelected
                      ? 'border-veno-primary bg-veno-primary/10'
                      : 'border-border hover:border-veno-primary/50'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${
                      showResult && isCorrect
                        ? 'bg-green-500 text-white'
                        : showResult && isSelected
                          ? 'bg-destructive text-white'
                          : 'bg-muted'
                    }`}
                  >
                    {showResult && isCorrect ? (
                      <FaIcon icon="fa-check" className="text-xs" />
                    ) : showResult && isSelected ? (
                      <FaIcon icon="fa-xmark" className="text-xs" />
                    ) : (
                      String.fromCharCode(65 + idx)
                    )}
                  </span>
                  <div className="flex-1 min-w-0 prose prose-sm dark:prose-invert break-words overflow-x-auto [&>p]:m-0">
                    <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
                      {formatMathForMarkdown(option)}
                    </ReactMarkdown>
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>
      </Card>

      {/* Skip / Submit buttons */}
      <div className="flex justify-between">
        <Button
          variant="outline"
          onClick={() => {
            if (currentQuestion < safeQuestions.length - 1) {
              setCurrentQuestion((prev) => prev + 1);
              setSelectedAnswer(null);
            }
          }}
          disabled={selectedAnswer !== null || currentQuestion === safeQuestions.length - 1}
        >
          Skip
        </Button>
        <Button
          onClick={handleSubmit}
          disabled={isSubmitting}
          className="bg-veno-primary hover:bg-veno-primary/90"
        >
          {isSubmitting ? <FaIcon icon="fa-spinner" className="mr-2 fa-spin text-xs" /> : null}
          Submit All
        </Button>
      </div>
    </div>
  );
};
