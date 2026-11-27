import { supabase, isOnline } from '@/integrations/supabase/client';
import { generateCourseTextbookPdfBlob } from '@/utils/coursePdfGenerator';

export type LibraryItemSource = 'course_material' | 'past_question' | 'local_upload';
export type SyncItemStatus = 'synced' | 'outdated' | 'error';

const EXCLUDED_FOREIGN_COURSE_PATTERNS = [
  /college\s*success/i,
  /u\.?s\.?\s*history/i,
  /american\s*history/i,
  /american\s*government/i,
];

function isExcludedForeignCourse(title?: string | null, fileUrl?: string | null): boolean {
  const haystack = `${title || ''} ${fileUrl || ''}`;
  return EXCLUDED_FOREIGN_COURSE_PATTERNS.some((pattern) => pattern.test(haystack));
}

export interface LibraryCatalogItem {
  id: string;
  source: LibraryItemSource;
  title: string;
  course_code?: string;
  course_name?: string;
  course_title?: string;
  subject?: string;
  institution?: string | null;
  department?: string | null;
  school?: string;
  year?: string;
  exam_type?: string;
  file_url: string;
  file_content?: string | null;
  file_size?: number;
  created_at: string;
  updated_at: string;
}

export interface SyncedOfflineCourse extends LibraryCatalogItem {
  syncedAt: string;
  serverUpdatedAt: string;
  syncStatus: SyncItemStatus;
  hasFileBlob: boolean;
  fileBlob?: Blob;
  mimeType?: string;
  fileName?: string;
  storedBytes: number;
  bookmarked?: boolean;
  readingProgress?: number; // 0 to 100
  lastReadAt?: string;
  syncError?: string;
}

export interface SyncQueueEntry {
  id: string;
  action: 'download_course' | 'remove_course';
  source: LibraryItemSource;
  queuedAt: string;
  itemSnapshot?: LibraryCatalogItem;
}

export interface StorageStats {
  syncedCount: number;
  totalStoredBytes: number;
  quotaBytes?: number;
  usageBytes?: number;
  lastCatalogSyncAt?: string;
  lastCourseSyncAt?: string;
}

export interface SyncProgressInfo {
  courseId: string;
  title: string;
  progress: number; // 0 - 100
  stage: 'fetching_metadata' | 'downloading_file' | 'saving' | 'complete' | 'error';
  error?: string;
}

export interface OfflineMCQQuestion {
  id: number;
  question: string;
  options: string[];
  correctAnswer: number;
  explanation?: string;
  type: string;
}

export interface OfflineShortAnswerQuestion {
  id: number;
  question: string;
  expectedAnswer: string;
  type: string;
}

export interface OfflineEssayQuestion {
  id: number;
  question: string;
  keyPoints: string;
  type: string;
}

export interface OfflineCourseTest {
  id: string;
  courseId: string;
  course_name: string;
  course_code: string;
  course_title: string;
  institution?: string | null;
  department?: string | null;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  question_type: 'mcq' | 'essay' | 'legacy';
  generationSource: 'ai' | 'offline_engine';
  timeLimitMinutes: number;
  sections: {
    sectionA: OfflineMCQQuestion[];
    sectionB: OfflineShortAnswerQuestion[];
    sectionC: OfflineEssayQuestion[];
  };
  createdAt: string;
  updatedAt: string;
}

export interface OfflineTestAttempt {
  id: string;
  testId: string;
  courseId: string;
  courseCode: string;
  courseName: string;
  score: number;
  totalQuestions: number;
  percentage: number;
  timeTakenSeconds: number;
  answers: Record<string, number | string>;
  completedAt: string;
  syncStatus: 'pending' | 'synced';
}

export interface CachedBankQuestion {
  id: string;
  source: 'question_bank' | 'user_test';
  subject: string;
  topic: string;
  explicitTopic?: string | null;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  semester?: string | null;
  question: string;
  options: string[];
  answer: number;
  explanation?: string | null;
  updated_at?: string | null;
}

export interface TopicOfflineLibrary {
  id: string;
  title: string;
  subject: string;
  topics: string[];
  difficulty: string;
  examTypes: string[];
  questions: CachedBankQuestion[];
  pastQuestions: LibraryCatalogItem[];
  studyNotesText: string;
  generatedTestId?: string;
  storedBytes: number;
  createdAt: string;
  updatedAt: string;
}

const DB_NAME = 'veno_offline_library_db';
const DB_VERSION = 3;
const STORE_COURSES = 'courses';
const STORE_CATALOG = 'catalog_cache';
const STORE_QUEUE = 'sync_queue';
const STORE_META = 'meta';
const STORE_TESTS = 'offline_tests';
const STORE_ATTEMPTS = 'offline_test_attempts';
const STORE_QUESTION_BANK = 'question_bank_cache';
const STORE_TOPIC_LIBRARIES = 'topic_libraries';

const META_LAST_CATALOG_SYNC = 'last_catalog_sync_at';
const META_LAST_COURSE_SYNC = 'last_course_sync_at';
const META_LAST_QBANK_SYNC = 'last_qbank_sync_at';

function openLibraryDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(STORE_COURSES)) {
        const courseStore = db.createObjectStore(STORE_COURSES, { keyPath: 'id' });
        courseStore.createIndex('source', 'source', { unique: false });
        courseStore.createIndex('syncedAt', 'syncedAt', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_CATALOG)) {
        db.createObjectStore(STORE_CATALOG, { keyPath: 'id' });
      }

      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: 'id' });
      }

      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }

      if (!db.objectStoreNames.contains(STORE_TESTS)) {
        const testStore = db.createObjectStore(STORE_TESTS, { keyPath: 'id' });
        testStore.createIndex('courseId', 'courseId', { unique: false });
        testStore.createIndex('updatedAt', 'updatedAt', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_ATTEMPTS)) {
        const attemptStore = db.createObjectStore(STORE_ATTEMPTS, { keyPath: 'id' });
        attemptStore.createIndex('testId', 'testId', { unique: false });
        attemptStore.createIndex('courseId', 'courseId', { unique: false });
        attemptStore.createIndex('syncStatus', 'syncStatus', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_QUESTION_BANK)) {
        const qStore = db.createObjectStore(STORE_QUESTION_BANK, { keyPath: 'id' });
        qStore.createIndex('subject', 'subject', { unique: false });
        qStore.createIndex('topic', 'topic', { unique: false });
        qStore.createIndex('difficulty', 'difficulty', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_TOPIC_LIBRARIES)) {
        const libStore = db.createObjectStore(STORE_TOPIC_LIBRARIES, { keyPath: 'id' });
        libStore.createIndex('subject', 'subject', { unique: false });
        libStore.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open offline library database'));
  });
}

function idbGetAll<T>(storeName: string): Promise<T[]> {
  return openLibraryDB().then(
    (db) =>
      new Promise<T[]>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.getAll();
        req.onsuccess = () => resolve((req.result as T[]) || []);
        req.onerror = () => reject(req.error);
        tx.oncomplete = () => db.close();
      })
  );
}

function idbGet<T>(storeName: string, key: string): Promise<T | undefined> {
  return openLibraryDB().then(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result as T | undefined);
        req.onerror = () => reject(req.error);
        tx.oncomplete = () => db.close();
      })
  );
}

function idbPut<T>(storeName: string, value: T): Promise<void> {
  return openLibraryDB().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        const req = store.put(value);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
        tx.oncomplete = () => db.close();
      })
  );
}

function idbReplaceAll<T>(storeName: string, items: T[]): Promise<void> {
  return openLibraryDB().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        store.clear();
        for (const item of items) {
          store.put(item);
        }
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      })
  );
}

function idbDelete(storeName: string, key: string): Promise<void> {
  return openLibraryDB().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        const req = store.delete(key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
        tx.oncomplete = () => db.close();
      })
  );
}

async function setMetaValue(key: string, value: string): Promise<void> {
  await idbPut(STORE_META, { key, value });
}

async function getMetaValue(key: string): Promise<string | undefined> {
  const row = await idbGet<{ key: string; value: string }>(STORE_META, key);
  return row?.value;
}

function inferFileName(item: LibraryCatalogItem, mimeType?: string): string {
  const rawUrl = item.file_url || '';
  const urlPath = rawUrl.split('?')[0];
  const urlSegment = urlPath.split('/').pop();
  const extFromUrl = urlSegment && urlSegment.includes('.') ? urlSegment.split('.').pop()?.toLowerCase() : undefined;

  let ext = extFromUrl;
  if (!ext && mimeType) {
    if (mimeType.includes('pdf')) ext = 'pdf';
    else if (mimeType.includes('wordprocessingml')) ext = 'docx';
    else if (mimeType.includes('msword')) ext = 'doc';
    else if (mimeType.includes('presentationml')) ext = 'pptx';
    else if (mimeType.includes('powerpoint')) ext = 'ppt';
    else if (mimeType.includes('text/plain')) ext = 'txt';
  }
  if (!ext) ext = 'pdf';

  const baseName = (item.course_code ? `${item.course_code}-${item.title}` : item.title)
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);

  return `${baseName || 'course_material'}.${ext}`;
}

async function downloadFileWithProgress(
  url: string,
  onProgress?: (percent: number) => void
): Promise<{ blob: Blob; mimeType: string }> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to download file (HTTP ${response.status})`);
  }

  const contentType = response.headers.get('content-type') || 'application/octet-stream';
  const contentLengthHeader = response.headers.get('content-length');
  const totalBytes = contentLengthHeader ? parseInt(contentLengthHeader, 10) : 0;

  if (!response.body || !totalBytes || Number.isNaN(totalBytes)) {
    const blob = await response.blob();
    onProgress?.(100);
    return { blob, mimeType: blob.type || contentType };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.byteLength;
      const pct = Math.min(99, Math.round((received / totalBytes) * 100));
      onProgress?.(pct);
    }
  }

  const blob = new Blob(chunks, { type: contentType });
  onProgress?.(100);
  return { blob, mimeType: contentType };
}

export class OfflineLibraryService {
  /**
   * Fetch course materials and past questions from Supabase when online,
   * cache them in IndexedDB, and fall back to the cached catalog offline.
   */
  static async fetchAndCacheCatalog(): Promise<{
    items: LibraryCatalogItem[];
    fromCache: boolean;
    lastCatalogSyncAt?: string;
  }> {
    if (!isOnline()) {
      const cached = (await idbGetAll<LibraryCatalogItem>(STORE_CATALOG)).filter(
        (item) => !isExcludedForeignCourse(item.title || item.course_name, item.file_url)
      );
      const lastCatalogSyncAt = await getMetaValue(META_LAST_CATALOG_SYNC);
      return { items: cached, fromCache: true, lastCatalogSyncAt };
    }

    try {
      const [courseRes, pastRes] = await Promise.all([
        supabase
          .from('course_materials')
          .select('id, course_name, course_code, course_title, institution, department, file_url, file_content, created_at, updated_at')
          .order('updated_at', { ascending: false }),
        supabase
          .from('past_questions')
          .select('id, title, school, year, subject, exam_type, file_url, file_size, created_at, updated_at')
          .order('updated_at', { ascending: false }),
      ]);

      if (courseRes.error && pastRes.error) {
        throw courseRes.error;
      }

      const courseItems: LibraryCatalogItem[] = (courseRes.data || [])
        .filter((c) => !isExcludedForeignCourse(c.course_name || c.course_title, c.file_url))
        .map((c) => ({
          id: c.id,
          source: 'course_material',
          title: c.course_name || c.course_title,
          course_code: c.course_code,
          course_name: c.course_name,
          course_title: c.course_title,
          subject: c.department || c.course_code,
          institution: c.institution,
          department: c.department,
          file_url: c.file_url,
          file_content: c.file_content,
          created_at: c.created_at,
          updated_at: c.updated_at,
        }));

      const pastItems: LibraryCatalogItem[] = (pastRes.data || []).map((p) => ({
        id: p.id,
        source: 'past_question',
        title: p.title,
        subject: p.subject,
        school: p.school,
        institution: p.school,
        year: p.year,
        exam_type: p.exam_type,
        file_url: p.file_url,
        file_size: p.file_size,
        created_at: p.created_at,
        updated_at: p.updated_at,
      }));

      const merged = [...courseItems, ...pastItems];
      await idbReplaceAll(STORE_CATALOG, merged);
      const nowIso = new Date().toISOString();
      await setMetaValue(META_LAST_CATALOG_SYNC, nowIso);

      return { items: merged, fromCache: false, lastCatalogSyncAt: nowIso };
    } catch (error) {
      console.warn('Catalog fetch failed, falling back to IndexedDB cache:', error);
      const cached = await idbGetAll<LibraryCatalogItem>(STORE_CATALOG);
      const lastCatalogSyncAt = await getMetaValue(META_LAST_CATALOG_SYNC);
      return { items: cached, fromCache: true, lastCatalogSyncAt };
    }
  }

  /**
   * Read all locally synced courses from IndexedDB.
   */
  static async getSyncedCourses(): Promise<SyncedOfflineCourse[]> {
    const rows = await idbGetAll<SyncedOfflineCourse>(STORE_COURSES);
    return rows.sort((a, b) => new Date(b.syncedAt).getTime() - new Date(a.syncedAt).getTime());
  }

  static async getSyncedCourseById(id: string): Promise<SyncedOfflineCourse | undefined> {
    return idbGet<SyncedOfflineCourse>(STORE_COURSES, id);
  }

  /**
   * Sync a single course or past question to IndexedDB for offline access.
   */
  static async syncCourse(
    item: LibraryCatalogItem,
    onProgress?: (info: SyncProgressInfo) => void
  ): Promise<SyncedOfflineCourse> {
    if (!isOnline()) {
      throw new Error('Device is offline. Course has been queued for automatic sync.');
    }

    const existing = await this.getSyncedCourseById(item.id);
    let enrichedItem: LibraryCatalogItem = { ...item };

    onProgress?.({
      courseId: item.id,
      title: item.title,
      progress: 10,
      stage: 'fetching_metadata',
    });

    // Ensure we have the latest row + full file_content for course materials
    if (item.source === 'course_material') {
      const { data, error } = await supabase
        .from('course_materials')
        .select('*')
        .eq('id', item.id)
        .maybeSingle();

      if (!error && data) {
        enrichedItem = {
          ...enrichedItem,
          title: data.course_name || data.course_title,
          course_code: data.course_code,
          course_name: data.course_name,
          course_title: data.course_title,
          institution: data.institution,
          department: data.department,
          file_url: data.file_url,
          file_content: data.file_content,
          updated_at: data.updated_at,
        };
      }
    }

    onProgress?.({
      courseId: item.id,
      title: enrichedItem.title,
      progress: 25,
      stage: 'downloading_file',
    });

    let fileBlob: Blob | undefined;
    let mimeType: string | undefined;
    let fileName: string | undefined;
    let downloadErrorMessage: string | undefined;

    if (enrichedItem.file_url && enrichedItem.file_url.startsWith('generated://') && enrichedItem.file_content) {
      fileBlob = generateCourseTextbookPdfBlob(enrichedItem);
      mimeType = 'application/pdf';
      fileName = `${(enrichedItem.course_code || 'course').replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`;
    } else if (enrichedItem.file_url && enrichedItem.file_url !== '#') {
      try {
        const downloaded = await downloadFileWithProgress(enrichedItem.file_url, (pct) => {
          onProgress?.({
            courseId: item.id,
            title: enrichedItem.title,
            progress: 25 + Math.round(pct * 0.6), // 25..85
            stage: 'downloading_file',
          });
        });
        fileBlob = downloaded.blob;
        mimeType = downloaded.mimeType;
        fileName = inferFileName(enrichedItem, mimeType);
      } catch (err) {
        downloadErrorMessage = err instanceof Error ? err.message : 'Binary download unavailable';
        console.warn(`Could not download binary for ${enrichedItem.title}:`, err);
      }
    }

    // If external PDF wasn't cached (e.g. CORS) but study content exists, generate an offline textbook PDF Blob locally
    if (!fileBlob && enrichedItem.file_content && enrichedItem.file_content.trim().length > 0) {
      try {
        fileBlob = generateCourseTextbookPdfBlob(enrichedItem);
        mimeType = 'application/pdf';
        fileName = `${(enrichedItem.course_code || 'course').replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`;
        downloadErrorMessage = undefined;
      } catch {
        // Text study notes still sync even if PDF generation fails
      }
    }

    // If neither binary file nor text content could be stored, treat as sync error
    if (!fileBlob && !enrichedItem.file_content) {
      const message = downloadErrorMessage || 'No downloadable file or text content available for this course.';
      onProgress?.({
        courseId: item.id,
        title: enrichedItem.title,
        progress: 0,
        stage: 'error',
        error: message,
      });
      throw new Error(message);
    }

    onProgress?.({
      courseId: item.id,
      title: enrichedItem.title,
      progress: 92,
      stage: 'saving',
    });

    const textBytes = enrichedItem.file_content ? new Blob([enrichedItem.file_content]).size : 0;
    const blobBytes = fileBlob ? fileBlob.size : 0;
    const nowIso = new Date().toISOString();

    const syncedRecord: SyncedOfflineCourse = {
      ...enrichedItem,
      syncedAt: nowIso,
      serverUpdatedAt: enrichedItem.updated_at || nowIso,
      syncStatus: 'synced',
      hasFileBlob: Boolean(fileBlob),
      fileBlob,
      mimeType,
      fileName: fileName || inferFileName(enrichedItem),
      storedBytes: blobBytes + textBytes,
      bookmarked: existing?.bookmarked ?? false,
      readingProgress: existing?.readingProgress ?? 0,
      lastReadAt: existing?.lastReadAt,
      syncError: downloadErrorMessage,
    };

    await idbPut(STORE_COURSES, syncedRecord);
    await idbDelete(STORE_QUEUE, item.id);
    await setMetaValue(META_LAST_COURSE_SYNC, nowIso);

    onProgress?.({
      courseId: item.id,
      title: enrichedItem.title,
      progress: 100,
      stage: 'complete',
    });

    return syncedRecord;
  }

  /**
   * Add a user-provided local file directly into the offline library (works completely offline).
   */
  static async addLocalCourse(params: {
    title: string;
    courseCode?: string;
    subject?: string;
    file: File;
  }): Promise<SyncedOfflineCourse> {
    const id = `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const nowIso = new Date().toISOString();

    let extractedText: string | null = null;
    if (params.file.type.startsWith('text/') || params.file.name.toLowerCase().endsWith('.txt') || params.file.name.toLowerCase().endsWith('.md')) {
      extractedText = await params.file.text();
    }

    const record: SyncedOfflineCourse = {
      id,
      source: 'local_upload',
      title: params.title.trim() || params.file.name,
      course_name: params.title.trim() || params.file.name,
      course_code: (params.courseCode || 'LOCAL').toUpperCase(),
      course_title: params.subject || 'Personal Offline Study Material',
      subject: params.subject || 'Personal',
      file_url: '',
      file_content: extractedText,
      file_size: params.file.size,
      created_at: nowIso,
      updated_at: nowIso,
      syncedAt: nowIso,
      serverUpdatedAt: nowIso,
      syncStatus: 'synced',
      hasFileBlob: true,
      fileBlob: params.file,
      mimeType: params.file.type || 'application/octet-stream',
      fileName: params.file.name,
      storedBytes: params.file.size,
      bookmarked: false,
      readingProgress: 0,
    };

    await idbPut(STORE_COURSES, record);
    await setMetaValue(META_LAST_COURSE_SYNC, nowIso);
    return record;
  }

  static async removeSyncedCourse(id: string): Promise<void> {
    await idbDelete(STORE_COURSES, id);
  }

  static async toggleBookmark(id: string): Promise<SyncedOfflineCourse | undefined> {
    const existing = await this.getSyncedCourseById(id);
    if (!existing) return undefined;
    const updated: SyncedOfflineCourse = {
      ...existing,
      bookmarked: !existing.bookmarked,
    };
    await idbPut(STORE_COURSES, updated);
    return updated;
  }

  static async updateReadingProgress(id: string, progress: number): Promise<SyncedOfflineCourse | undefined> {
    const existing = await this.getSyncedCourseById(id);
    if (!existing) return undefined;
    const clamped = Math.max(0, Math.min(100, Math.round(progress)));
    const updated: SyncedOfflineCourse = {
      ...existing,
      readingProgress: clamped,
      lastReadAt: new Date().toISOString(),
    };
    await idbPut(STORE_COURSES, updated);
    return updated;
  }

  /**
   * Queue a course for automatic download when the device regains internet access.
   */
  static async queueForSync(item: LibraryCatalogItem): Promise<SyncQueueEntry> {
    const entry: SyncQueueEntry = {
      id: item.id,
      action: 'download_course',
      source: item.source,
      queuedAt: new Date().toISOString(),
      itemSnapshot: item,
    };
    await idbPut(STORE_QUEUE, entry);
    return entry;
  }

  static async removeFromSyncQueue(id: string): Promise<void> {
    await idbDelete(STORE_QUEUE, id);
  }

  static async getSyncQueue(): Promise<SyncQueueEntry[]> {
    return idbGetAll<SyncQueueEntry>(STORE_QUEUE);
  }

  /**
   * Reconcile local synced courses with server catalog:
   * 1. Marks locally synced courses as 'outdated' if server updated_at > local serverUpdatedAt.
   * 2. Downloads any courses waiting in the offline sync_queue.
   * 3. Re-syncs outdated courses.
   */
  static async syncPendingAndUpdates(
    catalogItems: LibraryCatalogItem[],
    onProgress?: (info: SyncProgressInfo) => void
  ): Promise<{
    syncedCount: number;
    updatedCount: number;
    failedCount: number;
  }> {
    if (!isOnline()) {
      return { syncedCount: 0, updatedCount: 0, failedCount: 0 };
    }

    const [syncedCourses, queue] = await Promise.all([
      this.getSyncedCourses(),
      this.getSyncQueue(),
    ]);

    const catalogById = new Map(catalogItems.map((item) => [item.id, item]));
    const itemsToSync = new Map<string, { item: LibraryCatalogItem; isUpdate: boolean }>();

    // 1. Queued items requested while offline
    for (const entry of queue) {
      if (entry.action === 'download_course') {
        const latestItem = catalogById.get(entry.id) || entry.itemSnapshot;
        if (latestItem) {
          itemsToSync.set(entry.id, { item: latestItem, isUpdate: false });
        }
      }
    }

    // 2. Previously synced items whose server updated_at is newer
    for (const local of syncedCourses) {
      if (local.source === 'local_upload') continue;
      const remote = catalogById.get(local.id);
      if (remote) {
        const remoteUpdated = new Date(remote.updated_at).getTime();
        const localServerUpdated = new Date(local.serverUpdatedAt || local.syncedAt).getTime();
        if (remoteUpdated > localServerUpdated) {
          itemsToSync.set(local.id, { item: remote, isUpdate: true });
        }
      }
    }

    let syncedCount = 0;
    let updatedCount = 0;
    let failedCount = 0;

    for (const { item, isUpdate } of itemsToSync.values()) {
      try {
        await this.syncCourse(item, onProgress);
        if (isUpdate) updatedCount++;
        else syncedCount++;
      } catch (err) {
        failedCount++;
        console.warn(`Sync failed for ${item.title}:`, err);
      }
    }

    return { syncedCount, updatedCount, failedCount };
  }

  /**
   * Download or open a cached offline course file.
   */
  static createObjectUrlForCourse(course: SyncedOfflineCourse): string | null {
    if (!course.fileBlob) return null;
    return URL.createObjectURL(course.fileBlob);
  }

  static async getStorageStats(): Promise<StorageStats> {
    const [syncedCourses, lastCatalogSyncAt, lastCourseSyncAt] = await Promise.all([
      this.getSyncedCourses(),
      getMetaValue(META_LAST_CATALOG_SYNC),
      getMetaValue(META_LAST_COURSE_SYNC),
    ]);

    const totalStoredBytes = syncedCourses.reduce((acc, item) => acc + (item.storedBytes || 0), 0);

    let quotaBytes: number | undefined;
    let usageBytes: number | undefined;

    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      try {
        const estimate = await navigator.storage.estimate();
        quotaBytes = estimate.quota;
        usageBytes = estimate.usage;
      } catch {
        // Ignore storage estimate failure on restricted browsers
      }
    }

    return {
      syncedCount: syncedCourses.length,
      totalStoredBytes,
      quotaBytes,
      usageBytes,
      lastCatalogSyncAt,
      lastCourseSyncAt,
    };
  }

  /**
   * Search cached catalog and synced courses offline (used when offline or DB unreachable).
   */
  static async searchLocalCatalog(queryText: string): Promise<LibraryCatalogItem[]> {
    const [catalog, synced] = await Promise.all([
      idbGetAll<LibraryCatalogItem>(STORE_CATALOG),
      this.getSyncedCourses(),
    ]);

    const merged = new Map<string, LibraryCatalogItem>();
    for (const item of catalog) merged.set(item.id, item);
    for (const s of synced) {
      const existing = merged.get(s.id);
      merged.set(s.id, existing ? { ...existing, file_content: s.file_content || existing.file_content } : s);
    }

    const q = queryText.trim().toLowerCase();
    const all = Array.from(merged.values());
    if (!q) return all;

    return all.filter((item) => {
      const haystack = [
        item.title,
        item.course_name,
        item.course_code,
        item.course_title,
        item.subject,
        item.department,
        item.institution,
        item.school,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }

  // --- Offline Course Tests ---

  static async saveOfflineTest(test: OfflineCourseTest): Promise<OfflineCourseTest> {
    await idbPut(STORE_TESTS, test);
    return test;
  }

  static async getOfflineTests(courseId?: string): Promise<OfflineCourseTest[]> {
    const all = await idbGetAll<OfflineCourseTest>(STORE_TESTS);
    const filtered = courseId ? all.filter((t) => t.courseId === courseId) : all;
    return filtered.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  static async getOfflineTestById(testId: string): Promise<OfflineCourseTest | undefined> {
    return idbGet<OfflineCourseTest>(STORE_TESTS, testId);
  }

  static async deleteOfflineTest(testId: string): Promise<void> {
    await idbDelete(STORE_TESTS, testId);
  }

  // --- Offline Test Attempts & Sync ---

  static async saveOfflineAttempt(attempt: OfflineTestAttempt): Promise<OfflineTestAttempt> {
    await idbPut(STORE_ATTEMPTS, attempt);
    return attempt;
  }

  static async getOfflineAttempts(courseId?: string): Promise<OfflineTestAttempt[]> {
    const all = await idbGetAll<OfflineTestAttempt>(STORE_ATTEMPTS);
    const filtered = courseId ? all.filter((a) => a.courseId === courseId) : all;
    return filtered.sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime());
  }

  static async syncPendingAttempts(): Promise<number> {
    if (!isOnline()) return 0;

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return 0;

    const attempts = await this.getOfflineAttempts();
    const pending = attempts.filter((a) => a.syncStatus === 'pending');
    if (pending.length === 0) return 0;

    let syncedCount = 0;

    for (const attempt of pending) {
      try {
        const { error } = await supabase.from('test_attempts').insert({
          test_id: null,
          user_id: user.id,
          participant_email: user.email || null,
          participant_name: user.user_metadata?.full_name || user.email?.split('@')[0] || 'Student',
          score: attempt.score,
          total_questions: attempt.totalQuestions,
          time_taken: attempt.timeTakenSeconds,
          completed_at: attempt.completedAt,
          subject: `${attempt.courseCode} - ${attempt.courseName}`,
          disqualified: false,
        });

        if (!error) {
          await idbPut(STORE_ATTEMPTS, { ...attempt, syncStatus: 'synced' });
          syncedCount++;

          const { appendToUserActivities } = await import('@/utils/activityHelpers');
          await appendToUserActivities(
            user.id,
            {
              type: 'test_completed',
              description: `Completed ${attempt.courseCode} - ${attempt.courseName} (${attempt.score}/${attempt.totalQuestions}, ${attempt.percentage}%)`,
              subject: `${attempt.courseCode} - ${attempt.courseName}`,
              score: attempt.score,
              total_questions: attempt.totalQuestions,
              percentage: attempt.percentage,
              timestamp: attempt.completedAt,
            },
            user.email
          );
        }
      } catch (err) {
        console.warn('Failed to sync offline attempt:', err);
      }
    }

    return syncedCount;
  }

  // --- Question Bank Cache & Topic Offline Libraries ---

  static async replaceQuestionBankCache(questions: CachedBankQuestion[]): Promise<void> {
    await idbReplaceAll(STORE_QUESTION_BANK, questions);
    await setMetaValue(META_LAST_QBANK_SYNC, new Date().toISOString());
  }

  static async getCachedQuestionBank(): Promise<CachedBankQuestion[]> {
    return idbGetAll<CachedBankQuestion>(STORE_QUESTION_BANK);
  }

  static async getLastQuestionBankSyncAt(): Promise<string | undefined> {
    return getMetaValue(META_LAST_QBANK_SYNC);
  }

  static async saveTopicLibrary(library: TopicOfflineLibrary): Promise<TopicOfflineLibrary> {
    await idbPut(STORE_TOPIC_LIBRARIES, library);
    return library;
  }

  static async getTopicLibraries(): Promise<TopicOfflineLibrary[]> {
    const all = await idbGetAll<TopicOfflineLibrary>(STORE_TOPIC_LIBRARIES);
    return all.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  static async getTopicLibraryById(id: string): Promise<TopicOfflineLibrary | undefined> {
    return idbGet<TopicOfflineLibrary>(STORE_TOPIC_LIBRARIES, id);
  }

  static async deleteTopicLibrary(id: string): Promise<void> {
    await idbDelete(STORE_TOPIC_LIBRARIES, id);
  }
}
