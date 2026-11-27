import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from "react";
import { toast } from "sonner";
import { useAuth } from "./AuthProvider";
import {
  appendActivityAndUpdatePoints,
  ensureUserProfile,
  syncUserPointsMinimum,
} from "@/utils/activityHelpers";

interface StreakState {
  currentStreak: number;
  lastActivity: string | null;
  points: number;
  visitedPages: Set<string>;
  watchedVideos: Set<string>;
  unlockedCourses: Set<string>;
  inactiveDays: string[];
  completedQuizzes: Set<string>; // Track completed quiz IDs
}

interface StreakContextType {
  streak: StreakState;
  addPageVisit: (page: string) => void;
  addVideoWatch: (videoId: string, points?: number) => void;
  addQuizCompletion: (quizId: string, score: number) => void;
  getStreakMessage: () => string;
  isCourseUnlocked: (courseId: string) => boolean;
}

const DEFAULT_STREAK_STATE: StreakState = {
  currentStreak: 0,
  lastActivity: null,
  points: 0,
  visitedPages: new Set(),
  watchedVideos: new Set(),
  unlockedCourses: new Set(["intro-course"]),
  inactiveDays: [],
  completedQuizzes: new Set(),
};

// Certification courses that can be unlocked with streak points
const CERTIFICATION_COURSES = {
  "basic-certification": { name: "Basic Certification", requiredPoints: 50 },
  "intermediate-certification": { name: "Intermediate Certification", requiredPoints: 100 },
  "advanced-certification": { name: "Advanced Certification", requiredPoints: 200 },
  "expert-certification": { name: "Expert Certification", requiredPoints: 500 },
  "master-certification": { name: "Master Certification", requiredPoints: 1000 },
};

const StreakContext = createContext<StreakContextType | undefined>(undefined);

// Check if the lastActivity date is the day before today
function isConsecutiveDay(lastActivityDate: string | null): boolean {
  if (!lastActivityDate) return false;

  const today = new Date();
  const lastDate = new Date(lastActivityDate);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  return (
    lastDate.getDate() === yesterday.getDate() &&
    lastDate.getMonth() === yesterday.getMonth() &&
    lastDate.getFullYear() === yesterday.getFullYear()
  );
}

export function StreakProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [streak, setStreak] = useState<StreakState>(DEFAULT_STREAK_STATE);
  const streakRef = useRef<StreakState>(DEFAULT_STREAK_STATE);

  const updateStreakState = useCallback((updater: (prev: StreakState) => StreakState) => {
    setStreak((prev) => {
      const next = updater(prev);
      streakRef.current = next;
      return next;
    });
  }, []);

  // Load streak data from localStorage AND reconcile with Supabase user_profiles when user authenticates
  useEffect(() => {
    if (!user) {
      streakRef.current = DEFAULT_STREAK_STATE;
      setStreak(DEFAULT_STREAK_STATE);
      return;
    }

    const userId = user.id;
    const savedStreakKey = `veno-streak-${userId}`;
    let parsedLocal: StreakState = DEFAULT_STREAK_STATE;

    const savedStreak = localStorage.getItem(savedStreakKey);
    if (savedStreak) {
      try {
        const parsed = JSON.parse(savedStreak);
        parsedLocal = {
          currentStreak: Number(parsed.currentStreak) || 0,
          lastActivity: parsed.lastActivity || null,
          points: Number(parsed.points) || 0,
          visitedPages: new Set(parsed.visitedPages || []),
          watchedVideos: new Set(parsed.watchedVideos || []),
          unlockedCourses: new Set(parsed.unlockedCourses || ["intro-course"]),
          inactiveDays: Array.isArray(parsed.inactiveDays) ? parsed.inactiveDays : [],
          completedQuizzes: new Set(parsed.completedQuizzes || []),
        };
      } catch (error) {
        console.error("Error parsing saved streak data:", error);
        parsedLocal = DEFAULT_STREAK_STATE;
      }
    }

    streakRef.current = parsedLocal;
    setStreak(parsedLocal);

    let cancelled = false;
    (async () => {
      const profile = await ensureUserProfile(userId, user.email);
      if (cancelled || !profile) return;

      const dbPoints = profile.points || 0;
      if (parsedLocal.points > dbPoints) {
        await syncUserPointsMinimum(userId, parsedLocal.points, user.email);
      } else if (dbPoints > parsedLocal.points) {
        updateStreakState((prev) => ({
          ...prev,
          points: Math.max(prev.points, dbPoints),
        }));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user, updateStreakState]);

  // Save streak to localStorage whenever it changes and user is authenticated
  useEffect(() => {
    if (!user) return;
    streakRef.current = streak;

    const userId = user.id;
    const savedStreakKey = `veno-streak-${userId}`;

    try {
      const serializedStreak = {
        ...streak,
        visitedPages: Array.from(streak.visitedPages),
        watchedVideos: Array.from(streak.watchedVideos),
        unlockedCourses: Array.from(streak.unlockedCourses),
        completedQuizzes: Array.from(streak.completedQuizzes),
      };

      localStorage.setItem(savedStreakKey, JSON.stringify(serializedStreak));
    } catch (error) {
      console.error("Error saving streak data:", error);
    }
  }, [streak, user]);

  // Check if user is active today - runs on mount and when user changes
  useEffect(() => {
    if (!user) return;

    const userId = user.id;
    const sessionKey = `veno-streak-checked-${userId}`;

    if (sessionStorage.getItem(sessionKey)) {
      return;
    }

    const checkDailyStreak = () => {
      const today = new Date().toISOString().split("T")[0];
      const savedStreakKey = `veno-streak-${userId}`;
      const savedStreak = localStorage.getItem(savedStreakKey);

      if (savedStreak) {
        try {
          const parsed = JSON.parse(savedStreak);
          const lastActivity = parsed.lastActivity;

          if (lastActivity === today) {
            sessionStorage.setItem(sessionKey, "true");
            return;
          }

          if (isConsecutiveDay(lastActivity)) {
            const newStreak = (Number(parsed.currentStreak) || 0) + 1;
            updateStreakState((prev) => ({
              ...prev,
              currentStreak: prev.currentStreak + 1,
              lastActivity: today,
            }));
            toast.success(`🔥 Day ${newStreak} streak! Keep it up!`);
          } else if (lastActivity) {
            const existingInactive: string[] = Array.isArray(parsed.inactiveDays) ? parsed.inactiveDays : [];
            const newInactiveDays = existingInactive.includes(lastActivity)
              ? existingInactive
              : [...existingInactive, lastActivity];

            updateStreakState((prev) => ({
              ...prev,
              currentStreak: 1,
              lastActivity: today,
              inactiveDays: newInactiveDays,
            }));
            toast.info("Your streak was reset, but your points are safe! Start a new streak today!");
          } else {
            updateStreakState((prev) => ({
              ...prev,
              currentStreak: 1,
              lastActivity: today,
            }));
            toast.success("🎉 You've started your first streak! Welcome to Veno!");
          }
        } catch {
          updateStreakState((prev) => ({
            ...prev,
            currentStreak: 1,
            lastActivity: today,
          }));
        }
      } else {
        updateStreakState((prev) => ({
          ...prev,
          currentStreak: 1,
          lastActivity: today,
        }));
        toast.success("🎉 You've started your first streak! Welcome to Veno!");
      }

      sessionStorage.setItem(sessionKey, "true");
    };

    checkDailyStreak();
  }, [user, updateStreakState]);

  // Check for course unlocks when points change
  useEffect(() => {
    if (!user) return;

    Object.entries(CERTIFICATION_COURSES).forEach(([courseId, courseInfo]) => {
      if (streak.points >= courseInfo.requiredPoints && !streak.unlockedCourses.has(courseId)) {
        updateStreakState((prev) => {
          const newUnlockedCourses = new Set(prev.unlockedCourses);
          newUnlockedCourses.add(courseId);
          return {
            ...prev,
            unlockedCourses: newUnlockedCourses,
          };
        });

        toast.success(
          <div className="flex flex-col gap-1">
            <p className="font-bold">🎓 New Course Unlocked!</p>
            <p>{courseInfo.name} is now available</p>
            <p className="text-xs text-muted-foreground">Earned with {courseInfo.requiredPoints} streak points</p>
          </div>
        );
      }
    });
  }, [streak.points, streak.unlockedCourses, user, updateStreakState]);

  const addPageVisit = useCallback(
    (page: string) => {
      if (!user || streakRef.current.visitedPages.has(page)) return;

      const nextVisitedCount = streakRef.current.visitedPages.size + 1;
      const isMilestone = nextVisitedCount % 5 === 0;
      const pointsDelta = isMilestone ? 6 : 1;

      updateStreakState((prev) => {
        if (prev.visitedPages.has(page)) return prev;
        const newVisitedPages = new Set(prev.visitedPages);
        newVisitedPages.add(page);
        return {
          ...prev,
          points: prev.points + pointsDelta,
          visitedPages: newVisitedPages,
        };
      });

      if (isMilestone) {
        toast.success(`🎯 You've explored ${nextVisitedCount} pages! +5 bonus points!`);
      }

      void appendActivityAndUpdatePoints(
        user.id,
        isMilestone
          ? {
              type: "page_milestone",
              description: `Explored ${nextVisitedCount} learning sections (+${pointsDelta} pts)`,
              points: pointsDelta,
            }
          : null,
        pointsDelta,
        user.email
      );
    },
    [user, updateStreakState]
  );

  const addVideoWatch = useCallback(
    (videoId: string, points = 10) => {
      if (!user || streakRef.current.watchedVideos.has(videoId)) return;

      updateStreakState((prev) => {
        if (prev.watchedVideos.has(videoId)) return prev;
        const newWatchedVideos = new Set(prev.watchedVideos);
        newWatchedVideos.add(videoId);
        return {
          ...prev,
          points: prev.points + points,
          watchedVideos: newWatchedVideos,
        };
      });

      toast.success(`🎓 +${points} points for watching a tutorial!`);

      void appendActivityAndUpdatePoints(
        user.id,
        {
          type: "video_watched",
          description: `Watched tutorial video (+${points} pts)`,
          points,
        },
        points,
        user.email
      );
    },
    [user, updateStreakState]
  );

  const addQuizCompletion = useCallback(
    (quizId: string, score: number) => {
      if (!user) return;

      const today = new Date().toISOString().split("T")[0];
      const quizKey = `${quizId}-${today}`;
      if (streakRef.current.completedQuizzes.has(quizKey)) return;

      let pointsEarned = 5;
      if (score >= 80) pointsEarned += 10;
      else if (score >= 60) pointsEarned += 5;

      const prevState = streakRef.current;
      let newStreak = prevState.currentStreak;
      let streakNotice: string | null = null;

      if (prevState.lastActivity !== today) {
        if (isConsecutiveDay(prevState.lastActivity)) {
          newStreak = prevState.currentStreak + 1;
          streakNotice = `🔥 Day ${newStreak} streak! Quiz completed!`;
        } else if (!prevState.lastActivity) {
          newStreak = 1;
          streakNotice = "🎉 First quiz streak started!";
        }
      }

      updateStreakState((prev) => {
        if (prev.completedQuizzes.has(quizKey)) return prev;
        const newCompletedQuizzes = new Set(prev.completedQuizzes);
        newCompletedQuizzes.add(quizKey);
        return {
          ...prev,
          currentStreak: prev.lastActivity !== today ? newStreak : prev.currentStreak,
          lastActivity: today,
          points: prev.points + pointsEarned,
          completedQuizzes: newCompletedQuizzes,
        };
      });

      if (streakNotice) {
        toast.success(streakNotice);
      }
      toast.success(`🎯 +${pointsEarned} streak points! Score: ${score}%`);

      // Persist the earned points delta to user_profiles (test_attempts & test_completed activity are saved by test hooks)
      void appendActivityAndUpdatePoints(user.id, null, pointsEarned, user.email);
    },
    [user, updateStreakState]
  );

  const getStreakMessage = (): string => {
    if (streak.currentStreak >= 30) {
      return `🔥 ${streak.currentStreak} day streak! Master level!`;
    } else if (streak.currentStreak >= 14) {
      return `🔥 ${streak.currentStreak} day streak! Pro level!`;
    } else if (streak.currentStreak >= 7) {
      return `🔥 ${streak.currentStreak} day streak! Advanced level!`;
    } else if (streak.currentStreak >= 3) {
      return `🔥 ${streak.currentStreak} day streak! Keep going!`;
    } else if (streak.currentStreak > 0) {
      return `🔥 ${streak.currentStreak} day streak! Just getting started!`;
    }
    return "Start your streak today!";
  };

  const isCourseUnlocked = (courseId: string): boolean => {
    return streak.unlockedCourses.has(courseId);
  };

  return (
    <StreakContext.Provider
      value={{
        streak,
        addPageVisit,
        addVideoWatch,
        addQuizCompletion,
        getStreakMessage,
        isCourseUnlocked,
      }}
    >
      {children}
    </StreakContext.Provider>
  );
}

export const useStreak = () => {
  const context = useContext(StreakContext);
  if (context === undefined) {
    throw new Error("useStreak must be used within a StreakProvider");
  }
  return context;
};
