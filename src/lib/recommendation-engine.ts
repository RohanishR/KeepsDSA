import { UserMastery } from '@/models/UserMastery';
import { Recommendation } from '@/models/Recommendation';
import { Pattern } from '@/models/Pattern';
import dbConnect from '@/lib/dbConnect';
import mongoose from 'mongoose';

/**
 * Generates recommendations based on user mastery scores.
 * Recommends WEAK_TOPIC/MISSING_PATTERN.
 */
export async function generateRecommendations(userId: string | mongoose.Types.ObjectId) {
  await dbConnect();

  // Clear existing recommendations
  await Recommendation.deleteMany({ userId });

  // Get all user masteries
  const masteries = await UserMastery.find({ userId }).populate('patternId');
  const patterns = await Pattern.find();

  // Find patterns the user has never solved (Missing Patterns)
  const solvedPatternIds = new Set(
    masteries
      .filter(m => m.patternId && m.totalSolved > 0)
      .map(m => m.patternId?.toString())
  );

  const missingPatterns = patterns.filter(p => !solvedPatternIds.has(p._id.toString()));

  // Add recommendations for missing patterns (max 3)
  for (let i = 0; i < Math.min(3, missingPatterns.length); i++) {
    await Recommendation.create({
      userId,
      type: 'MISSING_PATTERN',
      targetId: missingPatterns[i]._id,
      reason: `You haven't solved any problems related to ${missingPatterns[i].name}.`,
      score: 80, // High priority to discover new patterns
    });
  }

  // Find weak patterns (Mastery < 50)
  const weakMasteries = masteries
    .filter(m => m.masteryScore < 50 && m.totalSolved > 0)
    .sort((a, b) => a.masteryScore - b.masteryScore);

  for (let i = 0; i < Math.min(3, weakMasteries.length); i++) {
    const m = weakMasteries[i];
    const patternName = (m.patternId as any)?.name || 'Unknown Pattern';
    
    await Recommendation.create({
      userId,
      type: 'WEAK_TOPIC',
      targetId: m.patternId,
      reason: `Your mastery in ${patternName} is low (${m.masteryScore}%). Practice more to improve.`,
      score: 100 - m.masteryScore, // The lower the mastery, the higher the score
    });
  }
}
