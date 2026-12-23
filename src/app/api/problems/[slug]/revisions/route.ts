import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getProblemRevisionDetail } from '@/lib/revision-service';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { slug } = await params;
    const { searchParams } = new URL(req.url);
    const tz = searchParams.get('tz') || undefined;

    const detail = await getProblemRevisionDetail(session.user.id, slug, tz);
    if (!detail) {
      return NextResponse.json({ error: 'Problem not found' }, { status: 404 });
    }

    return NextResponse.json(detail);
  } catch (error) {
    console.error('Problem revision detail GET error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch problem revision history' },
      { status: 500 }
    );
  }
}
