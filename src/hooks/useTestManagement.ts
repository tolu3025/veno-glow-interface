import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { getPublicOrigin } from '@/utils/publicUrl';
import { useAuth } from '@/providers/AuthProvider';
import { useStreak } from '@/providers/StreakProvider';
import { useToast } from '@/hooks/use-toast';
import { recordCompletedTestToSupabase } from '@/utils/activityHelpers';
import type { GuestTestTakerInfo } from '@/components/cbt/GuestTestTakerForm';

// Define the allowed difficulty values as a union type
type TestDifficulty = "beginner" | "intermediate" | "advanced";

interface TestData {
  id: string;
  title: string;
  description?: string;  
  subject: string;
  difficulty: TestDifficulty;
  question_count: number;
  time_limit?: number;
  results_visibility: string;
  allow_retakes: boolean;
  share_code?: string;
  created_at: string;
  updated_at: string;
}

interface Question {
  id: string;
  question_text: string;
  options: string[];
  answer: number;
  explanation?: string;
  subject: string;
}

interface Participant {
  id: string;
  participant_name?: string;
  participant_email: string;
  score: number;
  total_questions: number;
  completed_at: string;
  user_id?: string;
}

export const useTestManagement = (testId: string, guestTestTakerInfo?: GuestTestTakerInfo | null) => {
  const [test, setTest] = useState<TestData | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [loadingParticipants, setLoadingParticipants] = useState(false);
  
  // Test execution state
  const [testStarted, setTestStarted] = useState(false);
  const [currentQuestion, setCurrentQuestion] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [userAnswers, setUserAnswers] = useState<(number | null)[]>([]);
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [showResults, setShowResults] = useState(false);
  const [reviewMode, setReviewMode] = useState(false);
  const [submissionComplete, setSubmissionComplete] = useState(false);
  const [score, setScore] = useState(0);
  const [saving, setSaving] = useState(false);
  const [savingError, setSavingError] = useState<string | null>(null);
  const [publicResults, setPublicResults] = useState<Participant[]>([]);
  
  const { user } = useAuth();
  const { addQuizCompletion } = useStreak();
  const { toast } = useToast();
  const startedAtRef = useRef<number>(Date.now());
  const submittedRef = useRef<boolean>(false);

  const fetchTestData = async () => {
    if (!testId) return;
    
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('user_tests')
        .select('*')
        .eq('id', testId)
        .single();

      if (error) throw error;
      setTest(data);
    } catch (error) {
      console.error('Error fetching test:', error);
      toast({
        title: "Error",
        description: "Failed to load test data",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const fetchTestQuestions = async () => {
    if (!testId) return;
    
    setLoadingQuestions(true);
    try {
      // Fetch from test_questions table (where ManualQuestionEntry saves)
      const { data, error } = await supabase
        .from('test_questions')
        .select('*')
        .eq('test_id', testId);

      if (error) throw error;
      
      // Transform the data to match our Question interface
      const transformedQuestions: Question[] = (data || []).map(q => ({
        id: q.id,
        question_text: q.question,
        options: Array.isArray(q.options) ? q.options.map(opt => String(opt)) : [],
        answer: q.answer,
        explanation: q.explanation,
        subject: q.subject || ''
      }));
      
      setQuestions(transformedQuestions);
      setUserAnswers(new Array(transformedQuestions.length).fill(null));
    } catch (error) {
      console.error('Error fetching questions:', error);
      toast({
        title: "Error",
        description: "Failed to load questions",
        variant: "destructive",
      });
    } finally {
      setLoadingQuestions(false);
    }
  };

  const fetchParticipants = async () => {
    if (!testId) return;
    
    setLoadingParticipants(true);
    try {
      // First get the test attempts
      const { data: attempts, error: attemptsError } = await supabase
        .from('test_attempts')
        .select('*')
        .eq('test_id', testId)
        .order('completed_at', { ascending: false });

      if (attemptsError) throw attemptsError;
      
      // Get user profiles for participants who have user_id
      const userIds = attempts?.filter(attempt => attempt.user_id).map(attempt => attempt.user_id) || [];
      
      let profilesData: Array<{ user_id: string | null; email: string | null }> = [];
      if (userIds.length > 0) {
        const { data: profiles, error: profilesError } = await supabase
          .from('user_profiles')
          .select('user_id, email')
          .in('user_id', userIds);
          
        if (!profilesError && profiles) {
          profilesData = profiles;
        }
      }
      
      // Transform the data to match our Participant interface
      const transformedParticipants: Participant[] = (attempts || []).map(attempt => {
        const profile = profilesData.find(p => p.user_id === attempt.user_id);
        
        return {
          id: attempt.id,
          participant_name: attempt.participant_name || profile?.email?.split('@')[0] || 'Anonymous',
          participant_email: attempt.participant_email || '',
          score: attempt.score,
          total_questions: attempt.total_questions,
          completed_at: attempt.completed_at || new Date().toISOString(),
          user_id: attempt.user_id
        };
      });
      
      setParticipants(transformedParticipants);
    } catch (error) {
      console.error('Error fetching participants:', error);
      toast({
        title: "Error",
        description: "Failed to load participants",
        variant: "destructive",
      });
    } finally {
      setLoadingParticipants(false);
    }
  };

  const startTest = () => {
    startedAtRef.current = Date.now();
    submittedRef.current = false;
    setTestStarted(true);
    if (test?.time_limit) {
      setTimeRemaining(test.time_limit * 60); // Convert minutes to seconds
    }
  };

  const handleAnswerSelect = (optionIndex: number) => {
    setSelectedAnswer(optionIndex);
    const newAnswers = [...userAnswers];
    newAnswers[currentQuestion] = optionIndex;
    setUserAnswers(newAnswers);
  };

  const goToNextQuestion = () => {
    if (currentQuestion < questions.length - 1) {
      setCurrentQuestion(prev => prev + 1);
      setSelectedAnswer(userAnswers[currentQuestion + 1]);
    } else {
      // Finish test
      finishTest();
    }
  };

  const goToPreviousQuestion = () => {
    if (currentQuestion > 0) {
      setCurrentQuestion(prev => prev - 1);
      setSelectedAnswer(userAnswers[currentQuestion - 1]);
    }
  };

  const finishTest = async () => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setSaving(true);
    setSavingError(null);
    
    try {
      // Calculate score
      let correctAnswers = 0;
      questions.forEach((question, index) => {
        if (userAnswers[index] === question.answer) {
          correctAnswers++;
        }
      });
      
      const finalScore = correctAnswers;
      setScore(finalScore);
      setShowResults(true);
      
      // Calculate time taken
      const elapsedFallback = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
      const timeTaken = test?.time_limit
        ? Math.max(1, (test.time_limit * 60) - timeRemaining)
        : elapsedFallback;
      const percentage = questions.length > 0 ? Math.round((finalScore / questions.length) * 100) : 0;

      if (user && questions.length > 0) {
        addQuizCompletion(`test-${testId}`, percentage);
      }

      const result = await recordCompletedTestToSupabase({
        testId: testId !== 'subject' ? testId : null,
        userId: user?.id || null,
        participantName: guestTestTakerInfo?.fullName || user?.email?.split('@')[0] || 'Anonymous',
        participantEmail: guestTestTakerInfo?.email || user?.email || 'anonymous@test.com',
        subject: test?.subject || 'General',
        testTitle: test?.title || 'CBT Test',
        score: finalScore,
        totalQuestions: questions.length,
        timeTakenSeconds: timeTaken,
      });

      if (!result.saved && result.error) {
        setSavingError('Failed to save test results');
      }
      
      // Load public results if needed
      if (test?.results_visibility === 'public') {
        await loadPublicResults();
      }
      
    } catch (error) {
      console.error('Error finishing test:', error);
      setSavingError('Failed to save test results');
    } finally {
      setSaving(false);
    }
  };

  const resetTest = () => {
    submittedRef.current = false;
    setTestStarted(false);
    setCurrentQuestion(0);
    setSelectedAnswer(null);
    setUserAnswers(new Array(questions.length).fill(null));
    setShowResults(false);
    setReviewMode(false);
    setSubmissionComplete(false);
    setScore(0);
    if (test?.time_limit) {
      setTimeRemaining(test.time_limit * 60);
    }
  };

  const loadPublicResults = async () => {
    if (!testId) return;
    
    try {
      const { data, error } = await supabase
        .from('test_attempts')
        .select('*')
        .eq('test_id', testId)
        .order('score', { ascending: false })
        .order('completed_at', { ascending: true })
        .limit(50);

      if (error) throw error;
      setPublicResults(data || []);
    } catch (error) {
      console.error('Error loading public results:', error);
    }
  };

  const formatTime = (seconds: number): string => {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
  };

  const handleEditQuestion = async (updatedQuestion: Question) => {
    try {
      const { error } = await supabase
        .from('test_questions')
        .update({
          question: updatedQuestion.question_text,
          options: updatedQuestion.options,
          answer: updatedQuestion.answer,
          explanation: updatedQuestion.explanation,
        })
        .eq('id', updatedQuestion.id);

      if (error) throw error;
      
      await fetchTestQuestions();
    } catch (error) {
      console.error('Error updating question:', error);
      throw error;
    }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    try {
      const { error } = await supabase
        .from('test_questions')
        .delete()
        .eq('id', questionId);

      if (error) throw error;
      
      // Update question count in test
      if (test) {
        const newQuestionCount = test.question_count - 1;
        await supabase
          .from('user_tests')
          .update({ question_count: newQuestionCount })
          .eq('id', testId);
        
        setTest(prev => prev ? { ...prev, question_count: newQuestionCount } : null);
      }
      
      await fetchTestQuestions();
    } catch (error) {
      console.error('Error deleting question:', error);
      throw error;
    }
  };

  const generateShareCode = async () => {
    if (!test) return;
    
    try {
      const shareCode = Math.random().toString(36).substring(2, 15);
      
      const { error } = await supabase
        .from('user_tests')
        .update({ share_code: shareCode })
        .eq('id', testId);

      if (error) throw error;
      
      setTest(prev => prev ? { ...prev, share_code: shareCode } : null);
      return shareCode;
    } catch (error) {
      console.error('Error generating share code:', error);
      throw error;
    }
  };

  const copyShareLink = async () => {
    try {
      let shareCode = test?.share_code;
      
      if (!shareCode) {
        shareCode = await generateShareCode();
      }
      
      // Create the full URL for sharing
      const baseUrl = getPublicOrigin();
      const shareUrl = `${baseUrl}/test/${shareCode}`;
      
      await navigator.clipboard.writeText(shareUrl);
      
      toast({
        title: "Share link copied!",
        description: "The test link has been copied to your clipboard",
      });
    } catch (error) {
      console.error('Error copying share link:', error);
      toast({
        title: "Error",
        description: "Failed to copy share link",
        variant: "destructive",
      });
    }
  };

  const updateTest = async (updates: Partial<TestData>) => {
    if (!test) return;
    
    try {
      // Create a type-safe updates object
      const sanitizedUpdates: Partial<TestData> = { ...updates };
      
      // Ensure difficulty is one of the allowed values if it's being updated
      if (updates.difficulty && !["beginner", "intermediate", "advanced"].includes(updates.difficulty as string)) {
        // Default to intermediate if an invalid difficulty is provided
        sanitizedUpdates.difficulty = "intermediate";
      }
      
      const { error } = await supabase
        .from('user_tests')
        .update(sanitizedUpdates)
        .eq('id', testId);

      if (error) throw error;
      
      // Update the local state with proper typing
      setTest(prev => prev ? { ...prev, ...sanitizedUpdates } as TestData : null);
      
      toast({
        title: "Test updated",
        description: "Test settings have been saved successfully",
      });
    } catch (error) {
      console.error('Error updating test:', error);
      toast({
        title: "Error",
        description: "Failed to update test",
        variant: "destructive",
      });
    }
  };

  // Timer effect
  useEffect(() => {
    if (testStarted && timeRemaining > 0 && !showResults) {
      const timer = setInterval(() => {
        setTimeRemaining(prev => {
          if (prev <= 1) {
            finishTest();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);

      return () => clearInterval(timer);
    }
  }, [testStarted, timeRemaining, showResults]);

  useEffect(() => {
    if (testId) {
      fetchTestData();
      fetchTestQuestions();
      fetchParticipants();
    }
  }, [testId, user, guestTestTakerInfo]);

  return {
    test,
    questions,
    participants,
    loading,
    loadingQuestions,
    loadingParticipants,
    testStarted,
    currentQuestion,
    selectedAnswer,
    userAnswers,
    timeRemaining,
    showResults,
    reviewMode,
    submissionComplete,
    score,
    saving,
    savingError,
    publicResults,
    handleEditQuestion,
    handleDeleteQuestion,
    copyShareLink,
    updateTest,
    fetchTestQuestions,
    fetchParticipants,
    startTest,
    handleAnswerSelect,
    goToNextQuestion,
    goToPreviousQuestion,
    finishTest,
    resetTest,
    loadPublicResults,
    formatTime,
    setReviewMode,
  };
};
