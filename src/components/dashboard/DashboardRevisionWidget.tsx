'use client';

import React from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';

interface DashboardRevisionWidgetProps {
  summary: {
    dueTodayCount: number;
    overdueCount: number;
    actionableTodayCount: number;
    completedTodayCount: number;
    upcomingCount: number;
    weakQuestionsCount: number;
    currentStreak: number;
    retentionScore: number;
  };
}

export default function DashboardRevisionWidget({ summary }: DashboardRevisionWidgetProps) {
  const stats = [
    {
      label: 'Due Today',
      value: summary.dueTodayCount,
      icon: 'today',
      color: 'text-amber-400',
      bg: 'bg-amber-500/10 border-amber-500/20',
      href: '/revision',
    },
    {
      label: 'Overdue',
      value: summary.overdueCount,
      icon: 'priority_high',
      color: summary.overdueCount > 0 ? 'text-rose-400' : 'text-muted-foreground',
      bg: summary.overdueCount > 0 ? 'bg-rose-500/10 border-rose-500/25' : 'bg-muted/40 border-border/20',
      href: '/revision',
    },
    {
      label: 'Completed Today',
      value: summary.completedTodayCount,
      icon: 'check_circle',
      color: 'text-emerald-400',
      bg: 'bg-emerald-500/10 border-emerald-500/20',
      href: '/revision',
    },
    {
      label: 'Upcoming',
      value: summary.upcomingCount,
      icon: 'event',
      color: 'text-primary',
      bg: 'bg-primary/10 border-primary/20',
      href: '/revision?tab=calendar',
    },
    {
      label: 'Weak Questions',
      value: summary.weakQuestionsCount,
      icon: 'trending_down',
      color: summary.weakQuestionsCount > 0 ? 'text-rose-400' : 'text-muted-foreground',
      bg: summary.weakQuestionsCount > 0 ? 'bg-rose-500/10 border-rose-500/20' : 'bg-muted/40 border-border/20',
      href: '/revision?mode=weak',
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="bg-card rounded-2xl p-5 sm:p-6 border border-border/40 shadow-sm mb-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/15 border border-primary/25 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-primary text-[22px]">history_edu</span>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-bold text-base text-foreground">Revision Summary</h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-orange-500/10 text-orange-400 border border-orange-500/20">
                {summary.currentStreak}d streak
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-violet-500/10 text-violet-400 border border-violet-500/20">
                {summary.retentionScore}% retention
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {summary.actionableTodayCount > 0
                ? `${summary.actionableTodayCount} question${summary.actionableTodayCount !== 1 ? 's' : ''} ready for spaced repetition review.`
                : "You're caught up on today's scheduled revisions."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href="/revision"
            className="px-3.5 py-2 rounded-xl border border-border/40 text-xs font-semibold text-foreground hover:border-primary/40 hover:text-primary transition-colors"
          >
            Open Revision Center
          </Link>
          <Link
            href="/revision?start=today"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold shadow-md shadow-primary/25 hover:opacity-90 transition-opacity"
          >
            <span className="material-symbols-outlined text-[16px]">play_arrow</span>
            Start Today&apos;s Revision
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {stats.map((s) => (
          <Link
            key={s.label}
            href={s.href}
            className={`rounded-xl border p-3.5 flex flex-col justify-between transition-transform hover:-translate-y-0.5 ${s.bg}`}
          >
            <div className="flex items-center justify-between gap-1 mb-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground leading-tight">
                {s.label}
              </span>
              <span className={`material-symbols-outlined text-[16px] ${s.color}`}>{s.icon}</span>
            </div>
            <span className={`text-2xl font-bold font-heading ${s.color}`}>{s.value}</span>
          </Link>
        ))}
      </div>
    </motion.div>
  );
}
