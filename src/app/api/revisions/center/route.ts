import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getRevisionOverview } from '@/lib/revision-service';

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const overview = await getRevisionOverview(session.user.id, {
      topic: searchParams.get('topic') || undefined,
      difficulty: searchParams.get('difficulty') || undefined,
      status: searchParams.get('status') || undefined,
      confidence: searchParams.get('confidence') || undefined,
      dueDate: searchParams.get('dueDate') || undefined,
      search: searchParams.get('search') || undefined,
      sort: searchParams.get('sort') || undefined,
      timezone: searchParams.get('tz') || undefined,
    });

    return NextResponse.json(overview);
  } catch (error) {
    console.error('Revision Center API error:', error);
    return NextResponse.json({ error: 'Failed to load revision center' }, { status: 500 });
  }
}
