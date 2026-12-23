'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
} from 'recharts';
import {
  DifficultyBadge,
  formatDurationShort,
  getBrowserTimezone,
} from './RevisionBadges';

interface AnalyticsPayload {
  completionRate: number;
  retentionRate: number;
  avgSolvingTimeSeconds: number;
  totalAttempts: number;
  totalProblemsInRevision: number;
  streak: { current: number; longest: number };
  ratingBreakdown: { name: string; key: string; value: number; fill: string }[];
  topicSuccessRates: {
    topic: string;
    attempts: number;
    successes: number;
    againCount: number;
    hardCount: number;
    successRate: number;
    avgTimeSeconds: number;
  }[];
  difficultyPerformance: {
    difficulty: string;
    attempts: number;
    successes: number;
    successRate: number;
    avgTimeSeconds: number;
  }[];
  repeatedlyForgotten: {
    problemId: string;
    slug: string;
    title: string;
    difficulty: string;
    tags: string[];
    againCount: number;
    hardCount: number;
    totalAttempts: number;
  }[];
  dailyActivity30: { label: string; revisions: number; successful: number }[];
  weeklyActivity: { label: string; revisions: number; successful: number }[];
  monthlyActivity: { label: string; revisions: number; successful: number }[];
}

interface RevisionAnalyticsProps {
  onStartProblem: (slug: string) => void;
  refreshToken?: number;
}

export default function RevisionAnalytics({ onStartProblem, refreshToken = 0 }: RevisionAnalyticsProps) {
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activityRange, setActivityRange] = useState<'weekly' | 'monthly' | 'daily'>('weekly');

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const tz = getBrowserTimezone();
      const res = await fetch(`/api/revisions/analytics?tz=${encodeURIComponent(tz)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load analytics');
      setData(json);
    } catch (err: any) {
      setError(err.message || 'Could not load analytics');
    } finally {
      setLoading(false);
    }
  }, [refreshToken]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  if (loading && !data) {
    return (
      <div className="py-20 flex flex-col items-center justify-center gap-3 text-muted-foreground">
        <span className="material-symbols-outlined text-[32px] text-primary animate-spin">
          progress_activity
        </span>
        <span className="text-sm">Calculating retention analytics...</span>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="py-16 text-center bg-card border border-border/40 rounded-2xl">
        <span className="material-symbols-outlined text-[40px] text-rose-400 mb-2 block">error</span>
        <p className="text-sm text-muted-foreground mb-4">{error || 'No analytics data.'}</p>
        <button
          type="button"
          onClick={fetchAnalytics}
          className="no-btn-sweep px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold"
        >
          Retry
        </button>
      </div>
    );
  }

  const activeTrend =
    activityRange === 'weekly'
      ? data.weeklyActivity
      : activityRange === 'monthly'
        ? data.monthlyActivity
        : data.dailyActivity30;

  const nonZeroRatings = data.ratingBreakdown.filter((r) => r.value > 0);

  const tooltipStyle = {
    backgroundColor: 'var(--card)',
    border: '1px solid var(--border)',
    borderRadius: '10px',
    fontSize: '12px',
    color: 'var(--foreground)',
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-card border border-border/40 rounded-2xl p-5">
          <div className="flex items-center gap-2 text-muted-foreground text-xs font-bold uppercase tracking-wider mb-2">
            <span className="material-symbols-outlined text-[16px] text-primary">task_alt</span>
            Completion Rate
          </div>
          <div className="text-3xl font-bold font-heading text-foreground">
            {data.completionRate}%
          </div>
          <div className="w-full h-1.5 bg-muted rounded-full mt-3 overflow-hidden">
            <div
              className="h-full bg-primary rounded-full transition-all duration-700"
              style={{ width: `${data.completionRate}%` }}
            />
          </div>
        </div>

        <div className="bg-card border border-border/40 rounded-2xl p-5">
          <div className="flex items-center gap-2 text-muted-foreground text-xs font-bold uppercase tracking-wider mb-2">
            <span className="material-symbols-outlined text-[16px] text-emerald-400">psychology</span>
            Retention Rate
          </div>
          <div className="text-3xl font-bold font-heading text-emerald-400">
            {data.retentionRate}%
          </div>
          <p className="text-[11px] text-muted-foreground mt-2">
            Across {data.totalAttempts} recorded attempt{data.totalAttempts !== 1 ? 's' : ''}
          </p>
        </div>

        <div className="bg-card border border-border/40 rounded-2xl p-5">
          <div className="flex items-center gap-2 text-muted-foreground text-xs font-bold uppercase tracking-wider mb-2">
            <span className="material-symbols-outlined text-[16px] text-amber-400">timer</span>
            Avg Solving Time
          </div>
          <div className="text-3xl font-bold font-heading text-foreground font-mono">
            {formatDurationShort(data.avgSolvingTimeSeconds)}
          </div>
          <p className="text-[11px] text-muted-foreground mt-2">
            Per timed revision attempt
          </p>
        </div>

        <div className="bg-card border border-border/40 rounded-2xl p-5">
          <div className="flex items-center gap-2 text-muted-foreground text-xs font-bold uppercase tracking-wider mb-2">
            <span className="material-symbols-outlined text-[16px] text-orange-400">local_fire_department</span>
            Revision Streak
          </div>
          <div className="text-3xl font-bold font-heading text-foreground">
            {data.streak.current} <span className="text-sm font-normal text-muted-foreground">days</span>
          </div>
          <p className="text-[11px] text-muted-foreground mt-2">
            Longest streak: <span className="text-foreground font-mono">{data.streak.longest}d</span>
          </p>
        </div>
      </div>

      {/* Activity Trend & Rating Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-card border border-border/40 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <h3 className="text-base font-bold text-foreground flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-primary">show_chart</span>
              Revision Activity
            </h3>
            <div className="flex bg-background border border-border/40 rounded-lg p-0.5">
              {(['daily', 'weekly', 'monthly'] as const).map((range) => (
                <button
                  key={range}
                  type="button"
                  onClick={() => setActivityRange(range)}
                  className={`no-btn-sweep px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors ${
                    activityRange === range
                      ? 'bg-primary/15 text-primary'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {range === 'daily' ? '30 Days' : range}
                </button>
              ))}
            </div>
          </div>

          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={activeTrend} margin={{ top: 5, right: 10, left: -15, bottom: 0 }}>
                <defs>
                  <linearGradient id="revTotalGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4d6dff" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#4d6dff" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="revSuccGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4ade80" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#4ade80" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" strokeOpacity={0.35} />
                <XAxis dataKey="label" tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <RechartsTooltip contentStyle={tooltipStyle} />
                <Area type="monotone" dataKey="revisions" name="Attempts" stroke="#4d6dff" strokeWidth={2} fill="url(#revTotalGrad)" />
                <Area type="monotone" dataKey="successful" name="Successful" stroke="#4ade80" strokeWidth={2} fill="url(#revSuccGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-card border border-border/40 rounded-2xl p-5 flex flex-col">
          <h3 className="text-base font-bold text-foreground flex items-center gap-2 mb-4">
            <span className="material-symbols-outlined text-[18px] text-amber-400">donut_small</span>
            Rating Breakdown
          </h3>
          <div className="flex-1 min-h-[200px] relative">
            {nonZeroRatings.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={nonZeroRatings}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={78}
                    paddingAngle={4}
                    stroke="none"
                  >
                    {nonZeroRatings.map((entry) => (
                      <Cell key={entry.key} fill={entry.fill} />
                    ))}
                  </Pie>
                  <RechartsTooltip contentStyle={tooltipStyle} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
                No rated attempts yet.
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 pt-3 border-t border-border/30">
            {data.ratingBreakdown.map((r) => (
              <div key={r.key} className="flex items-center justify-between text-xs px-2 py-1 rounded bg-background/50">
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: r.fill }} />
                  {r.name}
                </span>
                <span className="font-mono font-bold text-foreground">{r.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Topic Success Rate & Difficulty Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-card border border-border/40 rounded-2xl p-5">
          <h3 className="text-base font-bold text-foreground flex items-center gap-2 mb-4">
            <span className="material-symbols-outlined text-[18px] text-emerald-400">category</span>
            Success Rate per Topic
          </h3>
          {data.topicSuccessRates.length > 0 ? (
            <div className="space-y-3 max-h-[280px] overflow-y-auto custom-scrollbar pr-1">
              {data.topicSuccessRates.slice(0, 10).map((t) => (
                <div key={t.topic} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground truncate mr-2">{t.topic}</span>
                    <div className="flex items-center gap-2 font-mono shrink-0">
                      <span className="text-muted-foreground">
                        {t.successes}/{t.attempts}
                      </span>
                      <span
                        className={`font-bold ${
                          t.successRate >= 75
                            ? 'text-emerald-400'
                            : t.successRate >= 50
                              ? 'text-amber-400'
                              : 'text-rose-400'
                        }`}
                      >
                        {t.successRate}%
                      </span>
                    </div>
                  </div>
                  <div className="h-2 bg-muted rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-700 ${
                        t.successRate >= 75
                          ? 'bg-emerald-400'
                          : t.successRate >= 50
                            ? 'bg-amber-400'
                            : 'bg-rose-400'
                      }`}
                      style={{ width: `${t.successRate}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-muted-foreground">
              Complete revisions to see topic-wise success rates.
            </div>
          )}
        </div>

        <div className="bg-card border border-border/40 rounded-2xl p-5">
          <h3 className="text-base font-bold text-foreground flex items-center gap-2 mb-4">
            <span className="material-symbols-outlined text-[18px] text-primary">bar_chart</span>
            Difficulty-wise Performance
          </h3>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.difficultyPerformance} margin={{ top: 5, right: 10, left: -15, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" strokeOpacity={0.35} />
                <XAxis dataKey="difficulty" tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <RechartsTooltip contentStyle={tooltipStyle} />
                <Bar dataKey="successRate" name="Success %" radius={[8, 8, 0, 0]} barSize={48}>
                  {data.difficultyPerformance.map((entry) => (
                    <Cell
                      key={entry.difficulty}
                      fill={
                        entry.difficulty === 'Easy'
                          ? '#4ade80'
                          : entry.difficulty === 'Medium'
                            ? '#facc15'
                            : '#f87171'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-border/30">
            {data.difficultyPerformance.map((d) => (
              <div key={d.difficulty} className="text-center">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  {d.difficulty}
                </p>
                <p className="text-xs font-mono text-foreground mt-0.5">
                  {d.attempts} att · {formatDurationShort(d.avgTimeSeconds)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Repeatedly Forgotten Questions */}
      <div className="bg-card border border-border/40 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-foreground flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-rose-400">warning</span>
            Repeatedly Forgotten Questions
          </h3>
          <span className="text-xs text-muted-foreground font-mono">
            {data.repeatedlyForgotten.length} flagged
          </span>
        </div>

        {data.repeatedlyForgotten.length === 0 ? (
          <div className="py-10 text-center text-xs text-muted-foreground">
            Great retention! No questions have been repeatedly rated Again or Hard.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/30 text-[10px] uppercase tracking-wider text-muted-foreground text-left">
                  <th className="py-2.5 pr-4">Question</th>
                  <th className="py-2.5 px-3">Difficulty</th>
                  <th className="py-2.5 px-3 text-center">Again</th>
                  <th className="py-2.5 px-3 text-center">Hard</th>
                  <th className="py-2.5 px-3 text-center">Attempts</th>
                  <th className="py-2.5 pl-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/20">
                {data.repeatedlyForgotten.map((q) => (
                  <tr key={q.problemId} className="hover:bg-accent/20 transition-colors">
                    <td className="py-3 pr-4">
                      <Link
                        href={`/problem/${q.slug}`}
                        className="font-semibold text-foreground hover:text-primary transition-colors"
                      >
                        {q.title}
                      </Link>
                    </td>
                    <td className="py-3 px-3">
                      <DifficultyBadge difficulty={q.difficulty} />
                    </td>
                    <td className="py-3 px-3 text-center font-mono font-bold text-rose-400">
                      {q.againCount}
                    </td>
                    <td className="py-3 px-3 text-center font-mono font-bold text-amber-400">
                      {q.hardCount}
                    </td>
                    <td className="py-3 px-3 text-center font-mono text-muted-foreground">
                      {q.totalAttempts}
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => onStartProblem(q.slug)}
                        className="no-btn-sweep px-3 py-1 rounded-lg bg-primary/15 text-primary border border-primary/30 text-xs font-bold hover:bg-primary/25 transition-colors"
                      >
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
  );
}
