export type RevisionRating = 'again' | 'hard' | 'good' | 'easy';
export type DerivedRevisionStatus =
  | 'new'
  | 'overdue'
  | 'due'
  | 'completed'
  | 'upcoming'
  | 'mastered';

export interface RevisionScheduleConfig {
  againDays: number;
  hardDays: number;
  goodDays: number;
  easyDays: number;
  progressionDays: number[];
  easyMultiplier: number;
  hardMultiplier: number;
  maxIntervalDays: number;
}

export interface RevisionSettings {
  timezone: string;
  remindersEnabled: boolean;
  showOverdueBanner: boolean;
  maxDailyReminders: number;
  dailyGoal: number;
  defaultTimedMinutes: number;
  scheduleConfig: RevisionScheduleConfig;
}

export const DEFAULT_SCHEDULE_CONFIG: RevisionScheduleConfig = {
  againDays: 1,
  hardDays: 3,
  goodDays: 7,
  easyDays: 14,
  progressionDays: [7, 14, 30, 60],
  easyMultiplier: 1.5,
  hardMultiplier: 1.2,
  maxIntervalDays: 180,
};

export const DEFAULT_REVISION_SETTINGS: RevisionSettings = {
  timezone: 'UTC',
  remindersEnabled: true,
  showOverdueBanner: true,
  maxDailyReminders: 2,
  dailyGoal: 5,
  defaultTimedMinutes: 25,
  scheduleConfig: DEFAULT_SCHEDULE_CONFIG,
};

export const RATING_META: Record<
  RevisionRating,
  {
    label: string;
    shortDesc: string;
    description: string;
    confidenceScore: number;
    isSuccess: boolean;
    isFailure: boolean;
  }
> = {
  again: {
    label: 'Again',
    shortDesc: 'Forgot / Reset',
    description: "Completely forgot or couldn't solve.",
    confidenceScore: 1,
    isSuccess: false,
    isFailure: true,
  },
  hard: {
    label: 'Hard',
    shortDesc: 'Needed hints',
    description: 'Remembered the approach but needed hints.',
    confidenceScore: 3,
    isSuccess: false,
    isFailure: false,
  },
  good: {
    label: 'Good',
    shortDesc: 'Solved solo',
    description: 'Solved independently but took time.',
    confidenceScore: 4,
    isSuccess: true,
    isFailure: false,
  },
  easy: {
    label: 'Easy',
    shortDesc: 'Mastered',
    description: 'Solved confidently and efficiently.',
    confidenceScore: 5,
    isSuccess: true,
    isFailure: false,
  },
};

export function ratingFromLegacyScore(score: number): RevisionRating {
  if (score <= 2) return 'again';
  if (score === 3) return 'hard';
  if (score === 4) return 'good';
  return 'easy';
}

export function normalizeScheduleConfig(
  partial?: Partial<RevisionScheduleConfig> | null
): RevisionScheduleConfig {
  const progression =
    Array.isArray(partial?.progressionDays) && partial!.progressionDays.length > 0
      ? partial!.progressionDays
          .map((d) => Math.max(1, Math.min(365, Math.round(Number(d) || 1))))
          .sort((a, b) => a - b)
      : DEFAULT_SCHEDULE_CONFIG.progressionDays;

  return {
    againDays: Math.max(1, Math.round(partial?.againDays ?? DEFAULT_SCHEDULE_CONFIG.againDays)),
    hardDays: Math.max(1, Math.round(partial?.hardDays ?? DEFAULT_SCHEDULE_CONFIG.hardDays)),
    goodDays: Math.max(1, Math.round(partial?.goodDays ?? DEFAULT_SCHEDULE_CONFIG.goodDays)),
    easyDays: Math.max(1, Math.round(partial?.easyDays ?? DEFAULT_SCHEDULE_CONFIG.easyDays)),
    progressionDays: progression,
    easyMultiplier: Math.max(1.1, Math.min(4, partial?.easyMultiplier ?? DEFAULT_SCHEDULE_CONFIG.easyMultiplier)),
    hardMultiplier: Math.max(1, Math.min(3, partial?.hardMultiplier ?? DEFAULT_SCHEDULE_CONFIG.hardMultiplier)),
    maxIntervalDays: Math.max(14, Math.min(730, Math.round(partial?.maxIntervalDays ?? DEFAULT_SCHEDULE_CONFIG.maxIntervalDays))),
  };
}

export function normalizeRevisionSettings(
  partial?: Partial<RevisionSettings> | null,
  fallbackTz?: string
): RevisionSettings {
  return {
    timezone: normalizeTimezone(partial?.timezone || fallbackTz || 'UTC'),
    remindersEnabled: partial?.remindersEnabled ?? DEFAULT_REVISION_SETTINGS.remindersEnabled,
    showOverdueBanner: partial?.showOverdueBanner ?? DEFAULT_REVISION_SETTINGS.showOverdueBanner,
    maxDailyReminders: Math.max(0, Math.min(10, Math.round(partial?.maxDailyReminders ?? DEFAULT_REVISION_SETTINGS.maxDailyReminders))),
    dailyGoal: Math.max(1, Math.min(50, Math.round(partial?.dailyGoal ?? DEFAULT_REVISION_SETTINGS.dailyGoal))),
    defaultTimedMinutes: Math.max(5, Math.min(120, Math.round(partial?.defaultTimedMinutes ?? DEFAULT_REVISION_SETTINGS.defaultTimedMinutes))),
    scheduleConfig: normalizeScheduleConfig(partial?.scheduleConfig),
  };
}

// =========================================================================
// Timezone-aware date utilities (zero external dependencies)
// =========================================================================

export function normalizeTimezone(tz?: string | null): string {
  if (!tz || typeof tz !== 'string') return 'UTC';
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
    return tz;
  } catch {
    return 'UTC';
  }
}

/**
 * Returns local calendar parts { year, month (1-12), day (1-31) } in the given timezone.
 */
export function getLocalDateParts(date: Date, timeZone: string): { year: number; month: number; day: number } {
  const tz = normalizeTimezone(timeZone);
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const year = Number(parts.find((p) => p.type === 'year')?.value || date.getUTCFullYear());
  const month = Number(parts.find((p) => p.type === 'month')?.value || date.getUTCMonth() + 1);
  const day = Number(parts.find((p) => p.type === 'day')?.value || date.getUTCDate());
  return { year, month, day };
}

/**
 * Returns 'YYYY-MM-DD' representing the calendar date in the user's timezone.
 */
export function getLocalDateKey(date: Date, timeZone: string): string {
  const { year, month, day } = getLocalDateParts(date, timeZone);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Computes timezone offset in ms (localTime - utcTime) at the given instant.
 */
function getTimezoneOffsetMs(date: Date, timeZone: string): number {
  const tz = normalizeTimezone(timeZone);
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts = dtf.formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
  const hour = get('hour') === 24 ? 0 : get('hour');
  const asUTC = Date.UTC(get('year'), get('month') - 1, get('day'), hour, get('minute'), get('second'));
  return asUTC - date.getTime();
}

/**
 * Converts a local calendar date (YYYY-MM-DD) start (00:00:00.000) to a UTC Date.
 */
export function localDateKeyToStartUTC(dateKey: string, timeZone: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
  const offset = getTimezoneOffsetMs(guess, timeZone);
  const adjusted = new Date(guess.getTime() - offset);
  // Refine once for DST transitions
  const offset2 = getTimezoneOffsetMs(adjusted, timeZone);
  return new Date(guess.getTime() - offset2);
}

/**
 * Converts a local calendar date (YYYY-MM-DD) end (23:59:59.999) to a UTC Date.
 */
export function localDateKeyToEndUTC(dateKey: string, timeZone: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999));
  const offset = getTimezoneOffsetMs(guess, timeZone);
  const adjusted = new Date(guess.getTime() - offset);
  const offset2 = getTimezoneOffsetMs(adjusted, timeZone);
  return new Date(guess.getTime() - offset2);
}

/**
 * Adds integer calendar days to a 'YYYY-MM-DD' date key.
 */
export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

/**
 * Returns the UTC Date representing start of target local day `days` after `baseDate`.
 */
export function addLocalDays(baseDate: Date, days: number, timeZone: string): Date {
  const baseKey = getLocalDateKey(baseDate, timeZone);
  const targetKey = addDaysToDateKey(baseKey, days);
  // Anchor to 00:00:00 local time on the target day so the entire day counts as due today
  return localDateKeyToStartUTC(targetKey, timeZone);
}

/**
 * Difference in local calendar days (dateKeyA - dateKeyB).
 */
export function diffDateKeys(dateKeyA: string, dateKeyB: string): number {
  const [ya, ma, da] = dateKeyA.split('-').map(Number);
  const [yb, mb, db] = dateKeyB.split('-').map(Number);
  const a = Date.UTC(ya, ma - 1, da);
  const b = Date.UTC(yb, mb - 1, db);
  return Math.round((a - b) / 86400000);
}

// =========================================================================
// Core Spaced Repetition Scheduler
// =========================================================================

export interface RevisionScheduleState {
  interval: number;
  easeFactor: number;
  consecutiveSuccessCount: number;
  revisionCount: number;
}

export interface RevisionScheduleResult {
  newInterval: number;
  newEaseFactor: number;
  newConsecutiveSuccessCount: number;
  nextRevisionDate: Date;
  confidenceScore: number;
  storedStatus: DerivedRevisionStatus;
  isSuccess: boolean;
  isFailure: boolean;
}

/**
 * Computes the next revision schedule for a problem given the user's rating.
 *
 * Defaults:
 *  - Again: 1 day (resets consecutive successes & interval)
 *  - Hard:  3 days (or gently scales if already on a long interval)
 *  - Good:  7d -> 14d -> 30d -> 60d -> progressive scaling
 *  - Easy:  14d on first review, scaled upward after consecutive successes
 */
export function calculateNextRevision(
  rating: RevisionRating,
  current: Partial<RevisionScheduleState> = {},
  configInput?: Partial<RevisionScheduleConfig> | null,
  timeZone: string = 'UTC',
  now: Date = new Date()
): RevisionScheduleResult {
  const config = normalizeScheduleConfig(configInput);
  const tz = normalizeTimezone(timeZone);

  const prevInterval = Math.max(0, current.interval ?? 0);
  const prevEase = current.easeFactor && current.easeFactor >= 1.3 ? current.easeFactor : 2.5;
  const prevConsecutive = Math.max(0, current.consecutiveSuccessCount ?? 0);

  const meta = RATING_META[rating];
  const confidenceScore = meta.confidenceScore;

  // Gentle ease factor update (SM-2 inspired, prevents ease hell)
  let newEase = prevEase;
  if (rating === 'again') {
    newEase = Math.max(1.3, Number((prevEase - 0.15).toFixed(2)));
  } else if (rating === 'hard') {
    newEase = Math.max(1.3, Number((prevEase - 0.05).toFixed(2)));
  } else if (rating === 'easy') {
    newEase = Math.min(3.2, Number((prevEase + 0.15).toFixed(2)));
  }

  let newInterval = config.againDays;
  let newConsecutive = 0;
  let storedStatus: DerivedRevisionStatus = 'upcoming';

  const progression = config.progressionDays;

  if (rating === 'again') {
    // Hard reset: always 1 day (or configured againDays)
    newInterval = config.againDays;
    newConsecutive = 0;
    storedStatus = 'upcoming';
  } else if (rating === 'hard') {
    // Keep cautious interval; don't reset hard work to 1 day, don't advance mastery streak
    if (prevInterval <= config.hardDays) {
      newInterval = config.hardDays;
    } else {
      newInterval = Math.max(
        config.hardDays,
        Math.round(prevInterval * config.hardMultiplier)
      );
    }
    newConsecutive = prevConsecutive;
    storedStatus = 'upcoming';
  } else if (rating === 'good') {
    newConsecutive = prevConsecutive + 1;
    if (newConsecutive === 1) {
      newInterval = config.goodDays;
    } else if (newConsecutive <= progression.length) {
      newInterval = Math.max(progression[newConsecutive - 1], prevInterval + 1);
    } else {
      const base = Math.max(prevInterval, progression[progression.length - 1]);
      newInterval = Math.round(base * 1.5);
    }
    storedStatus = newInterval >= 30 && newConsecutive >= 3 ? 'mastered' : 'upcoming';
  } else if (rating === 'easy') {
    newConsecutive = prevConsecutive + 1;
    if (newConsecutive === 1) {
      newInterval = config.easyDays;
    } else if (newConsecutive <= progression.length) {
      const stepDays = progression[newConsecutive - 1];
      newInterval = Math.max(
        config.easyDays,
        Math.round(stepDays * config.easyMultiplier),
        Math.round(prevInterval * config.easyMultiplier)
      );
    } else {
      const base = Math.max(prevInterval, progression[progression.length - 1]);
      newInterval = Math.round(base * config.easyMultiplier);
    }
    storedStatus = newInterval >= 30 && newConsecutive >= 2 ? 'mastered' : 'upcoming';
  }

  newInterval = Math.max(1, Math.min(config.maxIntervalDays, newInterval));
  const nextRevisionDate = addLocalDays(now, newInterval, tz);

  return {
    newInterval,
    newEaseFactor: newEase,
    newConsecutiveSuccessCount: newConsecutive,
    nextRevisionDate,
    confidenceScore,
    storedStatus,
    isSuccess: meta.isSuccess,
    isFailure: meta.isFailure,
  };
}

/**
 * Preview next intervals for all four ratings so UI buttons can show exact day labels.
 */
export function previewNextIntervals(
  current: Partial<RevisionScheduleState> = {},
  configInput?: Partial<RevisionScheduleConfig> | null,
  timeZone: string = 'UTC'
): Record<RevisionRating, number> {
  return {
    again: calculateNextRevision('again', current, configInput, timeZone).newInterval,
    hard: calculateNextRevision('hard', current, configInput, timeZone).newInterval,
    good: calculateNextRevision('good', current, configInput, timeZone).newInterval,
    easy: calculateNextRevision('easy', current, configInput, timeZone).newInterval,
  };
}

/**
 * Derives the live revision status for a question relative to the user's local today.
 */
export function deriveRevisionStatus(
  input: {
    revisionCount?: number;
    lastRevisionDate?: Date | string | null;
    nextRevisionDate?: Date | string | null;
    revisionInterval?: number;
    consecutiveSuccessCount?: number;
    lastRating?: RevisionRating | null;
  },
  timeZone: string = 'UTC',
  now: Date = new Date()
): DerivedRevisionStatus {
  const tz = normalizeTimezone(timeZone);
  const todayKey = getLocalDateKey(now, tz);

  const count = input.revisionCount ?? 0;
  const lastDate = input.lastRevisionDate ? new Date(input.lastRevisionDate) : null;
  const nextDate = input.nextRevisionDate ? new Date(input.nextRevisionDate) : null;

  // Never revised yet
  if (count === 0 && !lastDate) {
    if (nextDate) {
      const nextKey = getLocalDateKey(nextDate, tz);
      if (nextKey < todayKey) return 'overdue';
      if (nextKey === todayKey) return 'due';
    }
    return 'new';
  }

  // Revised today and next revision is in the future
  if (lastDate) {
    const lastKey = getLocalDateKey(lastDate, tz);
    if (lastKey === todayKey) {
      if (!nextDate || getLocalDateKey(nextDate, tz) > todayKey) {
        return 'completed';
      }
    }
  }

  if (!nextDate) {
    return 'due';
  }

  const nextKey = getLocalDateKey(nextDate, tz);
  if (nextKey < todayKey) return 'overdue';
  if (nextKey === todayKey) return 'due';

  if (
    (input.revisionInterval ?? 0) >= 30 &&
    (input.consecutiveSuccessCount ?? 0) >= 3 &&
    input.lastRating !== 'again'
  ) {
    return 'mastered';
  }

  return 'upcoming';
}

/**
 * Calculates current and longest daily revision streaks from a set of 'YYYY-MM-DD' keys.
 */
export function computeStreaks(
  dateKeys: Set<string>,
  timeZone: string = 'UTC',
  now: Date = new Date()
): { currentStreak: number; longestStreak: number } {
  if (dateKeys.size === 0) {
    return { currentStreak: 0, longestStreak: 0 };
  }

  const todayKey = getLocalDateKey(now, timeZone);
  const yesterdayKey = addDaysToDateKey(todayKey, -1);

  // Current streak
  let currentStreak = 0;
  let cursor: string | null = null;
  if (dateKeys.has(todayKey)) {
    cursor = todayKey;
  } else if (dateKeys.has(yesterdayKey)) {
    cursor = yesterdayKey;
  }

  while (cursor && dateKeys.has(cursor)) {
    currentStreak++;
    cursor = addDaysToDateKey(cursor, -1);
  }

  // Longest streak
  const sorted = Array.from(dateKeys).sort();
  let longestStreak = 0;
  let running = 0;
  let prevKey: string | null = null;

  for (const key of sorted) {
    if (prevKey && diffDateKeys(key, prevKey) === 1) {
      running++;
    } else {
      running = 1;
    }
    if (running > longestStreak) longestStreak = running;
    prevKey = key;
  }

  return { currentStreak, longestStreak };
}
