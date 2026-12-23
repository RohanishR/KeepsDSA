import mongoose, { Schema, Document, Model } from 'mongoose';

export type RevisionAttemptRating = 'again' | 'hard' | 'good' | 'easy';
export type RevisionMode =
  | 'blind'
  | 'quick'
  | 'timed'
  | 'random'
  | 'weak'
  | 'topic'
  | 'standard';

export interface IRevisionAttempt extends Document {
  userId: mongoose.Types.ObjectId;
  problemId: mongoose.Types.ObjectId;
  idempotencyKey?: string;
  revisionDate: Date;
  timeSpentSeconds: number;
  rating: RevisionAttemptRating;
  confidenceScore: number; // 1-5 mapped from rating (again=1, hard=3, good=4, easy=5)
  solved: boolean;
  hintsUsed: number;
  notes: string;
  recalledPattern?: string;
  recalledApproach?: string;
  recalledComplexity?: string;
  language: string;
  codeSubmitted?: string;
  mode: RevisionMode;
  timeLimitSeconds?: number | null;
  previousInterval: number;
  newInterval: number;
  previousNextRevisionDate?: Date | null;
  nextRevisionDate: Date;
  timezone: string;
  createdAt: Date;
  updatedAt: Date;
}

const RevisionAttemptSchema = new Schema<IRevisionAttempt>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    problemId: { type: Schema.Types.ObjectId, ref: 'Problem', required: true },
    idempotencyKey: { type: String },
    revisionDate: { type: Date, required: true, default: Date.now },
    timeSpentSeconds: { type: Number, required: true, default: 0, min: 0 },
    rating: {
      type: String,
      enum: ['again', 'hard', 'good', 'easy'],
      required: true,
    },
    confidenceScore: { type: Number, required: true, min: 1, max: 5 },
    solved: { type: Boolean, required: true, default: false },
    hintsUsed: { type: Number, default: 0, min: 0 },
    notes: { type: String, default: '' },
    recalledPattern: { type: String, default: '' },
    recalledApproach: { type: String, default: '' },
    recalledComplexity: { type: String, default: '' },
    language: { type: String, default: 'Python' },
    codeSubmitted: { type: String, default: '' },
    mode: {
      type: String,
      enum: ['blind', 'quick', 'timed', 'random', 'weak', 'topic', 'standard'],
      default: 'blind',
    },
    timeLimitSeconds: { type: Number, default: null },
    previousInterval: { type: Number, default: 0 },
    newInterval: { type: Number, required: true },
    previousNextRevisionDate: { type: Date, default: null },
    nextRevisionDate: { type: Date, required: true },
    timezone: { type: String, default: 'UTC' },
  },
  { timestamps: true }
);

// Indexes for fast history timelines, analytics, calendar, and deduplication
RevisionAttemptSchema.index({ userId: 1, revisionDate: -1 });
RevisionAttemptSchema.index({ userId: 1, problemId: 1, revisionDate: -1 });
RevisionAttemptSchema.index({ userId: 1, rating: 1, revisionDate: -1 });
RevisionAttemptSchema.index(
  { userId: 1, idempotencyKey: 1 },
  { unique: true, sparse: true }
);

export const RevisionAttempt: Model<IRevisionAttempt> =
  mongoose.models.RevisionAttempt ||
  mongoose.model<IRevisionAttempt>('RevisionAttempt', RevisionAttemptSchema);
