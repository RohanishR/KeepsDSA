import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getRevisionSessionQueue } from '@/lib/revision-service';

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const limitRaw = parseInt(searchParams.get('limit') || '20', 10);
    const data = await getRevisionSessionQueue(session.user.id, {
      mode: searchParams.get('mode') || 'blind',
      topic: searchParams.get('topic') || undefined,
      slug: searchParams.get('slug') || undefined,
      problemId: searchParams.get('problemId') || undefined,
      limit: Number.isNaN(limitRaw) ? 20 : limitRaw,
      timezone: searchParams.get('tz') || undefined,
    });

    return NextResponse.json(data);
  } catch (error) {
    console.error('Revision session API error:', error);
    return NextResponse.json({ error: 'Failed to load revision session' }, { status: 500 });
  }
}
