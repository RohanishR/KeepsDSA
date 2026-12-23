'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  DifficultyBadge,
  RatingBadge,
  formatDurationShort,
  getBrowserTimezone,
} from './RevisionBadges';
import { RevisionRating } from '@/lib/revision-scheduler';

interface CalendarItem {
  problemId: string;
  slug: string;
  title: string;
  difficulty: string;
  tags: string[];
  type: 'scheduled' | 'completed' | 'missed';
  rating?: RevisionRating;
  timeSpentSeconds?: number;
  revisionDate?: string;
}

interface CalendarDay {
  dateKey: string;
  scheduledCount: number;
  completedCount: number;
  missedCount: number;
  items: CalendarItem[];
}

interface RevisionCalendarProps {
  onStartProblem: (slug: string) => void;
  refreshToken?: number;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export default function RevisionCalendar({ onStartProblem, refreshToken = 0 }: RevisionCalendarProps) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [days, setDays] = useState<Record<string, CalendarDay>>({});
  const [todayKey, setTodayKey] = useState('');
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);

  const loadCalendar = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const tz = getBrowserTimezone();
      const res = await fetch(
        `/api/revisions/calendar?year=${year}&month=${month}&tz=${encodeURIComponent(tz)}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load calendar');
      setDays(data.days || {});
      setTodayKey(data.todayKey || '');
      if (!selectedDateKey && data.todayKey) {
        setSelectedDateKey(data.todayKey);
      }
    } catch (err: any) {
      setError(err.message || 'Could not load calendar');
    } finally {
      setLoading(false);
    }
  }, [year, month, refreshToken]);

  useEffect(() => {
    loadCalendar();
  }, [loadCalendar]);

  const goPrev = () => {
    if (month === 1) {
      setMonth(12);
      setYear((y) => y - 1);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const goNext = () => {
    if (month === 12) {
      setMonth(1);
      setYear((y) => y + 1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    const t = new Date();
    setYear(t.getFullYear());
    setMonth(t.getMonth() + 1);
    if (todayKey) setSelectedDateKey(todayKey);
  };

  const cells = useMemo(() => {
    const firstDayOfWeek = new Date(year, month - 1, 1).getDay();
    const daysInMonth = new Date(year, month, 0).getDate();
    const arr: ({ dayNum: number; dateKey: string } | null)[] = [];
    for (let i = 0; i < firstDayOfWeek; i++) arr.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      arr.push({
        dayNum: d,
        dateKey: `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      });
    }
    return arr;
  }, [year, month]);

  const selectedDay = selectedDateKey ? days[selectedDateKey] : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Calendar Grid */}
      <div className="lg:col-span-2 bg-card border border-border/40 rounded-2xl p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h3 className="text-lg font-bold font-heading text-foreground">
              {MONTHS[month - 1]} {year}
            </h3>
            <div className="flex flex-wrap items-center gap-3 mt-1.5 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400" /> Completed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-primary" /> Scheduled
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-rose-400" /> Missed
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={goToday}
              className="no-btn-sweep px-3 py-1.5 rounded-lg border border-border/40 text-xs font-medium text-foreground hover:border-primary/50 hover:text-primary transition-colors"
            >
              Today
            </button>
            <button
              type="button"
              onClick={goPrev}
              className="no-btn-sweep w-8 h-8 rounded-lg border border-border/40 flex items-center justify-center text-muted-foreground hover:text-foreground hover:border-primary/50 transition-colors"
              aria-label="Previous month"
            >
              <span className="material-symbols-outlined text-[18px]">chevron_left</span>
            </button>
            <button
              type="button"
              onClick={goNext}
              className="no-btn-sweep w-8 h-8 rounded-lg border border-border/40 flex items-center justify-center text-muted-foreground hover:text-foreground hover:border-primary/50 transition-colors"
              aria-label="Next month"
            >
              <span className="material-symbols-outlined text-[18px]">chevron_right</span>
            </button>
          </div>
        </div>

        {error ? (
          <div className="py-12 text-center text-rose-400 text-sm">{error}</div>
        ) : (
          <>
            <div className="grid grid-cols-7 gap-1.5 mb-2">
              {WEEKDAYS.map((w) => (
                <div
                  key={w}
                  className="text-center text-[10px] font-bold uppercase tracking-wider text-muted-foreground py-1"
                >
                  {w}
                </div>
              ))}
            </div>

            <div className={`grid grid-cols-7 gap-1.5 ${loading ? 'opacity-50 pointer-events-none' : ''} transition-opacity`}>
              {cells.map((cell, idx) => {
                if (!cell) {
                  return <div key={`empty-${idx}`} className="aspect-square" />;
                }
                const info = days[cell.dateKey];
                const isToday = cell.dateKey === todayKey;
                const isSelected = cell.dateKey === selectedDateKey;
                const total =
                  (info?.completedCount || 0) +
                  (info?.scheduledCount || 0) +
                  (info?.missedCount || 0);

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => setSelectedDateKey(cell.dateKey)}
                    className={`no-btn-sweep aspect-square rounded-xl border p-1.5 flex flex-col justify-between text-left transition-all ${
                      isSelected
                        ? 'bg-primary/15 border-primary ring-1 ring-primary/40'
                        : isToday
                          ? 'bg-accent/60 border-primary/50'
                          : 'bg-background/50 border-border/25 hover:border-border/60 hover:bg-card'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`text-xs font-mono font-bold ${
                          isToday ? 'text-primary' : 'text-foreground'
                        }`}
                      >
                        {cell.dayNum}
                      </span>
                      {total > 0 && (
                        <span className="hidden sm:inline text-[9px] font-mono font-bold px-1 rounded bg-muted text-foreground">
                          {total}
                        </span>
                      )}
                    </div>

                    {total > 0 && (
                      <div className="flex flex-wrap items-center gap-1 mt-auto">
                        {(info?.completedCount || 0) > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-[9px] font-mono text-emerald-400">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            <span className="hidden md:inline">{info.completedCount}</span>
                          </span>
                        )}
                        {(info?.scheduledCount || 0) > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-[9px] font-mono text-primary">
                            <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                            <span className="hidden md:inline">{info.scheduledCount}</span>
                          </span>
                        )}
                        {(info?.missedCount || 0) > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-[9px] font-mono text-rose-400">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                            <span className="hidden md:inline">{info.missedCount}</span>
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Selected Day Panel */}
      <div className="bg-card border border-border/40 rounded-2xl p-4 sm:p-6 flex flex-col max-h-[560px]">
        <div className="pb-4 border-b border-border/30 mb-4 shrink-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
            Selected Date
          </span>
          <h4 className="text-lg font-bold font-heading text-foreground mt-0.5">
            {selectedDateKey
              ? new Date(`${selectedDateKey}T12:00:00`).toLocaleDateString(undefined, {
                  weekday: 'short',
                  month: 'long',
                  day: 'numeric',
                  year: 'numeric',
                })
              : 'Pick a date'}
          </h4>
          {selectedDay && (
            <div className="flex flex-wrap gap-2 mt-2 text-[11px] font-mono">
              <span className="text-emerald-400">{selectedDay.completedCount} done</span>
              <span className="text-primary">{selectedDay.scheduledCount} due</span>
              <span className="text-rose-400">{selectedDay.missedCount} missed</span>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar space-y-2.5 pr-1">
          {!selectedDay || selectedDay.items.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground">
              <span className="material-symbols-outlined text-[36px] opacity-40 mb-2 block">
                event_available
              </span>
              <p className="text-xs">No revisions scheduled or completed on this day.</p>
            </div>
          ) : (
            selectedDay.items.map((item, i) => (
              <div
                key={`${item.type}-${item.problemId}-${i}`}
                className="p-3 rounded-xl bg-background/70 border border-border/30 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <Link
                    href={`/problem/${item.slug}`}
                    className="text-sm font-semibold text-foreground hover:text-primary transition-colors line-clamp-1"
                  >
                    {item.title}
                  </Link>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider border shrink-0 ${
                      item.type === 'completed'
                        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                        : item.type === 'missed'
                          ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                          : 'bg-primary/15 text-primary border-primary/30'
                    }`}
                  >
                    {item.type}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <DifficultyBadge difficulty={item.difficulty} />
                    {item.rating && <RatingBadge rating={item.rating} />}
                    {item.type === 'completed' && item.timeSpentSeconds !== undefined && (
                      <span className="text-[10px] font-mono text-muted-foreground">
                        {formatDurationShort(item.timeSpentSeconds)}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartProblem(item.slug)}
                    className="no-btn-sweep text-[11px] font-bold text-primary hover:underline"
                  >
                    Revise →
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
