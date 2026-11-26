import { useState, useEffect, useCallback, useRef } from 'react';
import {
  OfflineLibraryService,
  LibraryCatalogItem,
  SyncedOfflineCourse,
  SyncQueueEntry,
  StorageStats,
  SyncProgressInfo,
  OfflineCourseTest,
  OfflineTestAttempt,
} from '@/services/offlineLibraryService';
import { OfflineCourseTestService } from '@/services/offlineCourseTestService';
import { toast } from 'sonner';

export function useOfflineLibrary() {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [catalog, setCatalog] = useState<LibraryCatalogItem[]>([]);
  const [syncedCourses, setSyncedCourses] = useState<SyncedOfflineCourse[]>([]);
  const [syncQueue, setSyncQueue] = useState<SyncQueueEntry[]>([]);
  const [offlineTests, setOfflineTests] = useState<OfflineCourseTest[]>([]);
  const [offlineAttempts, setOfflineAttempts] = useState<OfflineTestAttempt[]>([]);
  const [storageStats, setStorageStats] = useState<StorageStats>({
    syncedCount: 0,
    totalStoredBytes: 0,
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSyncingAll, setIsSyncingAll] = useState<boolean>(false);
  const [activeSyncMap, setActiveSyncMap] = useState<Record<string, SyncProgressInfo>>({});
  const [usingCachedCatalog, setUsingCachedCatalog] = useState<boolean>(false);
  const isRefreshingRef = useRef(false);

  const loadLocalState = useCallback(async () => {
    const [synced, queue, stats, tests, attempts] = await Promise.all([
      OfflineLibraryService.getSyncedCourses(),
      OfflineLibraryService.getSyncQueue(),
      OfflineLibraryService.getStorageStats(),
      OfflineLibraryService.getOfflineTests(),
      OfflineLibraryService.getOfflineAttempts(),
    ]);
    setSyncedCourses(synced);
    setSyncQueue(queue);
    setStorageStats(stats);
    setOfflineTests(tests);
    setOfflineAttempts(attempts);
    return { synced, queue, tests, attempts };
  }, []);

  const refreshLibrary = useCallback(
    async (options?: { runAutoSync?: boolean; silent?: boolean }) => {
      if (isRefreshingRef.current) return;
      isRefreshingRef.current = true;

      try {
        const [{ items, fromCache }] = await Promise.all([
          OfflineLibraryService.fetchAndCacheCatalog(),
          loadLocalState(),
        ]);

        setCatalog(items);
        setUsingCachedCatalog(fromCache);

        if (options?.runAutoSync && !fromCache && navigator.onLine) {
          const [result, attemptsSynced] = await Promise.all([
            OfflineLibraryService.syncPendingAndUpdates(items, (info) => {
              setActiveSyncMap((prev) => ({ ...prev, [info.courseId]: info }));
            }),
            OfflineLibraryService.syncPendingAttempts(),
          ]);

          setActiveSyncMap({});
          await loadLocalState();

          if (result.syncedCount > 0 || result.updatedCount > 0) {
            toast.success(
              `Synced ${result.syncedCount + result.updatedCount} offline course${
                result.syncedCount + result.updatedCount > 1 ? 's' : ''
              }`
            );
          } else if (!options?.silent && result.failedCount > 0) {
            toast.error(`${result.failedCount} course(s) could not be synced`);
          }

          if (attemptsSynced > 0) {
            toast.success(`Synced ${attemptsSynced} offline test attempt(s)`);
          }
        }
      } catch (error) {
        console.error('Error loading offline library:', error);
        if (!options?.silent) {
          toast.error('Failed to load library catalog');
        }
      } finally {
        isRefreshingRef.current = false;
        setIsLoading(false);
      }
    },
    [loadLocalState]
  );

  useEffect(() => {
    refreshLibrary({ runAutoSync: navigator.onLine, silent: true });

    const handleOnline = () => {
      setIsOnline(true);
      toast.info('Back online — checking offline courses & test results for sync...');
      refreshLibrary({ runAutoSync: true, silent: false });
    };

    const handleOffline = () => {
      setIsOnline(false);
      setUsingCachedCatalog(true);
      toast.info('You are offline. Synced courses and offline tests remain available.');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [refreshLibrary]);

  const syncSingleCourse = useCallback(
    async (item: LibraryCatalogItem) => {
      if (!navigator.onLine) {
        await OfflineLibraryService.queueForSync(item);
        await loadLocalState();
        toast.info(`"${item.title}" queued — will download automatically when online.`);
        return null;
      }

      try {
        const synced = await OfflineLibraryService.syncCourse(item, (info) => {
          setActiveSyncMap((prev) => ({ ...prev, [info.courseId]: info }));
        });
        await loadLocalState();
        toast.success(`"${item.title}" synced for offline use`);
        return synced;
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Failed to sync course';
        toast.error(msg);
        return null;
      } finally {
        setActiveSyncMap((prev) => {
          const next = { ...prev };
          delete next[item.id];
          return next;
        });
      }
    },
    [loadLocalState]
  );

  const syncCourseWithTest = useCallback(
    async (
      item: LibraryCatalogItem,
      options?: { preferAI?: boolean; difficulty?: 'beginner' | 'intermediate' | 'advanced' }
    ) => {
      if (!navigator.onLine) {
        await OfflineLibraryService.queueForSync(item);
        await loadLocalState();
        toast.info(`"${item.title}" queued to sync course & test when online.`);
        return null;
      }

      try {
        setActiveSyncMap((prev) => ({
          ...prev,
          [item.id]: {
            courseId: item.id,
            title: item.title,
            progress: 25,
            stage: 'downloading_file',
          },
        }));

        const result = await OfflineCourseTestService.syncCourseWithOfflineTest(item, options);
        await loadLocalState();
        toast.success(
          result.offlineTest
            ? `"${item.title}" & offline test synced!`
            : `"${item.title}" synced offline!`
        );
        return result;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to sync course & test');
        return null;
      } finally {
        setActiveSyncMap((prev) => {
          const next = { ...prev };
          delete next[item.id];
          return next;
        });
      }
    },
    [loadLocalState]
  );

  const syncCoursesBatch = useCallback(
    async (items: LibraryCatalogItem[], includeTests = false) => {
      if (items.length === 0) {
        toast.info('All courses in this list are already synced.');
        return;
      }

      if (!navigator.onLine) {
        for (const item of items) {
          await OfflineLibraryService.queueForSync(item);
        }
        await loadLocalState();
        toast.info(`Queued ${items.length} course(s) to sync once back online.`);
        return;
      }

      setIsSyncingAll(true);
      let successCount = 0;
      let failCount = 0;

      try {
        for (const item of items) {
          try {
            if (includeTests) {
              setActiveSyncMap((prev) => ({
                ...prev,
                [item.id]: {
                  courseId: item.id,
                  title: item.title,
                  progress: 40,
                  stage: 'downloading_file',
                },
              }));
              await OfflineCourseTestService.syncCourseWithOfflineTest(item, { preferAI: false });
            } else {
              await OfflineLibraryService.syncCourse(item, (info) => {
                setActiveSyncMap((prev) => ({ ...prev, [info.courseId]: info }));
              });
            }
            successCount++;
          } catch {
            failCount++;
          } finally {
            setActiveSyncMap((prev) => {
              const next = { ...prev };
              delete next[item.id];
              return next;
            });
          }
        }
        await loadLocalState();

        if (successCount > 0 && failCount === 0) {
          toast.success(
            `Synced ${successCount} course${successCount > 1 ? 's' : ''}${
              includeTests ? ' with offline tests' : ''
            }!`
          );
        } else if (successCount > 0) {
          toast.warning(`Synced ${successCount} course(s); ${failCount} failed.`);
        } else {
          toast.error('Failed to sync courses for offline use.');
        }
      } finally {
        setIsSyncingAll(false);
      }
    },
    [loadLocalState]
  );

  const generateOfflineTestForCourse = useCallback(
    async (params: {
      course: LibraryCatalogItem | SyncedOfflineCourse;
      difficulty?: 'beginner' | 'intermediate' | 'advanced';
      mcqCount?: number;
      timeLimitMinutes?: number;
      preferAI?: boolean;
    }) => {
      try {
        const test =
          params.preferAI && navigator.onLine
            ? await OfflineCourseTestService.generateAndCacheCourseTest({
                course: params.course,
                difficulty: params.difficulty,
                preferAI: true,
              })
            : await OfflineCourseTestService.generateOfflineTestFromMaterial({
                course: params.course,
                difficulty: params.difficulty,
                mcqCount: params.mcqCount,
                timeLimitMinutes: params.timeLimitMinutes,
              });

        await loadLocalState();
        toast.success(
          `Offline test ready (${test.sections.sectionA.length} MCQs${
            test.sections.sectionB.length ? `, ${test.sections.sectionB.length} Short Answer` : ''
          })`
        );
        return test;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to build offline test');
        return null;
      }
    },
    [loadLocalState]
  );

  const deleteOfflineTest = useCallback(
    async (testId: string) => {
      await OfflineLibraryService.deleteOfflineTest(testId);
      await loadLocalState();
      toast.success('Offline test deleted');
    },
    [loadLocalState]
  );

  const recordOfflineAttempt = useCallback(
    async (attempt: OfflineTestAttempt) => {
      await OfflineLibraryService.saveOfflineAttempt(attempt);
      if (navigator.onLine) {
        await OfflineLibraryService.syncPendingAttempts();
      }
      await loadLocalState();
    },
    [loadLocalState]
  );

  const syncPendingAttempts = useCallback(async () => {
    if (!navigator.onLine) {
      toast.info('Connect to the internet to sync offline test results.');
      return 0;
    }
    const count = await OfflineLibraryService.syncPendingAttempts();
    await loadLocalState();
    if (count > 0) {
      toast.success(`Synced ${count} offline test result(s)`);
    } else {
      toast.info('All offline test results are already synced.');
    }
    return count;
  }, [loadLocalState]);

  const removeSyncedCourse = useCallback(
    async (id: string, title?: string) => {
      await OfflineLibraryService.removeSyncedCourse(id);
      await loadLocalState();
      toast.success(title ? `Removed "${title}" from offline storage` : 'Removed from offline storage');
    },
    [loadLocalState]
  );

  const removeFromQueue = useCallback(
    async (id: string) => {
      await OfflineLibraryService.removeFromSyncQueue(id);
      await loadLocalState();
      toast.info('Removed from sync queue');
    },
    [loadLocalState]
  );

  const toggleBookmark = useCallback(
    async (id: string) => {
      await OfflineLibraryService.toggleBookmark(id);
      await loadLocalState();
    },
    [loadLocalState]
  );

  const updateReadingProgress = useCallback(
    async (id: string, progress: number) => {
      await OfflineLibraryService.updateReadingProgress(id, progress);
      await loadLocalState();
    },
    [loadLocalState]
  );

  const addLocalCourse = useCallback(
    async (params: { title: string; courseCode?: string; subject?: string; file: File }) => {
      const added = await OfflineLibraryService.addLocalCourse(params);
      await loadLocalState();
      toast.success(`"${added.title}" saved to your offline library`);
      return added;
    },
    [loadLocalState]
  );

  const downloadOfflineFile = useCallback((course: SyncedOfflineCourse) => {
    if (course.fileBlob) {
      const url = URL.createObjectURL(course.fileBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = course.fileName || `${course.title}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success('Offline file download started');
      return;
    }

    if (course.file_content) {
      const blob = new Blob([course.file_content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${course.course_code || course.title}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success('Course text downloaded');
      return;
    }

    toast.error('No downloadable offline content found for this item');
  }, []);

  return {
    isOnline,
    catalog,
    syncedCourses,
    syncQueue,
    offlineTests,
    offlineAttempts,
    storageStats,
    isLoading,
    isSyncingAll,
    activeSyncMap,
    usingCachedCatalog,
    refreshLibrary,
    syncSingleCourse,
    syncCourseWithTest,
    syncCoursesBatch,
    generateOfflineTestForCourse,
    deleteOfflineTest,
    recordOfflineAttempt,
    syncPendingAttempts,
    removeSyncedCourse,
    removeFromQueue,
    toggleBookmark,
    updateReadingProgress,
    addLocalCourse,
    downloadOfflineFile,
  };
}
