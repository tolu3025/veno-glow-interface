import { Json } from "@/integrations/supabase/types";
import {
  appendToUserActivities,
  ensureUserProfile,
  UserActivityItem,
} from "@/utils/activityHelpers";

// Persist an activity entry to user_profiles.activities and return the updated JSON array
export async function appendToActivities(
  userId: string,
  newActivity: Partial<UserActivityItem>
): Promise<Json | null> {
  try {
    const saved = await appendToUserActivities(userId, newActivity);
    if (!saved) return null;

    const profile = await ensureUserProfile(userId);
    return (profile?.activities ?? null) as Json | null;
  } catch (error) {
    console.error("Error in appendToActivities:", error);
    return null;
  }
}
