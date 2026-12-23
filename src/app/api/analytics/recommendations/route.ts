import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import dbConnect from '@/lib/dbConnect';
import { Recommendation } from '@/models/Recommendation';
import { Pattern } from '@/models/Pattern';
import { generateRecommendations } from '@/lib/recommendation-engine';

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await dbConnect();

    // Trigger calculation dynamically for now (in production, run via cron or after solving a problem)
    await generateRecommendations(session.user.id);

    const recommendations = await Recommendation.find({ userId: session.user.id })
      .populate({ path: 'targetId', model: 'Pattern' }) // Target is usually a pattern for now
      .sort({ score: -1 })
      .lean();

    const formattedRecs = recommendations.map((r: any) => ({
      _id: r._id,
      type: r.type,
      targetName: r.targetId?.name || 'Unknown',
      targetSlug: r.targetId?.slug || 'unknown',
      reason: r.reason,
      score: r.score
    }));

    return NextResponse.json({
      recommendations: formattedRecs
    });
  } catch (error) {
    console.error('Error fetching recommendations:', error);
    return NextResponse.json({ error: 'Failed to fetch recommendations' }, { status: 500 });
  }
}
