import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Download,
  FileText,
  Search,
  BookOpen,
  School,
  CloudDownload,
  CheckCircle2,
  Layers,
  WifiOff,
  Tag,
  Loader2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { supabase, isOnline } from '@/integrations/supabase/client';
import {
  LibraryCatalogItem,
  OfflineLibraryService,
  SyncedOfflineCourse,
} from '@/services/offlineLibraryService';
import { inferTopicLabel } from '@/services/topicLibraryService';

interface PastQuestion {
  id: string;
  title: string;
  school: string;
  year: string;
  subject: string;
  exam_type: string;
  file_url: string;
  file_size: number;
  uploaded_by?: string | null;
  created_at: string;
  updated_at?: string;
}

const PastQuestions = () => {
  const navigate = useNavigate();
  const [pastQuestions, setPastQuestions] = useState<PastQuestion[]>([]);
  const [syncedMap, setSyncedMap] = useState<Map<string, SyncedOfflineCourse>>(new Map());
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedSchool, setSelectedSchool] = useState<string>('all');
  const [selectedSubject, setSelectedSubject] = useState<string>('all');
  const [selectedExamType, setSelectedExamType] = useState<string>('all');
  const [selectedTopic, setSelectedTopic] = useState<string>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [onlineStatus, setOnlineStatus] = useState<boolean>(isOnline());

  const loadSyncedState = useCallback(async () => {
    const synced = await OfflineLibraryService.getSyncedCourses();
    setSyncedMap(new Map(synced.map((s) => [s.id, s])));
  }, []);

  const fetchPastQuestions = useCallback(async () => {
    setIsLoading(true);
    try {
      await loadSyncedState();

      if (isOnline()) {
        const { data, error } = await supabase
          .from('past_questions')
          .select('*')
          .order('created_at', { ascending: false });

        if (!error && data) {
          setPastQuestions(data as PastQuestion[]);
          return;
        }
      }

      // Offline or DB fallback from IndexedDB catalog cache
      const catalogRes = await OfflineLibraryService.fetchAndCacheCatalog();
      const cachedPqs: PastQuestion[] = catalogRes.items
        .filter((item) => item.source === 'past_question')
        .map((item) => ({
          id: item.id,
          title: item.title,
          school: item.school || item.institution || 'Unknown',
          year: item.year || '',
          subject: item.subject || 'General',
          exam_type: item.exam_type || 'other',
          file_url: item.file_url,
          file_size: item.file_size || 0,
          created_at: item.created_at,
          updated_at: item.updated_at,
        }));
      setPastQuestions(cachedPqs);
    } catch (error) {
      console.error('Error fetching past questions:', error);
      toast.error('Failed to load past questions');
    } finally {
      setIsLoading(false);
    }
  }, [loadSyncedState]);

  useEffect(() => {
    fetchPastQuestions();
    const handleOnline = () => {
      setOnlineStatus(true);
      fetchPastQuestions();
    };
    const handleOffline = () => setOnlineStatus(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [fetchPastQuestions]);

  const enrichedPastQuestions = useMemo(() => {
    return pastQuestions.map((q) => {
      const synced = syncedMap.get(q.id);
      const topic = inferTopicLabel({
        explicitTopic: null,
        subject: q.subject,
        text: `${q.title} ${q.subject} ${synced?.file_content || ''}`,
      });
      return { ...q, inferredTopic: topic, synced };
    });
  }, [pastQuestions, syncedMap]);

  const schools = useMemo(
    () => Array.from(new Set(pastQuestions.map((q) => q.school).filter(Boolean))).sort(),
    [pastQuestions]
  );

  const subjects = useMemo(
    () => Array.from(new Set(pastQuestions.map((q) => q.subject).filter(Boolean))).sort(),
    [pastQuestions]
  );

  const examTypes = useMemo(
    () => Array.from(new Set(['post-utme', 'waec', 'jamb', 'neco', '100-level', '200-level', '300-level', '400-level', 'other', ...pastQuestions.map((q) => q.exam_type)])).filter(Boolean),
    [pastQuestions]
  );

  const topics = useMemo(() => {
    const filteredBySubject =
      selectedSubject === 'all'
        ? enrichedPastQuestions
        : enrichedPastQuestions.filter((q) => q.subject === selectedSubject);
    return Array.from(new Set(filteredBySubject.map((q) => q.inferredTopic))).sort();
  }, [enrichedPastQuestions, selectedSubject]);

  const filteredQuestions = useMemo(() => {
    return enrichedPastQuestions.filter((q) => {
      if (searchTerm) {
        const s = searchTerm.toLowerCase();
        const hay = `${q.title} ${q.school} ${q.subject} ${q.year} ${q.inferredTopic}`.toLowerCase();
        if (!hay.includes(s)) return false;
      }
      if (selectedSchool !== 'all' && q.school !== selectedSchool) return false;
      if (selectedSubject !== 'all' && q.subject !== selectedSubject) return false;
      if (selectedExamType !== 'all' && q.exam_type !== selectedExamType) return false;
      if (selectedTopic !== 'all' && q.inferredTopic !== selectedTopic) return false;
      return true;
    });
  }, [enrichedPastQuestions, searchTerm, selectedSchool, selectedSubject, selectedExamType, selectedTopic]);

  const toCatalogItem = (q: PastQuestion): LibraryCatalogItem => ({
    id: q.id,
    source: 'past_question',
    title: q.title,
    subject: q.subject,
    school: q.school,
    institution: q.school,
    year: q.year,
    exam_type: q.exam_type,
    file_url: q.file_url,
    file_size: q.file_size,
    created_at: q.created_at,
    updated_at: q.updated_at || q.created_at,
  });

  const handleSaveOffline = async (q: PastQuestion) => {
    setSyncingId(q.id);
    try {
      if (!isOnline()) {
        await OfflineLibraryService.queueForSync(toCatalogItem(q));
        toast.info(`"${q.title}" queued — will download when online.`);
        return;
      }
      await OfflineLibraryService.syncCourse(toCatalogItem(q));
      await loadSyncedState();
      toast.success(`"${q.title}" saved to Offline Library`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save offline');
    } finally {
      setSyncingId(null);
    }
  };

  const handleDownload = async (q: PastQuestion) => {
    const synced = syncedMap.get(q.id);
    if (synced?.fileBlob) {
      const url = window.URL.createObjectURL(synced.fileBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = synced.fileName || `${q.title}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      toast.success('Offline PDF download started');
      return;
    }

    if (!isOnline()) {
      toast.error('Connect to the internet or save this PDF offline first.');
      return;
    }

    try {
      const response = await fetch(q.file_url);
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${q.title}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      toast.success('Download started');
    } catch (error) {
      console.error('Download error:', error);
      toast.error('Failed to download file');
    }
  };

  return (
    <div className="container mx-auto px-4 py-6 max-w-7xl">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <h1 className="text-3xl md:text-4xl font-bold bg-gradient-to-r from-primary to-primary/60 bg-clip-text text-transparent">
                Past Questions &amp; PDFs
              </h1>
              {!onlineStatus && (
                <Badge variant="secondary" className="gap-1">
                  <WifiOff className="h-3.5 w-3.5" /> Offline
                </Badge>
              )}
            </div>
            <p className="text-muted-foreground">
              Filter past questions by subject or topic, save them offline, or build a Topic Offline Library
            </p>
          </div>

          <Button
            onClick={() =>
              navigate('/cbt/library', {
                state: {
                  initialTab: 'topic_libraries',
                  initialSubject: selectedSubject !== 'all' ? selectedSubject : 'all',
                  initialTopic: selectedTopic !== 'all' ? selectedTopic : undefined,
                  initialExamType: selectedExamType !== 'all' ? selectedExamType : 'all',
                },
              })
            }
            className="bg-veno-primary hover:bg-veno-primary/90 text-white"
          >
            <Layers className="h-4 w-4 mr-2" />
            Generate Topic Offline Library
          </Button>
        </div>

        {/* Search and Filters */}
        <div className="mb-6 space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by title, school, subject, year, or topic..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Select
              value={selectedSubject}
              onValueChange={(val) => {
                setSelectedSubject(val);
                setSelectedTopic('all');
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="All Subjects" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Subjects</SelectItem>
                {subjects.map((subject) => (
                  <SelectItem key={subject} value={subject}>
                    {subject}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={selectedTopic} onValueChange={setSelectedTopic}>
              <SelectTrigger>
                <SelectValue placeholder="All Topics" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Topics</SelectItem>
                {topics.map((topic) => (
                  <SelectItem key={topic} value={topic}>
                    {topic}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={selectedSchool} onValueChange={setSelectedSchool}>
              <SelectTrigger>
                <SelectValue placeholder="All Schools" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Schools</SelectItem>
                {schools.map((school) => (
                  <SelectItem key={school} value={school}>
                    {school}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={selectedExamType} onValueChange={setSelectedExamType}>
              <SelectTrigger>
                <SelectValue placeholder="Exam type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                {examTypes.map((type) => (
                  <SelectItem key={type} value={type}>
                    {type.toUpperCase()}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Results */}
        {isLoading ? (
          <div className="text-center py-12">
            <p className="text-muted-foreground">Loading past questions...</p>
          </div>
        ) : filteredQuestions.length === 0 ? (
          <Card className="py-12">
            <CardContent className="text-center">
              <FileText className="h-12 w-12 mx-auto text-muted-foreground opacity-30 mb-4" />
              <h3 className="text-lg font-medium mb-2">No past questions found</h3>
              <p className="text-sm text-muted-foreground">
                Try adjusting your subject, topic, school, or exam type filters.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredQuestions.map((question) => (
              <motion.div
                key={question.id}
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.3 }}
              >
                <Card className={`h-full flex flex-col hover:shadow-lg transition-shadow ${question.synced ? 'border-green-500/30' : ''}`}>
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="text-lg line-clamp-2">
                        {question.title}
                      </CardTitle>
                      <Badge variant="secondary">
                        {question.exam_type.toUpperCase()}
                      </Badge>
                    </div>
                    <CardDescription className="flex items-center gap-2">
                      <School className="h-4 w-4" />
                      {question.school}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex-1">
                    <div className="space-y-2 text-sm">
                      <div className="flex items-center gap-2">
                        <BookOpen className="h-4 w-4 text-muted-foreground" />
                        <span>{question.subject}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Tag className="h-4 w-4 text-muted-foreground" />
                        <span>{question.inferredTopic}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 text-muted-foreground" />
                        <span>{question.year}</span>
                      </div>
                      <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
                        <span>Size: {(question.file_size / 1024 / 1024).toFixed(2)} MB</span>
                        {question.synced && (
                          <Badge className="bg-green-600 text-white text-[10px]">
                            <CheckCircle2 className="h-3 w-3 mr-1" />
                            Offline Ready
                          </Badge>
                        )}
                      </div>
                    </div>
                  </CardContent>
                  <CardFooter className="flex gap-2">
                    <Button
                      variant="outline"
                      className="flex-1"
                      onClick={() => handleDownload(question)}
                    >
                      <Download className="h-4 w-4 mr-1.5" />
                      Download
                    </Button>
                    <Button
                      className="flex-1"
                      variant={question.synced ? 'secondary' : 'default'}
                      onClick={() => handleSaveOffline(question)}
                      disabled={syncingId === question.id}
                    >
                      {syncingId === question.id ? (
                        <>
                          <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                          Syncing...
                        </>
                      ) : question.synced ? (
                        <>
                          <CheckCircle2 className="h-4 w-4 mr-1.5" />
                          Synced
                        </>
                      ) : (
                        <>
                          <CloudDownload className="h-4 w-4 mr-1.5" />
                          Save Offline
                        </>
                      )}
                    </Button>
                  </CardFooter>
                </Card>
              </motion.div>
            ))}
          </div>
        )}
      </motion.div>
    </div>
  );
};

export default PastQuestions;
