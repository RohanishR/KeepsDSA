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
import { Panel, Group, Separator } from 'react-resizable-panels';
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

// Custom Monaco theme aligned with KeepsDSA's deep navy-slate dark palette
function defineKeepsDSATheme(monaco: any) {
  monaco.editor.defineTheme('keepsdsa-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '636d83', fontStyle: 'italic' },
      { token: 'keyword', foreground: '818cf8' },
      { token: 'string', foreground: '4ade80' },
      { token: 'number', foreground: 'facc15' },
      { token: 'type', foreground: '60a5fa' },
    ],
    colors: {
      'editor.background': '#0d0f16',
      'editor.foreground': '#e7e9ea',
      'editor.lineHighlightBackground': '#171a24',
      'editor.selectionBackground': '#4d6dff38',
      'editorCursor.foreground': '#4d6dff',
      'editorLineNumber.foreground': '#4b5263',
      'editorLineNumber.activeForeground': '#8fa4ff',
      'editorIndentGuide.background': '#1f2333',
      'editorIndentGuide.activeBackground': '#3b4261',
      'editorWidget.background': '#12141c',
      'editorWidget.border': '#242638',
      'scrollbarSlider.background': '#ffffff14',
      'scrollbarSlider.hoverBackground': '#ffffff24',
    },
  });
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

const CLEAN_PROSE_CLASSES =
  'prose prose-invert prose-sm max-w-none font-[family-name:var(--font-inter)] text-[#c9cdd4] ' +
  'prose-headings:font-heading prose-headings:text-foreground prose-strong:text-foreground ' +
  'prose-p:leading-relaxed prose-p:my-2.5 ' +
  'prose-a:text-primary prose-a:no-underline hover:prose-a:underline ' +
  'prose-pre:bg-[#0d0f16] prose-pre:border prose-pre:border-border/30 prose-pre:rounded-lg prose-pre:font-mono prose-pre:text-[13px] ' +
  'prose-code:before:content-none prose-code:after:content-none ' +
  'prose-code:bg-accent prose-code:text-[#ffa116] prose-code:font-mono prose-code:text-[12px] prose-code:px-1.5 prose-code:py-0.5 prose-code:rounded prose-code:border prose-code:border-border/30 ' +
  'prose-li:my-1 prose-ul:my-2 prose-ol:my-2 ' +
  '[&_img]:bg-white [&_img]:rounded-xl [&_img]:p-3 [&_img]:border [&_img]:border-border/30 [&_img]:my-4 [&_img]:shadow-lg [&_img]:max-w-[340px] [&_img]:w-full [&_img]:h-auto';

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
  const [isMobile, setIsMobile] = useState(false);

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

  useEffect(() => {
    const mql = window.matchMedia('(max-width: 1024px)');
    setIsMobile(mql.matches);
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mql.addEventListener('change', handler);
    return () => mql.removeEventListener('change', handler);
  }, []);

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

  const resizeHandleClass = `bg-transparent hover:bg-primary/20 transition-colors flex items-center justify-center group z-10 relative ${
    isMobile ? 'h-3 cursor-row-resize my-[-2px]' : 'w-3 cursor-col-resize mx-[-2px]'
  }`;
  const resizeHandleIndicatorClass = `bg-border/60 group-hover:bg-primary rounded-full transition-colors ${
    isMobile ? 'h-1 w-12' : 'w-1 h-12'
  }`;

  // LEFT PANEL: Problem Statement Card (matches ProblemWorkspace left panel exactly)
  const leftPanel = currentItem ? (
    <section className="h-full bg-card/50 backdrop-blur-md rounded-xl border border-border/30 flex flex-col overflow-hidden shadow-[inset_1px_1px_0px_rgba(255,255,255,0.05)]">
      {/* Problem Header */}
      <div className="p-4 border-b border-border/20 shrink-0 space-y-2.5 bg-card/40">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <DifficultyBadge difficulty={currentItem.problem.difficulty} />
            <RevisionStatusBadge status={currentItem.revision.revisionStatus} />
            {currentItem.revision.revisionCount > 0 && (
              <span className="px-2 py-0.5 rounded bg-muted border border-border/30 text-[10px] font-mono text-muted-foreground">
                Attempt #{currentItem.revision.revisionCount + 1}
              </span>
            )}
          </div>
          {currentItem.problem.leetcodeUrl && (
            <a
              href={currentItem.problem.leetcodeUrl}
              target="_blank"
              rel="noreferrer"
              className="text-muted-foreground hover:text-primary transition-colors shrink-0 bg-accent p-1.5 rounded-md border border-border/30"
              title="Open on LeetCode"
            >
              <span className="material-symbols-outlined text-[16px] block">open_in_new</span>
            </a>
          )}
        </div>

        <h2 className="font-heading text-xl font-bold text-foreground leading-snug tracking-tight">
          {currentItem.problem.title}
        </h2>

        {mode !== 'quick' && currentItem.problem.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {currentItem.problem.tags.map((tag) => (
              <span
                key={tag}
                className="px-2 py-0.5 rounded-full font-subheading text-[10px] tracking-wide bg-accent/80 text-muted-foreground border border-border/30"
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        {mode === 'quick' && !revealed && (
          <p className="text-[11px] font-[family-name:var(--font-inter)] text-[#facc15] bg-[#3b2d13]/60 border border-[#facc15]/20 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[14px]">bolt</span>
            Tags hidden in Quick Recall — identify the pattern first!
          </p>
        )}
      </div>

      {/* Problem Content */}
      <div className="p-5 overflow-y-auto flex-1 space-y-5 custom-scrollbar">
        {currentItem.problem.source === 'LeetCode' ? (
          <div
            className={CLEAN_PROSE_CLASSES}
            dangerouslySetInnerHTML={{
              __html: currentItem.problem.description || 'No problem statement saved.',
            }}
          />
        ) : (
          <div className="whitespace-pre-wrap font-[family-name:var(--font-inter)] text-sm text-[#c9cdd4] leading-relaxed">
            {currentItem.problem.description || 'No problem statement saved.'}
          </div>
        )}

        {currentItem.problem.examples && (
          <div className="bg-[#0d0f16] border border-border/30 rounded-xl p-4">
            <p className="font-subheading text-[11px] uppercase tracking-wider text-foreground font-bold mb-2">
              Examples
            </p>
            <pre className="font-mono text-[13px] text-[#c9cdd4] whitespace-pre-wrap leading-relaxed">
              {currentItem.problem.examples}
            </pre>
          </div>
        )}

        {currentItem.problem.constraints && (
          <div className="bg-[#0d0f16] border border-border/30 rounded-xl p-4">
            <p className="font-subheading text-[11px] uppercase tracking-wider text-foreground font-bold mb-2">
              Constraints
            </p>
            <pre className="font-mono text-[13px] text-[#c9cdd4] whitespace-pre-wrap leading-relaxed">
              {currentItem.problem.constraints}
            </pre>
          </div>
        )}

        {currentItem.problem.hints && currentItem.problem.hints.length > 0 && (
          <div className="pt-4 border-t border-border/20 space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="font-subheading text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[16px] text-[#facc15]">lightbulb</span>
                Hints
              </h4>
              <span className="text-[11px] font-mono text-muted-foreground">
                Used: {revealedHints.length}/{currentItem.problem.hints.length}
              </span>
            </div>
            {currentItem.problem.hints.map((hint, idx) => {
              const shown = revealedHints.includes(idx);
              return (
                <div
                  key={idx}
                  className="bg-card/80 border border-border/30 rounded-lg overflow-hidden"
                >
                  {shown ? (
                    <div className="p-3">
                      <span className="font-subheading text-[10px] font-bold uppercase tracking-wider text-[#facc15] block mb-1">
                        Hint {idx + 1}
                      </span>
                      <div
                        className={`${CLEAN_PROSE_CLASSES} text-xs`}
                        dangerouslySetInnerHTML={{ __html: hint }}
                      />
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggleHint(idx)}
                      className="no-btn-sweep w-full px-3 py-2.5 text-left font-[family-name:var(--font-inter)] text-xs font-medium text-muted-foreground hover:text-[#facc15] hover:bg-accent/30 flex items-center justify-between transition-colors"
                    >
                      <span>Reveal Hint {idx + 1}</span>
                      <span className="material-symbols-outlined text-[15px]">visibility</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  ) : null;

  // RIGHT PANEL: Workspace Card (matches ProblemWorkspace center panel exactly)
  const rightPanel = currentItem ? (
    <section className="h-full bg-card rounded-xl border border-border/30 flex flex-col overflow-hidden shadow-inner">
      {!revealed ? (
        <>
          {/* Tab Bar matching ProblemWorkspace.tsx */}
          <div className="h-12 bg-muted/90 border-b border-border/20 flex items-center justify-between gap-2 px-2 sm:px-3 shrink-0 select-none overflow-x-auto custom-scrollbar">
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setWorkspaceTab('code')}
                className={`no-btn-sweep px-3 h-[34px] rounded-md font-[family-name:var(--font-inter)] text-[12px] flex items-center gap-1.5 whitespace-nowrap transition-all font-medium border ${
                  workspaceTab === 'code'
                    ? 'bg-accent text-foreground border-border/30 shadow-sm'
                    : 'text-muted-foreground hover:text-foreground hover:bg-card/60 border-transparent'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">code</span>
                Code
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceTab('notes')}
                className={`no-btn-sweep px-3 h-[34px] rounded-md font-[family-name:var(--font-inter)] text-[12px] flex items-center gap-1.5 whitespace-nowrap transition-all font-medium border ${
                  workspaceTab === 'notes'
                    ? 'bg-accent text-foreground border-border/30 shadow-sm'
                    : 'text-muted-foreground hover:text-foreground hover:bg-card/60 border-transparent'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">edit_note</span>
                {mode === 'quick' ? 'Recall & Notes' : 'Notes & Approach'}
              </button>

              <div className="hidden xl:block w-px h-5 bg-border/40 mx-1" />

              <span className="hidden xl:inline-flex items-center gap-1 px-2 py-1 rounded bg-[#3b2d13]/70 border border-[#facc15]/20 text-[#facc15] font-subheading text-[10px] uppercase tracking-wider">
                <span className="material-symbols-outlined text-[13px]">lock</span>
                Solutions Hidden
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {workspaceTab === 'code' && (
                <select
                  value={selectedLang}
                  onChange={(e) => setSelectedLang(e.target.value)}
                  className="bg-accent border border-border/30 rounded-md px-2.5 h-[32px] text-foreground font-mono text-xs focus:outline-none focus:border-primary cursor-pointer"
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
                className="no-btn-sweep inline-flex items-center gap-1.5 px-3.5 h-[32px] rounded-md bg-primary text-primary-foreground font-[family-name:var(--font-inter)] text-xs font-semibold shadow-[0_0_16px_rgba(77,109,255,0.28)] hover:bg-primary/90 transition-all whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[15px]">visibility</span>
                Reveal Solution{currentItem.solutions.length !== 1 ? 's' : ''} ({currentItem.solutions.length})
              </button>
            </div>
          </div>

          {/* Editor / Notes Area */}
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#0d0f16]">
            {workspaceTab === 'code' ? (
              <div className="flex-1 min-h-[200px] relative">
                <Editor
                  height="100%"
                  language={getMonacoLanguage(selectedLang)}
                  theme="keepsdsa-dark"
                  beforeMount={defineKeepsDSATheme}
                  value={codeDraft}
                  onChange={(val) => setCodeDraft(val || '')}
                  options={{
                    minimap: { enabled: false },
                    fontSize: 14,
                    fontFamily: "'JetBrains Mono', var(--font-geist-mono), monospace",
                    padding: { top: 16, bottom: 16 },
                    cursorBlinking: 'smooth',
                    scrollBeyondLastLine: false,
                    smoothScrolling: true,
                    renderLineHighlight: 'line',
                    overviewRulerBorder: false,
                    hideCursorInOverviewRuler: true,
                    lineNumbersMinChars: 3,
                    automaticLayout: true,
                  }}
                />
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto custom-scrollbar p-5 space-y-4 font-[family-name:var(--font-inter)]">
                {mode === 'quick' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-card/60 border border-border/30">
                    <div>
                      <label className="block font-subheading text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                        Identified Pattern
                      </label>
                      <input
                        type="text"
                        value={recalledPattern}
                        onChange={(e) => setRecalledPattern(e.target.value)}
                        placeholder="e.g., Binary Search, Tree DFS, DP"
                        className="w-full bg-background border border-border/30 rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary"
                      />
                    </div>
                    <div>
                      <label className="block font-subheading text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                        Time / Space Complexity
                      </label>
                      <input
                        type="text"
                        value={recalledComplexity}
                        onChange={(e) => setRecalledComplexity(e.target.value)}
                        placeholder="e.g., O(log² N) time, O(log N) space"
                        className="w-full bg-background border border-border/30 rounded-lg px-3 py-2 text-sm text-foreground font-mono focus:outline-none focus:border-primary"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-subheading text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                        Core Approach Recall
                      </label>
                      <textarea
                        value={recalledApproach}
                        onChange={(e) => setRecalledApproach(e.target.value)}
                        rows={3}
                        placeholder="Summarize the key invariant, intuition, or edge cases before revealing..."
                        className="w-full bg-background border border-border/30 rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary resize-none"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block font-subheading text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-2">
                    Revision Notes & Approach Draft
                  </label>
                  <textarea
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    rows={mode === 'quick' ? 7 : 14}
                    placeholder="Write your thought process, edge cases, dry run, or pseudocode before checking your saved solution..."
                    className="w-full bg-card/50 border border-border/30 rounded-xl p-4 text-sm text-foreground font-mono leading-relaxed focus:outline-none focus:border-primary resize-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Bottom Status Bar matching AddSolutionForm.tsx */}
          <div className="h-9 border-t border-border/20 bg-muted/70 px-4 flex items-center justify-between text-[11px] font-mono text-muted-foreground shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <span className="inline-flex items-center gap-1 text-[#facc15]/90 xl:hidden">
                <span className="material-symbols-outlined text-[13px]">lock</span>
                Hidden
              </span>
              <span className="hidden sm:inline truncate">
                Attempt independently before revealing your saved solutions
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span>{selectedLang}</span>
              <span className="text-border">|</span>
              <span>{codeDraft.length} chars</span>
              <span className="text-border hidden sm:inline">|</span>
              <span className="hidden sm:inline">Esc to exit</span>
            </div>
          </div>
        </>
      ) : (
        /* STEP 5–7: Side-by-Side Comparison + Rating Bar */
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="h-12 px-3 border-b border-border/20 bg-muted/90 flex items-center justify-between gap-2 shrink-0 overflow-x-auto custom-scrollbar">
            <div className="flex items-center gap-2 shrink-0">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#132b1a] border border-[#4ade80]/25 text-[#4ade80] font-subheading text-[10px] font-bold uppercase tracking-wider">
                <span className="material-symbols-outlined text-[14px]">compare</span>
                Compare Approaches
              </span>
              {currentItem.solutions.length > 1 && (
                <div className="flex items-center gap-1">
                  {currentItem.solutions.map((s, idx) => (
                    <button
                      key={s._id}
                      type="button"
                      onClick={() => setCompareSolutionIdx(idx)}
                      className={`no-btn-sweep px-2.5 py-1 rounded-md font-[family-name:var(--font-inter)] text-[11px] font-medium border whitespace-nowrap transition-colors ${
                        compareSolutionIdx === idx
                          ? 'bg-accent text-foreground border-border/40'
                          : 'text-muted-foreground border-transparent hover:text-foreground'
                      }`}
                    >
                      {s.isOptimal ? '★ ' : ''}
                      {s.title}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {!lastResult && (
              <button
                type="button"
                onClick={() => {
                  setRevealed(false);
                  setTimerPaused(false);
                }}
                className="no-btn-sweep font-[family-name:var(--font-inter)] text-xs text-muted-foreground hover:text-foreground px-2.5 py-1 rounded-md border border-border/30 bg-card/60 shrink-0"
              >
                Back to Attempt
              </button>
            )}
          </div>

          <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-2 divide-y xl:divide-y-0 xl:divide-x divide-border/20 overflow-y-auto xl:overflow-hidden bg-[#0d0f16]">
            {/* Your Attempt */}
            <div className="flex flex-col min-h-[200px] overflow-hidden">
              <div className="px-4 py-2 bg-card/50 border-b border-border/20 flex items-center justify-between shrink-0">
                <span className="font-subheading text-[10px] font-bold uppercase tracking-wider text-foreground">
                  Your Attempt · {selectedLang}
                </span>
                <span className="text-[11px] font-mono text-muted-foreground">
                  {formatDuration(elapsedSeconds)} · {revealedHints.length} hint{revealedHints.length !== 1 ? 's' : ''}
                </span>
              </div>
              <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-3">
                {(recalledPattern || recalledComplexity || recalledApproach) && (
                  <div className="bg-card/80 border border-border/30 rounded-lg p-3 space-y-1.5 font-[family-name:var(--font-inter)] text-xs">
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
                  <div className="rounded-lg overflow-hidden border border-border/30 bg-[#12141c]">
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
                  <div className="py-10 text-center text-xs font-[family-name:var(--font-inter)] text-muted-foreground/70 border border-dashed border-border/30 rounded-lg">
                    No code written during this attempt.
                  </div>
                )}

                {notesDraft.trim() && (
                  <div className="bg-card/60 border border-border/30 rounded-lg p-3">
                    <span className="font-subheading text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                      Your Notes
                    </span>
                    <p className="font-[family-name:var(--font-inter)] text-xs text-foreground whitespace-pre-wrap">
                      {notesDraft}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Saved Solution */}
            <div className="flex flex-col min-h-[200px] overflow-hidden">
              <div className="px-4 py-2 bg-card/50 border-b border-border/20 flex items-center justify-between shrink-0">
                <span className="font-subheading text-[10px] font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[14px]">star</span>
                  {optimalSolution ? optimalSolution.title : 'Saved Solution'}
                </span>
                {optimalSolution && (
                  <div className="flex items-center gap-2 text-[11px] font-mono text-muted-foreground">
                    {optimalSolution.timeComplexity && <span>T: {optimalSolution.timeComplexity}</span>}
                    {optimalSolution.spaceComplexity && <span>S: {optimalSolution.spaceComplexity}</span>}
                  </div>
                )}
              </div>
              <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-4">
                {optimalSolution ? (
                  <>
                    <div className="rounded-lg overflow-hidden border border-primary/25 bg-[#12141c]">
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
                        <span className="font-subheading text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1.5">
                          Explanation
                        </span>
                        <p className="font-[family-name:var(--font-inter)] text-xs text-[#c9cdd4] whitespace-pre-wrap leading-relaxed">
                          {optimalSolution.explanation}
                        </p>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="py-10 text-center text-muted-foreground font-[family-name:var(--font-inter)]">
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
                  <div className="bg-card/70 border border-border/30 rounded-lg p-4">
                    <h5 className="font-subheading text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-2">
                      Saved Personal Notes
                    </h5>
                    <div className={CLEAN_PROSE_CLASSES}>
                      <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
                        {currentItem.noteContent}
                      </ReactMarkdown>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Rating Footer */}
          <div className="shrink-0 border-t border-border/30 bg-muted/90 px-4 sm:px-5 py-3.5">
            {submitError && (
              <div className="mb-3 px-3 py-2 rounded-lg bg-[#3b1313] border border-[#f87171]/30 text-[#f87171] font-[family-name:var(--font-inter)] text-xs flex items-center gap-2">
                <span className="material-symbols-outlined text-[16px]">error</span>
                {submitError}
              </div>
            )}

            {!lastResult ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 font-[family-name:var(--font-inter)]">
                  <p className="text-xs sm:text-[13px] font-semibold text-foreground">
                    Rate your performance to save this attempt and schedule the next review
                  </p>
                  <label className="inline-flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={solvedFlag ?? false}
                      onChange={(e) => setSolvedFlag(e.target.checked)}
                      className="accent-primary rounded"
                    />
                    Solved independently
                  </label>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                  {(
                    [
                      {
                        rating: 'again' as RevisionRating,
                        className:
                          'border-[#f87171]/30 bg-[#3b1313]/60 hover:bg-[#3b1313] text-[#f87171]',
                      },
                      {
                        rating: 'hard' as RevisionRating,
                        className:
                          'border-[#facc15]/30 bg-[#3b2d13]/60 hover:bg-[#3b2d13] text-[#facc15]',
                      },
                      {
                        rating: 'good' as RevisionRating,
                        className:
                          'border-primary/35 bg-primary/10 hover:bg-primary/20 text-primary',
                      },
                      {
                        rating: 'easy' as RevisionRating,
                        className:
                          'border-[#4ade80]/30 bg-[#132b1a]/60 hover:bg-[#132b1a] text-[#4ade80]',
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
                        className={`no-btn-sweep text-left p-2.5 rounded-lg border transition-all disabled:opacity-50 ${btn.className}`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-0.5">
                          <span className="font-heading text-xs font-bold">{meta.label}</span>
                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-black/25">
                            {nextDays}d
                          </span>
                        </div>
                        <p className="font-[family-name:var(--font-inter)] text-[10.5px] opacity-85 leading-snug line-clamp-2">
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
                  <div className="w-10 h-10 rounded-lg bg-[#132b1a] border border-[#4ade80]/30 flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[#4ade80]">task_alt</span>
                  </div>
                  <div className="font-[family-name:var(--font-inter)]">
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
                  className="no-btn-sweep inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-lg bg-primary text-primary-foreground font-[family-name:var(--font-inter)] text-xs font-bold hover:bg-primary/90 shadow-md shadow-primary/25 transition-all shrink-0"
                >
                  {currentIndex < items.length - 1 ? 'Next Question' : 'Finish Session'}
                  <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  ) : null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[100] bg-background flex flex-col overflow-hidden"
      >
        {/* Top Navbar matching KeepsDSA Navbar.tsx */}
        <header className="h-16 shrink-0 border-b border-border/40 bg-background/85 backdrop-blur-xl px-3 sm:px-5 flex items-center justify-between gap-3 shadow-[0_0_20px_rgba(77,109,255,0.06)]">
          {/* Left: Close + Mode pill + Problem title */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={handleClose}
              className="no-btn-sweep w-9 h-9 rounded-lg flex items-center justify-center border border-border/40 bg-card/80 text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors shrink-0"
              title="Exit Revision Session (Esc)"
            >
              <span className="material-symbols-outlined text-[18px]">arrow_back</span>
            </button>

            <div className="flex items-center gap-2.5 min-w-0">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-primary/15 text-primary border border-primary/25 font-subheading text-[10px] font-bold uppercase tracking-wider shrink-0">
                <span className="material-symbols-outlined text-[14px]">{modeMeta.icon}</span>
                {mode === 'topic' && topic ? topic : modeMeta.title}
              </span>
              {currentItem && !sessionDone && (
                <span className="hidden sm:inline font-heading text-sm font-bold text-foreground truncate">
                  {currentItem.problem.title}
                </span>
              )}
              {items.length > 1 && !sessionDone && (
                <span className="px-2 py-0.5 rounded bg-muted border border-border/30 text-[11px] font-mono text-muted-foreground shrink-0">
                  {currentIndex + 1}/{items.length}
                </span>
              )}
            </div>
          </div>

          {/* Center: Stepper Pill */}
          {currentItem && !sessionDone && (
            <div className="hidden lg:flex items-center gap-2 bg-card/70 border border-border/30 rounded-lg px-2 py-1">
              {[
                { label: 'Attempt', step: 3, num: 1 },
                { label: 'Compare', step: 5, num: 2 },
                { label: 'Rate', step: 7, num: 3 },
              ].map((s, idx) => {
                const active = activeStep >= s.step;
                const current = activeStep === s.step;
                return (
                  <React.Fragment key={s.label}>
                    {idx > 0 && <span className={`w-4 h-px ${active ? 'bg-primary/60' : 'bg-border/50'}`} />}
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-subheading text-[10px] font-bold uppercase tracking-wider transition-colors ${
                        current
                          ? 'bg-primary/15 text-primary border border-primary/30'
                          : active
                            ? 'text-foreground'
                            : 'text-muted-foreground'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded-full text-[9px] font-mono flex items-center justify-center ${
                          active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {s.num}
                      </span>
                      {s.label}
                    </span>
                  </React.Fragment>
                );
              })}
            </div>
          )}

          {/* Right: Timer Controls */}
          {currentItem && !sessionDone && (
            <div className="flex items-center gap-2 shrink-0">
              {isTimedMode && !lastResult && (
                <select
                  value={defaultTimedMins}
                  onChange={(e) => setDefaultTimedMins(Number(e.target.value))}
                  className="hidden sm:block bg-card border border-border/40 rounded-lg px-2.5 h-9 text-[11px] font-mono text-foreground focus:outline-none focus:border-primary"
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
                className={`h-9 flex items-center gap-1.5 px-3 rounded-lg border font-mono text-xs sm:text-sm font-bold ${
                  isTimeUp
                    ? 'bg-[#3b1313] text-[#f87171] border-[#f87171]/40 animate-pulse'
                    : remainingSeconds !== null && remainingSeconds < 120
                      ? 'bg-[#3b2d13] text-[#facc15] border-[#facc15]/40'
                      : 'bg-card text-foreground border-border/40'
                }`}
              >
                <span className="material-symbols-outlined text-[16px] text-primary">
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
                  className="no-btn-sweep w-9 h-9 rounded-lg border border-border/40 bg-card flex items-center justify-center text-muted-foreground hover:text-primary hover:border-primary/40 transition-colors"
                  title={timerPaused ? 'Resume Timer' : 'Pause Timer'}
                >
                  <span className="material-symbols-outlined text-[18px]">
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
            <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted-foreground font-[family-name:var(--font-inter)]">
              <span className="material-symbols-outlined text-[36px] text-primary animate-spin">
                progress_activity
              </span>
              <p className="text-sm">Preparing your distraction-free revision session...</p>
            </div>
          ) : error ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center font-[family-name:var(--font-inter)]">
              <span className="material-symbols-outlined text-[48px] text-[#f87171] mb-3">error</span>
              <h3 className="font-heading text-lg font-bold text-foreground mb-1">Could not start session</h3>
              <p className="text-sm text-muted-foreground mb-5 max-w-md">{error}</p>
              <button
                type="button"
                onClick={handleClose}
                className="no-btn-sweep px-5 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 transition-colors"
              >
                Close
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center font-[family-name:var(--font-inter)]">
              <span className="material-symbols-outlined text-[56px] text-primary/70 mb-4">
                workspace_premium
              </span>
              <h3 className="font-heading text-2xl font-bold text-foreground mb-2">Nothing to revise here!</h3>
              <p className="text-sm text-muted-foreground max-w-md mb-6">
                No questions matched this revision mode. Import or add a question first, or pick another mode.
              </p>
              <button
                type="button"
                onClick={handleClose}
                className="no-btn-sweep px-5 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 transition-colors"
              >
                Back to Revision Center
              </button>
            </div>
          ) : sessionDone ? (
            <div className="flex-1 overflow-y-auto flex items-center justify-center p-6 font-[family-name:var(--font-inter)]">
              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                className="w-full max-w-xl glass-panel border border-border/40 rounded-2xl p-8 text-center shadow-2xl"
              >
                <div className="w-16 h-16 rounded-2xl bg-[#132b1a] border border-[#4ade80]/30 flex items-center justify-center mx-auto mb-5">
                  <span className="material-symbols-outlined text-[36px] text-[#4ade80]">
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
                        className={`px-2 py-0.5 rounded font-subheading text-[10px] font-bold uppercase tracking-wider border shrink-0 ${
                          r.rating === 'again'
                            ? 'bg-[#3b1313] text-[#f87171] border-[#f87171]/30'
                            : r.rating === 'hard'
                              ? 'bg-[#3b2d13] text-[#facc15] border-[#facc15]/30'
                              : r.rating === 'good'
                                ? 'bg-primary/15 text-primary border-primary/30'
                                : 'bg-[#132b1a] text-[#4ade80] border-[#4ade80]/30'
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
                  className="no-btn-sweep px-6 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 shadow-md shadow-primary/25 transition-all"
                >
                  Done
                </button>
              </motion.div>
            </div>
          ) : currentItem ? (
            /* Floating Resizable Panels matching ProblemWorkspace.tsx */
            <div className="flex-1 min-h-0 p-2 sm:p-3 overflow-hidden">
              <Group
                orientation={isMobile ? 'vertical' : 'horizontal'}
                id="revision-session-group"
                className="w-full h-full"
              >
                <Panel defaultSize={isMobile ? 38 : 36} minSize={22} className="flex flex-col h-full min-h-0">
                  {leftPanel}
                </Panel>

                <Separator className={resizeHandleClass}>
                  <div className={resizeHandleIndicatorClass} />
                </Separator>

                <Panel defaultSize={isMobile ? 62 : 64} minSize={32} className="flex flex-col h-full min-h-0">
                  {rightPanel}
                </Panel>
              </Group>
            </div>
          ) : null}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
