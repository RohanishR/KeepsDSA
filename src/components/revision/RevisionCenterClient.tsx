'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  ConfidenceMeter,
  DifficultyBadge,
  RatingBadge,
  RevisionStatusBadge,
  formatDateShort,
  getBrowserTimezone,
} from '@/components/revision/RevisionBadges';
import RevisionSessionModal, { SessionMode } from '@/components/revision/RevisionSessionModal';
import RevisionCalendar from '@/components/revision/RevisionCalendar';
import RevisionAnalytics from '@/components/revision/RevisionAnalytics';
import RevisionSettingsPanel from '@/components/revision/RevisionSettingsPanel';
import { DerivedRevisionStatus, RevisionRating } from '@/lib/revision-scheduler';

interface RevisionSummary {
  dueTodayCount: number;
  overdueCount: number;
  actionableTodayCount: number;
  newCount: number;
  upcomingCount: number;
  completedTodayCount: number;
  totalInRevision: number;
  masteredCount: number;
  weakQuestionsCount: number;
  currentStreak: number;
  longestStreak: number;
  retentionScore: number;
  totalAttempts: number;
}

interface RevisionProblem {
  _id: string;
  title: string;
  slug: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  tags: string[];
  solutionCount: number;
  revisionStatus: DerivedRevisionStatus;
  lastRevisionDate: string | null;
  nextRevisionDate: string | null;
  revisionInterval: number;
  revisionCount: number;
  successfulRevisionCount: number;
  failedRevisionCount: number;
  confidenceLevel: number;
  lastRating: RevisionRating | null;
  weakScore: number;
}

interface WeakTopic {
  topic: string;
  totalProblems: number;
  attempts: number;
  fails: number;
  dueCount: number;
  retentionRate: number;
}

type ActiveTab = 'overview' | 'calendar' | 'analytics' | 'settings';

const MODE_CARDS: {
  mode: SessionMode;
  title: string;
  desc: string;
  icon: string;
  accent: string;
}[] = [
  {
    mode: 'blind',
    title: 'Blind Revision',
    desc: 'Hide saved solutions until you attempt independently.',
    icon: 'visibility_off',
    accent: 'text-primary bg-primary/10 border-primary/25',
  },
  {
    mode: 'quick',
    title: 'Quick Revision',
    desc: 'Recall pattern, approach, and complexity fast.',
    icon: 'bolt',
    accent: 'text-amber-400 bg-amber-500/10 border-amber-500/25',
  },
  {
    mode: 'timed',
    title: 'Timed Revision',
    desc: 'Practice under a countdown limit and track speed.',
    icon: 'timer',
    accent: 'text-sky-400 bg-sky-500/10 border-sky-500/25',
  },
  {
    mode: 'random',
    title: 'Random Revision',
    desc: 'Shuffle questions from your entire saved library.',
    icon: 'shuffle',
    accent: 'text-violet-400 bg-violet-500/10 border-violet-500/25',
  },
  {
    mode: 'weak',
    title: 'Weak Questions',
    desc: 'Target problems repeatedly rated Again or Hard.',
    icon: 'trending_down',
    accent: 'text-rose-400 bg-rose-500/10 border-rose-500/25',
  },
  {
    mode: 'topic',
    title: 'Topic-wise Revision',
    desc: 'Drill all saved questions for a chosen topic.',
    icon: 'category',
    accent: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25',
  },
];

export default function RevisionCenterClient() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const initialTab = (searchParams.get('tab') as ActiveTab) || 'overview';
  const [activeTab, setActiveTab] = useState<ActiveTab>(
    ['overview', 'calendar', 'analytics', 'settings'].includes(initialTab) ? initialTab : 'overview'
  );

  // Data state
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<RevisionSummary | null>(null);
  const [problems, setProblems] = useState<RevisionProblem[]>([]);
  const [weakTopics, setWeakTopics] = useState<WeakTopic[]>([]);
  const [recentlyForgotten, setRecentlyForgotten] = useState<RevisionProblem[]>([]);
  const [availableTopics, setAvailableTopics] = useState<string[]>([]);
  const [dailyGoal, setDailyGoal] = useState(5);
  const [refreshToken, setRefreshToken] = useState(0);

  // Filters
  const [search, setSearch] = useState('');
  const [topicFilter, setTopicFilter] = useState('all');
  const [difficultyFilter, setDifficultyFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [confidenceFilter, setConfidenceFilter] = useState('all');
  const [dueDateFilter, setDueDateFilter] = useState('all');
  const [sortBy, setSortBy] = useState('priority');

  // Topic-wise modal picker
  const [topicPickerOpen, setTopicPickerOpen] = useState(false);
  const [selectedSessionTopic, setSelectedSessionTopic] = useState('');

  // Session modal state
  const [sessionState, setSessionState] = useState<{
    open: boolean;
    mode: SessionMode;
    slug?: string;
    topic?: string;
  }>({ open: false, mode: 'today' });

  const fetchCenter = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const tz = getBrowserTimezone();
      const params = new URLSearchParams({ tz, sort: sortBy });
      if (search.trim()) params.set('search', search.trim());
      if (topicFilter !== 'all') params.set('topic', topicFilter);
      if (difficultyFilter !== 'all') params.set('difficulty', difficultyFilter);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (confidenceFilter !== 'all') params.set('confidence', confidenceFilter);
      if (dueDateFilter !== 'all') params.set('dueDate', dueDateFilter);

      const res = await fetch(`/api/revisions/center?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load Revision Center');

      setSummary(data.summary);
      setProblems(data.problems || []);
      setWeakTopics(data.weakTopics || []);
      setRecentlyForgotten(data.recentlyForgotten || []);
      setAvailableTopics(data.availableTopics || []);
      if (data.settings?.dailyGoal) setDailyGoal(data.settings.dailyGoal);
    } catch (err: any) {
      setError(err.message || 'Could not load Revision Center');
    } finally {
      setLoading(false);
    }
  }, [search, topicFilter, difficultyFilter, statusFilter, confidenceFilter, dueDateFilter, sortBy, refreshToken]);

  useEffect(() => {
    fetchCenter();
  }, [fetchCenter]);

  // Honor deep-link query params (?start=today, ?mode=weak, ?topic=..., ?slug=...)
  useEffect(() => {
    const startParam = searchParams.get('start');
    const modeParam = searchParams.get('mode') as SessionMode | null;
    const topicParam = searchParams.get('topic');
    const slugParam = searchParams.get('slug');
    const tabParam = searchParams.get('tab') as ActiveTab | null;

    if (tabParam && ['overview', 'calendar', 'analytics', 'settings'].includes(tabParam)) {
      setActiveTab(tabParam);
    }

    if (slugParam) {
      setSessionState({ open: true, mode: modeParam || 'blind', slug: slugParam });
      router.replace('/revision', { scroll: false });
    } else if (startParam === 'today') {
      setSessionState({ open: true, mode: 'today' });
      router.replace('/revision', { scroll: false });
    } else if (modeParam && ['blind', 'quick', 'timed', 'random', 'weak', 'topic'].includes(modeParam)) {
      setSessionState({ open: true, mode: modeParam, topic: topicParam || undefined });
      router.replace('/revision', { scroll: false });
    }
  }, [searchParams, router]);

  const handleTabChange = (tab: ActiveTab) => {
    setActiveTab(tab);
  };

  const launchMode = (mode: SessionMode) => {
    if (mode === 'topic') {
      if (availableTopics.length > 0 && !selectedSessionTopic) {
        setSelectedSessionTopic(availableTopics[0]);
      }
      setTopicPickerOpen(true);
      return;
    }
    setSessionState({ open: true, mode });
  };

  const clearFilters = () => {
    setSearch('');
    setTopicFilter('all');
    setDifficultyFilter('all');
    setStatusFilter('all');
    setConfidenceFilter('all');
    setDueDateFilter('all');
    setSortBy('priority');
  };

  const hasActiveFilters =
    !!search.trim() ||
    topicFilter !== 'all' ||
    difficultyFilter !== 'all' ||
    statusFilter !== 'all' ||
    confidenceFilter !== 'all' ||
    dueDateFilter !== 'all';

  const onSessionCompleted = () => {
    setRefreshToken((t) => t + 1);
  };

  const goalPct = summary ? Math.min(100, Math.round((summary.completedTodayCount / Math.max(1, dailyGoal)) * 100)) : 0;

  return (
    <div className="pb-16 max-w-[1400px] mx-auto space-y-6 font-[family-name:var(--font-inter)]">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="font-subheading text-[11px] uppercase tracking-widest text-primary font-bold mb-1">
            Spaced Repetition Engine
          </p>
          <h1 className="font-heading text-3xl sm:text-4xl font-bold text-foreground tracking-tight">
            Revision Center
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Retain every pattern with blind recall, adaptive intervals, and full attempt history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {summary && (
            <div className="hidden sm:flex items-center gap-2 px-3 py-2 rounded-xl bg-card border border-border/40 text-xs">
              <span className="text-muted-foreground">Today&apos;s Goal</span>
              <span className="font-mono font-bold text-foreground">
                {summary.completedTodayCount}/{dailyGoal}
              </span>
              <div className="w-16 h-1.5 bg-muted rounded-full overflow-hidden">
                <div className="h-full bg-emerald-400 rounded-full" style={{ width: `${goalPct}%` }} />
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSessionState({ open: true, mode: 'today' })}
            className="no-btn-sweep inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold shadow-lg shadow-primary/25 hover:opacity-90 transition-opacity"
          >
            <span className="material-symbols-outlined text-[18px]">play_arrow</span>
            Start Today&apos;s Revision
            {summary && summary.actionableTodayCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-[11px] font-mono">
                {summary.actionableTodayCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1.5 border-b border-border/40 pb-2 overflow-x-auto custom-scrollbar">
        {(
          [
            { id: 'overview', label: 'Overview & Queue', icon: 'dashboard' },
            { id: 'calendar', label: 'Calendar', icon: 'calendar_month' },
            { id: 'analytics', label: 'Analytics', icon: 'analytics' },
            { id: 'settings', label: 'Schedule & Reminders', icon: 'tune' },
          ] as { id: ActiveTab; label: string; icon: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => handleTabChange(tab.id)}
            className={`no-btn-sweep inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors border ${
              activeTab === tab.id
                ? 'bg-primary/15 text-primary border-primary/30'
                : 'text-muted-foreground border-transparent hover:text-foreground hover:bg-card/80'
            }`}
          >
            <span className="material-symbols-outlined text-[17px]">{tab.icon}</span>
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB: CALENDAR */}
      {activeTab === 'calendar' && (
        <RevisionCalendar
          refreshToken={refreshToken}
          onStartProblem={(slug) => setSessionState({ open: true, mode: 'blind', slug })}
        />
      )}

      {/* TAB: ANALYTICS */}
      {activeTab === 'analytics' && (
        <RevisionAnalytics
          refreshToken={refreshToken}
          onStartProblem={(slug) => setSessionState({ open: true, mode: 'blind', slug })}
        />
      )}

      {/* TAB: SETTINGS */}
      {activeTab === 'settings' && (
        <RevisionSettingsPanel onSaved={() => setRefreshToken((t) => t + 1)} />
      )}

      {/* TAB: OVERVIEW & QUEUE */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Overdue subtle inline alert */}
          {summary && summary.overdueCount > 0 && (
            <div className="bg-rose-500/10 border border-rose-500/25 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-sm">
                <span className="material-symbols-outlined text-rose-400">priority_high</span>
                <span className="text-foreground">
                  You have <span className="font-bold text-rose-400">{summary.overdueCount}</span> overdue question{summary.overdueCount !== 1 ? 's' : ''} waiting for review.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setStatusFilter('overdue')}
                className="no-btn-sweep text-xs font-bold text-rose-400 hover:underline"
              >
                Show Overdue →
              </button>
            </div>
          )}

          {/* Error banner */}
          {error && (
            <div className="bg-rose-500/10 border border-rose-500/30 rounded-2xl p-4 flex items-center justify-between gap-3 text-sm text-rose-400">
              <span>{error}</span>
              <button
                type="button"
                onClick={fetchCenter}
                className="no-btn-sweep px-3 py-1 rounded-lg bg-rose-500/20 text-xs font-bold"
              >
                Retry
              </button>
            </div>
          )}

          {/* KPI Cards Row (All 7 Dashboard Metrics) */}
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
            {[
              {
                label: 'Due Today',
                value: summary?.dueTodayCount ?? 0,
                icon: 'today',
                color: 'text-amber-400',
                bg: 'bg-amber-500/10',
                onClick: () => setDueDateFilter('today'),
              },
              {
                label: 'Overdue',
                value: summary?.overdueCount ?? 0,
                icon: 'priority_high',
                color: 'text-rose-400',
                bg: 'bg-rose-500/10',
                onClick: () => setStatusFilter('overdue'),
              },
              {
                label: 'Upcoming',
                value: summary?.upcomingCount ?? 0,
                icon: 'event',
                color: 'text-primary',
                bg: 'bg-primary/10',
                onClick: () => setDueDateFilter('upcoming'),
              },
              {
                label: 'Completed Today',
                value: summary?.completedTodayCount ?? 0,
                icon: 'check_circle',
                color: 'text-emerald-400',
                bg: 'bg-emerald-500/10',
                onClick: () => setStatusFilter('completed'),
              },
              {
                label: 'In Revision',
                value: summary?.totalInRevision ?? 0,
                icon: 'library_books',
                color: 'text-foreground',
                bg: 'bg-muted',
                onClick: clearFilters,
              },
              {
                label: 'Revision Streak',
                value: `${summary?.currentStreak ?? 0}d`,
                icon: 'local_fire_department',
                color: 'text-orange-400',
                bg: 'bg-orange-500/10',
              },
              {
                label: 'Retention Score',
                value: `${summary?.retentionScore ?? 0}%`,
                icon: 'psychology',
                color: 'text-violet-400',
                bg: 'bg-violet-500/10',
                onClick: () => setActiveTab('analytics'),
              },
            ].map((kpi) => (
              <motion.button
                key={kpi.label}
                type="button"
                whileHover={{ y: -2 }}
                onClick={kpi.onClick}
                className="no-btn-sweep text-left bg-card border border-border/40 hover:border-primary/40 rounded-2xl p-4 transition-colors flex flex-col justify-between min-h-[104px]"
              >
                <div className="flex items-center justify-between gap-1 mb-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground leading-tight">
                    {kpi.label}
                  </span>
                  <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${kpi.bg}`}>
                    <span className={`material-symbols-outlined text-[16px] ${kpi.color}`}>{kpi.icon}</span>
                  </span>
                </div>
                <span className={`text-2xl font-bold font-heading ${kpi.color}`}>
                  {kpi.value}
                </span>
              </motion.button>
            ))}
          </div>

          {/* 6 Revision Modes Launcher */}
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
              <span className="material-symbols-outlined text-[16px] text-primary">rocket_launch</span>
              Revision Modes
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
              {MODE_CARDS.map((m) => (
                <button
                  key={m.mode}
                  type="button"
                  onClick={() => launchMode(m.mode)}
                  className="no-btn-sweep text-left bg-card border border-border/40 hover:border-primary/50 rounded-2xl p-4 transition-all hover:-translate-y-0.5 flex flex-col gap-2.5 group"
                >
                  <div className={`w-9 h-9 rounded-xl border flex items-center justify-center ${m.accent}`}>
                    <span className="material-symbols-outlined text-[19px]">{m.icon}</span>
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-foreground group-hover:text-primary transition-colors">
                      {m.title}
                    </h3>
                    <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">{m.desc}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Weak Topics & Recently Forgotten */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Weak Topics */}
            <div className="bg-card border border-border/40 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-amber-400">trending_down</span>
                  Weak Topics
                </h3>
                <button
                  type="button"
                  onClick={() => setSessionState({ open: true, mode: 'weak' })}
                  className="no-btn-sweep text-xs font-semibold text-primary hover:underline"
                >
                  Drill Weak →
                </button>
              </div>
              {weakTopics.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  No weak topics detected yet. Keep revising to surface focus areas.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {weakTopics.map((wt) => (
                    <div
                      key={wt.topic}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-background/60 border border-border/25"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-xs font-semibold text-foreground truncate">{wt.topic}</span>
                          <span className="text-[11px] font-mono text-rose-400 shrink-0">
                            {wt.retentionRate}% ret
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              wt.retentionRate < 45 ? 'bg-rose-400' : 'bg-amber-400'
                            }`}
                            style={{ width: `${wt.retentionRate}%` }}
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSessionState({ open: true, mode: 'topic', topic: wt.topic })}
                        className="no-btn-sweep px-2.5 py-1 rounded-lg border border-border/40 text-[11px] font-bold text-foreground hover:border-primary/50 hover:text-primary shrink-0"
                      >
                        Practice
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Recently Forgotten Questions */}
            <div className="bg-card border border-border/40 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-rose-400">psychology_alt</span>
                  Recently Forgotten Questions
                </h3>
                <span className="text-[11px] font-mono text-muted-foreground">
                  {recentlyForgotten.length} items
                </span>
              </div>
              {recentlyForgotten.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  Nothing forgotten recently! Solid recall streak.
                </div>
              ) : (
                <div className="space-y-2 max-h-[240px] overflow-y-auto custom-scrollbar pr-1">
                  {recentlyForgotten.slice(0, 6).map((q) => (
                    <div
                      key={q._id}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-background/60 border border-border/25"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/problem/${q.slug}`}
                          className="text-xs font-semibold text-foreground hover:text-primary truncate block"
                        >
                          {q.title}
                        </Link>
                        <div className="flex items-center gap-2 mt-1">
                          <DifficultyBadge difficulty={q.difficulty} />
                          <span className="text-[10px] font-mono text-rose-400">
                            {q.failedRevisionCount} fail{q.failedRevisionCount !== 1 ? 's' : ''}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSessionState({ open: true, mode: 'blind', slug: q.slug })}
                        className="no-btn-sweep px-2.5 py-1 rounded-lg bg-rose-500/10 text-rose-400 border border-rose-500/25 text-[11px] font-bold hover:bg-rose-500/20 shrink-0"
                      >
                        Retry
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Filter Bar + Revision Queue */}
          <div className="bg-card border border-border/40 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-border/30 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-primary">format_list_bulleted</span>
                  Revision Queue
                  <span className="text-xs font-mono font-normal text-muted-foreground">
                    ({problems.length})
                  </span>
                </h2>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="no-btn-sweep text-xs text-primary hover:underline font-medium"
                  >
                    Clear Filters
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search questions..."
                  className="xl:col-span-2 bg-background border border-border/40 rounded-lg px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
                />

                <select
                  value={topicFilter}
                  onChange={(e) => setTopicFilter(e.target.value)}
                  className="bg-background border border-border/40 rounded-lg px-2.5 py-2 text-xs text-foreground focus:outline-none focus:border-primary"
                  aria-label="Filter by topic"
                >
                  <option value="all">All Topics</option>
                  {availableTopics.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>

                <select
                  value={difficultyFilter}
                  onChange={(e) => setDifficultyFilter(e.target.value)}
                  className="bg-background border border-border/40 rounded-lg px-2.5 py-2 text-xs text-foreground focus:outline-none focus:border-primary"
                  aria-label="Filter by difficulty"
                >
                  <option value="all">All Difficulties</option>
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Hard">Hard</option>
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="bg-background border border-border/40 rounded-lg px-2.5 py-2 text-xs text-foreground focus:outline-none focus:border-primary"
                  aria-label="Filter by revision status"
                >
                  <option value="all">All Statuses</option>
                  <option value="due_or_overdue">Due & Overdue</option>
                  <option value="overdue">Overdue</option>
                  <option value="due">Due Today</option>
                  <option value="new">New</option>
                  <option value="completed">Completed Today</option>
                  <option value="upcoming">Upcoming</option>
                  <option value="mastered">Mastered</option>
                  <option value="weak">Weak</option>
                </select>

                <select
                  value={confidenceFilter}
                  onChange={(e) => setConfidenceFilter(e.target.value)}
                  className="bg-background border border-border/40 rounded-lg px-2.5 py-2 text-xs text-foreground focus:outline-none focus:border-primary"
                  aria-label="Filter by confidence level"
                >
                  <option value="all">All Confidence</option>
                  <option value="unrated">Unrated</option>
                  <option value="low">Low (Again)</option>
                  <option value="medium">Medium (Hard)</option>
                  <option value="high">High (Good/Easy)</option>
                </select>

                <select
                  value={dueDateFilter}
                  onChange={(e) => setDueDateFilter(e.target.value)}
                  className="bg-background border border-border/40 rounded-lg px-2.5 py-2 text-xs text-foreground focus:outline-none focus:border-primary"
                  aria-label="Filter by next revision date"
                >
                  <option value="all">Any Due Date</option>
                  <option value="overdue">Overdue</option>
                  <option value="today">Today / New</option>
                  <option value="upcoming">Future</option>
                </select>
              </div>
            </div>

            {loading ? (
              <div className="py-16 flex items-center justify-center gap-2 text-muted-foreground text-sm">
                <span className="material-symbols-outlined animate-spin text-primary">progress_activity</span>
                Loading questions...
              </div>
            ) : problems.length === 0 ? (
              <div className="py-16 px-4 text-center">
                <span className="material-symbols-outlined text-[48px] text-muted-foreground/40 mb-3 block">
                  inbox
                </span>
                <h3 className="text-base font-bold text-foreground mb-1">No matching questions</h3>
                <p className="text-xs text-muted-foreground mb-4">
                  {hasActiveFilters
                    ? 'Try relaxing your filters to see more questions.'
                    : 'Import or add a LeetCode question and it will automatically appear here for revision.'}
                </p>
                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="no-btn-sweep px-4 py-2 rounded-lg bg-primary/15 text-primary text-xs font-bold"
                  >
                    Clear Filters
                  </button>
                ) : (
                  <Link
                    href="/explore"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold"
                  >
                    Go to Problems
                  </Link>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-background/40 border-b border-border/30 text-[10px] font-bold uppercase tracking-wider text-muted-foreground text-left">
                      <th className="py-3 px-4">Question</th>
                      <th className="py-3 px-3">Difficulty</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3 hidden md:table-cell">Confidence</th>
                      <th className="py-3 px-3 hidden lg:table-cell">Attempts</th>
                      <th className="py-3 px-3 hidden sm:table-cell">Next Revision</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/20">
                    {problems.map((p) => (
                      <tr key={p._id} className="hover:bg-accent/20 transition-colors">
                        <td className="py-3 px-4 max-w-[280px]">
                          <Link
                            href={`/problem/${p.slug}`}
                            className="font-semibold text-foreground hover:text-primary transition-colors block truncate"
                          >
                            {p.title}
                          </Link>
                          <div className="flex flex-wrap gap-1 mt-1">
                            {p.tags.slice(0, 2).map((tag) => (
                              <span
                                key={tag}
                                className="px-1.5 py-0.5 rounded text-[9px] bg-accent text-muted-foreground border border-border/20"
                              >
                                {tag}
                              </span>
                            ))}
                            {p.tags.length > 2 && (
                              <span className="text-[9px] text-muted-foreground">+{p.tags.length - 2}</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <DifficultyBadge difficulty={p.difficulty} />
                        </td>
                        <td className="py-3 px-3">
                          <RevisionStatusBadge status={p.revisionStatus} />
                        </td>
                        <td className="py-3 px-3 hidden md:table-cell">
                          <ConfidenceMeter level={p.confidenceLevel} />
                        </td>
                        <td className="py-3 px-3 hidden lg:table-cell">
                          <div className="text-xs font-mono text-foreground">
                            {p.revisionCount}
                            <span className="text-muted-foreground ml-1">
                              ({p.successfulRevisionCount}✓/{p.failedRevisionCount}✗)
                            </span>
                          </div>
                          {p.lastRating && (
                            <div className="mt-1">
                              <RatingBadge rating={p.lastRating} />
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 hidden sm:table-cell text-xs">
                          <span
                            className={`font-medium ${
                              p.revisionStatus === 'overdue'
                                ? 'text-rose-400'
                                : p.revisionStatus === 'due' || p.revisionStatus === 'new'
                                  ? 'text-amber-400'
                                  : 'text-foreground'
                            }`}
                          >
                            {formatDateShort(p.nextRevisionDate)}
                          </span>
                          {p.revisionInterval > 0 && (
                            <span className="block text-[10px] font-mono text-muted-foreground">
                              {p.revisionInterval}d interval
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSessionState({ open: true, mode: 'blind', slug: p.slug })}
                            className="no-btn-sweep inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-primary/15 text-primary border border-primary/30 text-xs font-bold hover:bg-primary/25 transition-colors"
                          >
                            <span className="material-symbols-outlined text-[14px]">play_arrow</span>
                            Revise
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Topic-wise Revision Picker Modal */}
      {topicPickerOpen && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-card border border-border/50 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-foreground">Topic-wise Revision</h3>
              <button
                type="button"
                onClick={() => setTopicPickerOpen(false)}
                className="no-btn-sweep text-muted-foreground hover:text-foreground"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Choose a topic to revise all your saved questions under it.
            </p>
            {availableTopics.length === 0 ? (
              <p className="text-xs text-amber-400 py-4 text-center">
                No topics found yet. Add tags to your saved questions first.
              </p>
            ) : (
              <select
                value={selectedSessionTopic}
                onChange={(e) => setSelectedSessionTopic(e.target.value)}
                className="w-full bg-background border border-border/40 rounded-lg px-3 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary"
              >
                {availableTopics.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTopicPickerOpen(false)}
                className="no-btn-sweep px-4 py-2 rounded-lg border border-border/40 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedSessionTopic}
                onClick={() => {
                  setTopicPickerOpen(false);
                  setSessionState({ open: true, mode: 'topic', topic: selectedSessionTopic });
                }}
                className="no-btn-sweep px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold disabled:opacity-40"
              >
                Start Topic Session
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Distraction-free Revision Session Modal */}
      <RevisionSessionModal
        isOpen={sessionState.open}
        onClose={() => setSessionState((s) => ({ ...s, open: false }))}
        mode={sessionState.mode}
        slug={sessionState.slug}
        topic={sessionState.topic}
        onCompleted={onSessionCompleted}
      />
    </div>
  );
}
