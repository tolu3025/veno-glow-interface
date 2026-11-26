import { useState, useEffect, useCallback, useRef } from 'react';
import {
  OfflineLibraryService,
  LibraryCatalogItem,
  SyncedOfflineCourse,
  SyncQueueEntry,
  StorageStats,
  SyncProgressInfo,
} from '@/services/offlineLibraryService';
import { toast } from 'sonner';

export function useOfflineLibrary() {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [catalog, setCatalog] = useState<LibraryCatalogItem[]>([]);
  const [syncedCourses, setSyncedCourses] = useState<SyncedOfflineCourse[]>([]);
  const [syncQueue, setSyncQueue] = useState<SyncQueueEntry[]>([]);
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
    const [synced, queue, stats] = await Promise.all([
      OfflineLibraryService.getSyncedCourses(),
      OfflineLibraryService.getSyncQueue(),
      OfflineLibraryService.getStorageStats(),
    ]);
    setSyncedCourses(synced);
    setSyncQueue(queue);
    setStorageStats(stats);
    return { synced, queue };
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
          const result = await OfflineLibraryService.syncPendingAndUpdates(items, (info) => {
            setActiveSyncMap((prev) => ({ ...prev, [info.courseId]: info }));
          });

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
      toast.info('Back online — checking offline courses for sync...');
      refreshLibrary({ runAutoSync: true, silent: false });
    };

    const handleOffline = () => {
      setIsOnline(false);
      setUsingCachedCatalog(true);
      toast.info('You are offline. Synced courses remain available.');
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

  const syncCoursesBatch = useCallback(
    async (items: LibraryCatalogItem[]) => {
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
            await OfflineLibraryService.syncCourse(item, (info) => {
              setActiveSyncMap((prev) => ({ ...prev, [info.courseId]: info }));
            });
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
          toast.success(`Successfully synced ${successCount} course${successCount > 1 ? 's' : ''} for offline use!`);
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
  };
}
