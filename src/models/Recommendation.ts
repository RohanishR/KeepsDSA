import mongoose, { Schema, Document, Model } from 'mongoose';

export type RecommendationType = 'WEAK_TOPIC' | 'MISSING_PATTERN' | 'NEXT_PROBLEM';

export interface IRecommendation extends Document {
  userId: mongoose.Types.ObjectId;
  type: RecommendationType;
  targetId: mongoose.Types.ObjectId;
  reason: string;
  score: number;
  createdAt: Date;
  updatedAt: Date;
}

const RecommendationSchema = new Schema<IRecommendation>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['WEAK_TOPIC', 'MISSING_PATTERN', 'NEXT_PROBLEM'], required: true },
    targetId: { type: Schema.Types.ObjectId, required: true }, // Refers to Topic, Pattern, or Problem depending on type
    reason: { type: String, required: true },
    score: { type: Number, required: true }, // Higher score = stronger recommendation
  },
  { timestamps: true }
);

RecommendationSchema.index({ userId: 1, type: 1 });
RecommendationSchema.index({ userId: 1, score: -1 });

export const Recommendation: Model<IRecommendation> =
  mongoose.models.Recommendation || mongoose.model<IRecommendation>('Recommendation', RecommendationSchema);
