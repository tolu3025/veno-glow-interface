
import { useState, useEffect, useRef } from 'react';
import { supabase, isOnline } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/providers/AuthProvider';
import { useStreak } from '@/providers/StreakProvider';
import { recordCompletedTestToSupabase } from '@/utils/activityHelpers';
import { OfflineLibraryService } from '@/services/offlineLibraryService';

type QuizQuestion = {
  id: string;
  text?: string;
  question?: string;
  options: string[];
  correctOption?: number;
  answer?: number;
  explanation?: string;
};

interface QuizLocationState {
  state?: {
    subject?: string;
    topicTitle?: string;
    settings?: {
      difficulty?: string;
      timeLimit?: number;
      questionsCount?: number;
      questionSource?: string;
    };
  };
}

interface QuizSettings {
  difficulty?: string;
  timeLimit?: number;
  questionsCount?: number;
  questionSource?: string;
}

interface SubjectTestDetails {
  id: string;
  title: string;
  description: string;
  creator_id: string;
  time_limit: number;
  results_visibility: string;
  allow_retakes: boolean;
  subject: string;
}

export const useSubjectQuiz = (location: QuizLocationState, settings: QuizSettings) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { addQuizCompletion } = useStreak();
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [testDetails, setTestDetails] = useState<SubjectTestDetails | null>(null);
  const [loading, setLoading] = useState(true);
  
  // Subject quiz state
  const [testStarted, setTestStarted] = useState(false);
  const [currentQuestion, setCurrentQuestion] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [userAnswers, setUserAnswers] = useState<(number | null)[]>([]);
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [showResults, setShowResults] = useState(false);
  const [score, setScore] = useState(0);
  const startedAtRef = useRef<number>(Date.now());
  const submittedRef = useRef<boolean>(false);

  const loadSubjectQuiz = async () => {
    try {
      const subject = location.state.subject;
      const settingsFromState = location.state.settings || settings;
      
      const subjectTestDetails = {
        id: 'subject',
        title: `${subject} Quiz`,
        description: `Test your knowledge of ${subject}`,
        creator_id: 'system',
        time_limit: settingsFromState.timeLimit || 15,
        results_visibility: 'public',
        allow_retakes: true,
        subject: subject
      };
      
      setTestDetails(subjectTestDetails);
      
      const allowedDifficulties = ['beginner', 'intermediate', 'advanced'] as const;
      type AllowedDifficulty = (typeof allowedDifficulties)[number];
      const requestedDiff = settingsFromState.difficulty as AllowedDifficulty | undefined;
      const difficultyFilter: AllowedDifficulty[] =
        !requestedDiff || settingsFromState.difficulty === 'all' || !allowedDifficulties.includes(requestedDiff)
          ? [...allowedDifficulties]
          : [requestedDiff];
      
      console.log(`Fetching questions for subject: ${subject} with difficulty: ${difficultyFilter.join(', ')}`);
      
      let allQuestions: Array<{
        id: string;
        question: string;
        options: unknown;
        answer: number;
        explanation?: string | null;
      }> = [];
      
      // Fetch from question bank if needed - use case-insensitive matching
      if (settingsFromState.questionSource === 'question_bank' || settingsFromState.questionSource === 'mixed') {
        const { data: bankQuestions, error: bankError } = await supabase
          .from('questions')
          .select('*')
          .ilike('subject', `%${subject}%`) // Use case-insensitive partial matching
          .in('difficulty', difficultyFilter);
              
        if (bankError) {
          console.error("Error fetching bank questions:", bankError);
        } else if (bankQuestions) {
          console.log(`Found ${bankQuestions.length} questions in question bank for subject pattern: ${subject}`);
          allQuestions = [...allQuestions, ...bankQuestions];
        }
      }
      
      // Fetch from user test questions if needed - use case-insensitive matching
      if (settingsFromState.questionSource === 'user_tests' || settingsFromState.questionSource === 'mixed') {
        const { data: testQuestions, error: testError } = await supabase
          .from('test_questions')
          .select('*')
          .ilike('subject', `%${subject}%`) // Use case-insensitive partial matching
          .in('difficulty', difficultyFilter);
              
        if (testError) {
          console.error("Error fetching test questions:", testError);
        } else if (testQuestions) {
          console.log(`Found ${testQuestions.length} questions in user tests for subject pattern: ${subject}`);
          allQuestions = [...allQuestions, ...testQuestions];
        }
      }
      
      // If no questions found with partial match, try exact subject name from subjects list
      if (allQuestions.length === 0) {
        console.log('No questions found with partial match, trying exact subject names from database...');
        
        // Get all subjects and find the best match
        const { data: subjectsData } = await supabase
          .from('questions')
          .select('subject')
          .not('subject', 'is', null);
          
        const availableSubjects = [...new Set(subjectsData?.map(s => s.subject) || [])];
        console.log('Available subjects in database:', availableSubjects);
        
        // Find closest match
        const exactMatch = availableSubjects.find(s => 
          s?.toLowerCase().includes(subject.toLowerCase()) || 
          subject.toLowerCase().includes(s?.toLowerCase() || '')
        );
        
        if (exactMatch) {
          console.log(`Found closest match: ${exactMatch} for search: ${subject}`);
          
          if (settingsFromState.questionSource === 'question_bank' || settingsFromState.questionSource === 'mixed') {
            const { data: bankQuestions, error: bankError } = await supabase
              .from('questions')
              .select('*')
              .eq('subject', exactMatch)
              .in('difficulty', difficultyFilter);
                  
            if (!bankError && bankQuestions) {
              allQuestions = [...allQuestions, ...bankQuestions];
            }
          }
          
          if (settingsFromState.questionSource === 'user_tests' || settingsFromState.questionSource === 'mixed') {
            const { data: testQuestions, error: testError } = await supabase
              .from('test_questions')
              .select('*')
              .eq('subject', exactMatch)
              .in('difficulty', difficultyFilter);
                  
            if (!testError && testQuestions) {
              allQuestions = [...allQuestions, ...testQuestions];
            }
          }
        }
      }
      
      // Shuffle and limit questions
      const shuffledQuestions = allQuestions.sort(() => Math.random() - 0.5);
      const limitedQuestions = shuffledQuestions.slice(0, settingsFromState.questionsCount);
      
      if (limitedQuestions.length === 0) {
        console.log(`No questions found for subject: ${subject}`);
        toast.error(`No questions available for ${subject}`, {
          description: "Please try another subject or check if the subject name matches available subjects"
        });
        navigate('/cbt');
        return;
      }
      
      console.log(`Found ${limitedQuestions.length} questions for ${subject}`);
      
      const formattedQuestions: QuizQuestion[] = limitedQuestions.map(q => ({
        id: q.id,
        text: q.question,
        question: q.question,
        options: Array.isArray(q.options) ? 
          q.options.map((opt) => String(opt)) : [],
        correctOption: q.answer,
        answer: q.answer,
        explanation: q.explanation
      }));
      
      console.log("Subject quiz formatted questions:", formattedQuestions);
      setQuestions(formattedQuestions);
    } catch (error) {
      console.error("Error loading subject questions:", error);
      toast.error("Failed to load questions");
      navigate('/cbt');
    } finally {
      setLoading(false);
    }
  };

  const startTest = () => {
    startedAtRef.current = Date.now();
    submittedRef.current = false;
    setTestStarted(true);
    setUserAnswers(new Array(questions.length).fill(null));
    if (testDetails?.time_limit) {
      setTimeRemaining(testDetails.time_limit * 60);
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

    let correctAnswers = 0;
    questions.forEach((question, index) => {
      if (userAnswers[index] === question.answer) {
        correctAnswers++;
      }
    });
    
    setScore(correctAnswers);
    setShowResults(true);

    const total = questions.length;
    if (total <= 0) return;

    const subjectName = testDetails?.subject || location.state?.subject || 'Practice';
    const topicTitle = location.state?.topicTitle as string | undefined;
    const quizTitle = topicTitle ? `${subjectName} - ${topicTitle}` : `${subjectName} Practice Quiz`;
    const timeLimitSec = testDetails?.time_limit ? testDetails.time_limit * 60 : 0;
    const elapsedByClock = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
    const timeTaken = timeLimitSec > 0 ? Math.max(1, timeLimitSec - timeRemaining) : elapsedByClock;
    const percentage = Math.round((correctAnswers / total) * 100);
    const completedAt = new Date().toISOString();

    if (user) {
      addQuizCompletion(`subject-${subjectName}`, percentage);
    }

    if (isOnline()) {
      await recordCompletedTestToSupabase({
        testId: null,
        userId: user?.id || null,
        participantName: user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Student',
        participantEmail: user?.email || 'anonymous@test.com',
        subject: subjectName,
        testTitle: quizTitle,
        score: correctAnswers,
        totalQuestions: total,
        timeTakenSeconds: timeTaken,
        completedAt,
      });
    } else if (user) {
      await OfflineLibraryService.saveOfflineAttempt({
        id: `att_subj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        testId: `subject-${subjectName}`,
        courseId: `subject-${subjectName}`,
        courseCode: subjectName.toUpperCase().slice(0, 12),
        courseName: quizTitle,
        score: correctAnswers,
        totalQuestions: total,
        percentage,
        timeTakenSeconds: timeTaken,
        answers: {},
        completedAt,
        syncStatus: 'pending',
      });
    }
  };

  useEffect(() => {
    if (location.state?.subject) {
      loadSubjectQuiz();
    }
  }, [location.state]);

  return {
    questions,
    testDetails,
    loading,
    testStarted,
    currentQuestion,
    selectedAnswer,
    userAnswers,
    timeRemaining,
    showResults,
    score,
    startTest,
    handleAnswerSelect,
    goToNextQuestion,
    goToPreviousQuestion,
    finishTest,
    setTimeRemaining
  };
};
