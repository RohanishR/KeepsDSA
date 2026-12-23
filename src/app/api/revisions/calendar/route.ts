import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getRevisionCalendarData } from '@/lib/revision-service';

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const now = new Date();
    const year = parseInt(searchParams.get('year') || String(now.getFullYear()), 10);
    const month = parseInt(searchParams.get('month') || String(now.getMonth() + 1), 10);

    if (
      Number.isNaN(year) ||
      year < 2000 ||
      year > 2100 ||
      Number.isNaN(month) ||
      month < 1 ||
      month > 12
    ) {
      return NextResponse.json({ error: 'Invalid year or month' }, { status: 400 });
    }

    const data = await getRevisionCalendarData(
      session.user.id,
      year,
      month,
      searchParams.get('tz') || undefined
    );

    return NextResponse.json(data);
  } catch (error) {
    console.error('Revision calendar API error:', error);
    return NextResponse.json({ error: 'Failed to load revision calendar' }, { status: 500 });
  }
}
