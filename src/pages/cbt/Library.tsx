import React, { useState, useMemo, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Search,
  Filter,
  Download,
  RefreshCw,
  Wifi,
  WifiOff,
  CheckCircle2,
  CloudDownload,
  Trash2,
  BookOpen,
  FileText,
  Bookmark,
  Clock,
  HardDrive,
  Plus,
  GraduationCap,
  AlertCircle,
  Loader2,
  Eye,
  Upload,
  Layers,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Slider } from "@/components/ui/slider";
import { useOfflineLibrary } from "@/hooks/useOfflineLibrary";
import {
  LibraryCatalogItem,
  OfflineLibraryService,
  SyncedOfflineCourse,
} from "@/services/offlineLibraryService";
import { TopicLibraryBuilder } from "@/components/cbt/TopicLibraryBuilder";
import { OfflineDataRewardCard } from "@/components/cbt/OfflineDataRewardCard";
import { downloadGeneratedCoursePdf } from "@/utils/coursePdfGenerator";
import { toast } from "sonner";

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, idx)).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function formatRelativeTime(iso?: string): string {
  if (!iso) return "Never";
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(iso).toLocaleDateString();
}

const Library = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const navState = location.state as {
    initialTab?: string;
    initialSubject?: string;
    initialTopic?: string;
    initialExamType?: string;
  } | null;
  const {
    isOnline,
    catalog,
    syncedCourses,
    syncQueue,
    storageStats,
    isLoading,
    isSyncingAll,
    activeSyncMap,
    usingCachedCatalog,
    refreshLibrary,
    syncSingleCourse,
    syncCoursesBatch,
    removeSyncedCourse,
    removeFromQueue,
    toggleBookmark,
    updateReadingProgress,
    addLocalCourse,
    downloadOfflineFile,
  } = useOfflineLibrary();

  const [activeTab, setActiveTab] = useState(navState?.initialTab || "all");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedSubject, setSelectedSubject] = useState<string>("all");
  const [syncFilter, setSyncFilter] = useState<string>("all");
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);

  useEffect(() => {
    if (navState?.initialTab) {
      setActiveTab(navState.initialTab);
    }
  }, [navState?.initialTab]);

  // Offline reader modal state
  const [readerCourse, setReaderCourse] = useState<SyncedOfflineCourse | null>(null);
  const [readerSearch, setReaderSearch] = useState("");

  // Add local file modal state
  const [addLocalOpen, setAddLocalOpen] = useState(false);
  const [localTitle, setLocalTitle] = useState("");
  const [localCode, setLocalCode] = useState("");
  const [localSubject, setLocalSubject] = useState("");
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [isAddingLocal, setIsAddingLocal] = useState(false);

  const readerFileBlob = readerCourse?.fileBlob;
  const readerObjectUrl = useMemo(() => {
    if (!readerFileBlob) return null;
    return URL.createObjectURL(readerFileBlob);
  }, [readerFileBlob]);

  useEffect(() => {
    return () => {
      if (readerObjectUrl) {
        URL.revokeObjectURL(readerObjectUrl);
      }
    };
  }, [readerObjectUrl]);

  const syncedMap = useMemo(
    () => new Map(syncedCourses.map((item) => [item.id, item])),
    [syncedCourses]
  );

  const queueMap = useMemo(
    () => new Map(syncQueue.map((item) => [item.id, item])),
    [syncQueue]
  );

  // Merge catalog with locally-added offline uploads and synced metadata
  const mergedItems = useMemo(() => {
    const map = new Map<string, LibraryCatalogItem>();
    for (const item of catalog) {
      map.set(item.id, item);
    }
    for (const local of syncedCourses) {
      if (!map.has(local.id)) {
        map.set(local.id, local);
      }
    }
    return Array.from(map.values());
  }, [catalog, syncedCourses]);

  const hasUpdateAvailable = (item: LibraryCatalogItem, synced?: SyncedOfflineCourse): boolean => {
    if (!synced || synced.source === "local_upload") return false;
    return new Date(item.updated_at).getTime() > new Date(synced.serverUpdatedAt || synced.syncedAt).getTime();
  };

  const uniqueSubjects = useMemo(() => {
    const set = new Set<string>();
    for (const item of mergedItems) {
      const subj = item.subject || item.department;
      if (subj) set.add(subj);
    }
    return Array.from(set).sort();
  }, [mergedItems]);

  const unsyncedOrOutdatedItems = useMemo(() => {
    return mergedItems.filter((item) => {
      const synced = syncedMap.get(item.id);
      return !synced || hasUpdateAvailable(item, synced);
    });
  }, [mergedItems, syncedMap]);

  const outdatedCount = useMemo(() => {
    return mergedItems.filter((item) => hasUpdateAvailable(item, syncedMap.get(item.id))).length;
  }, [mergedItems, syncedMap]);

  const filteredItems = useMemo(() => {
    return mergedItems.filter((item) => {
      const synced = syncedMap.get(item.id);

      if (activeTab === "synced" && !synced) return false;
      if (activeTab === "courses" && item.source === "past_question") return false;
      if (activeTab === "past_questions" && item.source !== "past_question") return false;
      if (activeTab === "bookmarks" && !synced?.bookmarked) return false;

      if (syncFilter === "synced" && !synced) return false;
      if (syncFilter === "not_synced" && synced) return false;
      if (syncFilter === "updates" && !hasUpdateAvailable(item, synced)) return false;

      if (selectedSubject !== "all") {
        const subj = item.subject || item.department || "";
        if (subj !== selectedSubject) return false;
      }

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const haystack = [
          item.title,
          item.course_name,
          item.course_code,
          item.course_title,
          item.subject,
          item.department,
          item.institution,
          item.school,
          item.year,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [mergedItems, syncedMap, activeTab, syncFilter, selectedSubject, searchTerm]);

  const handleOpenReader = async (item: LibraryCatalogItem) => {
    let synced = syncedMap.get(item.id);
    if (!synced) {
      if (!isOnline) {
        toast.info("This course is not synced yet. Queueing it for offline download.");
        await syncSingleCourse(item);
        return;
      }
      const downloaded = await syncSingleCourse(item);
      if (!downloaded) return;
      synced = downloaded;
    }

    setReaderSearch("");
    setReaderCourse(synced);
  };

  const handleDownloadClick = async (item: LibraryCatalogItem) => {
    const synced = syncedMap.get(item.id);
    if (synced) {
      downloadOfflineFile(synced);
      return;
    }

    if (!isOnline) {
      await syncSingleCourse(item);
      return;
    }

    if (item.file_url?.startsWith("generated://") && item.file_content) {
      downloadGeneratedCoursePdf(item);
      toast.success("Course textbook PDF downloaded");
      return;
    }

    if (item.file_url && item.file_url !== "#") {
      try {
        const response = await fetch(item.file_url);
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${item.course_code || item.title}.pdf`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        toast.success("Download started");
      } catch {
        window.open(item.file_url, "_blank", "noopener,noreferrer");
      }
    } else {
      toast.error("No download URL available for this resource");
    }
  };

  const handlePracticeQuiz = (item: LibraryCatalogItem) => {
    const synced = syncedMap.get(item.id);
    navigate("/cbt/course-material-test", {
      state: {
        selectedCourse: {
          id: item.id,
          course_name: item.course_name || item.title,
          course_code: item.course_code || item.subject || "COURSE",
          course_title: item.course_title || item.title,
          institution: item.institution || item.school || undefined,
          department: item.department || item.subject || undefined,
          file_url: item.file_url,
          file_content: synced?.file_content || item.file_content || undefined,
        },
      },
    });
  };

  const handleAddLocalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!localFile) {
      toast.error("Please select a file to save offline");
      return;
    }

    setIsAddingLocal(true);
    try {
      await addLocalCourse({
        title: localTitle || localFile.name.replace(/\.[^/.]+$/, ""),
        courseCode: localCode,
        subject: localSubject,
        file: localFile,
      });
      setAddLocalOpen(false);
      setLocalTitle("");
      setLocalCode("");
      setLocalSubject("");
      setLocalFile(null);
      setActiveTab("synced");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save local file");
    } finally {
      setIsAddingLocal(false);
    }
  };

  const [manualRefreshBusy, setManualRefreshBusy] = useState(false);
  const runManualRefresh = async () => {
    if (!isOnline) {
      toast.info("Device is offline. Queued items will sync automatically when reconnected.");
      return;
    }
    setManualRefreshBusy(true);
    try {
      await refreshLibrary({ runAutoSync: true, silent: false });
      if (outdatedCount === 0 && syncQueue.length === 0) {
        toast.success("Library catalog and offline courses are up to date.");
      }
    } finally {
      setManualRefreshBusy(false);
    }
  };

  const isPdfCourse = (course: SyncedOfflineCourse) => {
    return (
      course.mimeType?.includes("pdf") ||
      course.fileName?.toLowerCase().endsWith(".pdf") ||
      course.file_url?.toLowerCase().includes(".pdf")
    );
  };

  const highlightedTextLines = useMemo(() => {
    if (!readerCourse?.file_content) return [];
    const lines = readerCourse.file_content.split(/\r?\n/);
    if (!readerSearch.trim()) return lines;
    const q = readerSearch.toLowerCase();
    return lines.filter((line) => line.toLowerCase().includes(q));
  }, [readerCourse?.file_content, readerSearch]);

  return (
    <div className="container mx-auto px-4 py-6 max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <div className="flex items-center gap-2.5 mb-1">
            <h1 className="text-2xl md:text-3xl font-bold">Offline Course Library</h1>
            <Badge
              variant={isOnline ? "outline" : "secondary"}
              className={
                isOnline
                  ? "border-green-500/40 text-green-600 dark:text-green-400 bg-green-500/10"
                  : "border-amber-500/40 text-amber-600 dark:text-amber-400 bg-amber-500/10"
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
          <p className="text-sm md:text-base text-muted-foreground">
            Sync courses, study materials, and past questions to your device so you can read and study anytime without internet.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 w-full md:w-auto">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setActiveTab("topic_libraries")}
            className="flex-1 md:flex-initial"
          >
            <Layers className="h-4 w-4 mr-1.5" />
            Generate by Topic
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate("/cbt/offline-courses")}
            className="flex-1 md:flex-initial"
          >
            <GraduationCap className="h-4 w-4 mr-1.5" />
            Offline Courses &amp; Tests
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setAddLocalOpen(true)}
            className="flex-1 md:flex-initial"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Add Local File
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={runManualRefresh}
            disabled={!isOnline || manualRefreshBusy || isSyncingAll}
            className="flex-1 md:flex-initial"
          >
            <RefreshCw className={`h-4 w-4 mr-1.5 ${manualRefreshBusy ? "animate-spin" : ""}`} />
            Refresh & Sync
          </Button>
          <Button
            size="sm"
            onClick={() => syncCoursesBatch(unsyncedOrOutdatedItems)}
            disabled={isSyncingAll || unsyncedOrOutdatedItems.length === 0}
            className="flex-1 md:flex-initial bg-veno-primary hover:bg-veno-primary/90 text-white"
          >
            {isSyncingAll ? (
              <>
                <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                Syncing...
              </>
            ) : (
              <>
                <CloudDownload className="h-4 w-4 mr-1.5" />
                Sync All ({unsyncedOrOutdatedItems.length})
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Offline / Cached Catalog Notice */}
      {(!isOnline || usingCachedCatalog) && (
        <div className="flex items-start gap-3 p-4 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200">
          <WifiOff className="h-5 w-5 mt-0.5 flex-shrink-0" />
          <div className="text-sm">
            <p className="font-medium">
              {isOnline
                ? "Showing cached catalog while reconnecting"
                : "You are currently offline"}
            </p>
            <p className="text-xs opacity-90 mt-0.5">
              All {storageStats.syncedCount} synced course(s) open immediately offline. Any new courses you queue will sync automatically when your connection returns.
            </p>
          </div>
        </div>
      )}

      {/* Sync Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-green-500/10 flex items-center justify-center text-green-600 dark:text-green-400">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Synced Offline</p>
              <p className="text-xl font-bold">{storageStats.syncedCount}</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
              <HardDrive className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Offline Storage</p>
              <p className="text-xl font-bold">{formatBytes(storageStats.totalStoredBytes)}</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-amber-500/10 flex items-center justify-center text-amber-600 dark:text-amber-400">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Queued / Updates</p>
              <p className="text-xl font-bold">{syncQueue.length + outdatedCount}</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-blue-500/10 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <RefreshCw className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Last Synced</p>
              <p className="text-sm font-semibold">{formatRelativeTime(storageStats.lastCourseSyncAt || storageStats.lastCatalogSyncAt)}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Offline Study Network Data Reward (500 MB / hour) */}
      <OfflineDataRewardCard
        page="library"
        activityType="reading"
        courseId={readerCourse?.id}
        courseCode={readerCourse?.course_code}
        isOnline={isOnline}
      />

      {/* Search and Filter */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by course name, code (e.g. CSC101), subject, or school..."
              className="pl-9"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <Button
            variant="outline"
            onClick={() => setIsFiltersOpen(!isFiltersOpen)}
            className="sm:w-auto w-full flex items-center gap-2"
          >
            <Filter size={16} />
            Filters
          </Button>
        </div>

        <Collapsible open={isFiltersOpen} onOpenChange={setIsFiltersOpen}>
          <CollapsibleContent>
            <div className="bg-muted/50 p-4 rounded-lg border grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs">Subject / Department</Label>
                <Select value={selectedSubject} onValueChange={setSelectedSubject}>
                  <SelectTrigger>
                    <SelectValue placeholder="All Subjects" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectLabel>Subjects</SelectLabel>
                      <SelectItem value="all">All Subjects</SelectItem>
                      {uniqueSubjects.map((subject) => (
                        <SelectItem key={subject} value={subject}>
                          {subject}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Offline Sync Status</Label>
                <Select value={syncFilter} onValueChange={setSyncFilter}>
                  <SelectTrigger>
                    <SelectValue placeholder="All Statuses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Courses</SelectItem>
                    <SelectItem value="synced">Synced Offline Only</SelectItem>
                    <SelectItem value="not_synced">Not Synced Yet</SelectItem>
                    <SelectItem value="updates">Updates Available</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CollapsibleContent>
        </Collapsible>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid grid-cols-2 sm:grid-cols-6 h-auto gap-1 mb-6">
          <TabsTrigger value="all" className="text-xs sm:text-sm py-2">
            All ({mergedItems.length})
          </TabsTrigger>
          <TabsTrigger value="synced" className="text-xs sm:text-sm py-2">
            Synced Offline ({syncedCourses.length})
          </TabsTrigger>
          <TabsTrigger value="topic_libraries" className="text-xs sm:text-sm py-2">
            Topic Libraries
          </TabsTrigger>
          <TabsTrigger value="courses" className="text-xs sm:text-sm py-2">
            Courses
          </TabsTrigger>
          <TabsTrigger value="past_questions" className="text-xs sm:text-sm py-2">
            Past Questions
          </TabsTrigger>
          <TabsTrigger value="bookmarks" className="text-xs sm:text-sm py-2">
            Bookmarks
          </TabsTrigger>
        </TabsList>

        <TabsContent value="topic_libraries" className="space-y-4">
          <TopicLibraryBuilder
            initialSubject={navState?.initialSubject || "all"}
            initialTopic={navState?.initialTopic}
            initialExamType={navState?.initialExamType || "all"}
            onLibraryGenerated={() => refreshLibrary({ runAutoSync: false, silent: true })}
          />
        </TabsContent>

        <TabsContent value={activeTab !== "topic_libraries" ? activeTab : "__hidden__"} className="space-y-4">
          {isLoading ? (
            <Card>
              <CardContent className="py-12 flex flex-col items-center justify-center gap-3">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
                <p className="text-sm text-muted-foreground">Loading offline & cloud library...</p>
              </CardContent>
            </Card>
          ) : filteredItems.length === 0 ? (
            <Card>
              <CardContent className="text-center py-12 space-y-3">
                <FileText className="mx-auto h-12 w-12 text-muted-foreground opacity-30" />
                <h3 className="text-lg font-medium">
                  {activeTab === "synced"
                    ? "No synced offline courses yet"
                    : "No matching resources found"}
                </h3>
                <p className="text-sm text-muted-foreground max-w-md mx-auto">
                  {activeTab === "synced"
                    ? "Switch to All Courses to sync materials for offline reading, or add your own PDF/TXT file."
                    : "Try clearing your search or filters, or add a local study file directly."}
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  {activeTab === "synced" && (
                    <Button variant="outline" onClick={() => setActiveTab("all")}>
                      Browse All Courses
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => setAddLocalOpen(true)}>
                    <Upload className="h-4 w-4 mr-1.5" />
                    Add Local Study File
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredItems.map((item) => {
                const synced = syncedMap.get(item.id);
                const queued = queueMap.get(item.id);
                const activeSync = activeSyncMap[item.id];
                const outdated = hasUpdateAvailable(item, synced);

                return (
                  <motion.div
                    key={item.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                  >
                    <Card
                      className={`h-full flex flex-col justify-between transition-colors ${
                        synced ? "border-green-500/30 bg-green-500/[0.02]" : ""
                      }`}
                    >
                      <CardHeader className="pb-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {item.course_code && (
                              <Badge variant="secondary" className="text-xs">
                                {item.course_code}
                              </Badge>
                            )}
                            {item.exam_type && (
                              <Badge variant="secondary" className="text-xs">
                                {item.exam_type.toUpperCase()}
                              </Badge>
                            )}
                            {item.source === "local_upload" && (
                              <Badge variant="outline" className="text-xs">
                                Local File
                              </Badge>
                            )}
                            {synced && !outdated && (
                              <Badge className="bg-green-600 hover:bg-green-600 text-white text-xs">
                                <CheckCircle2 className="h-3 w-3 mr-1" />
                                Offline Ready
                              </Badge>
                            )}
                            {outdated && (
                              <Badge className="bg-amber-500 hover:bg-amber-500 text-white text-xs">
                                <AlertCircle className="h-3 w-3 mr-1" />
                                Update Available
                              </Badge>
                            )}
                            {!synced && queued && (
                              <Badge variant="outline" className="border-amber-500 text-amber-600 text-xs">
                                <Clock className="h-3 w-3 mr-1" />
                                Queued
                              </Badge>
                            )}
                          </div>

                          {synced && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 flex-shrink-0"
                              onClick={() => toggleBookmark(item.id)}
                              title={synced.bookmarked ? "Remove bookmark" : "Bookmark"}
                            >
                              <Bookmark
                                className={`h-4 w-4 ${
                                  synced.bookmarked
                                    ? "fill-amber-500 text-amber-500"
                                    : "text-muted-foreground"
                                }`}
                              />
                            </Button>
                          )}
                        </div>

                        <CardTitle className="text-base md:text-lg leading-snug pt-1">
                          {item.title}
                        </CardTitle>
                        <CardDescription className="text-xs sm:text-sm line-clamp-2">
                          {item.course_title || item.subject || "Course Material"}
                          {item.institution ? ` • ${item.institution}` : ""}
                          {item.year ? ` • ${item.year}` : ""}
                        </CardDescription>
                      </CardHeader>

                      <CardContent className="space-y-3 pt-0">
                        {/* Metadata & Progress */}
                        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                          {item.department && <span>{item.department}</span>}
                          {synced && (
                            <span>Cached: {formatBytes(synced.storedBytes)}</span>
                          )}
                          {!synced && item.file_size ? (
                            <span>Size: {formatBytes(item.file_size)}</span>
                          ) : null}
                          {synced && (synced.readingProgress ?? 0) > 0 && (
                            <span className="text-primary font-medium">
                              Read {synced.readingProgress}%
                            </span>
                          )}
                        </div>

                        {activeSync && (
                          <div className="space-y-1">
                            <div className="flex justify-between text-xs text-muted-foreground">
                              <span>
                                {activeSync.stage === "fetching_metadata"
                                  ? "Fetching course info..."
                                  : activeSync.stage === "downloading_file"
                                  ? "Downloading course file..."
                                  : "Saving offline..."}
                              </span>
                              <span>{activeSync.progress}%</span>
                            </div>
                            <Progress value={activeSync.progress} className="h-1.5" />
                          </div>
                        )}

                        {/* Actions */}
                        <div className="flex flex-wrap gap-2 pt-1">
                          <Button
                            size="sm"
                            variant={synced ? "default" : "outline"}
                            className={
                              synced
                                ? "bg-veno-primary hover:bg-veno-primary/90 text-white"
                                : ""
                            }
                            onClick={() => handleOpenReader(item)}
                            disabled={Boolean(activeSync)}
                          >
                            <Eye className="h-3.5 w-3.5 mr-1.5" />
                            {synced ? "Read Offline" : "Open & Sync"}
                          </Button>

                          {(!synced || outdated) && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => syncSingleCourse(item)}
                              disabled={Boolean(activeSync)}
                            >
                              <CloudDownload className="h-3.5 w-3.5 mr-1.5" />
                              {outdated
                                ? "Update Offline"
                                : queued
                                ? "Queued"
                                : isOnline
                                ? "Sync Offline"
                                : "Queue Sync"}
                            </Button>
                          )}

                          {queued && !synced && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => removeFromQueue(item.id)}
                            >
                              Cancel Queue
                            </Button>
                          )}

                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleDownloadClick(item)}
                            disabled={Boolean(activeSync)}
                          >
                            <Download className="h-3.5 w-3.5 mr-1.5" />
                            Download
                          </Button>

                          {item.source === "course_material" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handlePracticeQuiz(item)}
                            >
                              <GraduationCap className="h-3.5 w-3.5 mr-1.5" />
                              Quiz
                            </Button>
                          )}

                          {synced && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-destructive hover:text-destructive ml-auto"
                              onClick={() => removeSyncedCourse(item.id, item.title)}
                              title="Remove from offline storage"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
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
      </Tabs>

      {/* Offline Reader Dialog */}
      <Dialog open={Boolean(readerCourse)} onOpenChange={(open) => !open && setReaderCourse(null)}>
        <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col">
          {readerCourse && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  {readerCourse.course_code && (
                    <Badge variant="secondary">{readerCourse.course_code}</Badge>
                  )}
                  <Badge className="bg-green-600 text-white">Available Offline</Badge>
                </div>
                <DialogTitle className="text-lg md:text-xl">{readerCourse.title}</DialogTitle>
                <DialogDescription>
                  {readerCourse.course_title || readerCourse.subject} • Synced{" "}
                  {formatRelativeTime(readerCourse.syncedAt)}
                </DialogDescription>
              </DialogHeader>

              {/* Progress + Actions Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2 border-y">
                <div className="flex items-center gap-3 flex-1">
                  <span className="text-xs font-medium whitespace-nowrap">
                    Progress: {readerCourse.readingProgress ?? 0}%
                  </span>
                  <Slider
                    value={[readerCourse.readingProgress ?? 0]}
                    max={100}
                    step={5}
                    onValueChange={([val]) => {
                      setReaderCourse((prev) =>
                        prev ? { ...prev, readingProgress: val } : null
                      );
                      updateReadingProgress(readerCourse.id, val);
                    }}
                    className="max-w-[200px]"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => downloadOfflineFile(readerCourse)}
                  >
                    <Download className="h-3.5 w-3.5 mr-1.5" />
                    Save Copy
                  </Button>
                  {readerCourse.source === "course_material" && (
                    <Button
                      size="sm"
                      onClick={() => {
                        const target = readerCourse;
                        setReaderCourse(null);
                        handlePracticeQuiz(target);
                      }}
                    >
                      <GraduationCap className="h-3.5 w-3.5 mr-1.5" />
                      Generate Quiz
                    </Button>
                  )}
                </div>
              </div>

              {/* Reader Content */}
              <div className="flex-1 overflow-y-auto space-y-4 py-2 min-h-[300px]">
                {readerObjectUrl && isPdfCourse(readerCourse) ? (
                  <div className="space-y-2">
                    <iframe
                      src={readerObjectUrl}
                      title={readerCourse.title}
                      className="w-full h-[55vh] rounded-md border bg-white"
                    />
                    {readerCourse.file_content && (
                      <details className="border rounded-md p-3">
                        <summary className="text-sm font-medium cursor-pointer">
                          View Extracted Text Version
                        </summary>
                        <pre className="mt-3 text-xs sm:text-sm whitespace-pre-wrap font-sans leading-relaxed text-foreground">
                          {readerCourse.file_content}
                        </pre>
                      </details>
                    )}
                  </div>
                ) : readerCourse.file_content ? (
                  <div className="space-y-3">
                    <div className="relative">
                      <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                      <Input
                        placeholder="Search within this course..."
                        value={readerSearch}
                        onChange={(e) => setReaderSearch(e.target.value)}
                        className="pl-9 h-9 text-sm"
                      />
                    </div>
                    <div className="p-4 rounded-lg border bg-muted/20 max-h-[52vh] overflow-y-auto">
                      {highlightedTextLines.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No matching text found.</p>
                      ) : (
                        <div className="space-y-2 text-sm leading-relaxed whitespace-pre-wrap">
                          {highlightedTextLines.join("\n")}
                        </div>
                      )}
                    </div>
                  </div>
                ) : readerObjectUrl ? (
                  <div className="text-center py-10 space-y-4">
                    <BookOpen className="h-12 w-12 mx-auto text-primary" />
                    <div>
                      <h4 className="font-semibold">File Cached Offline</h4>
                      <p className="text-sm text-muted-foreground mt-1">
                        This file format ({readerCourse.fileName || "document"}) is stored locally on your device.
                      </p>
                    </div>
                    <Button onClick={() => downloadOfflineFile(readerCourse)}>
                      <Download className="h-4 w-4 mr-2" />
                      Open / Download File
                    </Button>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground text-center py-8">
                    No readable content cached for this course.
                  </p>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Add Local Study File Dialog */}
      <Dialog open={addLocalOpen} onOpenChange={setAddLocalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Save Local Study Material Offline</DialogTitle>
            <DialogDescription>
              Store your own PDF, DOCX, PPTX, or TXT notes directly in your offline library. Works even without internet.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddLocalSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="local-title">Course / Material Title</Label>
              <Input
                id="local-title"
                placeholder="e.g., Organic Chemistry Lecture Notes"
                value={localTitle}
                onChange={(e) => setLocalTitle(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="local-code">Course Code</Label>
                <Input
                  id="local-code"
                  placeholder="e.g., CHM201"
                  value={localCode}
                  onChange={(e) => setLocalCode(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="local-subject">Subject</Label>
                <Input
                  id="local-subject"
                  placeholder="e.g., Chemistry"
                  value={localSubject}
                  onChange={(e) => setLocalSubject(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="local-file">Select File *</Label>
              <Input
                id="local-file"
                type="file"
                accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.md"
                onChange={(e) => setLocalFile(e.target.files?.[0] || null)}
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddLocalOpen(false)}
                disabled={isAddingLocal}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={!localFile || isAddingLocal}>
                {isAddingLocal ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <CloudDownload className="h-4 w-4 mr-2" />
                    Save Offline
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Library;
