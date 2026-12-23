import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IUser extends Document {
  name: string;
  email: string;
  password?: string;
  image?: string;
  provider?: string;
  username?: string;
  privacySettings?: {
    isProfilePublic: boolean;
    showStats: boolean;
    showSolutions: boolean;
    showNotes: boolean;
  };
  revisionSettings?: {
    timezone: string;
    remindersEnabled: boolean;
    showOverdueBanner: boolean;
    maxDailyReminders: number;
    dailyGoal: number;
    defaultTimedMinutes: number;
    scheduleConfig: {
      againDays: number;
      hardDays: number;
      goodDays: number;
      easyDays: number;
      progressionDays: number[];
      easyMultiplier: number;
      hardMultiplier: number;
      maxIntervalDays: number;
    };
  };
  emailVerified?: Date | null;
  accounts?: any[];
  sessions?: any[];
  extensionToken?: string;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String },
    image: { type: String },
    provider: { type: String, default: 'credentials' },
    username: { type: String, unique: true, sparse: true },
    privacySettings: {
      isProfilePublic: { type: Boolean, default: false },
      showStats: { type: Boolean, default: true },
      showSolutions: { type: Boolean, default: true },
      showNotes: { type: Boolean, default: true },
    },
    revisionSettings: {
      timezone: { type: String, default: 'UTC' },
      remindersEnabled: { type: Boolean, default: true },
      showOverdueBanner: { type: Boolean, default: true },
      maxDailyReminders: { type: Number, default: 2, min: 0, max: 10 },
      dailyGoal: { type: Number, default: 5, min: 1, max: 50 },
      defaultTimedMinutes: { type: Number, default: 25, min: 5, max: 120 },
      scheduleConfig: {
        againDays: { type: Number, default: 1, min: 1, max: 30 },
        hardDays: { type: Number, default: 3, min: 1, max: 60 },
        goodDays: { type: Number, default: 7, min: 1, max: 120 },
        easyDays: { type: Number, default: 14, min: 1, max: 180 },
        progressionDays: { type: [Number], default: [7, 14, 30, 60] },
        easyMultiplier: { type: Number, default: 1.5, min: 1.1, max: 4 },
        hardMultiplier: { type: Number, default: 1.2, min: 1, max: 3 },
        maxIntervalDays: { type: Number, default: 180, min: 14, max: 730 },
      },
    },
    emailVerified: { type: Date, default: null },
    accounts: [{ type: Schema.Types.Mixed }],
    sessions: [{ type: Schema.Types.Mixed }],
    extensionToken: { type: String, unique: true, sparse: true },
  },
  { timestamps: true }
);

export const User: Model<IUser> =
  mongoose.models.User || mongoose.model<IUser>('User', UserSchema);
