import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IRevision extends Document {
  userId: mongoose.Types.ObjectId;
  problemId: mongoose.Types.ObjectId;
  confidenceScore: number; // 1 to 5
  easeFactor: number; // SM-2 ease factor
  interval: number; // interval in days
  revisionCount: number;
  successfulRevisionCount: number;
  failedRevisionCount: number;
  consecutiveSuccessCount: number;
  lastRating?: 'again' | 'hard' | 'good' | 'easy' | null;
  revisionStatus?: 'new' | 'due' | 'overdue' | 'completed' | 'upcoming' | 'mastered';
  reviewedAt: Date;
  nextRevisionDate: Date;
  createdAt: Date;
  updatedAt: Date;
}

const RevisionSchema = new Schema<IRevision>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    problemId: { type: Schema.Types.ObjectId, ref: 'Problem', required: true },
    confidenceScore: { type: Number, required: true, min: 1, max: 5 },
    easeFactor: { type: Number, default: 2.5 },
    interval: { type: Number, default: 0 },
    revisionCount: { type: Number, default: 1 },
    successfulRevisionCount: { type: Number, default: 0 },
    failedRevisionCount: { type: Number, default: 0 },
    consecutiveSuccessCount: { type: Number, default: 0 },
    lastRating: {
      type: String,
      enum: ['again', 'hard', 'good', 'easy', null],
      default: null,
    },
    revisionStatus: {
      type: String,
      enum: ['new', 'due', 'overdue', 'completed', 'upcoming', 'mastered'],
      default: 'upcoming',
    },
    reviewedAt: { type: Date, default: Date.now },
    nextRevisionDate: { type: Date, required: true },
  },
  { timestamps: true }
);

// Indexes
RevisionSchema.index({ userId: 1, nextRevisionDate: 1 });
RevisionSchema.index({ problemId: 1, userId: 1 });

export const Revision: Model<IRevision> =
  mongoose.models.Revision || mongoose.model<IRevision>('Revision', RevisionSchema);
