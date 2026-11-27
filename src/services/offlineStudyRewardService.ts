import { supabase, isOnline } from '@/integrations/supabase/client';

export const NETWORK_DATA_RATE_MB_PER_HOUR = 500;
export const MIN_CLAIMABLE_DATA_MB = 100;
export const STUDY_IDLE_TIMEOUT_MS = 60_000;

export type StudyPageType = 'offline-courses' | 'library' | 'course-material-test';
export type StudyActivityType = 'reading' | 'testing';
export type NetworkProvider = 'MTN' | 'AIRTEL' | 'GLO' | '9MOBILE';

export interface LocalStudySession {
  clientSessionId: string;
  userId: string;
  page: StudyPageType;
  activityType: StudyActivityType;
  courseId?: string | null;
  courseCode?: string | null;
  durationSeconds: number;
  verifiedInteractions?: number;
  isActivityVerified?: boolean;
  startedAt: string;
  endedAt: string;
  syncStatus: 'pending' | 'synced';
}

export interface OfflineDataBalance {
  readingSeconds: number;
  testingSeconds: number;
  totalSeconds: number;
  totalHours: number;
  rateMbPerHour: number;
  earnedMb: number;
  claimedMb: number;
  claimableMb: number;
  pendingSyncSeconds: number;
  progressToNext500MbPercent: number;
}

export interface NetworkDataClaim {
  id: string;
  user_id: string;
  phone_number: string;
  network_provider: NetworkProvider;
  data_mb: number;
  hours_spent: number;
  rate_mb_per_hour: number;
  status: 'pending' | 'processing' | 'fulfilled' | 'failed';
  provider_reference?: string | null;
  failure_reason?: string | null;
  created_at: string;
  fulfilled_at?: string | null;
}

export interface AdminNetworkDataClaim extends NetworkDataClaim {
  user_email?: string;
}

interface DynamicSupabaseQuery {
  from: (table: string) => {
    select: (cols: string) => {
      eq: (col: string, val: string) => {
        order: (col: string, opts: { ascending: boolean }) => {
          limit: (n: number) => Promise<{ data: unknown; error: { message: string } | null }>;
        };
      };
      order: (col: string, opts: { ascending: boolean }) => {
        limit: (n: number) => Promise<{ data: unknown; error: { message: string } | null }>;
      };
    };
    update: (values: Record<string, unknown>) => {
      eq: (col: string, val: string) => {
        select: (cols: string) => {
          single: () => Promise<{ data: unknown; error: { message: string } | null }>;
        };
      };
    };
    upsert: (
      rows: Record<string, unknown>[],
      opts?: { onConflict?: string }
    ) => Promise<{ error: { message: string } | null }>;
  };
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => Promise<{ data: unknown; error: { message: string } | null }>;
}

const dynamicSupabase = supabase as unknown as DynamicSupabaseQuery;

function storageKey(userId: string): string {
  return `veno-offline-study-sessions-${userId}`;
}

export function loadLocalStudySessions(userId: string): LocalStudySession[] {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalStudySession[]) : [];
  } catch {
    return [];
  }
}

function saveLocalStudySessions(userId: string, sessions: LocalStudySession[]): void {
  try {
    // Keep synced entries bounded so localStorage stays lightweight while preserving pending sessions
    const pending = sessions.filter((s) => s.syncStatus === 'pending');
    const synced = sessions.filter((s) => s.syncStatus === 'synced').slice(-100);
    localStorage.setItem(storageKey(userId), JSON.stringify([...synced, ...pending]));
  } catch (err) {
    console.warn('Could not persist offline study session locally:', err);
  }
}

/**
 * Pure calculation function that computes earned and claimable network data
 * from reading and testing seconds at 500 MB per hour.
 */
export function calculateNetworkDataFromSeconds(params: {
  readingSeconds: number;
  testingSeconds: number;
  claimedMb?: number;
  pendingSyncSeconds?: number;
}): OfflineDataBalance {
  const readingSeconds = Math.max(0, Math.floor(params.readingSeconds));
  const testingSeconds = Math.max(0, Math.floor(params.testingSeconds));
  const totalSeconds = readingSeconds + testingSeconds;
  const totalHours = Number((totalSeconds / 3600).toFixed(2));
  const earnedMb = Math.floor((totalSeconds / 3600) * NETWORK_DATA_RATE_MB_PER_HOUR);
  const claimedMb = Math.max(0, Math.floor(params.claimedMb || 0));
  const claimableMb = Math.max(0, earnedMb - claimedMb);
  const remainderSeconds = totalSeconds % 3600;
  const progressToNext500MbPercent = Math.min(100, Math.round((remainderSeconds / 3600) * 100));

  return {
    readingSeconds,
    testingSeconds,
    totalSeconds,
    totalHours,
    rateMbPerHour: NETWORK_DATA_RATE_MB_PER_HOUR,
    earnedMb,
    claimedMb,
    claimableMb,
    pendingSyncSeconds: Math.max(0, Math.floor(params.pendingSyncSeconds || 0)),
    progressToNext500MbPercent,
  };
}

export function formatStudyDuration(totalSeconds: number): string {
  const secs = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  const remSecs = secs % 60;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m ${remSecs}s`;
  return `${remSecs}s`;
}

export class OfflineStudyRewardService {
  /**
   * Records or updates an active reading/testing session chunk locally (and syncs when online).
   * Enforces verified user activity and wall-clock duration bounds so idle time is not rewarded.
   */
  static async recordStudyChunk(params: {
    userId: string;
    clientSessionId: string;
    page: StudyPageType;
    activityType: StudyActivityType;
    durationSeconds: number;
    startedAt: string;
    endedAt: string;
    verifiedInteractions?: number;
    courseId?: string | null;
    courseCode?: string | null;
  }): Promise<void> {
    if (!params.userId || params.durationSeconds < 5) return;

    const interactions = Math.max(0, Math.floor(params.verifiedInteractions ?? 0));
    if (interactions <= 0) {
      // Do not allocate study seconds if zero user interactions were observed
      return;
    }

    const startMs = new Date(params.startedAt).getTime();
    const endMs = new Date(params.endedAt).getTime();
    const elapsedWallSeconds =
      Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs
        ? Math.round((endMs - startMs) / 1000)
        : Math.round(params.durationSeconds);

    const boundedDuration = Math.min(
      43200,
      Math.max(0, Math.round(params.durationSeconds)),
      Math.max(15, elapsedWallSeconds + 5)
    );
    if (boundedDuration < 5) return;

    const existing = loadLocalStudySessions(params.userId);
    const idx = existing.findIndex((s) => s.clientSessionId === params.clientSessionId);

    const record: LocalStudySession = {
      clientSessionId: params.clientSessionId,
      userId: params.userId,
      page: params.page,
      activityType: params.activityType,
      courseId: params.courseId || null,
      courseCode: params.courseCode || null,
      durationSeconds: boundedDuration,
      verifiedInteractions: interactions,
      isActivityVerified: true,
      startedAt: params.startedAt,
      endedAt: params.endedAt,
      syncStatus: 'pending',
    };

    if (idx >= 0) {
      existing[idx] = record;
    } else {
      existing.push(record);
    }

    saveLocalStudySessions(params.userId, existing);

    if (isOnline()) {
      await this.syncPendingSessions(params.userId);
    }
  }

  /**
   * Syncs all pending local reading/testing sessions to Supabase `offline_study_sessions`.
   */
  static async syncPendingSessions(userId: string): Promise<number> {
    if (!userId || !isOnline()) return 0;

    const sessions = loadLocalStudySessions(userId);
    const pending = sessions.filter(
      (s) =>
        s.syncStatus === 'pending' &&
        s.durationSeconds >= 5 &&
        (s.verifiedInteractions ?? 1) > 0 &&
        s.isActivityVerified !== false
    );
    if (pending.length === 0) return 0;

    const basePayload = pending.map((s) => ({
      user_id: userId,
      client_session_id: s.clientSessionId,
      page: s.page,
      activity_type: s.activityType,
      course_id: s.courseId || null,
      course_code: s.courseCode || null,
      duration_seconds: Math.min(43200, Math.max(0, Math.round(s.durationSeconds))),
      started_at: s.startedAt,
      ended_at: s.endedAt,
    }));

    const payload = basePayload.map((row, idx) => ({
      ...row,
      verified_interactions: Math.max(1, Math.round(pending[idx].verifiedInteractions ?? 1)),
      is_activity_verified: true,
    }));

    let { error } = await dynamicSupabase
      .from('offline_study_sessions')
      .upsert(payload, { onConflict: 'user_id,client_session_id' });

    // Backward compatibility if migration 20261127040000 has not been applied yet
    if (error && /verified_interactions|is_activity_verified|column/i.test(error.message)) {
      const retry = await dynamicSupabase
        .from('offline_study_sessions')
        .upsert(basePayload, { onConflict: 'user_id,client_session_id' });
      error = retry.error;
    }

    if (error) {
      console.warn('Could not sync offline study sessions yet:', error.message);
      return 0;
    }

    const syncedIds = new Set(pending.map((p) => p.clientSessionId));
    const updated = sessions.map((s) =>
      syncedIds.has(s.clientSessionId) ? { ...s, syncStatus: 'synced' as const } : s
    );
    saveLocalStudySessions(userId, updated);
    return pending.length;
  }

  /**
   * Checks how many hours the user has spent on offline pages reading or taking tests
   * and returns the claimable network data balance (500 MB per hour).
   */
  static async getOfflineDataBalance(
    userId: string | null | undefined,
    activeUnsavedSeconds = 0,
    activeType: StudyActivityType = 'reading'
  ): Promise<OfflineDataBalance> {
    if (!userId) {
      return calculateNetworkDataFromSeconds({
        readingSeconds: activeType === 'reading' ? activeUnsavedSeconds : 0,
        testingSeconds: activeType === 'testing' ? activeUnsavedSeconds : 0,
      });
    }

    if (isOnline()) {
      await this.syncPendingSessions(userId);
    }

    const localSessions = loadLocalStudySessions(userId);
    const pendingSessions = localSessions.filter((s) => s.syncStatus === 'pending');

    let localReading = activeType === 'reading' ? activeUnsavedSeconds : 0;
    let localTesting = activeType === 'testing' ? activeUnsavedSeconds : 0;
    let pendingSyncSeconds = activeUnsavedSeconds;

    for (const s of pendingSessions) {
      pendingSyncSeconds += s.durationSeconds;
      if (s.activityType === 'testing') localTesting += s.durationSeconds;
      else localReading += s.durationSeconds;
    }

    if (isOnline()) {
      try {
        const { data, error } = await dynamicSupabase.rpc('calculate_offline_network_data', {
          p_user_id: userId,
        });

        if (!error && data) {
          const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined;
          if (row) {
            return calculateNetworkDataFromSeconds({
              readingSeconds: Number(row.reading_seconds || 0) + localReading,
              testingSeconds: Number(row.testing_seconds || 0) + localTesting,
              claimedMb: Number(row.claimed_mb || 0),
              pendingSyncSeconds,
            });
          }
        }
      } catch (err) {
        console.warn('Falling back to local study session calculation:', err);
      }
    }

    // Offline fallback using all locally tracked sessions
    let allLocalReading = activeType === 'reading' ? activeUnsavedSeconds : 0;
    let allLocalTesting = activeType === 'testing' ? activeUnsavedSeconds : 0;
    for (const s of localSessions) {
      if (s.activityType === 'testing') allLocalTesting += s.durationSeconds;
      else allLocalReading += s.durationSeconds;
    }

    return calculateNetworkDataFromSeconds({
      readingSeconds: allLocalReading,
      testingSeconds: allLocalTesting,
      claimedMb: 0,
      pendingSyncSeconds,
    });
  }

  static async getClaimHistory(userId: string): Promise<NetworkDataClaim[]> {
    if (!userId || !isOnline()) return [];

    const { data, error } = await dynamicSupabase
      .from('network_data_claims')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(10);

    if (error || !Array.isArray(data)) return [];
    return data as NetworkDataClaim[];
  }

  static async claimNetworkData(params: {
    userId: string;
    phoneNumber: string;
    networkProvider: NetworkProvider;
    dataMb?: number;
  }): Promise<{ success: boolean; message: string; claim?: NetworkDataClaim }> {
    if (!isOnline()) {
      return {
        success: false,
        message: 'Connect to the internet to sync your offline study hours and claim your network data.',
      };
    }

    await this.syncPendingSessions(params.userId);

    const { data, error } = await supabase.functions.invoke('claim-network-data', {
      body: {
        phoneNumber: params.phoneNumber,
        networkProvider: params.networkProvider,
        dataMb: params.dataMb,
      },
    });

    if (error) {
      let errorMsg = error.message || 'Failed to submit data claim';
      const ctx = (error as { context?: { json?: () => Promise<{ error?: string; message?: string }>; text?: () => Promise<string> } } | null)?.context;
      if (ctx) {
        try {
          if (typeof ctx.json === 'function') {
            const errJson = await ctx.json();
            if (errJson?.error) errorMsg = errJson.error;
            else if (errJson?.message) errorMsg = errJson.message;
          } else if (typeof ctx.text === 'function') {
            const raw = await ctx.text();
            if (raw) errorMsg = raw;
          }
        } catch {
          // Ignore non-JSON error body
        }
      }
      return {
        success: false,
        message: errorMsg,
      };
    }

    if (!data?.success) {
      return {
        success: false,
        message: data?.error || 'Could not claim network data',
      };
    }

    return {
      success: true,
      message: data.message || 'Network data claim submitted!',
      claim: data.claim as NetworkDataClaim | undefined,
    };
  }

  /**
   * Admin: fetches all student network data claim requests with user emails.
   */
  static async getAllDataClaimsForAdmin(): Promise<AdminNetworkDataClaim[]> {
    const { data, error } = await dynamicSupabase
      .from('network_data_claims')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) {
      throw new Error(error.message || 'Failed to fetch network data requests');
    }

    const claims = Array.isArray(data) ? (data as NetworkDataClaim[]) : [];
    if (claims.length === 0) return [];

    const emailMap = new Map<string, string>();
    const { data: userViews } = await supabase
      .from('admin_user_view')
      .select('user_id, email');

    if (Array.isArray(userViews)) {
      for (const row of userViews) {
        if (row.user_id && row.email) {
          emailMap.set(row.user_id, row.email);
        }
      }
    }

    return claims.map((c) => ({
      ...c,
      user_email: emailMap.get(c.user_id) || undefined,
    }));
  }

  /**
   * Admin: updates a claim's fulfillment status (processing, fulfilled, or failed).
   */
  static async updateDataClaimStatus(params: {
    claimId: string;
    status: NetworkDataClaim['status'];
    providerReference?: string | null;
    failureReason?: string | null;
  }): Promise<NetworkDataClaim> {
    const updatePayload: Record<string, unknown> = {
      status: params.status,
      provider_reference: params.providerReference?.trim() || null,
      failure_reason: params.status === 'failed' ? params.failureReason?.trim() || 'Rejected by admin' : null,
      fulfilled_at: params.status === 'fulfilled' ? new Date().toISOString() : null,
    };

    const { data, error } = await dynamicSupabase
      .from('network_data_claims')
      .update(updatePayload)
      .eq('id', params.claimId)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'Failed to update data claim status');
    }

    return data as NetworkDataClaim;
  }
}
