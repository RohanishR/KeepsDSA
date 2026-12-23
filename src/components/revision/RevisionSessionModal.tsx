'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import {
  DifficultyBadge,
  RevisionStatusBadge,
  formatDuration,
  formatDateShort,
  getBrowserTimezone,
} from './RevisionBadges';
import {
  DerivedRevisionStatus,
  RATING_META,
  RevisionRating,
} from '@/lib/revision-scheduler';

const Editor = dynamic(() => import('@monaco-editor/react'), { ssr: false });

export type SessionMode = 'blind' | 'quick' | 'timed' | 'random' | 'weak' | 'topic' | 'today';

interface SolutionItem {
  _id: string;
  title: string;
  language: string;
  approachType?: string;
  code: string;
  explanation?: string;
  timeComplexity?: string;
  spaceComplexity?: string;
  isOptimal?: boolean;
}

interface SessionItem {
  problem: {
    _id: string;
    title: string;
    slug: string;
    difficulty: 'Easy' | 'Medium' | 'Hard';
    tags: string[];
    companies?: string[];
    source?: string;
    leetcodeUrl?: string;
    description?: string;
    examples?: string;
    constraints?: string;
    hints?: string[];
  };
  revision: {
    revisionStatus: DerivedRevisionStatus;
    lastRevisionDate: string | null;
    nextRevisionDate: string | null;
    revisionInterval: number;
    revisionEaseFactor: number;
    revisionCount: number;
    successfulRevisionCount: number;
    failedRevisionCount: number;
    consecutiveSuccessCount: number;
    confidenceLevel: number;
    lastRating: RevisionRating | null;
    nextIntervals: Record<RevisionRating, number>;
  };
  solutions: SolutionItem[];
  noteContent: string;
}

interface RevisionSessionModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode?: SessionMode;
  slug?: string;
  topic?: string;
  timedMinutes?: number;
  onCompleted?: () => void;
}

const LANGUAGES = ['Python', 'JavaScript', 'TypeScript', 'Java', 'C++', 'C', 'Go', 'Rust'] as const;

function normalizeLanguage(lang?: string): string {
  if (!lang) return 'Python';
  if ((LANGUAGES as readonly string[]).includes(lang)) return lang;
  const map: Record<string, string> = {
    python: 'Python',
    python3: 'Python',
    py: 'Python',
    javascript: 'JavaScript',
    js: 'JavaScript',
    typescript: 'TypeScript',
    ts: 'TypeScript',
    java: 'Java',
    'c++': 'C++',
    cpp: 'C++',
    c: 'C',
    go: 'Go',
    golang: 'Go',
    rust: 'Rust',
  };
  return map[lang.toLowerCase()] || 'Python';
}

function getMonacoLanguage(lang: string): string {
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
  return map[lang] || 'plaintext';
}

function createIdempotencyKey(problemId: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${problemId}-${crypto.randomUUID()}`;
  }
  return `${problemId}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const MODE_LABELS: Record<SessionMode, { title: string; icon: string }> = {
  blind: { title: 'Blind Revision', icon: 'visibility_off' },
  quick: { title: 'Quick Recall', icon: 'bolt' },
  timed: { title: 'Timed Revision', icon: 'timer' },
  random: { title: 'Random Revision', icon: 'shuffle' },
  weak: { title: 'Weak Questions', icon: 'trending_down' },
  topic: { title: 'Topic Revision', icon: 'category' },
  today: { title: "Today's Revision", icon: 'today' },
};

export default function RevisionSessionModal({
  isOpen,
  onClose,
  mode = 'blind',
  slug,
  topic,
  timedMinutes,
  onCompleted,
}: RevisionSessionModalProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<SessionItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [sessionDone, setSessionDone] = useState(false);
  const [defaultTimedMins, setDefaultTimedMins] = useState(timedMinutes || 25);

  // Per-question attempt state
  const [revealed, setRevealed] = useState(false);
  const [workspaceTab, setWorkspaceTab] = useState<'code' | 'notes'>('code');
  const [compareSolutionIdx, setCompareSolutionIdx] = useState(0);
  const [selectedLang, setSelectedLang] = useState('Python');
  const [codeDraft, setCodeDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [recalledPattern, setRecalledPattern] = useState('');
  const [recalledApproach, setRecalledApproach] = useState('');
  const [recalledComplexity, setRecalledComplexity] = useState('');
  const [revealedHints, setRevealedHints] = useState<number[]>([]);
  const [solvedFlag, setSolvedFlag] = useState<boolean | null>(null);

  // Timer state
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [timerPaused, setTimerPaused] = useState(false);

  // Submission state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{
    rating: RevisionRating;
    newInterval: number;
    nextRevisionDate: string;
    timeSpentSeconds: number;
  } | null>(null);
  const [sessionResults, setSessionResults] = useState<
    { title: string; rating: RevisionRating; timeSpentSeconds: number; nextInterval: number }[]
  >([]);

  const idempotencyKeyRef = useRef<string>('');
  const hasSavedAnyRef = useRef(false);

  const currentItem = items[currentIndex] || null;
  const isTimedMode = mode === 'timed';
  const timeLimitSeconds = isTimedMode ? defaultTimedMins * 60 : null;
  const remainingSeconds = timeLimitSeconds !== null ? Math.max(0, timeLimitSeconds - elapsedSeconds) : null;
  const isTimeUp = timeLimitSeconds !== null && elapsedSeconds >= timeLimitSeconds;

  const resetQuestionState = useCallback(
    (item: SessionItem | null) => {
      setRevealed(false);
      setWorkspaceTab(mode === 'quick' ? 'notes' : 'code');
      setCompareSolutionIdx(0);
      setCodeDraft('');
      setNotesDraft('');
      setRecalledPattern('');
      setRecalledApproach('');
      setRecalledComplexity('');
      setRevealedHints([]);
      setSolvedFlag(null);
      setElapsedSeconds(0);
      setTimerPaused(false);
      setSubmitError(null);
      setLastResult(null);

      if (item) {
        const optimalSol = item.solutions.find((s) => s.isOptimal) || item.solutions[0];
        setSelectedLang(normalizeLanguage(optimalSol?.language));
        idempotencyKeyRef.current = createIdempotencyKey(item.problem._id);
      }
    },
    [mode]
  );

  // Load session items when opened
  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    hasSavedAnyRef.current = false;

    const loadSession = async () => {
      setLoading(true);
      setError(null);
      setSessionDone(false);
      setSessionResults([]);
      setCurrentIndex(0);

      try {
        const tz = getBrowserTimezone();
        const params = new URLSearchParams({ mode, tz, limit: '20' });
        if (slug) params.set('slug', slug);
        if (topic) params.set('topic', topic);

        const res = await fetch(`/api/revisions/session?${params.toString()}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load revision session');
        if (cancelled) return;

        const loaded: SessionItem[] = data.items || [];
        setItems(loaded);
        if (!timedMinutes && data.settings?.defaultTimedMinutes) {
          setDefaultTimedMins(data.settings.defaultTimedMinutes);
        }
        resetQuestionState(loaded[0] || null);
      } catch (err: any) {
        if (!cancelled) setError(err.message || 'Could not start session');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadSession();
    return () => {
      cancelled = true;
    };
  }, [isOpen, mode, slug, topic, timedMinutes, resetQuestionState]);

  // Timer tick
  useEffect(() => {
    if (!isOpen || loading || !currentItem || sessionDone || lastResult || timerPaused) {
      return;
    }
    const interval = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isOpen, loading, currentItem, sessionDone, lastResult, timerPaused]);

  // Escape key & body scroll lock
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        if (hasSavedAnyRef.current) onCompleted?.();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, isSubmitting, onClose, onCompleted]);

  const handleClose = () => {
    if (isSubmitting) return;
    if (hasSavedAnyRef.current) onCompleted?.();
    onClose();
  };

  const toggleHint = (index: number) => {
    setRevealedHints((prev) => (prev.includes(index) ? prev : [...prev, index]));
  };

  const optimalSolution = useMemo(() => {
    if (!currentItem || currentItem.solutions.length === 0) return null;
    return currentItem.solutions[compareSolutionIdx] || currentItem.solutions[0];
  }, [currentItem, compareSolutionIdx]);

  const handleRevealSolutions = () => {
    setRevealed(true);
    setTimerPaused(true);
  };

  const handleSubmitRating = async (rating: RevisionRating) => {
    if (!currentItem || isSubmitting || lastResult) return;
    setIsSubmitting(true);
    setSubmitError(null);

    const effectiveSolved =
      solvedFlag !== null ? solvedFlag : rating === 'good' || rating === 'easy';

    try {
      const tz = getBrowserTimezone();
      const res = await fetch('/api/revisions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          problemId: currentItem.problem._id,
          rating,
          timeSpentSeconds: elapsedSeconds,
          solved: effectiveSolved,
          hintsUsed: revealedHints.length,
          notes: notesDraft,
          recalledPattern,
          recalledApproach,
          recalledComplexity,
          language: selectedLang,
          codeSubmitted: codeDraft,
          mode: mode === 'today' ? 'blind' : mode,
          timeLimitSeconds,
          idempotencyKey: idempotencyKeyRef.current || createIdempotencyKey(currentItem.problem._id),
          timezone: tz,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save revision attempt');
      }

      hasSavedAnyRef.current = true;
      const newInterval = data.attempt?.newInterval ?? currentItem.revision.nextIntervals[rating];
      const nextDate = data.attempt?.nextRevisionDate ?? data.problemRevision?.nextRevisionDate;

      setLastResult({
        rating,
        newInterval,
        nextRevisionDate: nextDate,
        timeSpentSeconds: elapsedSeconds,
      });

      setSessionResults((prev) => [
        ...prev,
        {
          title: currentItem.problem.title,
          rating,
          timeSpentSeconds: elapsedSeconds,
          nextInterval: newInterval,
        },
      ]);
    } catch (err: any) {
      setSubmitError(err.message || 'Could not save revision. Please retry.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAdvance = () => {
    if (currentIndex < items.length - 1) {
      const nextIdx = currentIndex + 1;
      setCurrentIndex(nextIdx);
      resetQuestionState(items[nextIdx]);
    } else {
      setSessionDone(true);
      onCompleted?.();
    }
  };

  if (!isOpen) return null;

  const modeMeta = MODE_LABELS[mode] || MODE_LABELS.blind;
  const activeStep = lastResult ? 7 : revealed ? 5 : 3;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[100] bg-background flex flex-col overflow-hidden"
      >
        {/* Top Distraction-Free Header */}
        <header className="h-14 shrink-0 border-b border-border/50 bg-card/90 backdrop-blur-xl px-3 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={handleClose}
              className="no-btn-sweep w-9 h-9 rounded-lg flex items-center justify-center border border-border/40 bg-background/60 text-muted-foreground hover:text-foreground hover:border-border transition-colors shrink-0"
              title="Exit Revision Session (Esc)"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-primary/15 text-primary border border-primary/25 text-[10px] font-bold uppercase tracking-wider shrink-0">
                  <span className="material-symbols-outlined text-[13px]">{modeMeta.icon}</span>
                  {mode === 'topic' && topic ? topic : modeMeta.title}
                </span>
                {items.length > 1 && !sessionDone && (
                  <span className="text-xs font-mono text-muted-foreground shrink-0">
                    {currentIndex + 1} / {items.length}
                  </span>
                )}
              </div>
              {currentItem && !sessionDone && (
                <p className="text-xs sm:text-sm font-semibold text-foreground truncate mt-0.5">
                  {currentItem.problem.title}
                </p>
              )}
            </div>
          </div>

          {/* Step progress indicator (desktop) */}
          {currentItem && !sessionDone && (
            <div className="hidden lg:flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider">
              {[
                { label: 'Attempt', step: 3 },
                { label: 'Compare', step: 5 },
                { label: 'Rate', step: 7 },
              ].map((s, idx) => (
                <React.Fragment key={s.label}>
                  {idx > 0 && <span className="w-5 h-px bg-border" />}
                  <span
                    className={`px-2 py-0.5 rounded-full border ${
                      activeStep >= s.step
                        ? 'bg-primary/15 text-primary border-primary/30'
                        : 'text-muted-foreground border-border/30'
                    }`}
                  >
                    {s.label}
                  </span>
                </React.Fragment>
              ))}
            </div>
          )}

          {/* Timer Controls */}
          {currentItem && !sessionDone && (
            <div className="flex items-center gap-2 shrink-0">
              {isTimedMode && !lastResult && (
                <select
                  value={defaultTimedMins}
                  onChange={(e) => setDefaultTimedMins(Number(e.target.value))}
                  className="hidden sm:block bg-background border border-border/40 rounded-lg px-2 py-1 text-[11px] font-mono text-foreground focus:outline-none focus:border-primary"
                  aria-label="Time limit in minutes"
                >
                  {[10, 15, 20, 25, 30, 45, 60].map((m) => (
                    <option key={m} value={m}>
                      {m}m limit
                    </option>
                  ))}
                </select>
              )}
              <div
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-mono text-xs sm:text-sm font-bold ${
                  isTimeUp
                    ? 'bg-rose-500/15 text-rose-400 border-rose-500/40 animate-pulse'
                    : remainingSeconds !== null && remainingSeconds < 120
                      ? 'bg-amber-500/15 text-amber-400 border-amber-500/40'
                      : 'bg-background/80 text-foreground border-border/40'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">
                  {isTimedMode ? 'timer' : 'schedule'}
                </span>
                {isTimedMode && remainingSeconds !== null
                  ? formatDuration(remainingSeconds)
                  : formatDuration(elapsedSeconds)}
              </div>
              {!lastResult && (
                <button
                  type="button"
                  onClick={() => setTimerPaused((p) => !p)}
                  className="no-btn-sweep w-8 h-8 rounded-lg border border-border/40 bg-background/60 flex items-center justify-center text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors"
                  title={timerPaused ? 'Resume Timer' : 'Pause Timer'}
                >
                  <span className="material-symbols-outlined text-[16px]">
                    {timerPaused ? 'play_arrow' : 'pause'}
                  </span>
                </button>
              )}
            </div>
          )}
        </header>

        {/* Session Body */}
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
          {loading ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted-foreground">
              <span className="material-symbols-outlined text-[36px] text-primary animate-spin">
                progress_activity
              </span>
              <p className="text-sm">Preparing your distraction-free revision session...</p>
            </div>
          ) : error ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
              <span className="material-symbols-outlined text-[48px] text-rose-400 mb-3">error</span>
              <h3 className="text-lg font-bold text-foreground mb-1">Could not start session</h3>
              <p className="text-sm text-muted-foreground mb-5 max-w-md">{error}</p>
              <button
                type="button"
                onClick={handleClose}
                className="no-btn-sweep px-5 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-bold hover:opacity-90 transition-opacity"
              >
                Close
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
              <span className="material-symbols-outlined text-[56px] text-primary/70 mb-4">
                workspace_premium
              </span>
              <h3 className="text-2xl font-bold text-foreground mb-2">Nothing to revise here!</h3>
              <p className="text-sm text-muted-foreground max-w-md mb-6">
                No questions matched this revision mode. Import or add a question first, or pick another mode.
              </p>
              <button
                type="button"
                onClick={handleClose}
                className="no-btn-sweep px-5 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-bold hover:opacity-90 transition-opacity"
              >
                Back to Revision Center
              </button>
            </div>
          ) : sessionDone ? (
            <div className="flex-1 overflow-y-auto flex items-center justify-center p-6">
              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                className="w-full max-w-xl bg-card border border-border/50 rounded-2xl p-8 text-center shadow-2xl"
              >
                <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto mb-5">
                  <span className="material-symbols-outlined text-[36px] text-emerald-400">
                    celebration
                  </span>
                </div>
                <h2 className="text-2xl font-bold font-heading text-foreground mb-2">
                  Session Complete!
                </h2>
                <p className="text-sm text-muted-foreground mb-6">
                  You reviewed {sessionResults.length} question{sessionResults.length !== 1 ? 's' : ''} and every attempt has been saved to your revision history.
                </p>

                <div className="space-y-2 text-left max-h-60 overflow-y-auto custom-scrollbar mb-6">
                  {sessionResults.map((r, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-background/70 border border-border/30"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate">{r.title}</p>
                        <p className="text-[11px] font-mono text-muted-foreground">
                          {formatDuration(r.timeSpentSeconds)} · Next in {r.nextInterval}d
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border shrink-0 ${
                          r.rating === 'again'
                            ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                            : r.rating === 'hard'
                              ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                              : r.rating === 'good'
                                ? 'bg-blue-500/15 text-blue-400 border-blue-500/30'
                                : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                        }`}
                      >
                        {RATING_META[r.rating].label}
                      </span>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleClose}
                  className="no-btn-sweep px-6 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:opacity-90 transition-opacity"
                >
                  Done
                </button>
              </motion.div>
            </div>
          ) : currentItem ? (
            <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
              {/* LEFT PANE: Step 1 — Problem Statement, Examples, Constraints, Hints */}
              <aside className="w-full lg:w-[38%] xl:w-[36%] max-h-[38vh] lg:max-h-none border-b lg:border-b-0 lg:border-r border-border/50 flex flex-col min-h-0 bg-card/30">
                <div className="p-4 sm:p-5 overflow-y-auto custom-scrollbar flex-1 space-y-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      <DifficultyBadge difficulty={currentItem.problem.difficulty} />
                      <RevisionStatusBadge status={currentItem.revision.revisionStatus} />
                      {currentItem.revision.revisionCount > 0 && (
                        <span className="text-[11px] font-mono text-muted-foreground">
                          Attempt #{currentItem.revision.revisionCount + 1}
                        </span>
                      )}
                    </div>
                    <h2 className="text-xl font-bold font-heading text-foreground leading-snug">
                      {currentItem.problem.title}
                    </h2>
                    {mode !== 'quick' && currentItem.problem.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2.5">
                        {currentItem.problem.tags.map((tag) => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-accent text-muted-foreground border border-border/30"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                    {mode === 'quick' && !revealed && (
                      <p className="mt-2 text-xs text-amber-400/90 flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-[15px]">bolt</span>
                        Tags hidden in Quick Recall mode — try to identify the pattern first!
                      </p>
                    )}
                  </div>

                  {/* Description */}
                  <div className="text-sm text-muted-foreground leading-relaxed">
                    {currentItem.problem.source === 'LeetCode' ? (
                      <div
                        className="prose prose-invert prose-sm max-w-none prose-p:leading-relaxed prose-pre:bg-card prose-pre:border prose-pre:border-border/30 prose-code:text-amber-400 prose-a:text-primary"
                        dangerouslySetInnerHTML={{
                          __html: currentItem.problem.description || 'No problem statement saved.',
                        }}
                      />
                    ) : (
                      <div className="whitespace-pre-wrap">
                        {currentItem.problem.description || 'No problem statement saved.'}
                      </div>
                    )}
                  </div>

                  {/* Examples */}
                  {currentItem.problem.examples && (
                    <div className="bg-card/80 border border-border/30 rounded-xl p-3.5">
                      <h4 className="text-[11px] font-bold uppercase tracking-wider text-foreground mb-1.5">
                        Examples
                      </h4>
                      <pre className="font-mono text-xs text-muted-foreground whitespace-pre-wrap">
                        {currentItem.problem.examples}
                      </pre>
                    </div>
                  )}

                  {/* Constraints */}
                  {currentItem.problem.constraints && (
                    <div className="bg-card/80 border border-border/30 rounded-xl p-3.5">
                      <h4 className="text-[11px] font-bold uppercase tracking-wider text-foreground mb-1.5">
                        Constraints
                      </h4>
                      <pre className="font-mono text-xs text-muted-foreground whitespace-pre-wrap">
                        {currentItem.problem.constraints}
                      </pre>
                    </div>
                  )}

                  {/* Hints (Tracked as hintsUsed) */}
                  {currentItem.problem.hints && currentItem.problem.hints.length > 0 && (
                    <div className="pt-3 border-t border-border/30 space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                          <span className="material-symbols-outlined text-[16px] text-amber-400">
                            lightbulb
                          </span>
                          Hints
                        </h4>
                        <span className="text-[10px] font-mono text-muted-foreground">
                          Used: {revealedHints.length} / {currentItem.problem.hints.length}
                        </span>
                      </div>
                      {currentItem.problem.hints.map((hint, idx) => {
                        const shown = revealedHints.includes(idx);
                        return (
                          <div
                            key={idx}
                            className="bg-card/70 border border-border/30 rounded-lg overflow-hidden"
                          >
                            {shown ? (
                              <div className="p-3">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 block mb-1">
                                  Hint {idx + 1}
                                </span>
                                <div
                                  className="text-xs text-muted-foreground prose prose-invert prose-sm max-w-none"
                                  dangerouslySetInnerHTML={{ __html: hint }}
                                />
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => toggleHint(idx)}
                                className="no-btn-sweep w-full px-3 py-2 text-left text-xs font-medium text-muted-foreground hover:text-amber-400 flex items-center justify-between transition-colors"
                              >
                                <span>Reveal Hint {idx + 1}</span>
                                <span className="material-symbols-outlined text-[15px]">
                                  visibility
                                </span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {currentItem.problem.leetcodeUrl && (
                    <a
                      href={currentItem.problem.leetcodeUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline pt-1"
                    >
                      <span className="material-symbols-outlined text-[14px]">open_in_new</span>
                      Open on LeetCode
                    </a>
                  )}
                </div>
              </aside>

              {/* RIGHT PANE: Steps 2–7 — Attempt, Reveal, Compare, Rate & Save */}
              <main className="flex-1 min-h-0 flex flex-col overflow-hidden bg-background">
                {/* Step 2 / 3 / 4 Controls */}
                {!revealed ? (
                  <>
                    {/* Blind Lock Notice + Tab Switcher */}
                    <div className="px-4 py-2.5 border-b border-border/40 bg-card/50 flex flex-wrap items-center justify-between gap-2 shrink-0">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/25 text-amber-400 text-[11px] font-semibold">
                          <span className="material-symbols-outlined text-[14px]">lock</span>
                          Saved solutions hidden
                        </span>
                        <div className="flex bg-background border border-border/40 rounded-lg p-0.5">
                          <button
                            type="button"
                            onClick={() => setWorkspaceTab('code')}
                            className={`no-btn-sweep px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                              workspaceTab === 'code'
                                ? 'bg-primary/15 text-primary'
                                : 'text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            Code
                          </button>
                          <button
                            type="button"
                            onClick={() => setWorkspaceTab('notes')}
                            className={`no-btn-sweep px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                              workspaceTab === 'notes'
                                ? 'bg-primary/15 text-primary'
                                : 'text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            {mode === 'quick' ? 'Recall & Notes' : 'Notes & Approach'}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {workspaceTab === 'code' && (
                          <select
                            value={selectedLang}
                            onChange={(e) => setSelectedLang(e.target.value)}
                            className="bg-background border border-border/40 rounded-lg px-2.5 py-1 text-xs text-foreground focus:outline-none focus:border-primary"
                          >
                            {LANGUAGES.map((lang) => (
                              <option key={lang} value={lang}>
                                {lang}
                              </option>
                            ))}
                          </select>
                        )}
                        <button
                          type="button"
                          onClick={handleRevealSolutions}
                          className="no-btn-sweep inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:opacity-90 transition-opacity shadow-sm"
                        >
                          <span className="material-symbols-outlined text-[16px]">visibility</span>
                          Reveal Saved Solutions ({currentItem.solutions.length})
                        </button>
                      </div>
                    </div>

                    {/* Attempt Workspace */}
                    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                      {workspaceTab === 'code' ? (
                        <div className="flex-1 min-h-[200px] relative">
                          <Editor
                            height="100%"
                            language={getMonacoLanguage(selectedLang)}
                            theme="vs-dark"
                            value={codeDraft}
                            onChange={(val) => setCodeDraft(val || '')}
                            options={{
                              minimap: { enabled: false },
                              fontSize: 14,
                              fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
                              padding: { top: 16, bottom: 16 },
                              scrollBeyondLastLine: false,
                              smoothScrolling: true,
                              automaticLayout: true,
                            }}
                          />
                        </div>
                      ) : (
                        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 space-y-4">
                          {mode === 'quick' && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-card/60 border border-border/30">
                              <div>
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                                  Identified Pattern
                                </label>
                                <input
                                  type="text"
                                  value={recalledPattern}
                                  onChange={(e) => setRecalledPattern(e.target.value)}
                                  placeholder="e.g., Sliding Window, Monotonic Stack, DP"
                                  className="w-full bg-background border border-border/40 rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                                  Time / Space Complexity
                                </label>
                                <input
                                  type="text"
                                  value={recalledComplexity}
                                  onChange={(e) => setRecalledComplexity(e.target.value)}
                                  placeholder="e.g., O(N) time, O(1) space"
                                  className="w-full bg-background border border-border/40 rounded-lg px-3 py-2 text-sm text-foreground font-mono focus:outline-none focus:border-primary"
                                />
                              </div>
                              <div className="sm:col-span-2">
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                                  Core Approach Recall
                                </label>
                                <textarea
                                  value={recalledApproach}
                                  onChange={(e) => setRecalledApproach(e.target.value)}
                                  rows={3}
                                  placeholder="Summarize the key invariant, state transition, or edge cases before revealing..."
                                  className="w-full bg-background border border-border/40 rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary resize-none"
                                />
                              </div>
                            </div>
                          )}

                          <div>
                            <label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                              Revision Notes & Approach Draft
                            </label>
                            <textarea
                              value={notesDraft}
                              onChange={(e) => setNotesDraft(e.target.value)}
                              rows={mode === 'quick' ? 6 : 12}
                              placeholder="Write your thought process, edge cases, dry run, or pseudocode before checking your saved solution..."
                              className="w-full bg-card/50 border border-border/40 rounded-xl p-4 text-sm text-foreground font-mono focus:outline-none focus:border-primary resize-none"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  /* STEP 5, 6, 7: Side-by-Side Comparison + Rating Bar */
                  <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                    {/* Comparison Header */}
                    <div className="px-4 py-2.5 border-b border-border/40 bg-card/50 flex flex-wrap items-center justify-between gap-2 shrink-0">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 text-[11px] font-semibold">
                          <span className="material-symbols-outlined text-[14px]">compare</span>
                          Compare with saved solution
                        </span>
                        {currentItem.solutions.length > 1 && (
                          <div className="flex items-center gap-1 overflow-x-auto max-w-[300px]">
                            {currentItem.solutions.map((s, idx) => (
                              <button
                                key={s._id}
                                type="button"
                                onClick={() => setCompareSolutionIdx(idx)}
                                className={`no-btn-sweep px-2.5 py-1 rounded-md text-[11px] font-medium border whitespace-nowrap transition-colors ${
                                  compareSolutionIdx === idx
                                    ? 'bg-primary/15 text-primary border-primary/30'
                                    : 'text-muted-foreground border-border/30 hover:text-foreground'
                                }`}
                              >
                                {s.isOptimal ? '★ ' : ''}
                                {s.title}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {mode === 'quick' && currentItem.problem.tags.length > 0 && (
                          <div className="hidden xl:flex items-center gap-1">
                            {currentItem.problem.tags.slice(0, 3).map((tag) => (
                              <span
                                key={tag}
                                className="px-2 py-0.5 rounded bg-accent text-[10px] font-medium text-foreground border border-border/30"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                        {!lastResult && (
                          <button
                            type="button"
                            onClick={() => {
                              setRevealed(false);
                              setTimerPaused(false);
                            }}
                            className="no-btn-sweep text-xs text-muted-foreground hover:text-foreground px-2.5 py-1 rounded-md border border-border/30"
                          >
                            Back to Attempt
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Side-by-Side Comparison Grid */}
                    <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-2 divide-y xl:divide-y-0 xl:divide-x divide-border/40 overflow-y-auto xl:overflow-hidden">
                      {/* Your New Attempt */}
                      <div className="flex flex-col min-h-[200px] overflow-hidden">
                        <div className="px-4 py-2 bg-card/40 border-b border-border/30 flex items-center justify-between shrink-0">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-foreground">
                            Your New Attempt ({selectedLang})
                          </span>
                          <span className="text-[11px] font-mono text-muted-foreground">
                            {formatDuration(elapsedSeconds)} · {revealedHints.length} hint{revealedHints.length !== 1 ? 's' : ''}
                          </span>
                        </div>
                        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-3 bg-[#0d1117]/60">
                          {(recalledPattern || recalledComplexity || recalledApproach) && (
                            <div className="bg-card/80 border border-border/30 rounded-lg p-3 space-y-1.5 text-xs">
                              {recalledPattern && (
                                <p>
                                  <span className="text-muted-foreground">Pattern: </span>
                                  <span className="text-foreground font-semibold">{recalledPattern}</span>
                                </p>
                              )}
                              {recalledComplexity && (
                                <p>
                                  <span className="text-muted-foreground">Complexity: </span>
                                  <span className="text-foreground font-mono">{recalledComplexity}</span>
                                </p>
                              )}
                              {recalledApproach && (
                                <p className="text-muted-foreground whitespace-pre-wrap">{recalledApproach}</p>
                              )}
                            </div>
                          )}

                          {codeDraft.trim() ? (
                            <div className="rounded-lg overflow-hidden border border-border/30 bg-[#1e1e1e]">
                              <SyntaxHighlighter
                                language={getMonacoLanguage(selectedLang)}
                                style={vscDarkPlus as any}
                                customStyle={{ margin: 0, padding: '1rem', fontSize: '12.5px', background: 'transparent' }}
                                showLineNumbers
                              >
                                {codeDraft}
                              </SyntaxHighlighter>
                            </div>
                          ) : (
                            <p className="text-xs italic text-muted-foreground">
                              No code written during this attempt.
                            </p>
                          )}

                          {notesDraft.trim() && (
                            <div className="bg-card/60 border border-border/30 rounded-lg p-3">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                                Your Notes
                              </span>
                              <p className="text-xs text-foreground whitespace-pre-wrap">{notesDraft}</p>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Saved Optimal Solution & Notes */}
                      <div className="flex flex-col min-h-[200px] overflow-hidden">
                        <div className="px-4 py-2 bg-card/40 border-b border-border/30 flex items-center justify-between shrink-0">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-[14px]">star</span>
                            {optimalSolution ? optimalSolution.title : 'Saved Solution'}
                          </span>
                          {optimalSolution && (
                            <div className="flex items-center gap-2 text-[11px] font-mono text-muted-foreground">
                              {optimalSolution.timeComplexity && (
                                <span>T: {optimalSolution.timeComplexity}</span>
                              )}
                              {optimalSolution.spaceComplexity && (
                                <span>S: {optimalSolution.spaceComplexity}</span>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-4 bg-[#0d1117]/60">
                          {optimalSolution ? (
                            <>
                              <div className="rounded-lg overflow-hidden border border-primary/20 bg-[#1e1e1e]">
                                <SyntaxHighlighter
                                  language={getMonacoLanguage(normalizeLanguage(optimalSolution.language))}
                                  style={vscDarkPlus as any}
                                  customStyle={{ margin: 0, padding: '1rem', fontSize: '12.5px', background: 'transparent' }}
                                  showLineNumbers
                                >
                                  {optimalSolution.code}
                                </SyntaxHighlighter>
                              </div>
                              {optimalSolution.explanation && (
                                <div className="bg-card/70 border border-border/30 rounded-lg p-3.5">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1.5">
                                    Explanation
                                  </span>
                                  <p className="text-xs text-foreground/90 whitespace-pre-wrap leading-relaxed">
                                    {optimalSolution.explanation}
                                  </p>
                                </div>
                              )}
                            </>
                          ) : (
                            <div className="py-10 text-center text-muted-foreground">
                              <span className="material-symbols-outlined text-[36px] opacity-40 mb-2 block">
                                code_off
                              </span>
                              <p className="text-xs">No saved solution for this problem yet.</p>
                              <Link
                                href={`/problem/${currentItem.problem.slug}`}
                                className="inline-block mt-2 text-xs text-primary hover:underline"
                              >
                                Add a solution →
                              </Link>
                            </div>
                          )}

                          {currentItem.noteContent && (
                            <div className="bg-card/70 border border-border/30 rounded-lg p-3.5 prose prose-invert prose-sm max-w-none">
                              <h5 className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mt-0 mb-2">
                                Saved Personal Notes
                              </h5>
                              <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
                                {currentItem.noteContent}
                              </ReactMarkdown>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Step 6 & 7: Rating / Confirmation Footer */}
                    <div className="shrink-0 border-t border-border/50 bg-card/95 backdrop-blur-xl px-4 sm:px-6 py-4">
                      {submitError && (
                        <div className="mb-3 px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
                          <span className="material-symbols-outlined text-[16px]">error</span>
                          {submitError}
                        </div>
                      )}

                      {!lastResult ? (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs sm:text-sm font-semibold text-foreground">
                              How did you perform? Rating saves this attempt and schedules your next review.
                            </p>
                            <label className="inline-flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={solvedFlag ?? false}
                                onChange={(e) => setSolvedFlag(e.target.checked)}
                                className="accent-primary rounded"
                              />
                              Mark as solved independently
                            </label>
                          </div>

                          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                            {(
                              [
                                {
                                  rating: 'again' as RevisionRating,
                                  className:
                                    'border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400',
                                  keyHint: '1',
                                },
                                {
                                  rating: 'hard' as RevisionRating,
                                  className:
                                    'border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400',
                                  keyHint: '2',
                                },
                                {
                                  rating: 'good' as RevisionRating,
                                  className:
                                    'border-blue-500/35 bg-blue-500/10 hover:bg-blue-500/20 text-blue-400',
                                  keyHint: '3',
                                },
                                {
                                  rating: 'easy' as RevisionRating,
                                  className:
                                    'border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400',
                                  keyHint: '4',
                                },
                              ] as const
                            ).map((btn) => {
                              const meta = RATING_META[btn.rating];
                              const nextDays = currentItem.revision.nextIntervals[btn.rating];
                              return (
                                <button
                                  key={btn.rating}
                                  type="button"
                                  disabled={isSubmitting}
                                  onClick={() => handleSubmitRating(btn.rating)}
                                  className={`no-btn-sweep text-left p-3 rounded-xl border transition-all disabled:opacity-50 ${btn.className}`}
                                >
                                  <div className="flex items-center justify-between gap-2 mb-1">
                                    <span className="text-sm font-bold">{meta.label}</span>
                                    <span className="text-[11px] font-mono font-bold opacity-90">
                                      {nextDays}d
                                    </span>
                                  </div>
                                  <p className="text-[11px] opacity-80 leading-snug line-clamp-2">
                                    {meta.description}
                                  </p>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
                              <span className="material-symbols-outlined text-emerald-400">
                                task_alt
                              </span>
                            </div>
                            <div>
                              <p className="text-sm font-bold text-foreground">
                                Saved as {RATING_META[lastResult.rating].label} · Next review in{' '}
                                {lastResult.newInterval} day{lastResult.newInterval !== 1 ? 's' : ''}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                Scheduled for {formatDateShort(lastResult.nextRevisionDate)} · Time spent{' '}
                                {formatDuration(lastResult.timeSpentSeconds)}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={handleAdvance}
                            className="no-btn-sweep inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:opacity-90 transition-opacity shrink-0"
                          >
                            {currentIndex < items.length - 1 ? 'Next Question' : 'Finish Session'}
                            <span className="material-symbols-outlined text-[18px]">
                              arrow_forward
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </main>
            </div>
          ) : null}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
