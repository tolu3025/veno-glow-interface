import { supabase } from "@/integrations/supabase/client";
import { Json } from "@/integrations/supabase/types";

export interface UserActivityItem {
  type: string;
  description: string;
  timestamp: string;
  points?: number;
  score?: number;
  total_questions?: number;
  percentage?: number;
  subject?: string;
  article_id?: string;
  article_title?: string;
  [key: string]: unknown;
}

export interface UserProfileRecord {
  id: string;
  user_id: string | null;
  email: string | null;
  points: number | null;
  activities: Json | null;
  is_verified: boolean | null;
  created_at: string | null;
  updated_at: string | null;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_STORED_ACTIVITIES = 200;

export function isValidUuid(value?: string | null): value is string {
  return Boolean(value && UUID_REGEX.test(value));
}

export function normalizeActivities(raw: Json | null | undefined): UserActivityItem[] {
  if (!Array.isArray(raw)) return [];
  const items: UserActivityItem[] = [];
  for (const item of raw) {
    if (item && typeof item === "object" && !Array.isArray(item)) {
      items.push(item as unknown as UserActivityItem);
    }
  }
  return items;
}

/**
 * Ensures a user_profiles row exists for the given auth user (matching either user_id or id),
 * creating one if missing and backfilling user_id if needed.
 */
export async function ensureUserProfile(
  userId: string,
  email?: string | null
): Promise<UserProfileRecord | null> {
  if (!userId) return null;

  try {
    const { data: existing, error: fetchError } = await supabase
      .from("user_profiles")
      .select("*")
      .or(`user_id.eq.${userId},id.eq.${userId}`)
      .limit(1)
      .maybeSingle();

    if (fetchError) {
      console.error("Error fetching user_profiles:", fetchError);
    }

    if (existing) {
      // Backfill user_id or email if legacy row had null user_id
      if (!existing.user_id || (!existing.email && email)) {
        const { data: patched } = await supabase
          .from("user_profiles")
          .update({
            user_id: existing.user_id || userId,
            email: existing.email || email || null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existing.id)
          .select("*")
          .maybeSingle();

        if (patched) return patched as UserProfileRecord;
      }
      return existing as UserProfileRecord;
    }

    const now = new Date().toISOString();
    const { data: created, error: insertError } = await supabase
      .from("user_profiles")
      .insert({
        id: userId,
        user_id: userId,
        email: email || null,
        points: 0,
        activities: [],
        created_at: now,
        updated_at: now,
      })
      .select("*")
      .maybeSingle();

    if (!insertError && created) {
      return created as UserProfileRecord;
    }

    // Handle race condition where concurrent call inserted first
    const { data: retryRow } = await supabase
      .from("user_profiles")
      .select("*")
      .or(`user_id.eq.${userId},id.eq.${userId}`)
      .limit(1)
      .maybeSingle();

    return (retryRow as UserProfileRecord | null) || null;
  } catch (error) {
    console.error("Error in ensureUserProfile:", error);
    return null;
  }
}

export async function appendActivityAndUpdatePoints(
  userId: string,
  activity: Partial<UserActivityItem> | null,
  pointsChange: number = 0,
  email?: string | null
): Promise<boolean> {
  if (!userId) return false;

  try {
    const profile = await ensureUserProfile(userId, email);
    if (!profile) return false;

    const currentActivities = normalizeActivities(profile.activities);
    const currentPoints = profile.points || 0;
    const nextPoints = Math.max(0, currentPoints + pointsChange);

    let updatedActivities = currentActivities;
    if (activity) {
      const normalizedActivity: UserActivityItem = {
        type: activity.type || "activity",
        description: activity.description || "User activity",
        timestamp: activity.timestamp || new Date().toISOString(),
        ...activity,
      };
      updatedActivities = [...currentActivities, normalizedActivity].slice(-MAX_STORED_ACTIVITIES);
    }

    const { error: updateError } = await supabase
      .from("user_profiles")
      .update({
        user_id: profile.user_id || userId,
        points: nextPoints,
        activities: updatedActivities as unknown as Json,
        updated_at: new Date().toISOString(),
      })
      .eq("id", profile.id);

    if (updateError) throw updateError;

    return true;
  } catch (error) {
    console.error("Error in appendActivityAndUpdatePoints:", error);
    return false;
  }
}

export async function appendToUserActivities(
  userId: string,
  activity: Partial<UserActivityItem>,
  email?: string | null
): Promise<boolean> {
  return appendActivityAndUpdatePoints(userId, activity, 0, email);
}

/**
 * Ensures Supabase user_profiles.points is at least `minimumPoints` (used to reconcile local streak points).
 */
export async function syncUserPointsMinimum(
  userId: string,
  minimumPoints: number,
  email?: string | null
): Promise<number | null> {
  if (!userId) return null;

  try {
    const profile = await ensureUserProfile(userId, email);
    if (!profile) return null;

    const dbPoints = profile.points || 0;
    if (minimumPoints > dbPoints) {
      const { error } = await supabase
        .from("user_profiles")
        .update({
          user_id: profile.user_id || userId,
          points: minimumPoints,
          updated_at: new Date().toISOString(),
        })
        .eq("id", profile.id);

      if (error) {
        console.error("Failed to sync minimum points to user_profiles:", error);
        return dbPoints;
      }
      return minimumPoints;
    }

    return dbPoints;
  } catch (error) {
    console.error("Error in syncUserPointsMinimum:", error);
    return null;
  }
}

export interface RecordTestCompletionParams {
  testId?: string | null;
  userId?: string | null;
  participantName?: string | null;
  participantEmail?: string | null;
  subject: string;
  testTitle?: string;
  score: number;
  totalQuestions: number;
  timeTakenSeconds?: number;
  completedAt?: string;
  pointsChange?: number;
  activityType?: string;
  skipAttemptInsert?: boolean;
}

/**
 * Records a completed CBT/practice/course/JAMB test attempt in `test_attempts`
 * and logs the activity (plus optional points delta) in `user_profiles`.
 */
export async function recordCompletedTestToSupabase(
  params: RecordTestCompletionParams
): Promise<{ saved: boolean; error?: string }> {
  const {
    testId,
    userId,
    participantName,
    participantEmail,
    subject,
    testTitle,
    score,
    totalQuestions,
    timeTakenSeconds = 0,
    completedAt = new Date().toISOString(),
    pointsChange = 0,
    activityType = "test_completed",
    skipAttemptInsert = false,
  } = params;

  if (totalQuestions <= 0) {
    return { saved: false, error: "No questions to record" };
  }

  let insertErrorMsg: string | undefined;

  if (!skipAttemptInsert) {
    const { error } = await supabase.from("test_attempts").insert({
      test_id: isValidUuid(testId) ? testId : null,
      user_id: userId || null,
      participant_name:
        participantName ||
        (participantEmail ? participantEmail.split("@")[0] : null) ||
        "Student",
      participant_email: participantEmail || "anonymous@test.com",
      score,
      total_questions: totalQuestions,
      time_taken: Math.max(0, Math.round(timeTakenSeconds)),
      completed_at: completedAt,
      subject: subject || null,
      disqualified: false,
    });

    if (error) {
      console.error("Error inserting test_attempts row:", error);
      insertErrorMsg = error.message;
    }
  }

  if (userId) {
    const percentage = Math.round((score / totalQuestions) * 100);
    const label = testTitle || `${subject || "Practice"} Quiz`;
    await appendActivityAndUpdatePoints(
      userId,
      {
        type: activityType,
        description: `Completed ${label} (${score}/${totalQuestions}, ${percentage}%)`,
        subject: subject || "General",
        score,
        total_questions: totalQuestions,
        percentage,
        points: pointsChange,
        timestamp: completedAt,
      },
      pointsChange,
      participantEmail
    );
  }

  return insertErrorMsg ? { saved: false, error: insertErrorMsg } : { saved: true };
}
