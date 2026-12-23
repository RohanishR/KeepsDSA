import mongoose from 'mongoose';
import dbConnect from '@/lib/dbConnect';
import { User } from '@/models/User';
import { Problem } from '@/models/Problem';
import { Solution } from '@/models/Solution';
import { Note } from '@/models/Note';
import { Revision } from '@/models/Revision';
import { RevisionAttempt, RevisionAttemptRating } from '@/models/RevisionAttempt';
import {
  addDaysToDateKey,
  computeStreaks,
  deriveRevisionStatus,
  DerivedRevisionStatus,
  getLocalDateKey,
  getLocalDateParts,
  normalizeRevisionSettings,
  normalizeTimezone,
  previewNextIntervals,
  RevisionRating,
  RevisionSettings,
} from '@/lib/revision-scheduler';

export interface EnrichedRevisionItem {
  _id: string;
  title: string;
  slug: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  tags: string[];
  companies: string[];
  source: string;
  leetcodeUrl?: string;
  isBookmarked: boolean;
  solutionCount: number;
  // Revision metadata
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
  recentAgainCount: number;
  recentHardCount: number;
  weakScore: number;
  nextIntervals: Record<RevisionRating, number>;
}

export interface RevisionCenterFilters {
  topic?: string;
  difficulty?: string;
  status?: string;
  confidence?: string; // '0' | '1' | '2' | '3' | '4' | '5' | 'low' | 'medium' | 'high'
  dueDate?: string; // 'today' | 'overdue' | 'upcoming' | 'YYYY-MM-DD'
  search?: string;
  sort?: string;
  timezone?: string;
}

export async function getUserRevisionSettings(
  userId: string,
  overrideTz?: string
): Promise<RevisionSettings> {
  await dbConnect();
  const user = await User.findById(userId).select('revisionSettings').lean();
  const stored = (user as any)?.revisionSettings || null;
  return normalizeRevisionSettings(
    stored ? { ...stored, timezone: overrideTz || stored.timezone } : null,
    overrideTz || 'UTC'
  );
}

/**
 * Merges Problem revision fields with legacy Revision doc fallback so pre-existing
 * data works seamlessly without requiring a destructive migration.
 */
function mergeProblemRevisionFields(problem: any, legacyRev: any) {
  const hasProblemRevData = (problem.revisionCount ?? 0) > 0 || !!problem.lastRevisionDate;
  const revisionCount = hasProblemRevData
    ? problem.revisionCount ?? 0
    : legacyRev?.revisionCount ?? 0;

  const lastRevisionDate = hasProblemRevData
    ? problem.lastRevisionDate
    : legacyRev?.reviewedAt ?? null;

  const nextRevisionDate = hasProblemRevData
    ? problem.nextRevisionDate
    : legacyRev?.nextRevisionDate ?? problem.nextRevisionDate ?? problem.createdAt ?? new Date();

  const revisionInterval = hasProblemRevData
    ? problem.revisionInterval ?? 0
    : legacyRev?.interval ?? 0;

  const revisionEaseFactor = hasProblemRevData
    ? problem.revisionEaseFactor ?? 2.5
    : legacyRev?.easeFactor ?? 2.5;

  const confidenceLevel = hasProblemRevData
    ? problem.confidenceLevel ?? 0
    : legacyRev?.confidenceScore ?? 0;

  const successfulRevisionCount = hasProblemRevData
    ? problem.successfulRevisionCount ?? 0
    : legacyRev?.successfulRevisionCount ??
      (legacyRev?.confidenceScore >= 4 ? legacyRev.revisionCount || 1 : 0);

  const failedRevisionCount = hasProblemRevData
    ? problem.failedRevisionCount ?? 0
    : legacyRev?.failedRevisionCount ??
      (legacyRev?.confidenceScore && legacyRev.confidenceScore <= 2
        ? legacyRev.revisionCount || 1
        : 0);

  const consecutiveSuccessCount = hasProblemRevData
    ? problem.consecutiveSuccessCount ?? 0
    : legacyRev?.consecutiveSuccessCount ?? 0;

  let lastRating: RevisionRating | null = problem.lastRating ?? legacyRev?.lastRating ?? null;
  if (!lastRating && confidenceLevel > 0) {
    if (confidenceLevel <= 2) lastRating = 'again';
    else if (confidenceLevel === 3) lastRating = 'hard';
    else if (confidenceLevel === 4) lastRating = 'good';
    else lastRating = 'easy';
  }

  return {
    revisionCount,
    lastRevisionDate: lastRevisionDate ? new Date(lastRevisionDate) : null,
    nextRevisionDate: nextRevisionDate ? new Date(nextRevisionDate) : null,
    revisionInterval,
    revisionEaseFactor,
    confidenceLevel,
    successfulRevisionCount,
    failedRevisionCount,
    consecutiveSuccessCount,
    lastRating,
  };
}

/**
 * Loads all user problems enriched with live timezone-aware revision metrics,
 * summary counters, weak topics, and recently forgotten questions.
 */
export async function getRevisionOverview(
  userId: string,
  filters: RevisionCenterFilters = {}
) {
  await dbConnect();
  const userObjId = new mongoose.Types.ObjectId(userId);
  const settings = await getUserRevisionSettings(userId, filters.timezone);
  const timeZone = normalizeTimezone(filters.timezone || settings.timezone);
  const now = new Date();
  const todayKey = getLocalDateKey(now, timeZone);

  const [problems, legacyRevisions, solutionCountsAgg, recentAttempts] = await Promise.all([
    Problem.find({ userId: userObjId })
      .select(
        'title slug difficulty tags companies source leetcodeUrl isBookmarked createdAt revisionStatus nextRevisionDate lastRevisionDate revisionInterval revisionEaseFactor revisionCount successfulRevisionCount failedRevisionCount consecutiveSuccessCount confidenceLevel lastRating'
      )
      .lean(),
    Revision.find({ userId: userObjId }).lean(),
    Solution.aggregate([
      { $match: { userId: userObjId } },
      { $group: { _id: '$problemId', count: { $sum: 1 } } },
    ]),
    RevisionAttempt.find({ userId: userObjId })
      .select('problemId rating solved revisionDate timeSpentSeconds')
      .sort({ revisionDate: -1 })
      .lean(),
  ]);

  const legacyRevMap = new Map<string, any>();
  for (const rev of legacyRevisions) {
    legacyRevMap.set(rev.problemId.toString(), rev);
  }

  const solCountMap = new Map<string, number>();
  for (const sc of solutionCountsAgg) {
    solCountMap.set(sc._id.toString(), sc.count);
  }

  // Track attempt date keys for streaks & per-problem recent ratings
  const attemptDateKeys = new Set<string>();
  const completedTodayProblemIds = new Set<string>();
  let completedTodayAttempts = 0;

  const perProblemAgain = new Map<string, number>();
  const perProblemHard = new Map<string, number>();
  const perProblemLastAgainAt = new Map<string, Date>();
  const perProblemAttempts = new Map<string, { total: number; success: number }>();

  for (const a of recentAttempts) {
    const pid = a.problemId.toString();
    const dKey = getLocalDateKey(new Date(a.revisionDate), timeZone);
    attemptDateKeys.add(dKey);
    if (dKey === todayKey) {
      completedTodayAttempts++;
      completedTodayProblemIds.add(pid);
    }

    const stats = perProblemAttempts.get(pid) || { total: 0, success: 0 };
    stats.total++;
    if (a.rating === 'good' || a.rating === 'easy') stats.success++;
    perProblemAttempts.set(pid, stats);

    if (a.rating === 'again') {
      perProblemAgain.set(pid, (perProblemAgain.get(pid) || 0) + 1);
      if (!perProblemLastAgainAt.has(pid)) {
        perProblemLastAgainAt.set(pid, new Date(a.revisionDate));
      }
    } else if (a.rating === 'hard') {
      perProblemHard.set(pid, (perProblemHard.get(pid) || 0) + 1);
    }
  }

  // Fallback: include legacy revision reviewedAt dates for streak continuity
  for (const rev of legacyRevisions) {
    if (rev.reviewedAt) {
      attemptDateKeys.add(getLocalDateKey(new Date(rev.reviewedAt), timeZone));
    }
  }

  const { currentStreak, longestStreak } = computeStreaks(attemptDateKeys, timeZone, now);

  // Enrich every problem
  const topicSet = new Set<string>();
  const topicStatsMap = new Map<
    string,
    {
      topic: string;
      totalProblems: number;
      attempts: number;
      successes: number;
      fails: number;
      lowConfCount: number;
      dueCount: number;
    }
  >();

  let dueTodayCount = 0;
  let overdueCount = 0;
  let upcomingCount = 0;
  let completedTodayCount = 0;
  let newCount = 0;
  let masteredCount = 0;
  let totalSuccessful = 0;
  let totalAttemptsAcrossProblems = 0;

  const enrichedAll: EnrichedRevisionItem[] = problems.map((p: any) => {
    const pid = p._id.toString();
    const merged = mergeProblemRevisionFields(p, legacyRevMap.get(pid));
    const derivedStatus = deriveRevisionStatus(merged, timeZone, now);

    const nextIntervals = previewNextIntervals(
      {
        interval: merged.revisionInterval,
        easeFactor: merged.revisionEaseFactor,
        consecutiveSuccessCount: merged.consecutiveSuccessCount,
        revisionCount: merged.revisionCount,
      },
      settings.scheduleConfig,
      timeZone
    );

    const recentAgainCount = perProblemAgain.get(pid) || 0;
    const recentHardCount = perProblemHard.get(pid) || 0;
    const effFailed = Math.max(merged.failedRevisionCount, recentAgainCount);
    const effSuccess = Math.max(merged.successfulRevisionCount, perProblemAttempts.get(pid)?.success || 0);
    const effCount = Math.max(merged.revisionCount, perProblemAttempts.get(pid)?.total || 0);

    totalSuccessful += effSuccess;
    totalAttemptsAcrossProblems += effCount;

    if (derivedStatus === 'overdue') overdueCount++;
    else if (derivedStatus === 'due') dueTodayCount++;
    else if (derivedStatus === 'new') {
      newCount++;
      dueTodayCount++; // New saved problems are automatically ready to revise today
    } else if (derivedStatus === 'completed') completedTodayCount++;
    else if (derivedStatus === 'mastered') {
      masteredCount++;
      upcomingCount++;
    } else if (derivedStatus === 'upcoming') upcomingCount++;

    const weakScore =
      effFailed * 3 +
      recentHardCount * 1.5 +
      (merged.lastRating === 'again' ? 4 : merged.lastRating === 'hard' ? 2 : 0) +
      (merged.confidenceLevel > 0 && merged.confidenceLevel <= 2 ? 2 : 0);

    const tags: string[] = Array.isArray(p.tags) ? p.tags : [];
    for (const tag of tags) {
      topicSet.add(tag);
      const t = topicStatsMap.get(tag) || {
        topic: tag,
        totalProblems: 0,
        attempts: 0,
        successes: 0,
        fails: 0,
        lowConfCount: 0,
        dueCount: 0,
      };
      t.totalProblems++;
      t.attempts += effCount;
      t.successes += effSuccess;
      t.fails += effFailed;
      if (merged.confidenceLevel > 0 && merged.confidenceLevel <= 3) {
        t.lowConfCount++;
      }
      if (derivedStatus === 'overdue' || derivedStatus === 'due' || derivedStatus === 'new') {
        t.dueCount++;
      }
      topicStatsMap.set(tag, t);
    }

    return {
      _id: pid,
      title: p.title,
      slug: p.slug,
      difficulty: p.difficulty,
      tags,
      companies: p.companies || [],
      source: p.source || 'Manual',
      leetcodeUrl: p.leetcodeUrl,
      isBookmarked: !!p.isBookmarked,
      solutionCount: solCountMap.get(pid) || 0,
      revisionStatus: derivedStatus,
      lastRevisionDate: merged.lastRevisionDate ? merged.lastRevisionDate.toISOString() : null,
      nextRevisionDate: merged.nextRevisionDate ? merged.nextRevisionDate.toISOString() : null,
      revisionInterval: merged.revisionInterval,
      revisionEaseFactor: merged.revisionEaseFactor,
      revisionCount: effCount,
      successfulRevisionCount: effSuccess,
      failedRevisionCount: effFailed,
      consecutiveSuccessCount: merged.consecutiveSuccessCount,
      confidenceLevel: merged.confidenceLevel,
      lastRating: merged.lastRating,
      recentAgainCount,
      recentHardCount,
      weakScore,
      nextIntervals,
    };
  });

  // Weak topics ranked by lowest retention / highest failure rate
  const weakTopics = Array.from(topicStatsMap.values())
    .filter((t) => t.fails > 0 || t.lowConfCount > 0 || (t.attempts > 0 && t.successes / t.attempts < 0.7))
    .map((t) => ({
      topic: t.topic,
      totalProblems: t.totalProblems,
      attempts: t.attempts,
      fails: t.fails,
      dueCount: t.dueCount,
      retentionRate:
        t.attempts > 0 ? Math.round((t.successes / t.attempts) * 100) : Math.max(0, 100 - t.lowConfCount * 25),
    }))
    .sort((a, b) => a.retentionRate - b.retentionRate || b.fails - a.fails)
    .slice(0, 6);

  // Recently forgotten questions
  const recentlyForgotten = enrichedAll
    .filter((p) => p.lastRating === 'again' || p.failedRevisionCount > 0)
    .sort((a, b) => {
      const aTime = perProblemLastAgainAt.get(a._id)?.getTime() || (a.lastRevisionDate ? new Date(a.lastRevisionDate).getTime() : 0);
      const bTime = perProblemLastAgainAt.get(b._id)?.getTime() || (b.lastRevisionDate ? new Date(b.lastRevisionDate).getTime() : 0);
      if (a.lastRating === 'again' && b.lastRating !== 'again') return -1;
      if (b.lastRating === 'again' && a.lastRating !== 'again') return 1;
      return bTime - aTime || b.weakScore - a.weakScore;
    })
    .slice(0, 8);

  // Weak questions count
  const weakQuestionsCount = enrichedAll.filter((p) => p.weakScore >= 2).length;

  // Overall retention score: based on successful/total attempts if attempts exist, else avg confidence
  let retentionScore = 0;
  if (totalAttemptsAcrossProblems > 0) {
    retentionScore = Math.round((totalSuccessful / totalAttemptsAcrossProblems) * 100);
  } else {
    const rated = enrichedAll.filter((p) => p.confidenceLevel > 0);
    if (rated.length > 0) {
      const avgConf = rated.reduce((s, p) => s + p.confidenceLevel, 0) / rated.length;
      retentionScore = Math.round((avgConf / 5) * 100);
    }
  }

  // Apply filters for the queue/table list
  let filtered = enrichedAll.slice();

  if (filters.search) {
    const q = filters.search.toLowerCase().trim();
    filtered = filtered.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
    );
  }

  if (filters.topic && filters.topic !== 'all') {
    filtered = filtered.filter((p) => p.tags.includes(filters.topic!));
  }

  if (filters.difficulty && filters.difficulty !== 'all') {
    const diffs = filters.difficulty.split(',').map((d) => d.trim());
    filtered = filtered.filter((p) => diffs.includes(p.difficulty));
  }

  if (filters.status && filters.status !== 'all') {
    if (filters.status === 'due_or_overdue') {
      filtered = filtered.filter(
        (p) => p.revisionStatus === 'due' || p.revisionStatus === 'overdue' || p.revisionStatus === 'new'
      );
    } else if (filters.status === 'weak') {
      filtered = filtered.filter((p) => p.weakScore >= 2);
    } else {
      filtered = filtered.filter((p) => p.revisionStatus === filters.status);
    }
  }

  if (filters.confidence && filters.confidence !== 'all') {
    if (filters.confidence === 'unrated') {
      filtered = filtered.filter((p) => p.confidenceLevel === 0);
    } else if (filters.confidence === 'low') {
      filtered = filtered.filter((p) => p.confidenceLevel > 0 && p.confidenceLevel <= 2);
    } else if (filters.confidence === 'medium') {
      filtered = filtered.filter((p) => p.confidenceLevel === 3);
    } else if (filters.confidence === 'high') {
      filtered = filtered.filter((p) => p.confidenceLevel >= 4);
    } else {
      const target = Number(filters.confidence);
      if (!Number.isNaN(target)) {
        filtered = filtered.filter((p) => p.confidenceLevel === target);
      }
    }
  }

  if (filters.dueDate && filters.dueDate !== 'all') {
    if (filters.dueDate === 'today') {
      filtered = filtered.filter(
        (p) => p.revisionStatus === 'due' || p.revisionStatus === 'new'
      );
    } else if (filters.dueDate === 'overdue') {
      filtered = filtered.filter((p) => p.revisionStatus === 'overdue');
    } else if (filters.dueDate === 'upcoming') {
      filtered = filtered.filter(
        (p) => p.revisionStatus === 'upcoming' || p.revisionStatus === 'mastered'
      );
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(filters.dueDate)) {
      filtered = filtered.filter((p) => {
        if (!p.nextRevisionDate) return false;
        return getLocalDateKey(new Date(p.nextRevisionDate), timeZone) === filters.dueDate;
      });
    }
  }

  // Sort
  const statusPriority: Record<DerivedRevisionStatus, number> = {
    overdue: 0,
    due: 1,
    new: 2,
    upcoming: 3,
    mastered: 4,
    completed: 5,
  };

  const sortMode = filters.sort || 'priority';
  filtered.sort((a, b) => {
    if (sortMode === 'next-asc') {
      const ta = a.nextRevisionDate ? new Date(a.nextRevisionDate).getTime() : Infinity;
      const tb = b.nextRevisionDate ? new Date(b.nextRevisionDate).getTime() : Infinity;
      return ta - tb;
    }
    if (sortMode === 'weak') {
      return b.weakScore - a.weakScore || a.confidenceLevel - b.confidenceLevel;
    }
    if (sortMode === 'confidence-asc') {
      return a.confidenceLevel - b.confidenceLevel;
    }
    if (sortMode === 'attempts-desc') {
      return b.revisionCount - a.revisionCount;
    }
    if (sortMode === 'title-asc') {
      return a.title.localeCompare(b.title);
    }
    // Default: priority (overdue -> due -> new -> upcoming -> mastered -> completed), then oldest nextRevisionDate
    const sp = statusPriority[a.revisionStatus] - statusPriority[b.revisionStatus];
    if (sp !== 0) return sp;
    const ta = a.nextRevisionDate ? new Date(a.nextRevisionDate).getTime() : 0;
    const tb = b.nextRevisionDate ? new Date(b.nextRevisionDate).getTime() : 0;
    return ta - tb;
  });

  // Note: completedTodayCount counts both problems currently marked completed today and distinct problems attempted today
  const finalCompletedToday = Math.max(completedTodayCount, completedTodayProblemIds.size);

  return {
    summary: {
      dueTodayCount,
      overdueCount,
      actionableTodayCount: dueTodayCount + overdueCount,
      newCount,
      upcomingCount,
      completedTodayCount: finalCompletedToday,
      completedTodayAttempts,
      totalInRevision: enrichedAll.length,
      masteredCount,
      weakQuestionsCount,
      currentStreak,
      longestStreak,
      retentionScore,
      totalAttempts: recentAttempts.length || totalAttemptsAcrossProblems,
    },
    problems: filtered,
    weakTopics,
    recentlyForgotten,
    availableTopics: Array.from(topicSet).sort(),
    settings,
    timezone: timeZone,
    todayKey,
  };
}

/**
 * Loads full revision detail + immutable attempt history timeline for one problem.
 */
export async function getProblemRevisionDetail(
  userId: string,
  slug: string,
  overrideTz?: string
) {
  await dbConnect();
  const userObjId = new mongoose.Types.ObjectId(userId);
  const settings = await getUserRevisionSettings(userId, overrideTz);
  const timeZone = normalizeTimezone(overrideTz || settings.timezone);

  const problem = await Problem.findOne({ userId: userObjId, slug }).lean();
  if (!problem) return null;

  const [legacyRev, attempts] = await Promise.all([
    Revision.findOne({ userId: userObjId, problemId: problem._id }).lean(),
    RevisionAttempt.find({ userId: userObjId, problemId: problem._id })
      .sort({ revisionDate: -1 })
      .lean(),
  ]);

  const merged = mergeProblemRevisionFields(problem, legacyRev);
  const derivedStatus = deriveRevisionStatus(merged, timeZone, new Date());

  const nextIntervals = previewNextIntervals(
    {
      interval: merged.revisionInterval,
      easeFactor: merged.revisionEaseFactor,
      consecutiveSuccessCount: merged.consecutiveSuccessCount,
      revisionCount: merged.revisionCount,
    },
    settings.scheduleConfig,
    timeZone
  );

  // Merge effective counts from immutable RevisionAttempt records
  const attemptCount = attempts.length;
  const attemptSuccess = attempts.filter((a) => a.rating === 'good' || a.rating === 'easy').length;
  const attemptFail = attempts.filter((a) => a.rating === 'again').length;

  return {
    summary: {
      problemId: problem._id.toString(),
      slug: problem.slug,
      title: problem.title,
      difficulty: problem.difficulty,
      revisionStatus: derivedStatus,
      lastRevisionDate: merged.lastRevisionDate ? merged.lastRevisionDate.toISOString() : null,
      nextRevisionDate: merged.nextRevisionDate ? merged.nextRevisionDate.toISOString() : null,
      revisionInterval: merged.revisionInterval,
      revisionEaseFactor: merged.revisionEaseFactor,
      revisionCount: Math.max(merged.revisionCount, attemptCount),
      successfulRevisionCount: Math.max(merged.successfulRevisionCount, attemptSuccess),
      failedRevisionCount: Math.max(merged.failedRevisionCount, attemptFail),
      consecutiveSuccessCount: merged.consecutiveSuccessCount,
      confidenceLevel: merged.confidenceLevel,
      lastRating: merged.lastRating,
      nextIntervals,
    },
    history: attempts.map((a) => ({
      _id: a._id.toString(),
      problemId: a.problemId.toString(),
      revisionDate: a.revisionDate ? new Date(a.revisionDate).toISOString() : null,
      timeSpentSeconds: a.timeSpentSeconds ?? 0,
      rating: a.rating,
      confidenceScore: a.confidenceScore,
      solved: !!a.solved,
      hintsUsed: a.hintsUsed ?? 0,
      notes: a.notes || '',
      recalledPattern: a.recalledPattern || '',
      recalledApproach: a.recalledApproach || '',
      recalledComplexity: a.recalledComplexity || '',
      language: a.language || 'Python',
      codeSubmitted: a.codeSubmitted || '',
      mode: a.mode || 'blind',
      timeLimitSeconds: a.timeLimitSeconds ?? null,
      previousInterval: a.previousInterval ?? 0,
      newInterval: a.newInterval,
      previousNextRevisionDate: a.previousNextRevisionDate
        ? new Date(a.previousNextRevisionDate).toISOString()
        : null,
      nextRevisionDate: a.nextRevisionDate ? new Date(a.nextRevisionDate).toISOString() : null,
    })),
    settings,
  };
}

/**
 * Builds the session queue for any revision mode:
 * blind | quick | timed | random | weak | topic | today
 */
export async function getRevisionSessionQueue(
  userId: string,
  options: {
    mode?: string;
    topic?: string;
    slug?: string;
    problemId?: string;
    limit?: number;
    timezone?: string;
  }
) {
  await dbConnect();
  const userObjId = new mongoose.Types.ObjectId(userId);
  const settings = await getUserRevisionSettings(userId, options.timezone);
  const timeZone = normalizeTimezone(options.timezone || settings.timezone);
  const mode = options.mode || 'blind';
  const limit = Math.max(1, Math.min(50, options.limit || 20));

  let selectedProblems: any[] = [];

  if (options.slug) {
    const p = await Problem.findOne({ userId: userObjId, slug: options.slug }).lean();
    if (p) selectedProblems = [p];
  } else if (options.problemId && mongoose.Types.ObjectId.isValid(options.problemId)) {
    const p = await Problem.findOne({ userId: userObjId, _id: options.problemId }).lean();
    if (p) selectedProblems = [p];
  } else {
    const overview = await getRevisionOverview(userId, { timezone: timeZone });
    let candidates = overview.problems;

    if (mode === 'topic' && options.topic) {
      candidates = candidates.filter((p) => p.tags.includes(options.topic!));
    } else if (mode === 'weak') {
      const weak = candidates.filter((p) => p.weakScore > 0 || p.failedRevisionCount > 0 || p.lastRating === 'hard' || p.lastRating === 'again');
      candidates = (weak.length > 0 ? weak : candidates).sort(
        (a, b) => b.weakScore - a.weakScore || a.confidenceLevel - b.confidenceLevel
      );
    } else if (mode === 'random') {
      candidates = [...candidates].sort(() => Math.random() - 0.5);
    } else {
      // today / blind / quick / timed -> overdue + due + new first; fallback to all sorted by nextRevisionDate
      const dueOrNew = candidates.filter(
        (p) => p.revisionStatus === 'overdue' || p.revisionStatus === 'due' || p.revisionStatus === 'new'
      );
      candidates = dueOrNew.length > 0 ? dueOrNew : candidates;
    }

    const pickedIds = candidates.slice(0, limit).map((c) => new mongoose.Types.ObjectId(c._id));
    if (pickedIds.length > 0) {
      const docs = await Problem.find({ userId: userObjId, _id: { $in: pickedIds } }).lean();
      const docMap = new Map(docs.map((d: any) => [d._id.toString(), d]));
      selectedProblems = pickedIds.map((id) => docMap.get(id.toString())).filter(Boolean);
    }
  }

  if (selectedProblems.length === 0) {
    return { items: [], settings, timezone: timeZone };
  }

  const problemIds = selectedProblems.map((p) => p._id);
  const [solutions, notes, legacyRevs] = await Promise.all([
    Solution.find({ userId: userObjId, problemId: { $in: problemIds } })
      .sort({ isOptimal: -1, createdAt: -1 })
      .lean(),
    Note.find({ userId: userObjId, problemId: { $in: problemIds } }).lean(),
    Revision.find({ userId: userObjId, problemId: { $in: problemIds } }).lean(),
  ]);

  const solMap = new Map<string, any[]>();
  for (const s of solutions) {
    const k = s.problemId.toString();
    const list = solMap.get(k) || [];
    list.push({
      _id: s._id.toString(),
      title: s.title,
      language: s.language,
      approachType: s.approachType,
      code: s.code,
      explanation: s.explanation || '',
      timeComplexity: s.timeComplexity || '',
      spaceComplexity: s.spaceComplexity || '',
      isOptimal: !!s.isOptimal,
    });
    solMap.set(k, list);
  }

  const noteMap = new Map<string, string>();
  for (const n of notes) {
    noteMap.set(n.problemId.toString(), n.markdownContent || '');
  }

  const revMap = new Map<string, any>();
  for (const r of legacyRevs) {
    revMap.set(r.problemId.toString(), r);
  }

  const items = selectedProblems.map((p: any) => {
    const pid = p._id.toString();
    const merged = mergeProblemRevisionFields(p, revMap.get(pid));
    const derivedStatus = deriveRevisionStatus(merged, timeZone, new Date());
    const nextIntervals = previewNextIntervals(
      {
        interval: merged.revisionInterval,
        easeFactor: merged.revisionEaseFactor,
        consecutiveSuccessCount: merged.consecutiveSuccessCount,
        revisionCount: merged.revisionCount,
      },
      settings.scheduleConfig,
      timeZone
    );

    return {
      problem: {
        _id: pid,
        title: p.title,
        slug: p.slug,
        difficulty: p.difficulty,
        tags: p.tags || [],
        companies: p.companies || [],
        source: p.source || 'Manual',
        leetcodeUrl: p.leetcodeUrl || '',
        description: p.description || '',
        examples: p.examples || '',
        constraints: p.constraints || '',
        hints: p.hints || [],
      },
      revision: {
        revisionStatus: derivedStatus,
        lastRevisionDate: merged.lastRevisionDate ? merged.lastRevisionDate.toISOString() : null,
        nextRevisionDate: merged.nextRevisionDate ? merged.nextRevisionDate.toISOString() : null,
        revisionInterval: merged.revisionInterval,
        revisionEaseFactor: merged.revisionEaseFactor,
        revisionCount: merged.revisionCount,
        successfulRevisionCount: merged.successfulRevisionCount,
        failedRevisionCount: merged.failedRevisionCount,
        consecutiveSuccessCount: merged.consecutiveSuccessCount,
        confidenceLevel: merged.confidenceLevel,
        lastRating: merged.lastRating,
        nextIntervals,
      },
      solutions: solMap.get(pid) || [],
      noteContent: noteMap.get(pid) || '',
    };
  });

  return { items, settings, timezone: timeZone };
}

/**
 * Generates month calendar data: scheduled, completed, missed revisions & daily counts.
 */
export async function getRevisionCalendarData(
  userId: string,
  year: number,
  month: number, // 1-12
  overrideTz?: string
) {
  await dbConnect();
  const userObjId = new mongoose.Types.ObjectId(userId);
  const settings = await getUserRevisionSettings(userId, overrideTz);
  const timeZone = normalizeTimezone(overrideTz || settings.timezone);
  const now = new Date();
  const todayKey = getLocalDateKey(now, timeZone);

  const overview = await getRevisionOverview(userId, { timezone: timeZone });
  const attempts = await RevisionAttempt.find({ userId: userObjId })
    .populate('problemId', 'title slug difficulty tags')
    .sort({ revisionDate: -1 })
    .lean();

  interface CalendarDayItem {
    problemId: string;
    slug: string;
    title: string;
    difficulty: string;
    tags: string[];
    type: 'scheduled' | 'completed' | 'missed';
    rating?: RevisionAttemptRating;
    timeSpentSeconds?: number;
    revisionDate?: string;
    revisionStatus?: DerivedRevisionStatus;
  }

  const dayMap = new Map<
    string,
    {
      dateKey: string;
      scheduledCount: number;
      completedCount: number;
      missedCount: number;
      items: CalendarDayItem[];
    }
  >();

  const ensureDay = (dateKey: string) => {
    let entry = dayMap.get(dateKey);
    if (!entry) {
      entry = {
        dateKey,
        scheduledCount: 0,
        completedCount: 0,
        missedCount: 0,
        items: [],
      };
      dayMap.set(dateKey, entry);
    }
    return entry;
  };

  const monthPrefix = `${year}-${String(month).padStart(2, '0')}-`;

  // 1. Add completed revision attempts inside the month
  for (const a of attempts as any[]) {
    if (!a.problemId) continue;
    const dKey = getLocalDateKey(new Date(a.revisionDate), timeZone);
    if (!dKey.startsWith(monthPrefix)) continue;

    const day = ensureDay(dKey);
    day.completedCount++;
    day.items.push({
      problemId: a.problemId._id.toString(),
      slug: a.problemId.slug,
      title: a.problemId.title,
      difficulty: a.problemId.difficulty,
      tags: a.problemId.tags || [],
      type: 'completed',
      rating: a.rating,
      timeSpentSeconds: a.timeSpentSeconds,
      revisionDate: new Date(a.revisionDate).toISOString(),
    });
  }

  // 2. Add scheduled & missed questions based on nextRevisionDate
  for (const p of overview.problems) {
    if (!p.nextRevisionDate) continue;
    const dKey = getLocalDateKey(new Date(p.nextRevisionDate), timeZone);
    if (!dKey.startsWith(monthPrefix)) continue;

    const day = ensureDay(dKey);
    if (dKey < todayKey) {
      day.missedCount++;
      day.items.push({
        problemId: p._id,
        slug: p.slug,
        title: p.title,
        difficulty: p.difficulty,
        tags: p.tags,
        type: 'missed',
        revisionStatus: p.revisionStatus,
      });
    } else {
      day.scheduledCount++;
      day.items.push({
        problemId: p._id,
        slug: p.slug,
        title: p.title,
        difficulty: p.difficulty,
        tags: p.tags,
        type: 'scheduled',
        revisionStatus: p.revisionStatus,
      });
    }
  }

  const days: Record<string, any> = {};
  for (const [k, v] of dayMap.entries()) {
    days[k] = v;
  }

  return {
    year,
    month,
    todayKey,
    timezone: timeZone,
    days,
  };
}

/**
 * Generates comprehensive Revision Analytics.
 */
export async function getRevisionAnalytics(userId: string, overrideTz?: string) {
  await dbConnect();
  const userObjId = new mongoose.Types.ObjectId(userId);
  const settings = await getUserRevisionSettings(userId, overrideTz);
  const timeZone = normalizeTimezone(overrideTz || settings.timezone);
  const now = new Date();
  const todayKey = getLocalDateKey(now, timeZone);

  const [overview, attempts] = await Promise.all([
    getRevisionOverview(userId, { timezone: timeZone }),
    RevisionAttempt.find({ userId: userObjId })
      .populate('problemId', 'title slug difficulty tags')
      .sort({ revisionDate: -1 })
      .lean(),
  ]);

  const totalAttempts = attempts.length;
  const ratingBreakdown: Record<RevisionRating, number> = {
    again: 0,
    hard: 0,
    good: 0,
    easy: 0,
  };

  let totalTimeSeconds = 0;
  let timedAttemptsCount = 0;
  let successAttempts = 0;

  const topicMap = new Map<
    string,
    { topic: string; attempts: number; successes: number; againCount: number; hardCount: number; totalTime: number; timedCount: number }
  >();

  const difficultyMap: Record<
    'Easy' | 'Medium' | 'Hard',
    { difficulty: string; attempts: number; successes: number; totalTime: number; timedCount: number }
  > = {
    Easy: { difficulty: 'Easy', attempts: 0, successes: 0, totalTime: 0, timedCount: 0 },
    Medium: { difficulty: 'Medium', attempts: 0, successes: 0, totalTime: 0, timedCount: 0 },
    Hard: { difficulty: 'Hard', attempts: 0, successes: 0, totalTime: 0, timedCount: 0 },
  };

  const problemFailMap = new Map<
    string,
    {
      problemId: string;
      slug: string;
      title: string;
      difficulty: string;
      tags: string[];
      againCount: number;
      hardCount: number;
      totalAttempts: number;
      lastAttemptAt: string;
    }
  >();

  const dailyCountMap = new Map<string, { total: number; success: number }>();

  for (const a of attempts as any[]) {
    const rating: RevisionRating = a.rating;
    if (rating in ratingBreakdown) ratingBreakdown[rating]++;
    const isSuccess = rating === 'good' || rating === 'easy';
    if (isSuccess) successAttempts++;

    const secs = Number(a.timeSpentSeconds || 0);
    if (secs > 0) {
      totalTimeSeconds += secs;
      timedAttemptsCount++;
    }

    const dKey = getLocalDateKey(new Date(a.revisionDate), timeZone);
    const dc = dailyCountMap.get(dKey) || { total: 0, success: 0 };
    dc.total++;
    if (isSuccess) dc.success++;
    dailyCountMap.set(dKey, dc);

    const prob = a.problemId;
    if (!prob) continue;

    // Difficulty stats
    const diffKey = prob.difficulty as 'Easy' | 'Medium' | 'Hard';
    if (difficultyMap[diffKey]) {
      difficultyMap[diffKey].attempts++;
      if (isSuccess) difficultyMap[diffKey].successes++;
      if (secs > 0) {
        difficultyMap[diffKey].totalTime += secs;
        difficultyMap[diffKey].timedCount++;
      }
    }

    // Topic stats
    const tags: string[] = Array.isArray(prob.tags) && prob.tags.length > 0 ? prob.tags : ['Uncategorized'];
    for (const tag of tags) {
      const tm = topicMap.get(tag) || {
        topic: tag,
        attempts: 0,
        successes: 0,
        againCount: 0,
        hardCount: 0,
        totalTime: 0,
        timedCount: 0,
      };
      tm.attempts++;
      if (isSuccess) tm.successes++;
      if (rating === 'again') tm.againCount++;
      if (rating === 'hard') tm.hardCount++;
      if (secs > 0) {
        tm.totalTime += secs;
        tm.timedCount++;
      }
      topicMap.set(tag, tm);
    }

    // Forgotten stats
    if (rating === 'again' || rating === 'hard') {
      const pid = prob._id.toString();
      const pf = problemFailMap.get(pid) || {
        problemId: pid,
        slug: prob.slug,
        title: prob.title,
        difficulty: prob.difficulty,
        tags: prob.tags || [],
        againCount: 0,
        hardCount: 0,
        totalAttempts: 0,
        lastAttemptAt: new Date(a.revisionDate).toISOString(),
      };
      if (rating === 'again') pf.againCount++;
      if (rating === 'hard') pf.hardCount++;
      problemFailMap.set(pid, pf);
    }
  }

  // Enrich totalAttempts per problem in forgotten list
  for (const a of attempts as any[]) {
    if (!a.problemId) continue;
    const pid = a.problemId._id.toString();
    const pf = problemFailMap.get(pid);
    if (pf) pf.totalAttempts++;
  }

  // Daily activity last 30 days
  const dailyActivity30 = [];
  for (let i = 29; i >= 0; i--) {
    const key = addDaysToDateKey(todayKey, -i);
    const entry = dailyCountMap.get(key) || { total: 0, success: 0 };
    const [, m, d] = key.split('-').map(Number);
    dailyActivity30.push({
      dateKey: key,
      label: `${m}/${d}`,
      revisions: entry.total,
      successful: entry.success,
    });
  }

  // Weekly activity last 12 weeks
  const weeklyActivity = [];
  for (let w = 11; w >= 0; w--) {
    let revisions = 0;
    let successful = 0;
    const endOffset = -w * 7;
    const startOffset = endOffset - 6;
    const startKey = addDaysToDateKey(todayKey, startOffset);
    for (let d = startOffset; d <= endOffset; d++) {
      const key = addDaysToDateKey(todayKey, d);
      const entry = dailyCountMap.get(key);
      if (entry) {
        revisions += entry.total;
        successful += entry.success;
      }
    }
    const [, m, day] = startKey.split('-').map(Number);
    weeklyActivity.push({
      label: `${m}/${day}`,
      revisions,
      successful,
    });
  }

  // Monthly activity last 12 months
  const { year: curYear, month: curMonth } = getLocalDateParts(now, timeZone);
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthlyActivity = [];
  for (let i = 11; i >= 0; i--) {
    let y = curYear;
    let m = curMonth - i;
    while (m <= 0) {
      m += 12;
      y--;
    }
    const prefix = `${y}-${String(m).padStart(2, '0')}-`;
    let revisions = 0;
    let successful = 0;
    for (const [k, v] of dailyCountMap.entries()) {
      if (k.startsWith(prefix)) {
        revisions += v.total;
        successful += v.success;
      }
    }
    monthlyActivity.push({
      label: `${monthNames[m - 1]} ${String(y).slice(2)}`,
      revisions,
      successful,
    });
  }

  const topicSuccessRates = Array.from(topicMap.values())
    .map((t) => ({
      topic: t.topic,
      attempts: t.attempts,
      successes: t.successes,
      againCount: t.againCount,
      hardCount: t.hardCount,
      successRate: t.attempts > 0 ? Math.round((t.successes / t.attempts) * 100) : 0,
      avgTimeSeconds: t.timedCount > 0 ? Math.round(t.totalTime / t.timedCount) : 0,
    }))
    .sort((a, b) => b.attempts - a.attempts);

  const difficultyPerformance = (['Easy', 'Medium', 'Hard'] as const).map((diff) => {
    const dm = difficultyMap[diff];
    return {
      difficulty: diff,
      attempts: dm.attempts,
      successes: dm.successes,
      successRate: dm.attempts > 0 ? Math.round((dm.successes / dm.attempts) * 100) : 0,
      avgTimeSeconds: dm.timedCount > 0 ? Math.round(dm.totalTime / dm.timedCount) : 0,
    };
  });

  const repeatedlyForgotten = Array.from(problemFailMap.values())
    .sort((a, b) => b.againCount - a.againCount || b.hardCount - a.hardCount)
    .slice(0, 10);

  // Completion rate: completed today / (completed today + remaining due/overdue today)
  const totalScheduledToday = overview.summary.completedTodayCount + overview.summary.actionableTodayCount;
  const completionRate =
    totalScheduledToday > 0
      ? Math.round((overview.summary.completedTodayCount / totalScheduledToday) * 100)
      : 100;

  const retentionRate =
    totalAttempts > 0 ? Math.round((successAttempts / totalAttempts) * 100) : overview.summary.retentionScore;

  return {
    completionRate,
    retentionRate,
    avgSolvingTimeSeconds: timedAttemptsCount > 0 ? Math.round(totalTimeSeconds / timedAttemptsCount) : 0,
    totalAttempts,
    totalProblemsInRevision: overview.summary.totalInRevision,
    streak: {
      current: overview.summary.currentStreak,
      longest: overview.summary.longestStreak,
    },
    ratingBreakdown: [
      { name: 'Again', key: 'again', value: ratingBreakdown.again, fill: '#f87171' },
      { name: 'Hard', key: 'hard', value: ratingBreakdown.hard, fill: '#facc15' },
      { name: 'Good', key: 'good', value: ratingBreakdown.good, fill: '#60a5fa' },
      { name: 'Easy', key: 'easy', value: ratingBreakdown.easy, fill: '#4ade80' },
    ],
    topicSuccessRates,
    difficultyPerformance,
    repeatedlyForgotten,
    dailyActivity30,
    weeklyActivity,
    monthlyActivity,
    timezone: timeZone,
  };
}
