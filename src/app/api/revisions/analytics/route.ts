import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getRevisionAnalytics } from '@/lib/revision-service';

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const analytics = await getRevisionAnalytics(
      session.user.id,
      searchParams.get('tz') || undefined
    );

    return NextResponse.json(analytics);
  } catch (error) {
    console.error('Revision analytics API error:', error);
    return NextResponse.json({ error: 'Failed to load revision analytics' }, { status: 500 });
  }
}
