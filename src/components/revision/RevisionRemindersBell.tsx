'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { DifficultyBadge, RevisionStatusBadge, getBrowserTimezone } from './RevisionBadges';
import { DerivedRevisionStatus } from '@/lib/revision-scheduler';

interface ReminderItem {
  _id: string;
  slug: string;
  title: string;
  difficulty: string;
  revisionStatus: DerivedRevisionStatus;
}

interface RemindersPayload {
  enabled: boolean;
  overdueCount: number;
  dueTodayCount: number;
  actionableTodayCount: number;
  completedTodayCount: number;
  dailyGoal: number;
  todayKey: string;
  items: ReminderItem[];
}

export default function RevisionRemindersBell() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<RemindersPayload | null>(null);
  const [dismissedToday, setDismissedToday] = useState(false);

  const loadReminders = useCallback(async () => {
    try {
      const tz = getBrowserTimezone();
      const res = await fetch(`/api/revisions/reminders?tz=${encodeURIComponent(tz)}`);
      if (!res.ok) return;
      const json: RemindersPayload = await res.json();
      setData(json);
      if (typeof window !== 'undefined' && json.todayKey) {
        const dismissedKey = window.localStorage.getItem('keepsdsa_rev_reminder_dismissed');
        setDismissedToday(dismissedKey === json.todayKey);
      }
    } catch {
      // Silent fail — never interrupt navigation
    }
  }, []);

  useEffect(() => {
    loadReminders();
    const timer = setInterval(loadReminders, 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, [loadReminders]);

  if (!data || !data.enabled) return null;

  const badgeCount = dismissedToday ? 0 : data.actionableTodayCount;

  const handleDismissToday = () => {
    if (typeof window !== 'undefined' && data.todayKey) {
      window.localStorage.setItem('keepsdsa_rev_reminder_dismissed', data.todayKey);
    }
    setDismissedToday(true);
    setOpen(false);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="no-btn-sweep relative w-9 h-9 rounded-full flex items-center justify-center bg-card/80 border border-border/40 text-muted-foreground hover:text-primary hover:border-primary/40 transition-colors"
        title="Revision Reminders"
        aria-label="Revision Reminders"
      >
        <span className="material-symbols-outlined text-[20px]">
          {badgeCount > 0 ? 'notifications_active' : 'notifications'}
        </span>
        {badgeCount > 0 && (
          <span
            className={`absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center text-white shadow ${
              data.overdueCount > 0 ? 'bg-rose-500' : 'bg-primary'
            }`}
          >
            {badgeCount > 99 ? '99+' : badgeCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: -4 }}
              transition={{ duration: 0.15 }}
              className="absolute right-0 mt-2.5 w-80 max-w-[calc(100vw-2rem)] bg-card/95 backdrop-blur-xl border border-border/50 rounded-2xl shadow-2xl z-50 overflow-hidden"
            >
              <div className="p-4 border-b border-border/30 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-foreground">Revision Reminders</h4>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {data.overdueCount > 0 && (
                      <span className="text-rose-400 font-semibold">{data.overdueCount} overdue · </span>
                    )}
                    <span>{data.dueTodayCount} due today</span>
                  </p>
                </div>
                <Link
                  href="/revision?tab=settings"
                  onClick={() => setOpen(false)}
                  className="text-muted-foreground hover:text-primary p-1 rounded-md"
                  title="Reminder settings"
                >
                  <span className="material-symbols-outlined text-[18px]">tune</span>
                </Link>
              </div>

              <div className="p-3 space-y-2 max-h-64 overflow-y-auto custom-scrollbar">
                {data.items.length === 0 ? (
                  <div className="py-6 text-center text-xs text-muted-foreground">
                    <span className="material-symbols-outlined text-[28px] text-emerald-400/70 mb-1 block">
                      done_all
                    </span>
                    All caught up! {data.completedTodayCount}/{data.dailyGoal} revised today.
                  </div>
                ) : (
                  data.items.map((item) => (
                    <Link
                      key={item._id}
                      href={`/problem/${item.slug}`}
                      onClick={() => setOpen(false)}
                      className="block p-2.5 rounded-xl bg-background/60 border border-border/25 hover:border-primary/40 transition-colors"
                    >
                      <p className="text-xs font-semibold text-foreground truncate">{item.title}</p>
                      <div className="flex items-center gap-1.5 mt-1.5">
                        <DifficultyBadge difficulty={item.difficulty} />
                        <RevisionStatusBadge status={item.revisionStatus} />
                      </div>
                    </Link>
                  ))
                )}
              </div>

              <div className="p-3 border-t border-border/30 bg-background/40 flex items-center justify-between gap-2">
                {data.actionableTodayCount > 0 && !dismissedToday ? (
                  <button
                    type="button"
                    onClick={handleDismissToday}
                    className="no-btn-sweep text-[11px] text-muted-foreground hover:text-foreground"
                  >
                    Mute today
                  </button>
                ) : (
                  <span className="text-[11px] text-muted-foreground">
                    Goal: {data.completedTodayCount}/{data.dailyGoal}
                  </span>
                )}
                <Link
                  href="/revision?start=today"
                  onClick={() => setOpen(false)}
                  className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-[11px] font-bold hover:opacity-90 transition-opacity"
                >
                  Start Revision →
                </Link>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
