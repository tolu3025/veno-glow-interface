import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  CloudDownload,
  Download,
  FileText,
  GraduationCap,
  History,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Slider } from '@/components/ui/slider';
import LaTeXText from '@/components/ui/latex-text';
import { useOfflineLibrary } from '@/hooks/useOfflineLibrary';
import {
  LibraryCatalogItem,
  OfflineCourseTest,
  OfflineLibraryService,
  OfflineTestAttempt,
  SyncedOfflineCourse,
} from '@/services/offlineLibraryService';
import { OfflineCourseTestService } from '@/services/offlineCourseTestService';
import { OfflineDataRewardCard } from '@/components/cbt/OfflineDataRewardCard';
import { useStreak } from '@/providers/StreakProvider';
import { toast } from 'sonner';

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(Math.max(0, totalSeconds) / 60);
  const secs = Math.max(0, totalSeconds) % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

const OfflineCourses: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    isOnline,
    catalog,
    syncedCourses,
    offlineTests,
    offlineAttempts,
    isLoading,
    isSyncingAll,
    activeSyncMap,
    refreshLibrary,
    syncSingleCourse,
    syncCourseWithTest,
    syncCoursesBatch,
    generateOfflineTestForCourse,
    deleteOfflineTest,
    recordOfflineAttempt,
    syncPendingAttempts,
    updateReadingProgress,
    downloadOfflineFile,
  } = useOfflineLibrary();
  const { addQuizCompletion } = useStreak();

  const [activeTab, setActiveTab] = useState('courses');
  const [searchTerm, setSearchTerm] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [levelFilter, setLevelFilter] = useState('all');
  const [syncFilter, setSyncFilter] = useState('all');

  // Study mode state
  const [studyingCourse, setStudyingCourse] = useState<SyncedOfflineCourse | null>(null);
  const [activeModuleIndex, setActiveModuleIndex] = useState(0);
  const [showPdfPreview, setShowPdfPreview] = useState(false);

  // Test generator modal state
  const [generatorCourse, setGeneratorCourse] = useState<LibraryCatalogItem | SyncedOfflineCourse | null>(null);
  const [genDifficulty, setGenDifficulty] = useState<'beginner' | 'intermediate' | 'advanced'>('intermediate');
  const [genCount, setGenCount] = useState<number>(15);
  const [genTimeLimit, setGenTimeLimit] = useState<number>(20);
  const [genMode, setGenMode] = useState<'offline_engine' | 'ai'>('offline_engine');
  const [isGeneratingTest, setIsGeneratingTest] = useState(false);

  // Active CBT test runner state
  const [activeTest, setActiveTest] = useState<OfflineCourseTest | null>(null);
  const [runnerSection, setRunnerSection] = useState<'A' | 'B' | 'C'>('A');
  const [currentMcqIndex, setCurrentMcqIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number | string>>({});
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [testStartedAt, setTestStartedAt] = useState<number>(0);
  const [submittedResult, setSubmittedResult] = useState<{
    score: number;
    total: number;
    percentage: number;
    timeTakenSeconds: number;
  } | null>(null);

  const syncedMap = useMemo(
    () => new Map(syncedCourses.map((c) => [c.id, c])),
    [syncedCourses]
  );

  const testsByCourseId = useMemo(() => {
    const map = new Map<string, OfflineCourseTest[]>();
    for (const test of offlineTests) {
      const list = map.get(test.courseId) || [];
      list.push(test);
      map.set(test.courseId, list);
    }
    return map;
  }, [offlineTests]);

  // Only course rep uploaded course_materials (and user local course uploads)
  const courseMaterials = useMemo(() => {
    const map = new Map<string, LibraryCatalogItem>();
    for (const item of catalog) {
      if (item.source === 'course_material') {
        map.set(item.id, item);
      }
    }
    for (const local of syncedCourses) {
      if (local.source === 'course_material' || local.source === 'local_upload') {
        if (!map.has(local.id)) {
          map.set(local.id, local);
        }
      }
    }
    return Array.from(map.values());
  }, [catalog, syncedCourses]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    for (const c of courseMaterials) {
      if (c.department) set.add(c.department);
    }
    return Array.from(set).sort();
  }, [courseMaterials]);

  const filteredCourses = useMemo(() => {
    return courseMaterials.filter((course) => {
      const isSynced = syncedMap.has(course.id);
      if (syncFilter === 'synced' && !isSynced) return false;
      if (syncFilter === 'not_synced' && isSynced) return false;
      if (departmentFilter !== 'all' && course.department !== departmentFilter) return false;
      if (levelFilter !== 'all') {
        const levelDigit = levelFilter.charAt(0);
        const courseText = `${course.course_title || ''} ${course.course_code || ''}`.toLowerCase();
        const matchesExplicitLevel = courseText.includes(levelFilter.toLowerCase());
        const matchesCodeDigit = new RegExp(`\\b[a-z]{2,4}\\s*${levelDigit}\\d{2}\\b`, 'i').test(
          course.course_code || ''
        );
        if (!matchesExplicitLevel && !matchesCodeDigit) return false;
      }

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const hay = [
          course.title,
          course.course_name,
          course.course_code,
          course.course_title,
          course.institution,
          course.department,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [courseMaterials, syncedMap, syncFilter, departmentFilter, levelFilter, searchTerm]);

  const unsyncedCourses = useMemo(
    () => courseMaterials.filter((c) => !syncedMap.has(c.id) || !(testsByCourseId.get(c.id)?.length)),
    [courseMaterials, syncedMap, testsByCourseId]
  );

  // Study outline + PDF blob URL
  const studyOutline = useMemo(() => {
    if (!studyingCourse) return null;
    return OfflineCourseTestService.buildStudyOutline(
      studyingCourse.file_content || '',
      studyingCourse.course_name || studyingCourse.title
    );
  }, [studyingCourse]);

  const studyBlob = studyingCourse?.fileBlob;
  const studyObjectUrl = useMemo(() => {
    if (!studyBlob) return null;
    return URL.createObjectURL(studyBlob);
  }, [studyBlob]);

  useEffect(() => {
    return () => {
      if (studyObjectUrl) URL.revokeObjectURL(studyObjectUrl);
    };
  }, [studyObjectUrl]);

  // Test Runner actions
  const launchTestRunner = useCallback((test: OfflineCourseTest) => {
    setStudyingCourse(null);
    setActiveTest(test);
    setRunnerSection(
      test.sections.sectionA.length > 0
        ? 'A'
        : test.sections.sectionB.length > 0
          ? 'B'
          : 'C'
    );
    setCurrentMcqIndex(0);
    setAnswers({});
    setSubmittedResult(null);
    setTimeRemaining((test.timeLimitMinutes || 20) * 60);
    setTestStartedAt(Date.now());
  }, []);

  useEffect(() => {
    const state = location.state as { launchTestId?: string } | null;
    if (!state?.launchTestId) return;

    OfflineLibraryService.getOfflineTestById(state.launchTestId).then((found) => {
      if (found) {
        launchTestRunner(found);
      }
    });
    window.history.replaceState({}, document.title);
  }, [location.state, launchTestRunner]);

  const handleSubmitTest = useCallback(async () => {
    if (!activeTest || submittedResult) return;

    const mcqs = activeTest.sections.sectionA;
    let correct = 0;
    for (const q of mcqs) {
      if (answers[`A-${q.id}`] === q.correctAnswer) {
        correct++;
      }
    }

    const total = mcqs.length;
    const percentage = total > 0 ? Math.round((correct / total) * 100) : 0;
    const elapsedSeconds = Math.max(1, Math.round((Date.now() - testStartedAt) / 1000));

    setSubmittedResult({
      score: correct,
      total,
      percentage,
      timeTakenSeconds: elapsedSeconds,
    });

    const attempt: OfflineTestAttempt = {
      id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      testId: activeTest.id,
      courseId: activeTest.courseId,
      courseCode: activeTest.course_code,
      courseName: activeTest.course_name,
      score: correct,
      totalQuestions: total,
      percentage,
      timeTakenSeconds: elapsedSeconds,
      answers,
      completedAt: new Date().toISOString(),
      syncStatus: 'pending',
    };

    await recordOfflineAttempt(attempt);
    addQuizCompletion(`offline-${activeTest.id}`, percentage);
    if (isOnline) {
      void syncPendingAttempts();
    }
    toast.success(`Test submitted! Score: ${correct}/${total} (${percentage}%)`);
  }, [activeTest, submittedResult, answers, testStartedAt, recordOfflineAttempt, addQuizCompletion, isOnline, syncPendingAttempts]);

  // Countdown timer for active CBT test
  useEffect(() => {
    if (!activeTest || submittedResult) return;

    const interval = setInterval(() => {
      setTimeRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          handleSubmitTest();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [activeTest, submittedResult, handleSubmitTest]);

  const handleOpenCourseStudy = async (course: LibraryCatalogItem) => {
    let synced = syncedMap.get(course.id);
    if (!synced) {
      if (!isOnline) {
        await syncSingleCourse(course);
        return;
      }
      const downloaded = await syncSingleCourse(course);
      if (!downloaded) return;
      synced = downloaded;
    }

    setActiveModuleIndex(0);
    setShowPdfPreview(false);
    setStudyingCourse(synced);
  };

  const handleQuickTakeTest = async (course: LibraryCatalogItem) => {
    const existing = testsByCourseId.get(course.id);
    if (existing && existing.length > 0) {
      launchTestRunner(existing[0]);
      return;
    }

    let targetCourse: LibraryCatalogItem | SyncedOfflineCourse = syncedMap.get(course.id) || course;
    if (!targetCourse.file_content && isOnline) {
      const synced = await syncSingleCourse(course);
      if (synced) targetCourse = synced;
    }

    setGeneratorCourse(targetCourse);
    setGenMode(isOnline ? 'ai' : 'offline_engine');
  };

  const handleConfirmGenerateTest = async () => {
    if (!generatorCourse) return;
    setIsGeneratingTest(true);
    try {
      const test = await generateOfflineTestForCourse({
        course: generatorCourse,
        difficulty: genDifficulty,
        mcqCount: genCount,
        timeLimitMinutes: genTimeLimit,
        preferAI: genMode === 'ai' && isOnline,
      });

      if (test) {
        setGeneratorCourse(null);
        launchTestRunner(test);
      }
    } finally {
      setIsGeneratingTest(false);
    }
  };

  const pendingSyncAttempts = offlineAttempts.filter((a) => a.syncStatus === 'pending').length;

  // ==========================
  // ACTIVE TEST RUNNER VIEW
  // ==========================
  if (activeTest) {
    const mcqs = activeTest.sections.sectionA;
    const shortAnswers = activeTest.sections.sectionB;
    const essays = activeTest.sections.sectionC;
    const currentQ = mcqs[currentMcqIndex];
    const answeredMcqs = mcqs.filter((q) => answers[`A-${q.id}`] !== undefined).length;

    return (
      <div className="container mx-auto px-4 py-6 max-w-5xl space-y-6">
        <OfflineDataRewardCard
          page="offline-courses"
          activityType="testing"
          courseId={activeTest.courseId}
          courseCode={activeTest.course_code}
          isOnline={isOnline}
        />

        {/* Top Exam Bar */}
        <div className="sticky top-14 z-30 bg-background/95 backdrop-blur border rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setActiveTest(null)}
              aria-label="Exit test"
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Badge variant="secondary">{activeTest.course_code}</Badge>
                <Badge variant="outline" className="text-xs">
                  {activeTest.generationSource === 'ai' ? 'AI Cached Offline' : 'On-Device Offline'}
                </Badge>
              </div>
              <h1 className="font-bold text-base sm:text-lg truncate mt-0.5">
                {activeTest.course_name}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 justify-between sm:justify-end">
            {!submittedResult ? (
              <>
                <div
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-mono font-semibold text-sm ${
                    timeRemaining <= 120
                      ? 'bg-destructive/10 text-destructive'
                      : 'bg-primary/10 text-primary'
                  }`}
                >
                  <Clock className="h-4 w-4" />
                  {formatClock(timeRemaining)}
                </div>
                <Button onClick={handleSubmitTest} className="bg-veno-primary hover:bg-veno-primary/90 text-white">
                  Submit Test
                </Button>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <Button variant="outline" onClick={() => launchTestRunner(activeTest)}>
                  <RefreshCw className="h-4 w-4 mr-1.5" />
                  Retake
                </Button>
                <Button onClick={() => setActiveTest(null)}>Done</Button>
              </div>
            )}
          </div>
        </div>

        {/* Result Banner */}
        {submittedResult && (
          <Card className="border-green-500/40 bg-green-500/5">
            <CardContent className="p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="space-y-1 text-center sm:text-left">
                <h2 className="text-2xl font-bold">
                  Score: {submittedResult.score}/{submittedResult.total} ({submittedResult.percentage}%)
                </h2>
                <p className="text-sm text-muted-foreground">
                  Completed in {formatClock(submittedResult.timeTakenSeconds)} • Saved offline
                  {isOnline ? ' & queued for sync' : ' (will sync when online)'}
                </p>
              </div>
              <Badge
                className={`text-sm px-3 py-1 ${
                  submittedResult.percentage >= 50
                    ? 'bg-green-600 text-white'
                    : 'bg-amber-500 text-white'
                }`}
              >
                {submittedResult.percentage >= 70
                  ? 'Excellent'
                  : submittedResult.percentage >= 50
                    ? 'Passed'
                    : 'Keep Practicing'}
              </Badge>
            </CardContent>
          </Card>
        )}

        {/* Section Switcher */}
        <Tabs value={runnerSection} onValueChange={(v) => setRunnerSection(v as 'A' | 'B' | 'C')}>
          <TabsList className="grid grid-cols-3 w-full max-w-md">
            <TabsTrigger value="A" disabled={mcqs.length === 0}>
              MCQ ({answeredMcqs}/{mcqs.length})
            </TabsTrigger>
            <TabsTrigger value="B" disabled={shortAnswers.length === 0}>
              Short ({shortAnswers.length})
            </TabsTrigger>
            <TabsTrigger value="C" disabled={essays.length === 0}>
              Essay ({essays.length})
            </TabsTrigger>
          </TabsList>

          {/* MCQ Section */}
          <TabsContent value="A" className="mt-4">
            {!submittedResult && currentQ ? (
              <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
                <Card className="lg:col-span-3">
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardDescription>
                        Question {currentMcqIndex + 1} of {mcqs.length}
                      </CardDescription>
                      <Badge variant="outline" className="capitalize">
                        {activeTest.difficulty}
                      </Badge>
                    </div>
                    <CardTitle className="text-base sm:text-lg leading-relaxed pt-2 font-medium">
                      <LaTeXText>{currentQ.question}</LaTeXText>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {currentQ.options.map((opt, idx) => {
                      const selected = answers[`A-${currentQ.id}`] === idx;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() =>
                            setAnswers((prev) => ({ ...prev, [`A-${currentQ.id}`]: idx }))
                          }
                          className={`w-full text-left p-3.5 rounded-lg border flex items-start gap-3 transition-colors ${
                            selected
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'bg-background hover:bg-accent border-border'
                          }`}
                        >
                          <span className="font-bold min-w-[20px]">
                            {String.fromCharCode(65 + idx)}.
                          </span>
                          <span className="flex-1 text-sm sm:text-base">
                            <LaTeXText>{opt}</LaTeXText>
                          </span>
                        </button>
                      );
                    })}

                    <div className="flex justify-between pt-4">
                      <Button
                        variant="outline"
                        disabled={currentMcqIndex === 0}
                        onClick={() => setCurrentMcqIndex((i) => Math.max(0, i - 1))}
                      >
                        Previous
                      </Button>
                      {currentMcqIndex < mcqs.length - 1 ? (
                        <Button
                          onClick={() =>
                            setCurrentMcqIndex((i) => Math.min(mcqs.length - 1, i + 1))
                          }
                        >
                          Next
                        </Button>
                      ) : (
                        <Button
                          onClick={handleSubmitTest}
                          className="bg-veno-primary hover:bg-veno-primary/90 text-white"
                        >
                          Submit Test
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* Question Grid */}
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm">Question Navigator</CardTitle>
                    <CardDescription className="text-xs">
                      {answeredMcqs} of {mcqs.length} answered
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-5 gap-2">
                      {mcqs.map((q, idx) => {
                        const isAnswered = answers[`A-${q.id}`] !== undefined;
                        const isCurrent = idx === currentMcqIndex;
                        return (
                          <button
                            key={q.id}
                            type="button"
                            onClick={() => setCurrentMcqIndex(idx)}
                            className={`h-9 rounded-md text-xs font-semibold border transition-colors ${
                              isCurrent
                                ? 'ring-2 ring-primary border-primary'
                                : isAnswered
                                  ? 'bg-green-600 text-white border-green-600'
                                  : 'bg-muted/40 hover:bg-muted'
                            }`}
                          >
                            {idx + 1}
                          </button>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              </div>
            ) : (
              /* Review all MCQs after submission */
              <div className="space-y-4">
                {mcqs.map((q, idx) => {
                  const chosen = answers[`A-${q.id}`];
                  const isCorrect = chosen === q.correctAnswer;
                  return (
                    <Card
                      key={q.id}
                      className={
                        isCorrect
                          ? 'border-green-500/40'
                          : 'border-destructive/40'
                      }
                    >
                      <CardContent className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-medium text-sm sm:text-base">
                            <span className="font-bold mr-2">{idx + 1}.</span>
                            <LaTeXText>{q.question}</LaTeXText>
                          </div>
                          <Badge variant={isCorrect ? 'default' : 'destructive'}>
                            {isCorrect ? 'Correct' : 'Wrong'}
                          </Badge>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {q.options.map((opt, optIdx) => {
                            const isRightOpt = optIdx === q.correctAnswer;
                            const isPickedWrong = chosen === optIdx && !isRightOpt;
                            return (
                              <div
                                key={optIdx}
                                className={`p-2.5 rounded-md border text-sm flex items-center gap-2 ${
                                  isRightOpt
                                    ? 'bg-green-500/15 border-green-500 text-green-800 dark:text-green-200'
                                    : isPickedWrong
                                      ? 'bg-destructive/15 border-destructive text-destructive'
                                      : 'bg-muted/20'
                                }`}
                              >
                                <span className="font-semibold">
                                  {String.fromCharCode(65 + optIdx)}.
                                </span>
                                <span className="flex-1">
                                  <LaTeXText>{opt}</LaTeXText>
                                </span>
                                {isRightOpt && <Check className="h-4 w-4 text-green-600" />}
                                {isPickedWrong && <X className="h-4 w-4 text-destructive" />}
                              </div>
                            );
                          })}
                        </div>
                        {q.explanation && (
                          <div className="p-3 rounded-md bg-muted/40 text-xs sm:text-sm text-muted-foreground">
                            <strong className="text-foreground">Reference:</strong> {q.explanation}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* Short Answer Section */}
          <TabsContent value="B" className="mt-4 space-y-4">
            {shortAnswers.map((q, idx) => (
              <Card key={q.id}>
                <CardContent className="p-4 space-y-3">
                  <p className="font-medium text-sm sm:text-base">
                    <span className="font-bold text-primary mr-2">{idx + 1}.</span>
                    <LaTeXText>{q.question}</LaTeXText>
                  </p>
                  <textarea
                    className="w-full min-h-[90px] p-3 border rounded-lg bg-background text-sm"
                    placeholder="Type your short answer..."
                    value={String(answers[`B-${q.id}`] || '')}
                    onChange={(e) =>
                      setAnswers((prev) => ({ ...prev, [`B-${q.id}`]: e.target.value }))
                    }
                    disabled={Boolean(submittedResult)}
                  />
                  {submittedResult && q.expectedAnswer && (
                    <div className="p-3 rounded-lg bg-muted/50 text-sm">
                      <p className="font-semibold text-xs text-muted-foreground mb-1">
                        Expected Answer / Course Material Reference:
                      </p>
                      <p>{q.expectedAnswer}</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </TabsContent>

          {/* Essay Section */}
          <TabsContent value="C" className="mt-4 space-y-4">
            {essays.map((q, idx) => (
              <Card key={q.id}>
                <CardContent className="p-4 space-y-3">
                  <p className="font-medium text-sm sm:text-base">
                    <span className="font-bold text-primary mr-2">{idx + 1}.</span>
                    <LaTeXText>{q.question}</LaTeXText>
                  </p>
                  <textarea
                    className="w-full min-h-[140px] p-3 border rounded-lg bg-background text-sm"
                    placeholder="Write your essay response..."
                    value={String(answers[`C-${q.id}`] || '')}
                    onChange={(e) =>
                      setAnswers((prev) => ({ ...prev, [`C-${q.id}`]: e.target.value }))
                    }
                    disabled={Boolean(submittedResult)}
                  />
                  {submittedResult && q.keyPoints && (
                    <div className="p-3 rounded-lg bg-muted/50 text-sm">
                      <p className="font-semibold text-xs text-muted-foreground mb-1">
                        Key Points from Course Material:
                      </p>
                      <p>{q.keyPoints}</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </TabsContent>
        </Tabs>
      </div>
    );
  }

  // ==========================
  // COURSE STUDY MODE VIEW
  // ==========================
  if (studyingCourse && studyOutline) {
    const sections = studyOutline.sections;
    const currentSection = sections[activeModuleIndex];
    const isPdf =
      studyingCourse.mimeType?.includes('pdf') ||
      studyingCourse.fileName?.toLowerCase().endsWith('.pdf') ||
      studyingCourse.file_url?.toLowerCase().endsWith('.pdf');

    return (
      <div className="container mx-auto px-4 py-6 max-w-5xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4">
          <div className="flex items-center gap-3 min-w-0">
            <Button variant="ghost" size="icon" onClick={() => setStudyingCourse(null)}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                {studyingCourse.course_code && (
                  <Badge variant="secondary">{studyingCourse.course_code}</Badge>
                )}
                <Badge className="bg-green-600 text-white">Offline Course</Badge>
                {studyOutline.estimatedMinutes > 0 && (
                  <Badge variant="outline">~{studyOutline.estimatedMinutes} min read</Badge>
                )}
              </div>
              <h1 className="text-xl sm:text-2xl font-bold truncate">
                {studyingCourse.course_name || studyingCourse.title}
              </h1>
              <p className="text-sm text-muted-foreground truncate">
                {studyingCourse.course_title}
                {studyingCourse.institution ? ` • ${studyingCourse.institution}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {studyObjectUrl && isPdf && (
              <Button variant="outline" size="sm" onClick={() => setShowPdfPreview(!showPdfPreview)}>
                <FileText className="h-4 w-4 mr-1.5" />
                {showPdfPreview ? 'Study Modules' : 'View PDF'}
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => downloadOfflineFile(studyingCourse)}>
              <Download className="h-4 w-4 mr-1.5" />
              Save File
            </Button>
            <Button
              size="sm"
              className="bg-veno-primary hover:bg-veno-primary/90 text-white"
              onClick={() => handleQuickTakeTest(studyingCourse)}
            >
              <GraduationCap className="h-4 w-4 mr-1.5" />
              Take Offline Test
            </Button>
          </div>
        </div>

        {/* Reading Progress Bar */}
        <OfflineDataRewardCard
          page="offline-courses"
          activityType="reading"
          courseId={studyingCourse.id}
          courseCode={studyingCourse.course_code}
          isOnline={isOnline}
        />

        <Card>
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-1">
              <span className="text-sm font-medium whitespace-nowrap">
                Course Progress: {studyingCourse.readingProgress ?? 0}%
              </span>
              <Slider
                value={[studyingCourse.readingProgress ?? 0]}
                max={100}
                step={5}
                onValueChange={([val]) => {
                  setStudyingCourse((prev) => (prev ? { ...prev, readingProgress: val } : null));
                  updateReadingProgress(studyingCourse.id, val);
                }}
                className="max-w-xs"
              />
            </div>
            {studyOutline.keyTerms.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {studyOutline.keyTerms.slice(0, 6).map((term) => (
                  <Badge key={term} variant="outline" className="text-xs">
                    {term}
                  </Badge>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {showPdfPreview && studyObjectUrl ? (
          <iframe
            src={studyObjectUrl}
            title={studyingCourse.title}
            className="w-full h-[70vh] rounded-lg border bg-white"
          />
        ) : sections.length > 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
            {/* Module Sidebar */}
            <Card className="h-fit">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Layers className="h-4 w-4 text-primary" />
                  Course Modules ({sections.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {sections.map((sec, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setActiveModuleIndex(idx);
                      const pct = Math.round(((idx + 1) / sections.length) * 100);
                      if (pct > (studyingCourse.readingProgress ?? 0)) {
                        setStudyingCourse((prev) =>
                          prev ? { ...prev, readingProgress: pct } : null
                        );
                        updateReadingProgress(studyingCourse.id, pct);
                      }
                    }}
                    className={`w-full text-left px-3 py-2 rounded-md text-xs sm:text-sm transition-colors ${
                      idx === activeModuleIndex
                        ? 'bg-primary text-primary-foreground font-medium'
                        : 'hover:bg-accent text-muted-foreground'
                    }`}
                  >
                    {sec.title}
                  </button>
                ))}
              </CardContent>
            </Card>

            {/* Module Reader */}
            <Card className="lg:col-span-3">
              <CardHeader>
                <CardDescription>
                  Module {activeModuleIndex + 1} of {sections.length}
                </CardDescription>
                <CardTitle>{currentSection?.title}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="prose prose-sm sm:prose max-w-none dark:prose-invert whitespace-pre-wrap leading-relaxed text-sm sm:text-base">
                  {currentSection?.content}
                </div>

                <div className="flex flex-wrap justify-between gap-3 pt-4 border-t">
                  <Button
                    variant="outline"
                    disabled={activeModuleIndex === 0}
                    onClick={() => setActiveModuleIndex((i) => Math.max(0, i - 1))}
                  >
                    Previous Module
                  </Button>
                  {activeModuleIndex < sections.length - 1 ? (
                    <Button
                      onClick={() => {
                        const next = activeModuleIndex + 1;
                        setActiveModuleIndex(next);
                        const pct = Math.round(((next + 1) / sections.length) * 100);
                        setStudyingCourse((prev) =>
                          prev ? { ...prev, readingProgress: pct } : null
                        );
                        updateReadingProgress(studyingCourse.id, pct);
                      }}
                    >
                      Next Module
                    </Button>
                  ) : (
                    <Button
                      className="bg-veno-primary hover:bg-veno-primary/90 text-white"
                      onClick={() => handleQuickTakeTest(studyingCourse)}
                    >
                      <GraduationCap className="h-4 w-4 mr-2" />
                      Completed! Take Offline Test
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        ) : (
          <Card>
            <CardContent className="py-10 text-center space-y-4">
              <FileText className="h-12 w-12 mx-auto text-muted-foreground opacity-40" />
              <div>
                <h3 className="font-semibold">PDF / Document Cached Offline</h3>
                <p className="text-sm text-muted-foreground mt-1">
                  This course material did not have extracted text stored, so you can open or save the cached file directly.
                </p>
              </div>
              {studyObjectUrl && isPdf && (
                <Button onClick={() => setShowPdfPreview(true)}>Open Cached PDF</Button>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    );
  }

  // ==========================
  // MAIN HUB VIEW
  // ==========================
  return (
    <div className="container mx-auto px-4 py-6 max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <div className="flex items-center gap-2.5 mb-1">
            <Button variant="ghost" size="icon" onClick={() => navigate('/cbt')} className="-ml-2">
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <h1 className="text-2xl md:text-3xl font-bold">Offline Courses & Tests</h1>
            <Badge
              variant="outline"
              className={
                isOnline
                  ? 'border-green-500/40 text-green-600 dark:text-green-400 bg-green-500/10'
                  : 'border-amber-500/40 text-amber-600 dark:text-amber-400 bg-amber-500/10'
              }
            >
              {isOnline ? (
                <>
                  <Wifi className="h-3.5 w-3.5 mr-1" /> Online
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5 mr-1" /> Offline Mode
                </>
              )}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Study course reps&apos; uploaded course materials and take timed CBT tests offline.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 w-full md:w-auto">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/cbt/library')}
            className="flex-1 md:flex-initial"
          >
            <BookOpen className="h-4 w-4 mr-1.5" />
            Offline Library
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => refreshLibrary({ runAutoSync: true, silent: false })}
            disabled={!isOnline || isSyncingAll}
            className="flex-1 md:flex-initial"
          >
            <RefreshCw className="h-4 w-4 mr-1.5" />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => syncCoursesBatch(unsyncedCourses, true)}
            disabled={isSyncingAll || unsyncedCourses.length === 0}
            className="flex-1 md:flex-initial bg-veno-primary hover:bg-veno-primary/90 text-white"
          >
            {isSyncingAll ? (
              <>
                <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                Syncing All...
              </>
            ) : (
              <>
                <CloudDownload className="h-4 w-4 mr-1.5" />
                Sync All Courses + Tests ({unsyncedCourses.length})
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Course Rep Materials</p>
            <p className="text-2xl font-bold mt-1">{courseMaterials.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Synced Offline Courses</p>
            <p className="text-2xl font-bold mt-1 text-green-600 dark:text-green-400">
              {courseMaterials.filter((c) => syncedMap.has(c.id)).length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Ready Offline Tests</p>
            <p className="text-2xl font-bold mt-1 text-primary">{offlineTests.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Offline Attempts</p>
            <p className="text-2xl font-bold mt-1">
              {offlineAttempts.length}
              {pendingSyncAttempts > 0 && (
                <span className="text-xs font-normal text-amber-600 ml-1.5">
                  ({pendingSyncAttempts} pending sync)
                </span>
              )}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Offline Study Network Data Reward (500 MB / hour) */}
      <OfflineDataRewardCard
        page="offline-courses"
        activityType="reading"
        isOnline={isOnline}
      />

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid grid-cols-3 w-full max-w-lg">
          <TabsTrigger value="courses">
            Courses ({courseMaterials.length})
          </TabsTrigger>
          <TabsTrigger value="tests">
            Offline Tests ({offlineTests.length})
          </TabsTrigger>
          <TabsTrigger value="results">
            Results ({offlineAttempts.length})
          </TabsTrigger>
        </TabsList>

        {/* COURSES TAB */}
        <TabsContent value="courses" className="space-y-4 mt-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search course materials by code (e.g. CSC101), name, or department..."
                className="pl-9"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <Select value={departmentFilter} onValueChange={setDepartmentFilter}>
              <SelectTrigger className="w-full sm:w-[190px]">
                <SelectValue placeholder="Department" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Departments</SelectItem>
                {departments.map((dept) => (
                  <SelectItem key={dept} value={dept}>
                    {dept}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={levelFilter} onValueChange={setLevelFilter}>
              <SelectTrigger className="w-full sm:w-[155px]">
                <SelectValue placeholder="Level" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Levels</SelectItem>
                <SelectItem value="100 Level">100 Level</SelectItem>
                <SelectItem value="200 Level">200 Level</SelectItem>
                <SelectItem value="300 Level">300 Level</SelectItem>
                <SelectItem value="400 Level">400 Level</SelectItem>
              </SelectContent>
            </Select>
            <Select value={syncFilter} onValueChange={setSyncFilter}>
              <SelectTrigger className="w-full sm:w-[170px]">
                <SelectValue placeholder="Sync Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Courses</SelectItem>
                <SelectItem value="synced">Offline Ready</SelectItem>
                <SelectItem value="not_synced">Not Synced</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {isLoading ? (
            <Card>
              <CardContent className="py-12 flex flex-col items-center gap-3">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
                <p className="text-sm text-muted-foreground">Loading course materials...</p>
              </CardContent>
            </Card>
          ) : filteredCourses.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center space-y-3">
                <BookOpen className="h-12 w-12 mx-auto text-muted-foreground opacity-30" />
                <h3 className="text-lg font-medium">No course materials found</h3>
                <p className="text-sm text-muted-foreground max-w-md mx-auto">
                  Course materials uploaded by course reps/admins appear here automatically. You can also upload your own study file in the Offline Library.
                </p>
                <Button variant="outline" onClick={() => navigate('/cbt/library')}>
                  Go to Offline Library
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredCourses.map((course) => {
                const synced = syncedMap.get(course.id);
                const courseTests = testsByCourseId.get(course.id) || [];
                const activeSync = activeSyncMap[course.id];

                return (
                  <motion.div
                    key={course.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                  >
                    <Card
                      className={`h-full flex flex-col justify-between ${
                        synced ? 'border-green-500/30 bg-green-500/[0.02]' : ''
                      }`}
                    >
                      <CardHeader className="pb-3">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          {course.course_code && (
                            <Badge variant="secondary">{course.course_code}</Badge>
                          )}
                          {course.department && (
                            <Badge variant="outline" className="text-xs">
                              {course.department}
                            </Badge>
                          )}
                          {synced && (
                            <Badge className="bg-green-600 hover:bg-green-600 text-white text-xs">
                              <CheckCircle2 className="h-3 w-3 mr-1" />
                              Course Offline
                            </Badge>
                          )}
                          {courseTests.length > 0 && (
                            <Badge className="bg-primary/15 text-primary hover:bg-primary/15 text-xs">
                              {courseTests.length} Offline Test{courseTests.length > 1 ? 's' : ''}
                            </Badge>
                          )}
                        </div>
                        <CardTitle className="text-base sm:text-lg">
                          {course.course_name || course.title}
                        </CardTitle>
                        <CardDescription className="text-xs sm:text-sm">
                          {course.course_title}
                          {course.institution ? ` • ${course.institution}` : ''}
                        </CardDescription>
                      </CardHeader>

                      <CardContent className="space-y-3 pt-0">
                        {activeSync && (
                          <div className="space-y-1">
                            <p className="text-xs text-muted-foreground">Syncing course & test...</p>
                            <Progress value={activeSync.progress} className="h-1.5" />
                          </div>
                        )}

                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleOpenCourseStudy(course)}
                            disabled={Boolean(activeSync)}
                          >
                            <BookOpen className="h-3.5 w-3.5 mr-1.5" />
                            Study Course
                          </Button>

                          <Button
                            size="sm"
                            className="bg-veno-primary hover:bg-veno-primary/90 text-white"
                            onClick={() => handleQuickTakeTest(course)}
                            disabled={Boolean(activeSync)}
                          >
                            <GraduationCap className="h-3.5 w-3.5 mr-1.5" />
                            {courseTests.length > 0 ? 'Take Offline Test' : 'Build Offline Test'}
                          </Button>

                          {(!synced || courseTests.length === 0) && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => syncCourseWithTest(course, { preferAI: isOnline })}
                              disabled={Boolean(activeSync)}
                            >
                              <CloudDownload className="h-3.5 w-3.5 mr-1.5" />
                              Sync Both
                            </Button>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  </motion.div>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* OFFLINE TESTS TAB */}
        <TabsContent value="tests" className="space-y-4 mt-4">
          {offlineTests.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center space-y-3">
                <GraduationCap className="h-12 w-12 mx-auto text-muted-foreground opacity-30" />
                <h3 className="text-lg font-medium">No offline tests cached yet</h3>
                <p className="text-sm text-muted-foreground max-w-md mx-auto">
                  Select any course rep material from the Courses tab and click &ldquo;Build Offline Test&rdquo; or &ldquo;Sync All Courses + Tests&rdquo;.
                </p>
                <Button onClick={() => setActiveTab('courses')}>Browse Course Materials</Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {offlineTests.map((test) => {
                const totalQ =
                  test.sections.sectionA.length +
                  test.sections.sectionB.length +
                  test.sections.sectionC.length;

                return (
                  <Card key={test.id}>
                    <CardHeader className="pb-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="secondary">{test.course_code}</Badge>
                          <Badge variant="outline" className="capitalize">
                            {test.difficulty}
                          </Badge>
                          <Badge
                            className={
                              test.generationSource === 'ai'
                                ? 'bg-purple-600 text-white text-xs'
                                : 'bg-emerald-600 text-white text-xs'
                            }
                          >
                            {test.generationSource === 'ai' ? 'AI Cached' : 'Offline Engine'}
                          </Badge>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive hover:text-destructive"
                          onClick={() => deleteOfflineTest(test.id)}
                          title="Delete offline test"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      <CardTitle className="text-base sm:text-lg pt-1">{test.course_name}</CardTitle>
                      <CardDescription className="text-xs">
                        {test.sections.sectionA.length} MCQs
                        {test.sections.sectionB.length > 0
                          ? ` • ${test.sections.sectionB.length} Short Answer`
                          : ''}
                        {test.sections.sectionC.length > 0
                          ? ` • ${test.sections.sectionC.length} Essay`
                          : ''}{' '}
                        • {test.timeLimitMinutes} min ({totalQ} total)
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="pt-0 flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        className="bg-veno-primary hover:bg-veno-primary/90 text-white"
                        onClick={() => launchTestRunner(test)}
                      >
                        <Play className="h-3.5 w-3.5 mr-1.5" />
                        Start Timed Test
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const course =
                            syncedMap.get(test.courseId) ||
                            courseMaterials.find((c) => c.id === test.courseId);
                          if (course) {
                            setGeneratorCourse(course);
                            setGenMode(isOnline ? 'ai' : 'offline_engine');
                          }
                        }}
                      >
                        <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                        New Variant
                      </Button>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* OFFLINE RESULTS TAB */}
        <TabsContent value="results" className="space-y-4 mt-4">
          {pendingSyncAttempts > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg border bg-muted/40">
              <p className="text-sm">
                You have <strong>{pendingSyncAttempts}</strong> offline test attempt(s) waiting to sync to your account.
              </p>
              <Button size="sm" onClick={syncPendingAttempts} disabled={!isOnline}>
                <RefreshCw className="h-4 w-4 mr-1.5" />
                Sync Results Now
              </Button>
            </div>
          )}

          {offlineAttempts.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center space-y-3">
                <History className="h-12 w-12 mx-auto text-muted-foreground opacity-30" />
                <h3 className="text-lg font-medium">No offline test attempts yet</h3>
                <p className="text-sm text-muted-foreground">
                  Complete any offline course test to track your scores here.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {offlineAttempts.map((attempt) => (
                <Card key={attempt.id}>
                  <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <Badge variant="secondary">{attempt.courseCode}</Badge>
                        <Badge
                          variant={attempt.syncStatus === 'synced' ? 'default' : 'outline'}
                          className={
                            attempt.syncStatus === 'synced'
                              ? 'bg-green-600 text-white'
                              : 'border-amber-500 text-amber-600'
                          }
                        >
                          {attempt.syncStatus === 'synced' ? 'Synced' : 'Pending Sync'}
                        </Badge>
                      </div>
                      <h4 className="font-semibold text-sm sm:text-base">{attempt.courseName}</h4>
                      <p className="text-xs text-muted-foreground">
                        {new Date(attempt.completedAt).toLocaleString()} • Duration:{' '}
                        {formatClock(attempt.timeTakenSeconds)}
                      </p>
                    </div>
                    <div className="text-left sm:text-right">
                      <p className="text-xl font-bold">
                        {attempt.score}/{attempt.totalQuestions}
                      </p>
                      <p className="text-xs text-muted-foreground">{attempt.percentage}% score</p>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Generate Offline Test Modal */}
      <Dialog
        open={Boolean(generatorCourse)}
        onOpenChange={(open) => !open && !isGeneratingTest && setGeneratorCourse(null)}
      >
        <DialogContent className="sm:max-w-md">
          {generatorCourse && (
            <>
              <DialogHeader>
                <DialogTitle>Build Offline Course Test</DialogTitle>
                <DialogDescription>
                  Generate an offline CBT practice test from{' '}
                  <strong>
                    {generatorCourse.course_code || ''} {generatorCourse.course_name || generatorCourse.title}
                  </strong>
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div className="space-y-1.5">
                  <Label>Generation Mode</Label>
                  <Select
                    value={genMode}
                    onValueChange={(v) => setGenMode(v as 'offline_engine' | 'ai')}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="offline_engine">
                        On-Device Offline Engine (Works Without Internet)
                      </SelectItem>
                      <SelectItem value="ai" disabled={!isOnline}>
                        AI Question Generator + Save Offline {!isOnline ? '(Requires Internet)' : ''}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Difficulty</Label>
                    <Select
                      value={genDifficulty}
                      onValueChange={(v) =>
                        setGenDifficulty(v as 'beginner' | 'intermediate' | 'advanced')
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="beginner">Beginner</SelectItem>
                        <SelectItem value="intermediate">Intermediate</SelectItem>
                        <SelectItem value="advanced">Advanced</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Time Limit</Label>
                    <Select
                      value={String(genTimeLimit)}
                      onValueChange={(v) => setGenTimeLimit(Number(v))}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="10">10 minutes</SelectItem>
                        <SelectItem value="15">15 minutes</SelectItem>
                        <SelectItem value="20">20 minutes</SelectItem>
                        <SelectItem value="30">30 minutes</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {genMode === 'offline_engine' && (
                  <div className="space-y-1.5">
                    <Label>MCQ Questions Target</Label>
                    <Select value={String(genCount)} onValueChange={(v) => setGenCount(Number(v))}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="10">10 MCQs + Short/Essay</SelectItem>
                        <SelectItem value="15">15 MCQs + Short/Essay</SelectItem>
                        <SelectItem value="20">20 MCQs + Short/Essay</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>

              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setGeneratorCourse(null)}
                  disabled={isGeneratingTest}
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleConfirmGenerateTest}
                  disabled={isGeneratingTest}
                  className="bg-veno-primary hover:bg-veno-primary/90 text-white"
                >
                  {isGeneratingTest ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Building Test...
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4 mr-2" />
                      Build & Start Test
                    </>
                  )}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default OfflineCourses;
