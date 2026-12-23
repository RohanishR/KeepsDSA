import { UserMastery } from '@/models/UserMastery';
import { Problem } from '@/models/Problem';
import { Revision } from '@/models/Revision';
import dbConnect from '@/lib/dbConnect';
import mongoose from 'mongoose';

/**
 * Calculates or recalculates the mastery score for a user's pattern or topic.
 * Formula:
 * - Solved Count Weight: 30% (cap at 20 solved)
 * - Average Confidence Weight: 40% (1-5 scale mapped to 0-100)
 * - Revision Recency/Frequency Weight: 30%
 */
export async function calculateMastery(
  userId: string | mongoose.Types.ObjectId,
  patternId?: string | mongoose.Types.ObjectId,
  topicId?: string | mongoose.Types.ObjectId
) {
  await dbConnect();
  
  if (!patternId && !topicId) {
    throw new Error('Must provide either patternId or topicId');
  }

  // 1. Get all problems related to this pattern or topic that the user has solved
  const query: any = { userId };
  if (patternId) {
    query.$or = [{ patterns: patternId }, { patternOverrides: patternId }];
  } else if (topicId) {
    // Assuming topicId corresponds to specific tags (we'll implement topic mapping later if needed)
    // For now we'll support pattern-based mastery primarily.
  }

  const problems = await Problem.find(query);
  const totalSolved = problems.length;
  
  if (totalSolved === 0) {
    // If no problems solved, update or create mastery with 0
    await updateOrCreateMastery(userId, patternId, topicId, 0, 0, 0, null);
    return 0;
  }

  // 2. Get revision data for these problems
  const problemIds = problems.map(p => p._id);
  const revisions = await Revision.find({
    userId,
    problemId: { $in: problemIds }
  });

  // Calculate Average Confidence
  let totalConfidence = 0;
  let latestRevisionDate: Date | null = null;
  let totalRevisions = 0;

  for (const rev of revisions) {
    totalConfidence += rev.confidenceScore;
    totalRevisions += rev.revisionCount;
    if (!latestRevisionDate || rev.reviewedAt > latestRevisionDate) {
      latestRevisionDate = rev.reviewedAt;
    }
  }

  const averageConfidence = revisions.length > 0 ? totalConfidence / revisions.length : 0;
  
  // Calculate Mastery Score
  // Max score is 100
  
  // Solved Score (Max 30)
  const solvedScore = Math.min((totalSolved / 15) * 30, 30); // Cap at 15 problems for full score
  
  // Confidence Score (Max 40)
  // Scale 1-5 to 0-40 (0 is 1, 40 is 5)
  const confidenceScore = averageConfidence > 0 
    ? ((averageConfidence - 1) / 4) * 40 
    : 0;

  // Recency/Revision Score (Max 30)
  let recencyScore = 0;
  if (totalRevisions > 0 && latestRevisionDate) {
    const daysSinceLastRevision = (new Date().getTime() - latestRevisionDate.getTime()) / (1000 * 3600 * 24);
    // If reviewed within last 7 days = full 30, penalty drops linearly until 30 days
    const decay = Math.max(0, 1 - (daysSinceLastRevision / 30));
    recencyScore = 30 * decay;
  }

  const masteryScore = Math.round(solvedScore + confidenceScore + recencyScore);

  await updateOrCreateMastery(
    userId, 
    patternId, 
    topicId, 
    masteryScore, 
    totalSolved, 
    averageConfidence, 
    latestRevisionDate
  );

  return masteryScore;
}

async function updateOrCreateMastery(
  userId: any,
  patternId: any,
  topicId: any,
  masteryScore: number,
  totalSolved: number,
  averageConfidence: number,
  lastPracticedAt: Date | null
) {
  const query: any = { userId };
  if (patternId) query.patternId = patternId;
  if (topicId) query.topicId = topicId;

  await UserMastery.findOneAndUpdate(
    query,
    {
      $set: {
        masteryScore,
        totalSolved,
        averageConfidence,
        lastPracticedAt
      }
    },
    { upsert: true, new: true }
  );
}
