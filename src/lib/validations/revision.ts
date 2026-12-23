import { z } from 'zod';

const objectIdRegex = /^[a-f\d]{24}$/i;

export const revisionRatingEnum = z.enum(['again', 'hard', 'good', 'easy']);
export const revisionModeEnum = z.enum([
  'blind',
  'quick',
  'timed',
  'random',
  'weak',
  'topic',
  'standard',
]);

export const submitRevisionSchema = z
  .object({
    problemId: z.string().regex(objectIdRegex, 'Invalid problemId'),
    rating: revisionRatingEnum.optional(),
    // Backwards compatibility for legacy callers sending confidenceScore (1..5)
    confidenceScore: z.number().min(1).max(5).optional(),
    timeSpentSeconds: z.number().min(0).max(86400).optional().default(0),
    solved: z.boolean().optional(),
    hintsUsed: z.number().int().min(0).max(50).optional().default(0),
    notes: z.string().max(20000).optional().default(''),
    recalledPattern: z.string().max(300).optional().default(''),
    recalledApproach: z.string().max(5000).optional().default(''),
    recalledComplexity: z.string().max(200).optional().default(''),
    language: z.string().max(50).optional().default('Python'),
    codeSubmitted: z.string().max(100000).optional().default(''),
    mode: revisionModeEnum.optional().default('blind'),
    timeLimitSeconds: z.number().int().min(60).max(14400).nullable().optional(),
    idempotencyKey: z.string().max(120).optional(),
    timezone: z.string().max(100).optional(),
  })
  .refine((d) => d.rating !== undefined || d.confidenceScore !== undefined, {
    message: 'Either rating or confidenceScore is required',
  });

export const scheduleConfigSchema = z.object({
  againDays: z.number().int().min(1).max(30).default(1),
  hardDays: z.number().int().min(1).max(60).default(3),
  goodDays: z.number().int().min(1).max(120).default(7),
  easyDays: z.number().int().min(1).max(180).default(14),
  progressionDays: z
    .array(z.number().int().min(1).max(365))
    .min(1)
    .max(10)
    .default([7, 14, 30, 60]),
  easyMultiplier: z.number().min(1.1).max(4).default(1.5),
  hardMultiplier: z.number().min(1).max(3).default(1.2),
  maxIntervalDays: z.number().int().min(14).max(730).default(180),
});

export const revisionSettingsSchema = z.object({
  timezone: z.string().min(1).max(100).optional(),
  remindersEnabled: z.boolean().optional(),
  showOverdueBanner: z.boolean().optional(),
  maxDailyReminders: z.number().int().min(0).max(10).optional(),
  dailyGoal: z.number().int().min(1).max(50).optional(),
  defaultTimedMinutes: z.number().int().min(5).max(120).optional(),
  scheduleConfig: scheduleConfigSchema.partial().optional(),
});

export type SubmitRevisionInput = z.infer<typeof submitRevisionSchema>;
export type RevisionSettingsInput = z.infer<typeof revisionSettingsSchema>;
