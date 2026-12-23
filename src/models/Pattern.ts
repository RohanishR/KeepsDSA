import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IPattern extends Document {
  name: string;
  slug: string;
  description?: string;
  relatedTags: string[];
  createdAt: Date;
  updatedAt: Date;
}

const PatternSchema = new Schema<IPattern>(
  {
    name: { type: String, required: true },
    slug: { type: String, required: true, unique: true },
    description: { type: String },
    relatedTags: [{ type: String }],
  },
  { timestamps: true }
);

PatternSchema.index({ slug: 1 });

export const Pattern: Model<IPattern> =
  mongoose.models.Pattern || mongoose.model<IPattern>('Pattern', PatternSchema);
