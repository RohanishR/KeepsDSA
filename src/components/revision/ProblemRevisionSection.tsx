'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import {
  ConfidenceMeter,
  RatingBadge,
  RevisionStatusBadge,
  formatDateShort,
  formatDurationShort,
  getBrowserTimezone,
} from './RevisionBadges';
import RevisionSessionModal, { SessionMode } from './RevisionSessionModal';
import { DerivedRevisionStatus, RevisionRating } from '@/lib/revision-scheduler';

interface ProblemRevisionSummary {
  problemId: string;
  slug: string;
  title: string;
  difficulty: string;
  revisionStatus: DerivedRevisionStatus;
  lastRevisionDate: string | null;
  nextRevisionDate: string | null;
  revisionInterval: number;
  revisionCount: number;
  successfulRevisionCount: number;
  failedRevisionCount: number;
  consecutiveSuccessCount: number;
  confidenceLevel: number;
  lastRating: RevisionRating | null;
}

interface RevisionAttemptRecord {
  _id: string;
  revisionDate: string;
  timeSpentSeconds: number;
  rating: RevisionRating;
  confidenceScore: number;
  solved: boolean;
  hintsUsed: number;
  notes: string;
  recalledPattern?: string;
  recalledApproach?: string;
  recalledComplexity?: string;
  language: string;
  codeSubmitted?: string;
  mode: string;
  previousInterval: number;
  newInterval: number;
  previousNextRevisionDate?: string | null;
  nextRevisionDate: string;
}

interface ProblemRevisionSectionProps {
  slug: string;
  problemTitle: string;
  onRevisionUpdated?: (summary: ProblemRevisionSummary) => void;
}

function getSyntaxLang(lang: string): string {
  const map: Record<string, string> = {
    Python: 'python',
    JavaScript: 'javascript',
    TypeScript: 'typescript',
    Java: 'java',
    'C++': 'cpp',
    C: 'c',
    Go: 'go',
    Rust: 'rust',
  };
  return map[lang] || lang.toLowerCase() || 'javascript';
}

export default function ProblemRevisionSection({
  slug,
  problemTitle,
  onRevisionUpdated,
}: ProblemRevisionSectionProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<ProblemRevisionSummary | null>(null);
  const [history, setHistory] = useState<RevisionAttemptRecord[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [sessionOpen, setSessionOpen] = useState(false);
  const [sessionMode, setSessionMode] = useState<SessionMode>('blind');

  const fetchDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const tz = getBrowserTimezone();
      const res = await fetch(`/api/problems/${encodeURIComponent(slug)}/revisions?tz=${encodeURIComponent(tz)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load revision data');
      setSummary(data.summary);
      setHistory(data.history || []);
      onRevisionUpdated?.(data.summary);
    } catch (err: any) {
      setError(err.message || 'Could not load revision details');
    } finally {
      setLoading(false);
    }
  }, [slug, onRevisionUpdated]);

  useEffect(() => {
    fetchDetail();
  }, [fetchDetail]);

  const startSession = (mode: SessionMode) => {
    setSessionMode(mode);
    setSessionOpen(true);
  };

  if (loading && !summary) {
    return (
      <div className="h-full flex items-center justify-center p-8 text-muted-foreground gap-2">
        <span className="material-symbols-outlined animate-spin text-primary">progress_activity</span>
        <span className="text-sm">Loading revision data...</span>
      </div>
    );
  }

  if (error && !summary) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center">
        <span className="material-symbols-outlined text-[40px] text-rose-400 mb-2">error</span>
        <p className="text-sm text-muted-foreground mb-4">{error}</p>
        <button
          type="button"
          onClick={fetchDetail}
          className="no-btn-sweep px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto custom-scrollbar bg-background p-4 sm:p-6 space-y-6 font-[family-name:var(--font-inter)]">
      {/* Header & Start Revision CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-card/80 border border-border/30 rounded-2xl p-4 sm:p-5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-heading text-lg font-bold text-foreground flex items-center gap-2">
              <span className="material-symbols-outlined text-primary text-[20px]">history_edu</span>
              Revision
            </h3>
            {summary && <RevisionStatusBadge status={summary.revisionStatus} />}
          </div>
          <p className="text-xs text-muted-foreground">
            Track retention, attempt blind recalls, and schedule spaced repetition for{' '}
            <span className="text-foreground font-medium">{problemTitle}</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            value={sessionMode}
            onChange={(e) => setSessionMode(e.target.value as SessionMode)}
            className="bg-background border border-border/40 rounded-lg px-2.5 py-2 text-xs text-foreground focus:outline-none focus:border-primary"
            aria-label="Revision mode"
          >
            <option value="blind">Blind Mode</option>
            <option value="quick">Quick Recall</option>
            <option value="timed">Timed Mode</option>
          </select>
          <button
            type="button"
            onClick={() => startSession(sessionMode)}
            className="no-btn-sweep inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:opacity-90 transition-opacity shadow-md shadow-primary/20"
          >
            <span className="material-symbols-outlined text-[16px]">play_arrow</span>
            Start Revision
          </button>
        </div>
      </div>

      {/* Metrics Grid */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-card/70 border border-border/25 rounded-xl p-3.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
              Last Revised
            </span>
            <span className="text-sm font-semibold text-foreground block">
              {formatDateShort(summary.lastRevisionDate)}
            </span>
          </div>
          <div className="bg-card/70 border border-border/25 rounded-xl p-3.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
              Next Revision
            </span>
            <span className="text-sm font-semibold text-primary block">
              {formatDateShort(summary.nextRevisionDate)}
            </span>
          </div>
          <div className="bg-card/70 border border-border/25 rounded-xl p-3.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
              Total Attempts
            </span>
            <span className="text-sm font-bold font-mono text-foreground block">
              {summary.revisionCount}
              <span className="text-[11px] font-normal text-muted-foreground ml-1.5">
                ({summary.revisionInterval}d int)
              </span>
            </span>
          </div>
          <div className="bg-card/70 border border-border/25 rounded-xl p-3.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
              Confidence
            </span>
            <div className="mt-1">
              <ConfidenceMeter level={summary.confidenceLevel} />
            </div>
          </div>
          <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-xl p-3.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400/80 block mb-1">
              Successful
            </span>
            <span className="text-lg font-bold font-mono text-emerald-400">
              {summary.successfulRevisionCount}
            </span>
          </div>
          <div className="bg-rose-500/5 border border-rose-500/20 rounded-xl p-3.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-rose-400/80 block mb-1">
              Failed (Again)
            </span>
            <span className="text-lg font-bold font-mono text-rose-400">
              {summary.failedRevisionCount}
            </span>
          </div>
          <div className="bg-card/70 border border-border/25 rounded-xl p-3.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
              Success Streak
            </span>
            <span className="text-lg font-bold font-mono text-foreground">
              {summary.consecutiveSuccessCount}
            </span>
          </div>
          <div className="bg-card/70 border border-border/25 rounded-xl p-3.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
              Last Rating
            </span>
            <div className="mt-1">
              <RatingBadge rating={summary.lastRating} />
            </div>
          </div>
        </div>
      )}

      {/* Persistent Revision History Timeline */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-[18px]">timeline</span>
            Revision History
          </h4>
          <span className="text-xs text-muted-foreground font-mono">
            {history.length} record{history.length !== 1 ? 's' : ''}
          </span>
        </div>

        {history.length === 0 ? (
          <div className="bg-card/40 border border-dashed border-border/40 rounded-2xl p-10 text-center">
            <span className="material-symbols-outlined text-[42px] text-muted-foreground/40 mb-2 block">
              history_toggle_off
            </span>
            <p className="text-sm font-medium text-foreground mb-1">No revision attempts yet</p>
            <p className="text-xs text-muted-foreground mb-4">
              Click &ldquo;Start Revision&rdquo; to solve this question blindly and begin tracking your memory.
            </p>
            <button
              type="button"
              onClick={() => startSession('blind')}
              className="no-btn-sweep inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary/15 text-primary border border-primary/30 text-xs font-bold hover:bg-primary/25 transition-colors"
            >
              <span className="material-symbols-outlined text-[15px]">visibility_off</span>
              Start Blind Revision
            </button>
          </div>
        ) : (
          <div className="relative pl-6 space-y-4">
            {/* Timeline vertical rail */}
            <div className="absolute left-[9px] top-2 bottom-2 w-px bg-border/50" />

            {history.map((rec, idx) => {
              const isExpanded = expandedId === rec._id;
              const dotColor =
                rec.rating === 'again'
                  ? 'bg-rose-400 ring-rose-400/20'
                  : rec.rating === 'hard'
                    ? 'bg-amber-400 ring-amber-400/20'
                    : rec.rating === 'good'
                      ? 'bg-blue-400 ring-blue-400/20'
                      : 'bg-emerald-400 ring-emerald-400/20';

              const hasDetails =
                !!rec.notes?.trim() ||
                !!rec.codeSubmitted?.trim() ||
                !!rec.recalledPattern?.trim() ||
                !!rec.recalledApproach?.trim() ||
                !!rec.recalledComplexity?.trim();

              return (
                <div key={rec._id} className="relative">
                  <span
                    className={`absolute -left-6 top-4 w-[11px] h-[11px] rounded-full ring-4 ${dotColor}`}
                  />
                  <div className="bg-card/80 border border-border/30 rounded-xl overflow-hidden hover:border-border/60 transition-colors">
                    <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <RatingBadge rating={rec.rating} />
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${
                              rec.solved
                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                                : 'bg-muted text-muted-foreground border-border/30'
                            }`}
                          >
                            {rec.solved ? 'Solved' : 'Unsolved'}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-accent text-[10px] font-medium uppercase tracking-wider text-muted-foreground border border-border/20">
                            {rec.mode}
                          </span>
                          {idx === 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-primary/15 text-primary text-[9px] font-bold uppercase tracking-wider">
                              Latest
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground font-mono">
                          <span title={new Date(rec.revisionDate).toLocaleString()}>
                            {formatDistanceToNow(new Date(rec.revisionDate), { addSuffix: true })}
                          </span>
                          <span>•</span>
                          <span>{formatDurationShort(rec.timeSpentSeconds)}</span>
                          <span>•</span>
                          <span>{rec.hintsUsed} hint{rec.hintsUsed !== 1 ? 's' : ''}</span>
                          <span>•</span>
                          <span>{rec.language}</span>
                        </div>
                        <div className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-1.5">
                          <span>
                            Interval: <span className="font-mono text-foreground">{rec.previousInterval}d → {rec.newInterval}d</span>
                          </span>
                          <span>•</span>
                          <span>
                            Prev due: <span className="text-foreground">{formatDateShort(rec.previousNextRevisionDate)}</span>
                          </span>
                          <span>→</span>
                          <span>
                            Next due: <span className="text-primary font-medium">{formatDateShort(rec.nextRevisionDate)}</span>
                          </span>
                        </div>
                      </div>

                      {hasDetails && (
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : rec._id)}
                          className="no-btn-sweep inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border/30 text-xs text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors shrink-0"
                        >
                          {isExpanded ? 'Hide Details' : 'View Notes & Code'}
                          <span className="material-symbols-outlined text-[15px]">
                            {isExpanded ? 'expand_less' : 'expand_more'}
                          </span>
                        </button>
                      )}
                    </div>

                    {isExpanded && hasDetails && (
                      <div className="border-t border-border/25 bg-background/60 p-4 space-y-3">
                        {(rec.recalledPattern || rec.recalledComplexity || rec.recalledApproach) && (
                          <div className="bg-card/60 border border-border/25 rounded-lg p-3 space-y-1 text-xs">
                            {rec.recalledPattern && (
                              <p>
                                <span className="text-muted-foreground font-semibold">Recalled Pattern: </span>
                                <span className="text-foreground">{rec.recalledPattern}</span>
                              </p>
                            )}
                            {rec.recalledComplexity && (
                              <p>
                                <span className="text-muted-foreground font-semibold">Complexity: </span>
                                <span className="font-mono text-foreground">{rec.recalledComplexity}</span>
                              </p>
                            )}
                            {rec.recalledApproach && (
                              <p className="text-muted-foreground whitespace-pre-wrap">{rec.recalledApproach}</p>
                            )}
                          </div>
                        )}
                        {rec.notes?.trim() && (
                          <div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                              Revision Notes
                            </span>
                            <p className="text-xs text-foreground whitespace-pre-wrap bg-card/60 border border-border/25 rounded-lg p-3">
                              {rec.notes}
                            </p>
                          </div>
                        )}
                        {rec.codeSubmitted?.trim() && (
                          <div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                              Submitted Code ({rec.language})
                            </span>
                            <div className="rounded-lg overflow-hidden border border-border/30 bg-[#1e1e1e] max-h-72 overflow-y-auto custom-scrollbar">
                              <SyntaxHighlighter
                                language={getSyntaxLang(rec.language)}
                                style={vscDarkPlus as any}
                                customStyle={{ margin: 0, padding: '0.85rem', fontSize: '12px', background: 'transparent' }}
                                showLineNumbers
                              >
                                {rec.codeSubmitted}
                              </SyntaxHighlighter>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Focused Revision Modal */}
      <RevisionSessionModal
        isOpen={sessionOpen}
        onClose={() => setSessionOpen(false)}
        mode={sessionMode}
        slug={slug}
        onCompleted={fetchDetail}
      />
    </div>
  );
}
