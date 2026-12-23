'use client';

import React from 'react';
import { DerivedRevisionStatus, RevisionRating } from '@/lib/revision-scheduler';

export function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function formatDurationShort(seconds: number): string {
  const s = Math.max(0, Math.round(seconds || 0));
  if (s === 0) return '—';
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const rm = m % 60;
    return rm > 0 ? `${h}h ${rm}m` : `${h}h`;
  }
  return rem > 0 ? `${m}m ${rem}s` : `${m}m`;
}

export function formatDateShort(dateStr: string | null | undefined, tz?: string): string {
  if (!dateStr) return '—';
  try {
    return new Date(dateStr).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: tz || undefined,
    });
  } catch {
    return new Date(dateStr).toLocaleDateString();
  }
}

export function DifficultyBadge({ difficulty }: { difficulty: string }) {
  const classes =
    difficulty === 'Easy'
      ? 'bg-[#132b1a] text-[#4ade80] border-[#4ade80]/20'
      : difficulty === 'Medium'
        ? 'bg-[#3b2d13] text-[#facc15] border-[#facc15]/20'
        : 'bg-[#3b1313] text-[#f87171] border-[#f87171]/20';

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded font-subheading text-[10px] font-bold uppercase tracking-wider border ${classes}`}>
      {difficulty}
    </span>
  );
}

const STATUS_STYLES: Record<DerivedRevisionStatus, { label: string; className: string; icon: string }> = {
  overdue: {
    label: 'Overdue',
    className: 'bg-[#3b1313] text-[#f87171] border-[#f87171]/25',
    icon: 'priority_high',
  },
  due: {
    label: 'Due Today',
    className: 'bg-[#3b2d13] text-[#facc15] border-[#facc15]/25',
    icon: 'today',
  },
  new: {
    label: 'New',
    className: 'bg-primary/15 text-primary border-primary/25',
    icon: 'fiber_new',
  },
  completed: {
    label: 'Completed',
    className: 'bg-[#132b1a] text-[#4ade80] border-[#4ade80]/25',
    icon: 'check_circle',
  },
  upcoming: {
    label: 'Upcoming',
    className: 'bg-accent text-accent-foreground border-border/30',
    icon: 'event',
  },
  mastered: {
    label: 'Mastered',
    className: 'bg-violet-500/15 text-violet-300 border-violet-500/25',
    icon: 'verified',
  },
};

export function RevisionStatusBadge({ status }: { status: DerivedRevisionStatus }) {
  const cfg = STATUS_STYLES[status] || STATUS_STYLES.new;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-subheading text-[10px] font-bold uppercase tracking-wider border whitespace-nowrap ${cfg.className}`}>
      <span className="material-symbols-outlined text-[12px] leading-none">{cfg.icon}</span>
      {cfg.label}
    </span>
  );
}

const RATING_STYLES: Record<RevisionRating, { label: string; className: string }> = {
  again: { label: 'Again', className: 'bg-[#3b1313] text-[#f87171] border-[#f87171]/25' },
  hard: { label: 'Hard', className: 'bg-[#3b2d13] text-[#facc15] border-[#facc15]/25' },
  good: { label: 'Good', className: 'bg-primary/15 text-primary border-primary/30' },
  easy: { label: 'Easy', className: 'bg-[#132b1a] text-[#4ade80] border-[#4ade80]/25' },
};

export function RatingBadge({ rating }: { rating: RevisionRating | null | undefined }) {
  if (!rating || !RATING_STYLES[rating]) {
    return <span className="text-[11px] text-muted-foreground font-subheading">Unrated</span>;
  }
  const cfg = RATING_STYLES[rating];
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded font-subheading text-[10px] font-bold uppercase tracking-wider border ${cfg.className}`}>
      {cfg.label}
    </span>
  );
}

export function ConfidenceMeter({ level }: { level: number }) {
  const clamped = Math.max(0, Math.min(5, Math.round(level || 0)));
  const color =
    clamped === 0
      ? 'bg-muted-foreground/30'
      : clamped <= 2
        ? 'bg-rose-400'
        : clamped === 3
          ? 'bg-amber-400'
          : clamped === 4
            ? 'bg-blue-400'
            : 'bg-emerald-400';

  return (
    <div className="inline-flex items-center gap-1" title={`Confidence: ${clamped}/5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          className={`w-1.5 h-3.5 rounded-sm transition-colors ${i <= clamped ? color : 'bg-muted/80'}`}
        />
      ))}
      <span className="text-[10px] font-mono text-muted-foreground ml-1">
        {clamped > 0 ? `${clamped}/5` : '—'}
      </span>
    </div>
  );
}
