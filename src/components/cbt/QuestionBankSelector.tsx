import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/integrations/supabase/client';
import { useSubjects } from '@/hooks/useSubjects';
import { toast } from 'sonner';
import { BookOpen, Plus, Loader2, Layers } from 'lucide-react';
import { inferTopicLabel, TopicLibraryService } from '@/services/topicLibraryService';
import { CachedBankQuestion } from '@/services/offlineLibraryService';

interface Question {
  id: string;
  question: string;
  options: string[];
  answer: number;
  difficulty: string;
  explanation?: string;
  subject: string;
  topic: string;
  explicitTopic?: string | null;
}

interface QuestionBankSelectorProps {
  testId: string;
  onQuestionsSelected: (questions: Question[]) => void;
  existingQuestionIds?: string[];
}

const QuestionBankSelector: React.FC<QuestionBankSelectorProps> = ({
  testId,
  onQuestionsSelected,
  existingQuestionIds = []
}) => {
  const { data: subjects } = useSubjects();
  const [selectedSubject, setSelectedSubject] = useState<string>('');
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('all');
  const [selectedTopic, setSelectedTopic] = useState<string>('all');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [selectedQuestions, setSelectedQuestions] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [savingOffline, setSavingOffline] = useState(false);

  const fetchQuestions = useCallback(async () => {
    if (!selectedSubject) return;
    setLoading(true);
    try {
      let query = supabase
        .from('questions')
        .select('*')
        .eq('subject', selectedSubject)
        .order('created_at', { ascending: false });

      if (existingQuestionIds.length > 0) {
        query = query.not('id', 'in', `(${existingQuestionIds.join(',')})`);
      }

      if (selectedDifficulty !== 'all') {
        query = query.eq('difficulty', selectedDifficulty as 'beginner' | 'intermediate' | 'advanced');
      }

      const { data, error } = await query;

      if (error) throw error;

      setQuestions((data || []).map(q => ({
        id: q.id,
        question: q.question,
        options: Array.isArray(q.options) ? q.options as string[] : [],
        answer: q.answer,
        difficulty: q.difficulty || 'intermediate',
        explanation: q.explanation || '',
        subject: q.subject,
        explicitTopic: q.topic || null,
        topic: inferTopicLabel({
          explicitTopic: q.topic,
          subject: q.subject,
          text: `${q.question} ${q.explanation || ''}`,
        }),
      })));
    } catch (error) {
      console.error('Error fetching questions:', error);
      toast.error('Failed to fetch questions');
    } finally {
      setLoading(false);
    }
  }, [selectedSubject, selectedDifficulty, existingQuestionIds]);

  // Fetch questions when subject or difficulty changes
  useEffect(() => {
    if (selectedSubject) {
      setSelectedTopic('all');
      fetchQuestions();
    }
  }, [selectedSubject, fetchQuestions]);

  const availableTopics = useMemo(
    () => Array.from(new Set(questions.map((q) => q.topic).filter(Boolean))).sort(),
    [questions]
  );

  const visibleQuestions = useMemo(() => {
    if (selectedTopic === 'all') return questions;
    return questions.filter((q) => q.topic === selectedTopic);
  }, [questions, selectedTopic]);

  const handleQuestionToggle = (questionId: string, checked: boolean) => {
    if (checked) {
      setSelectedQuestions(prev => [...prev, questionId]);
    } else {
      setSelectedQuestions(prev => prev.filter(id => id !== questionId));
    }
  };

  const handleSelectAll = () => {
    const visibleIds = visibleQuestions.map(q => q.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every(id => selectedQuestions.includes(id));
    if (allSelected) {
      setSelectedQuestions(prev => prev.filter(id => !visibleIds.includes(id)));
    } else {
      setSelectedQuestions(prev => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleAddQuestions = async () => {
    if (selectedQuestions.length === 0) {
      toast.error('Please select at least one question');
      return;
    }

    setAdding(true);
    try {
      const questionsToAdd = questions.filter(q => selectedQuestions.includes(q.id));

      const testQuestions = questionsToAdd.map(q => ({
        test_id: testId,
        question: q.question,
        options: q.options,
        answer: q.answer,
        explanation: q.explanation,
        difficulty: q.difficulty,
        subject: q.subject
      }));

      const { error } = await supabase
        .from('test_questions')
        .insert(testQuestions);

      if (error) throw error;

      const { error: updateError } = await supabase
        .from('user_tests')
        .update({
          question_count: existingQuestionIds.length + selectedQuestions.length
        })
        .eq('id', testId);

      if (updateError) throw updateError;

      toast.success(`${selectedQuestions.length} questions added to test`);
      onQuestionsSelected(questionsToAdd);
      setSelectedQuestions([]);

      if (selectedSubject) {
        fetchQuestions();
      }
    } catch (error) {
      console.error('Error adding questions:', error);
      toast.error('Failed to add questions to test');
    } finally {
      setAdding(false);
    }
  };

  const handleSaveTopicOfflineLibrary = async () => {
    const sourceQuestions =
      selectedQuestions.length > 0
        ? questions.filter((q) => selectedQuestions.includes(q.id))
        : visibleQuestions;

    if (sourceQuestions.length === 0) {
      toast.error('No questions available to save as an offline library');
      return;
    }

    setSavingOffline(true);
    try {
      const cachedQuestions: CachedBankQuestion[] = sourceQuestions.map((q) => ({
        id: q.id,
        source: 'question_bank',
        subject: q.subject,
        topic: q.topic,
        explicitTopic: q.explicitTopic || null,
        difficulty: (q.difficulty || 'intermediate') as 'beginner' | 'intermediate' | 'advanced',
        question: q.question,
        options: q.options,
        answer: q.answer,
        explanation: q.explanation || null,
      }));

      const topicsList =
        selectedTopic !== 'all'
          ? [selectedTopic]
          : Array.from(new Set(cachedQuestions.map((q) => q.topic)));

      const { library } = await TopicLibraryService.generateOfflineLibraryFromTopics({
        subject: selectedSubject,
        topics: topicsList,
        difficulty: selectedDifficulty,
        questions: cachedQuestions,
        pastQuestions: [],
        syncPastQuestionFiles: false,
      });

      toast.success(`Saved "${library.title}" to Offline Library (${cachedQuestions.length} questions)!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save offline library');
    } finally {
      setSavingOffline(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BookOpen className="h-5 w-5" />
          Select from Question Bank
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <Label>Subject</Label>
            <Select value={selectedSubject} onValueChange={setSelectedSubject}>
              <SelectTrigger>
                <SelectValue placeholder="Select a subject" />
              </SelectTrigger>
              <SelectContent>
                {subjects?.map((subject) => (
                  <SelectItem key={subject.name} value={subject.name}>
                    {subject.name} ({subject.question_count} questions)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label>Topic</Label>
            <Select value={selectedTopic} onValueChange={setSelectedTopic} disabled={!selectedSubject}>
              <SelectTrigger>
                <SelectValue placeholder="All Topics" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Topics ({questions.length})</SelectItem>
                {availableTopics.map((topic) => (
                  <SelectItem key={topic} value={topic}>
                    {topic}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label>Difficulty</Label>
            <Select value={selectedDifficulty} onValueChange={setSelectedDifficulty}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Levels</SelectItem>
                <SelectItem value="beginner">Beginner</SelectItem>
                <SelectItem value="intermediate">Intermediate</SelectItem>
                <SelectItem value="advanced">Advanced</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {selectedSubject && (
          <>
            {loading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin" />
                <span className="ml-2">Loading questions...</span>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="selectAll"
                      checked={visibleQuestions.length > 0 && visibleQuestions.every(q => selectedQuestions.includes(q.id))}
                      onCheckedChange={handleSelectAll}
                    />
                    <Label htmlFor="selectAll">
                      Select All ({visibleQuestions.length} questions)
                    </Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleSaveTopicOfflineLibrary}
                      disabled={savingOffline || visibleQuestions.length === 0}
                    >
                      <Layers className="h-3.5 w-3.5 mr-1.5" />
                      {savingOffline ? 'Saving...' : 'Save to Offline Library'}
                    </Button>
                    <Badge variant="outline">
                      {selectedQuestions.length} selected
                    </Badge>
                  </div>
                </div>

                <div className="max-h-96 overflow-y-auto space-y-2 border rounded-lg p-4">
                  {visibleQuestions.length === 0 ? (
                    <p className="text-center text-muted-foreground py-4">
                      No questions available for the selected criteria
                    </p>
                  ) : (
                    visibleQuestions.map((question) => (
                      <div key={question.id} className="flex items-start gap-3 p-3 border rounded-lg">
                        <Checkbox
                          id={question.id}
                          checked={selectedQuestions.includes(question.id)}
                          onCheckedChange={(checked: boolean) => handleQuestionToggle(question.id, checked)}
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium line-clamp-2">
                            {question.question}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 mt-1">
                            <Badge variant="outline" className="text-xs">
                              {question.topic}
                            </Badge>
                            <Badge variant="secondary" className="text-xs">
                              {question.difficulty}
                            </Badge>
                            <span className="text-xs text-muted-foreground">
                              {question.options.length} options
                            </span>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {selectedQuestions.length > 0 && (
                  <Button
                    onClick={handleAddQuestions}
                    disabled={adding}
                    className="w-full"
                  >
                    {adding ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Adding Questions...
                      </>
                    ) : (
                      <>
                        <Plus className="mr-2 h-4 w-4" />
                        Add {selectedQuestions.length} Question{selectedQuestions.length > 1 ? 's' : ''}
                      </>
                    )}
                  </Button>
                )}
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default QuestionBankSelector;
