import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import dbConnect from '@/lib/dbConnect';
import { Pattern } from '@/models/Pattern';
import { UserMastery } from '@/models/UserMastery';
import { DEFAULT_PATTERNS, seedPatterns } from '@/lib/pattern-detector';

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await dbConnect();
    
    // Ensure patterns exist
    await seedPatterns();

    const patterns = await Pattern.find().lean();
    const masteries = await UserMastery.find({ userId: session.user.id }).lean();

    const masteryMap = new Map();
    masteries.forEach(m => {
      if (m.patternId) masteryMap.set(m.patternId.toString(), m);
    });

    const result = patterns.map((p: any) => {
      const mastery = masteryMap.get(p._id.toString());
      return {
        _id: p._id,
        name: p.name,
        slug: p.slug,
        relatedTags: p.relatedTags,
        masteryScore: mastery?.masteryScore || 0,
        totalSolved: mastery?.totalSolved || 0,
      };
    });

    return NextResponse.json({ patterns: result });
  } catch (error) {
    console.error('Error fetching patterns:', error);
    return NextResponse.json({ error: 'Failed to fetch patterns' }, { status: 500 });
  }
}
