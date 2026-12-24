import React, { useMemo, useState } from 'react';
import { useStreak } from '@/providers/StreakProvider';
import { cn } from '@/lib/utils';
import { format, subDays } from 'date-fns';
import { FaIcon } from '@/components/ui/fa-icon';

export interface CalendarActivityEntry {
  tests: number;
  challenges: number;
  total: number;
}

interface StreakCalendarProps {
  /** Map of YYYY-MM-DD -> activity counts fetched live from Supabase */
  activityByDate?: Record<string, CalendarActivityEntry>;
}

export function StreakCalendar({ activityByDate = {} }: StreakCalendarProps) {
  const { streak } = useStreak();
  const today = useMemo(() => new Date(), []);
  const todayStr = format(today, 'yyyy-MM-dd');
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);

  const days = useMemo(() => {
    const list: Array<{
      date: Date;
      dateStr: string;
      status: 'active' | 'today-active' | 'today' | 'missed' | 'inactive';
      activity: CalendarActivityEntry;
    }> = [];

    for (let i = 29; i >= 0; i--) {
      const date = subDays(today, i);
      const dateStr = format(date, 'yyyy-MM-dd');
      const activity = activityByDate[dateStr] || { tests: 0, challenges: 0, total: 0 };
      const hasRecordedActivity = activity.total > 0 || streak.lastActivity === dateStr;
      const isMissed =
        !hasRecordedActivity &&
        Array.isArray(streak.inactiveDays) &&
        streak.inactiveDays.includes(dateStr);
      const isToday = dateStr === todayStr;

      let status: 'active' | 'today-active' | 'today' | 'missed' | 'inactive' = 'inactive';
      if (isToday) {
        status = hasRecordedActivity ? 'today-active' : 'today';
      } else if (hasRecordedActivity) {
        status = 'active';
      } else if (isMissed) {
        status = 'missed';
      }

      list.push({ date, dateStr, status, activity });
    }
    return list;
  }, [today, todayStr, activityByDate, streak.lastActivity, streak.inactiveDays]);

  const selectedDayObj = days.find((d) => d.dateStr === selectedDate) || days[days.length - 1];
  const activeDaysCount = days.filter(
    (d) => d.status === 'active' || d.status === 'today-active'
  ).length;

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Summary bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          Active on <strong className="text-foreground">{activeDaysCount}</strong> of the last 30 days
        </span>
        <span>Tap any day to inspect</span>
      </div>

      {/* Weekday headers */}
      <div className="grid grid-cols-7 gap-1.5 justify-items-center">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day, i) => (
          <div
            key={`weekday-${i}`}
            className="text-[11px] font-semibold text-muted-foreground w-8 sm:w-9 text-center"
          >
            {day}
          </div>
        ))}
      </div>

      {/* Calendar grid — interactive tappable buttons on both mobile and desktop */}
      <div className="grid grid-cols-7 gap-1.5 justify-items-center">
        {days.map((day) => {
          const isSelected = day.dateStr === selectedDate;
          return (
            <button
              key={day.dateStr}
              type="button"
              onClick={() => setSelectedDate(day.dateStr)}
              aria-label={`${format(day.date, 'MMM d, yyyy')} - ${day.status}`}
              className={cn(
                'h-8 w-8 sm:h-9 sm:w-9 rounded-lg flex items-center justify-center text-xs font-semibold transition-all focus:outline-none',
                day.status === 'active' && 'bg-emerald-600 text-white',
                day.status === 'today-active' &&
                  'bg-emerald-600 text-white ring-2 ring-emerald-400 ring-offset-2 ring-offset-background',
                day.status === 'missed' && 'bg-destructive/80 text-white',
                day.status === 'today' &&
                  'bg-orange-600 text-white ring-2 ring-orange-400 ring-offset-2 ring-offset-background',
                day.status === 'inactive' && 'bg-muted/50 text-muted-foreground hover:bg-muted',
                isSelected && 'outline outline-2 outline-veno-primary outline-offset-1 scale-105'
              )}
            >
              {day.status === 'active' || day.status === 'today-active' ? (
                <FaIcon icon="fa-fire" className="text-xs" />
              ) : day.status === 'missed' ? (
                <FaIcon icon="fa-xmark" className="text-xs" />
              ) : day.status === 'today' ? (
                <FaIcon icon="fa-bolt" className="text-xs" />
              ) : (
                format(day.date, 'd')
              )}
            </button>
          );
        })}
      </div>

      {/* Interactive Selected Day Inspector */}
      {selectedDayObj && (
        <div className="p-3 rounded-lg bg-muted/50 border border-border flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-semibold">
            <FaIcon icon="fa-calendar-day" className="text-veno-primary" />
            <span>{format(selectedDayObj.date, 'EEEE, MMM d, yyyy')}</span>
          </div>
          <div className="text-muted-foreground">
            {selectedDayObj.activity.total > 0 ? (
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                <FaIcon icon="fa-circle-check" className="mr-1" />
                {[
                  selectedDayObj.activity.tests > 0
                    ? `${selectedDayObj.activity.tests} test${selectedDayObj.activity.tests > 1 ? 's' : ''}`
                    : null,
                  selectedDayObj.activity.challenges > 0
                    ? `${selectedDayObj.activity.challenges} challenge${selectedDayObj.activity.challenges > 1 ? 's' : ''}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' • ') || 'Activity logged'}
              </span>
            ) : selectedDayObj.status === 'today-active' || selectedDayObj.status === 'active' ? (
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                <FaIcon icon="fa-circle-check" className="mr-1" />
                Daily study streak active
              </span>
            ) : selectedDayObj.status === 'today' ? (
              <span className="text-orange-600 dark:text-orange-400 font-semibold">
                Complete a test or challenge today!
              </span>
            ) : selectedDayObj.status === 'missed' ? (
              <span className="text-destructive font-semibold">Streak missed on this day</span>
            ) : (
              <span>No tests or challenges recorded</span>
            )}
          </div>
        </div>
      )}

      {/* Legend (Flat Colors, No Gradients) */}
      <div className="flex flex-wrap justify-center gap-4 pt-3 border-t border-border">
        <div className="flex items-center gap-1.5">
          <div className="h-3.5 w-3.5 rounded bg-emerald-600 flex items-center justify-center">
            <FaIcon icon="fa-fire" className="text-[8px] text-white" />
          </div>
          <span className="text-xs text-muted-foreground">Active</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="h-3.5 w-3.5 rounded bg-destructive/80 flex items-center justify-center">
            <FaIcon icon="fa-xmark" className="text-[8px] text-white" />
          </div>
          <span className="text-xs text-muted-foreground">Missed</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="h-3.5 w-3.5 rounded bg-orange-600 flex items-center justify-center">
            <FaIcon icon="fa-bolt" className="text-[8px] text-white" />
          </div>
          <span className="text-xs text-muted-foreground">Today</span>
        </div>
      </div>
    </div>
  );
}
