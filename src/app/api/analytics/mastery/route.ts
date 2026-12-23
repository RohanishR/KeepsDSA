import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import dbConnect from '@/lib/dbConnect';
import { UserMastery } from '@/models/UserMastery';
import { Pattern } from '@/models/Pattern';
import { Problem } from '@/models/Problem';

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await dbConnect();

    const masteries = await UserMastery.find({ userId: session.user.id })
      .populate('patternId')
      .lean();

    const totalProblems = await Problem.countDocuments({ userId: session.user.id });

    // Format the response
    const formattedMasteries = masteries.map((m: any) => ({
      _id: m._id,
      patternName: m.patternId?.name || 'Unknown',
      patternSlug: m.patternId?.slug || 'unknown',
      masteryScore: m.masteryScore,
      totalSolved: m.totalSolved,
      averageConfidence: m.averageConfidence,
      lastPracticedAt: m.lastPracticedAt
    }));

    return NextResponse.json({
      totalSolved: totalProblems,
      masteries: formattedMasteries,
    });
  } catch (error) {
    console.error('Error fetching mastery analytics:', error);
    return NextResponse.json({ error: 'Failed to fetch analytics' }, { status: 500 });
  }
}
