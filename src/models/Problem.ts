import mongoose, { Schema, Document, Model } from 'mongoose';

export type Difficulty = 'Easy' | 'Medium' | 'Hard';
export type Source = 'Manual' | 'LeetCode';
export type RevisionStatus = 'new' | 'due' | 'overdue' | 'completed' | 'upcoming' | 'mastered';
export type RevisionRating = 'again' | 'hard' | 'good' | 'easy';

export interface IProblem extends Document {
  userId: mongoose.Types.ObjectId;
  title: string;
  slug: string;
  difficulty: Difficulty;
  tags: string[];
  companies: string[];
  leetcodeUrl?: string;
  description?: string;
  examples?: string;
  constraints?: string;
  leetcodeId?: string;
  source: Source;
  importedAt?: Date;
  hints?: string[];
  isBookmarked?: boolean;
  // Question-wise Spaced Repetition Revision Fields
  revisionStatus: RevisionStatus;
  nextRevisionDate?: Date | null;
  lastRevisionDate?: Date | null;
  revisionInterval: number;
  revisionEaseFactor: number;
  revisionCount: number;
  successfulRevisionCount: number;
  failedRevisionCount: number;
  consecutiveSuccessCount: number;
  confidenceLevel: number; // 0 = unrated, 1-5 scale (Again=1, Hard=3, Good=4, Easy=5)
  lastRating?: RevisionRating | null;
  createdAt: Date;
  updatedAt: Date;
}

const ProblemSchema = new Schema<IProblem>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true },
    slug: { type: String, required: true },
    difficulty: { type: String, enum: ['Easy', 'Medium', 'Hard'], default: 'Medium' },
    tags: [{ type: String }],
    companies: [{ type: String }],
    leetcodeUrl: { type: String },
    description: { type: String },
    examples: { type: String },
    constraints: { type: String },
    leetcodeId: { type: String },
    source: { type: String, enum: ['Manual', 'LeetCode'], default: 'Manual' },
    importedAt: { type: Date },
    hints: [{ type: String }],
    isBookmarked: { type: Boolean, default: false },
    // Question-wise Spaced Repetition Revision Fields
    revisionStatus: {
      type: String,
      enum: ['new', 'due', 'overdue', 'completed', 'upcoming', 'mastered'],
      default: 'new',
    },
    nextRevisionDate: { type: Date, default: Date.now },
    lastRevisionDate: { type: Date, default: null },
    revisionInterval: { type: Number, default: 0 },
    revisionEaseFactor: { type: Number, default: 2.5 },
    revisionCount: { type: Number, default: 0 },
    successfulRevisionCount: { type: Number, default: 0 },
    failedRevisionCount: { type: Number, default: 0 },
    consecutiveSuccessCount: { type: Number, default: 0 },
    confidenceLevel: { type: Number, default: 0, min: 0, max: 5 },
    lastRating: {
      type: String,
      enum: ['again', 'hard', 'good', 'easy', null],
      default: null,
    },
  },
  { timestamps: true }
);

// Indexes for fast querying and uniqueness
ProblemSchema.index({ userId: 1, slug: 1 }, { unique: true });
ProblemSchema.index({ userId: 1, tags: 1 });
ProblemSchema.index({ userId: 1, difficulty: 1 });
ProblemSchema.index({ userId: 1, nextRevisionDate: 1 });
ProblemSchema.index({ userId: 1, revisionStatus: 1 });
ProblemSchema.index({ userId: 1, confidenceLevel: 1 });
ProblemSchema.index({ userId: 1, failedRevisionCount: -1 });

export const Problem: Model<IProblem> =
  mongoose.models.Problem || mongoose.model<IProblem>('Problem', ProblemSchema);
