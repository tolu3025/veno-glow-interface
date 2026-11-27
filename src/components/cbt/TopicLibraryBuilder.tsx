import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Check,
  Database,
  Download,
  Eye,
  FileText,
  GraduationCap,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  CachedBankQuestion,
  LibraryCatalogItem,
  OfflineLibraryService,
  TopicOfflineLibrary,
} from '@/services/offlineLibraryService';
import {
  DiscoveredTopicSummary,
  TopicLibraryService,
} from '@/services/topicLibraryService';
import LaTeXText from '@/components/ui/latex-text';
import { toast } from 'sonner';

interface TopicLibraryBuilderProps {
  initialSubject?: string;
  initialTopic?: string;
  initialExamType?: string;
  onLibraryGenerated?: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, idx)).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export const TopicLibraryBuilder: React.FC<TopicLibraryBuilderProps> = ({
  initialSubject = 'all',
  initialTopic,
  initialExamType = 'all',
  onLibraryGenerated,
}) => {
  const navigate = useNavigate();

  const [isLoadingSources, setIsLoadingSources] = useState(true);
  const [isSyncingBank, setIsSyncingBank] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);

  const [questions, setQuestions] = useState<CachedBankQuestion[]>([]);
  const [pastQuestions, setPastQuestions] = useState<LibraryCatalogItem[]>([]);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [examTypes, setExamTypes] = useState<string[]>([]);
  const [topics, setTopics] = useState<DiscoveredTopicSummary[]>([]);
  const [generatedLibraries, setGeneratedLibraries] = useState<TopicOfflineLibrary[]>([]);

  // Filter controls
  const [selectedSubject, setSelectedSubject] = useState<string>(initialSubject);
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('all');
  const [selectedExamType, setSelectedExamType] = useState<string>(initialExamType);
  const [selectedTopics, setSelectedTopics] = useState<string[]>(
    initialTopic ? [initialTopic] : []
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [customTitle, setCustomTitle] = useState<string>('');
  const [syncPastQuestionFiles, setSyncPastQuestionFiles] = useState<boolean>(true);

  // Reader modal
  const [readingLibrary, setReadingLibrary] = useState<TopicOfflineLibrary | null>(null);

  const loadAll = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) setIsSyncingBank(true);
    else setIsLoadingSources(true);

    try {
      const [discovered, libs] = await Promise.all([
        TopicLibraryService.loadSourcesAndDiscoverTopics({
          forceRefresh,
          subjectFilter: selectedSubject,
          examTypeFilter: selectedExamType,
        }),
        OfflineLibraryService.getTopicLibraries(),
      ]);

      setQuestions(discovered.questions);
      setPastQuestions(discovered.pastQuestions);
      setSubjects(discovered.subjects);
      setExamTypes(discovered.examTypes);
      setTopics(discovered.topics);
      setGeneratedLibraries(libs);

      if (forceRefresh) {
        toast.success(
          `Synced ${discovered.questions.length} question bank items & ${discovered.pastQuestions.length} past questions`
        );
      }
    } catch (err) {
      console.error('Error loading topic sources:', err);
      toast.error('Failed to load question bank and past questions');
    } finally {
      setIsLoadingSources(false);
      setIsSyncingBank(false);
    }
  }, [selectedSubject, selectedExamType]);

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  const filteredResult = useMemo(() => {
    return TopicLibraryService.filterSourcesByTopics({
      questions,
      pastQuestions,
      subject: selectedSubject,
      topics: selectedTopics,
      difficulty: selectedDifficulty,
      examType: selectedExamType,
      searchQuery,
    });
  }, [
    questions,
    pastQuestions,
    selectedSubject,
    selectedTopics,
    selectedDifficulty,
    selectedExamType,
    searchQuery,
  ]);

  const toggleTopic = (topicName: string) => {
    setSelectedTopics((prev) =>
      prev.includes(topicName)
        ? prev.filter((t) => t !== topicName)
        : [...prev, topicName]
    );
  };

  const handleGenerate = async () => {
    setIsGenerating(true);
    try {
      const { library, offlineTest } = await TopicLibraryService.generateOfflineLibraryFromTopics({
        title: customTitle || undefined,
        subject: selectedSubject,
        topics: selectedTopics,
        difficulty: selectedDifficulty,
        examType: selectedExamType,
        questions: filteredResult.questions,
        pastQuestions: filteredResult.pastQuestions,
        syncPastQuestionFiles,
      });

      const libs = await OfflineLibraryService.getTopicLibraries();
      setGeneratedLibraries(libs);
      setCustomTitle('');
      onLibraryGenerated?.();

      toast.success(
        offlineTest
          ? `Generated "${library.title}" (${library.questions.length} questions, ${library.pastQuestions.length} past Qs + offline CBT test)!`
          : `Generated "${library.title}"!`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate offline library');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDeleteLibrary = async (id: string, title: string) => {
    await OfflineLibraryService.deleteTopicLibrary(id);
    setGeneratedLibraries(await OfflineLibraryService.getTopicLibraries());
    toast.success(`Deleted "${title}"`);
  };

  const handleDownloadStudyNotes = (lib: TopicOfflineLibrary) => {
    const blob = new Blob([lib.studyNotesText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${lib.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success('Topic study guide downloaded');
  };

  return (
    <div className="space-y-6">
      {/* Builder Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg sm:text-xl">
                <Sparkles className="h-5 w-5 text-veno-primary" />
                Generate Offline Library by Topic
              </CardTitle>
              <CardDescription className="mt-1">
                Filter Question Banks ({questions.length} items) and Past Questions ({pastQuestions.length} PDFs) by topic to bundle study notes, past papers, and an offline CBT test.
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => loadAll(true)}
              disabled={isSyncingBank || !navigator.onLine}
            >
              <RefreshCw className={`h-4 w-4 mr-1.5 ${isSyncingBank ? 'animate-spin' : ''}`} />
              Sync Question Bank
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Primary Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Subject</Label>
              <Select
                value={selectedSubject}
                onValueChange={(val) => {
                  setSelectedSubject(val);
                  setSelectedTopics([]);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="All Subjects" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Subjects</SelectItem>
                  {subjects.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Difficulty</Label>
              <Select value={selectedDifficulty} onValueChange={setSelectedDifficulty}>
                <SelectTrigger>
                  <SelectValue placeholder="All Levels" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Levels</SelectItem>
                  <SelectItem value="beginner">Beginner</SelectItem>
                  <SelectItem value="intermediate">Intermediate</SelectItem>
                  <SelectItem value="advanced">Advanced</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Past Question Exam Type</Label>
              <Select value={selectedExamType} onValueChange={setSelectedExamType}>
                <SelectTrigger>
                  <SelectValue placeholder="All Exam Types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Exam Types</SelectItem>
                  {examTypes.map((et) => (
                    <SelectItem key={et} value={et}>
                      {et.toUpperCase()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Topic / Keyword Search</Label>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Filter by keyword..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8"
                />
              </div>
            </div>
          </div>

          {/* Discovered Topics */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-xs font-medium flex items-center gap-1.5">
                <Tag className="h-3.5 w-3.5 text-primary" />
                Discovered Topics ({topics.length}) — click to filter
              </Label>
              {selectedTopics.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => setSelectedTopics([])}
                >
                  Clear Selected ({selectedTopics.length})
                </Button>
              )}
            </div>

            {isLoadingSources ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground py-3">
                <Loader2 className="h-4 w-4 animate-spin" />
                Scanning Question Bank &amp; Past Questions for topics...
              </div>
            ) : topics.length === 0 ? (
              <p className="text-xs text-muted-foreground py-2">
                No topics found for the current filters. Try clicking &ldquo;Sync Question Bank&rdquo; while online.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto p-3 rounded-lg border bg-muted/20">
                {topics.map((t) => {
                  const isSelected = selectedTopics.includes(t.topic);
                  return (
                    <button
                      key={`${t.subject}::${t.topic}`}
                      type="button"
                      onClick={() => toggleTopic(t.topic)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs border transition-colors ${
                        isSelected
                          ? 'bg-veno-primary text-white border-veno-primary'
                          : 'bg-background hover:bg-accent border-border'
                      }`}
                    >
                      {isSelected && <Check className="h-3 w-3" />}
                      <span className="font-medium">{t.topic}</span>
                      <span className="opacity-75">
                        ({t.questionBankCount}Q
                        {t.pastQuestionCount > 0 ? ` • ${t.pastQuestionCount}PQ` : ''})
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Match Summary & Builder Controls */}
          <div className="p-4 rounded-lg border bg-muted/30 space-y-4">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <Badge variant="secondary" className="gap-1.5 py-1 px-2.5">
                <Database className="h-3.5 w-3.5" />
                {filteredResult.questions.length} Question Bank Match(es)
              </Badge>
              <Badge variant="secondary" className="gap-1.5 py-1 px-2.5">
                <FileText className="h-3.5 w-3.5" />
                {filteredResult.pastQuestions.length} Past Question PDF(s)
              </Badge>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
              <div className="space-y-1.5">
                <Label htmlFor="topic-lib-title" className="text-xs">
                  Offline Library Title (Optional)
                </Label>
                <Input
                  id="topic-lib-title"
                  placeholder="Auto-generated from subject & topics..."
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                />
              </div>

              <div className="flex items-center space-x-2 pb-2">
                <Checkbox
                  id="sync-pq-files"
                  checked={syncPastQuestionFiles}
                  onCheckedChange={(checked) => setSyncPastQuestionFiles(Boolean(checked))}
                />
                <Label htmlFor="sync-pq-files" className="text-xs sm:text-sm cursor-pointer">
                  Also download matching Past Question PDFs for offline reading
                </Label>
              </div>
            </div>

            <Button
              onClick={handleGenerate}
              disabled={
                isGenerating ||
                (filteredResult.questions.length === 0 && filteredResult.pastQuestions.length === 0)
              }
              className="w-full sm:w-auto bg-veno-primary hover:bg-veno-primary/90 text-white"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Generating Offline Library &amp; Test...
                </>
              ) : (
                <>
                  <Layers className="h-4 w-4 mr-2" />
                  Generate Offline Library ({filteredResult.questions.length} Qs +{' '}
                  {filteredResult.pastQuestions.length} PQs)
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Generated Topic Libraries List */}
      <div className="space-y-3">
        <h3 className="text-lg font-semibold flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-veno-primary" />
          Generated Topic Offline Libraries ({generatedLibraries.length})
        </h3>

        {generatedLibraries.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center space-y-2">
              <Layers className="h-10 w-10 mx-auto text-muted-foreground opacity-30" />
              <p className="font-medium">No topic offline libraries generated yet</p>
              <p className="text-xs text-muted-foreground">
                Pick a subject and topic(s) above, then click &ldquo;Generate Offline Library&rdquo;.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {generatedLibraries.map((lib) => (
              <Card key={lib.id} className="border-primary/20">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      <Badge variant="secondary">{lib.subject}</Badge>
                      <Badge className="bg-green-600 text-white text-xs">Offline Ready</Badge>
                      <Badge variant="outline" className="text-xs">
                        {formatBytes(lib.storedBytes)}
                      </Badge>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive hover:text-destructive"
                      onClick={() => handleDeleteLibrary(lib.id, lib.title)}
                      title="Delete topic library"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <CardTitle className="text-base sm:text-lg pt-1">{lib.title}</CardTitle>
                  <CardDescription className="text-xs">
                    {lib.questions.length} Questions • {lib.pastQuestions.length} Past Questions •{' '}
                    {new Date(lib.createdAt).toLocaleDateString()}
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-3 pt-0">
                  {lib.topics.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {lib.topics.slice(0, 4).map((t) => (
                        <Badge key={t} variant="outline" className="text-[11px]">
                          {t}
                        </Badge>
                      ))}
                      {lib.topics.length > 4 && (
                        <Badge variant="outline" className="text-[11px]">
                          +{lib.topics.length - 4} more
                        </Badge>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button size="sm" variant="outline" onClick={() => setReadingLibrary(lib)}>
                      <Eye className="h-3.5 w-3.5 mr-1.5" />
                      Read Study Guide
                    </Button>

                    {lib.generatedTestId && (
                      <Button
                        size="sm"
                        className="bg-veno-primary hover:bg-veno-primary/90 text-white"
                        onClick={() =>
                          navigate('/cbt/offline-courses', {
                            state: { launchTestId: lib.generatedTestId },
                          })
                        }
                      >
                        <GraduationCap className="h-3.5 w-3.5 mr-1.5" />
                        Take Offline Test
                      </Button>
                    )}

                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleDownloadStudyNotes(lib)}
                    >
                      <Download className="h-3.5 w-3.5 mr-1.5" />
                      Export Notes
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Study Guide Modal */}
      <Dialog
        open={Boolean(readingLibrary)}
        onOpenChange={(open) => !open && setReadingLibrary(null)}
      >
        <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col">
          {readingLibrary && (
            <>
              <DialogHeader>
                <DialogTitle>{readingLibrary.title}</DialogTitle>
                <DialogDescription>
                  {readingLibrary.questions.length} Question Bank items •{' '}
                  {readingLibrary.pastQuestions.length} Past Questions
                </DialogDescription>
              </DialogHeader>

              <div className="flex-1 overflow-y-auto space-y-4 py-2">
                {readingLibrary.questions.map((q, idx) => (
                  <Card key={q.id}>
                    <CardContent className="p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge variant="outline" className="text-xs">
                          {q.topic}
                        </Badge>
                        <Badge variant="secondary" className="text-xs capitalize">
                          {q.difficulty}
                        </Badge>
                      </div>
                      <p className="font-medium text-sm">
                        <span className="font-bold mr-1.5">{idx + 1}.</span>
                        <LaTeXText>{q.question}</LaTeXText>
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                        {q.options.map((opt, oIdx) => (
                          <div
                            key={oIdx}
                            className={`p-2 rounded border ${
                              oIdx === q.answer
                                ? 'bg-green-500/10 border-green-500/40 font-medium'
                                : 'bg-muted/20'
                            }`}
                          >
                            {String.fromCharCode(65 + oIdx)}. <LaTeXText>{opt}</LaTeXText>
                          </div>
                        ))}
                      </div>
                      {q.explanation && (
                        <p className="text-xs text-muted-foreground bg-muted/40 p-2 rounded">
                          <strong>Explanation:</strong> <LaTeXText>{q.explanation}</LaTeXText>
                        </p>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default TopicLibraryBuilder;
