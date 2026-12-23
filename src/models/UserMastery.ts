import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IUserMastery extends Document {
  userId: mongoose.Types.ObjectId;
  patternId?: mongoose.Types.ObjectId;
  topicId?: mongoose.Types.ObjectId;
  masteryScore: number;
  totalSolved: number;
  averageConfidence: number;
  lastPracticedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const UserMasterySchema = new Schema<IUserMastery>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    patternId: { type: Schema.Types.ObjectId, ref: 'Pattern' },
    topicId: { type: Schema.Types.ObjectId, ref: 'Topic' },
    masteryScore: { type: Number, default: 0 },
    totalSolved: { type: Number, default: 0 },
    averageConfidence: { type: Number, default: 0 },
    lastPracticedAt: { type: Date },
  },
  { timestamps: true }
);

UserMasterySchema.index({ userId: 1, patternId: 1 }, { unique: true, sparse: true });
UserMasterySchema.index({ userId: 1, topicId: 1 }, { unique: true, sparse: true });
UserMasterySchema.index({ userId: 1, masteryScore: 1 });

export const UserMastery: Model<IUserMastery> =
  mongoose.models.UserMastery || mongoose.model<IUserMastery>('UserMastery', UserMasterySchema);
