import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  BookOpen,
  CheckCircle2,
  ExternalLink,
  GraduationCap,
  Loader2,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-react';
import {
  OPENSTAX_SUBJECTS,
  OpenStaxCourseSeed,
  UNIVERSITY_LEVELS,
} from '@/data/openstaxCourses';
import { OpenStaxService, UploadOpenStaxProgress } from '@/services/openstaxService';
import { toast } from 'sonner';

interface ExistingCourseMaterial {
  id: string;
  course_code: string;
  course_name: string;
  file_url: string;
}

interface OpenStaxImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingMaterials: ExistingCourseMaterial[];
  userId?: string | null;
  onImportComplete: () => void;
}

export const OpenStaxImportDialog: React.FC<OpenStaxImportDialogProps> = ({
  open,
  onOpenChange,
  existingMaterials,
  userId,
  onImportComplete,
}) => {
  const [courses, setCourses] = useState<OpenStaxCourseSeed[]>([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState<UploadOpenStaxProgress | null>(null);

  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  const loadCatalog = async (refreshLive = false) => {
    setIsLoadingCatalog(true);
    try {
      const res = await OpenStaxService.getCollegeCourses(refreshLive);
      setCourses(res.courses);
      if (refreshLive) {
        toast.success(
          res.source === 'live'
            ? `Refreshed ${res.courses.length} live 100L+ courses from OpenStax`
            : 'Loaded verified OpenStax 100L+ course catalog'
        );
      }
    } finally {
      setIsLoadingCatalog(false);
    }
  };

  useEffect(() => {
    if (open && courses.length === 0) {
      void loadCatalog(false);
    }
  }, [open, courses.length]);

  const existingCodes = useMemo(
    () => new Set(existingMaterials.map((m) => m.course_code.toUpperCase().trim())),
    [existingMaterials]
  );
  const existingUrls = useMemo(
    () => new Set(existingMaterials.map((m) => m.file_url.trim())),
    [existingMaterials]
  );

  const isAlreadyUploaded = useCallback(
    (course: OpenStaxCourseSeed) =>
      existingCodes.has(course.course_code.toUpperCase().trim()) ||
      existingUrls.has(course.file_url.trim()),
    [existingCodes, existingUrls]
  );

  const filteredCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return courses.filter((c) => {
      if (subjectFilter !== 'all' && c.subject !== subjectFilter) return false;
      if (levelFilter !== 'all' && c.level !== levelFilter) return false;
      if (!q) return true;
      return (
        c.course_name.toLowerCase().includes(q) ||
        c.course_code.toLowerCase().includes(q) ||
        c.department.toLowerCase().includes(q) ||
        c.subject.toLowerCase().includes(q)
      );
    });
  }, [courses, subjectFilter, levelFilter, searchQuery]);

  const pendingInFilter = useMemo(
    () => filteredCourses.filter((c) => !isAlreadyUploaded(c)),
    [filteredCourses, isAlreadyUploaded]
  );

  const toggleSelection = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllNew = () => {
    setSelectedIds(new Set(pendingInFilter.map((c) => c.openstaxId)));
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const runUpload = async (targetCourses: OpenStaxCourseSeed[]) => {
    if (targetCourses.length === 0) {
      toast.info('No new OpenStax courses selected to upload');
      return;
    }

    setIsUploading(true);
    setProgress({ completed: 0, total: targetCourses.length, currentTitle: 'Starting upload...' });

    try {
      const result = await OpenStaxService.uploadCoursesToDatabase({
        courses: targetCourses,
        existingMaterials,
        uploadedBy: userId,
        onProgress: setProgress,
      });

      if (result.failed > 0 && result.uploaded === 0) {
        toast.error(`Upload failed: ${result.errors[0] || 'Check admin permissions'}`);
        return;
      }

      toast.success(
        `Uploaded ${result.uploaded} OpenStax courses` +
          (result.skipped > 0 ? ` (${result.skipped} already existed)` : '') +
          (result.failed > 0 ? ` • ${result.failed} failed` : '')
      );

      setSelectedIds(new Set());
      onImportComplete();
      if (result.failed === 0) {
        onOpenChange(false);
      }
    } finally {
      setIsUploading(false);
      setProgress(null);
    }
  };

  const handleUploadSelected = () => {
    const selected = courses.filter((c) => selectedIds.has(c.openstaxId));
    void runUpload(selected);
  };

  const handleUploadAllNew = () => {
    void runUpload(pendingInFilter);
  };

  const progressPercent =
    progress && progress.total > 0
      ? Math.round((progress.completed / progress.total) * 100)
      : 0;

  return (
    <Dialog open={open} onOpenChange={(next) => !isUploading && onOpenChange(next)}>
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="flex items-center gap-2 text-lg">
                <GraduationCap className="h-5 w-5 text-veno-primary" />
                Nigerian University Courses & GST (100 Level+)
              </DialogTitle>
              <DialogDescription className="mt-1">
                Upload NUC Nigerian GST (Nigerian History, Use of English, Civic Studies) and 100L–400L courses directly into course materials.
              </DialogDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadCatalog(true)}
              disabled={isLoadingCatalog || isUploading}
            >
              <RefreshCw className={`h-4 w-4 mr-1.5 ${isLoadingCatalog ? 'animate-spin' : ''}`} />
              Refresh OpenStax
            </Button>
          </div>
        </DialogHeader>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search course, code, dept..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8"
              disabled={isUploading}
            />
          </div>

          <Select value={subjectFilter} onValueChange={setSubjectFilter} disabled={isUploading}>
            <SelectTrigger>
              <SelectValue placeholder="All Subjects" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All OpenStax Subjects</SelectItem>
              {OPENSTAX_SUBJECTS.map((subj) => (
                <SelectItem key={subj} value={subj}>
                  {subj}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={levelFilter} onValueChange={setLevelFilter} disabled={isUploading}>
            <SelectTrigger>
              <SelectValue placeholder="All Levels (100L+)" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Levels (100L – 400L)</SelectItem>
              {UNIVERSITY_LEVELS.map((lvl) => (
                <SelectItem key={lvl} value={lvl}>
                  {lvl}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Selection toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground py-1 border-b">
          <span>
            Showing {filteredCourses.length} courses ({pendingInFilter.length} not yet uploaded)
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs"
              onClick={selectAllNew}
              disabled={pendingInFilter.length === 0 || isUploading}
            >
              Select All New ({pendingInFilter.length})
            </Button>
            {selectedIds.size > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={clearSelection}
                disabled={isUploading}
              >
                Clear ({selectedIds.size})
              </Button>
            )}
          </div>
        </div>

        {/* Upload progress */}
        {isUploading && progress && (
          <div className="space-y-1.5 p-3 rounded-lg bg-muted/50 border">
            <div className="flex justify-between text-xs font-medium">
              <span className="truncate">Uploading: {progress.currentTitle}</span>
              <span>{progress.completed}/{progress.total} ({progressPercent}%)</span>
            </div>
            <Progress value={progressPercent} className="h-2" />
          </div>
        )}

        {/* Course list */}
        <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-[260px]">
          {isLoadingCatalog && courses.length === 0 ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : filteredCourses.length === 0 ? (
            <div className="text-center py-10 text-sm text-muted-foreground">
              No OpenStax courses match the selected filters.
            </div>
          ) : (
            filteredCourses.map((course) => {
              const uploaded = isAlreadyUploaded(course);
              const checked = selectedIds.has(course.openstaxId);

              return (
                <div
                  key={course.openstaxId}
                  className={`flex items-start gap-3 p-3 rounded-lg border transition-colors ${
                    uploaded
                      ? 'bg-muted/30 opacity-75'
                      : checked
                      ? 'border-veno-primary bg-veno-primary/5'
                      : 'hover:bg-accent/40'
                  }`}
                >
                  <Checkbox
                    checked={uploaded || checked}
                    disabled={uploaded || isUploading}
                    onCheckedChange={() => toggleSelection(course.openstaxId)}
                    className="mt-1"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm">{course.course_name}</span>
                      <Badge variant="secondary" className="text-xs">
                        {course.course_code}
                      </Badge>
                      <Badge variant="outline" className="text-xs">
                        {course.level}
                      </Badge>
                      <Badge variant="outline" className="text-xs">
                        {course.subject}
                      </Badge>
                      {uploaded && (
                        <Badge className="bg-green-600/15 text-green-700 dark:text-green-400 border-green-500/30 text-xs">
                          <CheckCircle2 className="h-3 w-3 mr-1" />
                          Uploaded
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                      {course.description}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <BookOpen className="h-3 w-3" />
                        {course.department}
                      </span>
                      <a
                        href={course.webview_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-veno-primary hover:underline"
                      >
                        OpenStax Textbook
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <DialogFooter className="gap-2 pt-2 border-t flex-col sm:flex-row">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isUploading}
          >
            Close
          </Button>
          <Button
            variant="secondary"
            onClick={handleUploadAllNew}
            disabled={isUploading || pendingInFilter.length === 0}
          >
            {isUploading ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Upload className="h-4 w-4 mr-2" />
            )}
            Upload All Filtered ({pendingInFilter.length})
          </Button>
          <Button
            onClick={handleUploadSelected}
            disabled={isUploading || selectedIds.size === 0}
          >
            {isUploading ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Upload className="h-4 w-4 mr-2" />
            )}
            Upload Selected ({selectedIds.size})
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
