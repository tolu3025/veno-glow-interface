import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useStreak } from '@/providers/StreakProvider';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { FaIcon } from '@/components/ui/fa-icon';

interface StreakAchievementsProps {
  /** Live points synced from Supabase user_profiles (merged with local streak points) */
  livePoints?: number;
}

const CERTIFICATION_TIERS = [
  {
    id: 'basic-certification',
    name: 'Basic Scholar',
    requiredPoints: 50,
    difficulty: 'Beginner',
    icon: 'fa-star',
    accentBg: 'bg-emerald-600',
  },
  {
    id: 'intermediate-certification',
    name: 'Rising Star',
    requiredPoints: 100,
    difficulty: 'Intermediate',
    icon: 'fa-bolt',
    accentBg: 'bg-blue-600',
  },
  {
    id: 'advanced-certification',
    name: 'Knowledge Seeker',
    requiredPoints: 200,
    difficulty: 'Advanced',
    icon: 'fa-bullseye',
    accentBg: 'bg-purple-600',
  },
  {
    id: 'expert-certification',
    name: 'Expert Mind',
    requiredPoints: 500,
    difficulty: 'Expert',
    icon: 'fa-fire',
    accentBg: 'bg-orange-600',
  },
  {
    id: 'master-certification',
    name: 'Grand Master',
    requiredPoints: 1000,
    difficulty: 'Master',
    icon: 'fa-crown',
    accentBg: 'bg-amber-600',
  },
];

export function StreakAchievements({ livePoints = 0 }: StreakAchievementsProps) {
  const { streak, isCourseUnlocked } = useStreak();
  const navigate = useNavigate();

  const totalPoints = Math.max(streak.points || 0, livePoints || 0);

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
        {CERTIFICATION_TIERS.map((course) => {
          const isUnlocked =
            isCourseUnlocked(course.id) || totalPoints >= course.requiredPoints;
          const progress = Math.min(
            100,
            Math.round((totalPoints / course.requiredPoints) * 100)
          );
          const pointsRemaining = Math.max(0, course.requiredPoints - totalPoints);

          return (
            <div
              key={course.id}
              className={cn(
                'rounded-xl p-4 border-2 transition-colors flex flex-col justify-between gap-3',
                isUnlocked
                  ? 'bg-emerald-500/5 border-emerald-600/50'
                  : 'bg-card border-border'
              )}
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div
                    className={cn(
                      'w-10 h-10 rounded-xl flex items-center justify-center shrink-0',
                      isUnlocked ? course.accentBg : 'bg-muted'
                    )}
                  >
                    <FaIcon
                      icon={course.icon}
                      className={cn(
                        'text-base',
                        isUnlocked ? 'text-white' : 'text-muted-foreground'
                      )}
                    />
                  </div>

                  {isUnlocked ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold uppercase">
                      <FaIcon icon="fa-circle-check" className="text-[10px]" />
                      Unlocked
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-muted text-muted-foreground text-[10px] font-bold uppercase">
                      <FaIcon icon="fa-lock" className="text-[10px]" />
                      Locked
                    </span>
                  )}
                </div>

                <h3 className="font-bold text-sm text-foreground">{course.name}</h3>
                <p className="text-xs text-muted-foreground mb-3">
                  {course.difficulty} Milestone
                </p>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-muted-foreground">
                      {isUnlocked ? 'Completed!' : `${pointsRemaining} pts to go`}
                    </span>
                    <span className="font-mono font-semibold text-foreground">
                      {Math.min(totalPoints, course.requiredPoints)}/{course.requiredPoints}
                    </span>
                  </div>

                  <div className="h-2 rounded-full bg-muted overflow-hidden">
                    <div
                      className={cn(
                        'h-full rounded-full transition-all duration-500',
                        isUnlocked ? 'bg-emerald-600' : 'bg-veno-primary'
                      )}
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              </div>

              <Button
                type="button"
                variant={isUnlocked ? 'outline' : 'secondary'}
                size="sm"
                onClick={() => navigate(isUnlocked ? '/dashboard' : '/cbt')}
                className="w-full h-8 text-xs font-semibold"
              >
                <FaIcon
                  icon={isUnlocked ? 'fa-award' : 'fa-play'}
                  className="mr-1.5 text-[11px]"
                />
                {isUnlocked ? 'View Certificates' : 'Earn Points'}
              </Button>
            </div>
          );
        })}
      </div>

      {/* How to Earn Points (Flat, Interactive Links) */}
      <div className="bg-muted/40 rounded-xl p-4 sm:p-5 border border-border">
        <div className="flex items-center gap-2 mb-3">
          <div className="w-8 h-8 rounded-lg bg-orange-600 flex items-center justify-center">
            <FaIcon icon="fa-fire" className="text-xs text-white" />
          </div>
          <h3 className="font-bold text-sm">How to Earn Points Faster</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {[
            {
              icon: 'fa-book-open',
              text: 'Complete CBT quizzes',
              points: '+5–15 pts',
              path: '/cbt',
            },
            {
              icon: 'fa-bullseye',
              text: 'Score 80%+ on a test',
              points: '+10 bonus',
              path: '/cbt/practice',
            },
            {
              icon: 'fa-gamepad',
              text: 'Win Challenge Rooms',
              points: '+Streak & Coins',
              path: '/cbt/streak-challenge',
            },
            {
              icon: 'fa-trophy',
              text: 'Climb the Leaderboard',
              points: 'Live Ranks',
              path: '/cbt/streak-leaderboard',
            },
          ].map((item) => (
            <button
              key={item.text}
              type="button"
              onClick={() => navigate(item.path)}
              className="flex items-center gap-2.5 p-2.5 rounded-lg bg-background border border-border hover:border-veno-primary/60 text-left text-sm transition-colors"
            >
              <FaIcon icon={item.icon} className="text-veno-primary text-xs shrink-0" />
              <span className="text-foreground font-medium flex-1 truncate">{item.text}</span>
              <span className="text-xs font-semibold text-veno-primary shrink-0">
                {item.points}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
