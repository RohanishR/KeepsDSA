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
    const tz = searchParams.get('tz') || undefined;
    const overview = await getRevisionOverview(session.user.id, { timezone: tz });

    const { settings, summary, problems, todayKey } = overview;

    if (!settings.remindersEnabled) {
      return NextResponse.json({
        enabled: false,
        overdueCount: 0,
        dueTodayCount: 0,
        actionableTodayCount: 0,
        completedTodayCount: summary.completedTodayCount,
        dailyGoal: settings.dailyGoal,
        todayKey,
        items: [],
      });
    }

    const overdue = problems.filter((p) => p.revisionStatus === 'overdue');
    const dueToday = problems.filter(
      (p) => p.revisionStatus === 'due' || p.revisionStatus === 'new'
    );

    const maxItems = Math.max(0, settings.maxDailyReminders);
    const highlighted = [
      ...(settings.showOverdueBanner ? overdue : []),
      ...dueToday,
    ].slice(0, maxItems);

    return NextResponse.json({
      enabled: true,
      showOverdueBanner: settings.showOverdueBanner,
      maxDailyReminders: settings.maxDailyReminders,
      overdueCount: summary.overdueCount,
      dueTodayCount: summary.dueTodayCount,
      actionableTodayCount: summary.actionableTodayCount,
      completedTodayCount: summary.completedTodayCount,
      dailyGoal: settings.dailyGoal,
      currentStreak: summary.currentStreak,
      todayKey,
      items: highlighted.map((p) => ({
        _id: p._id,
        slug: p.slug,
        title: p.title,
        difficulty: p.difficulty,
        revisionStatus: p.revisionStatus,
        nextRevisionDate: p.nextRevisionDate,
      })),
    });
  } catch (error) {
    console.error('Revision reminders API error:', error);
    return NextResponse.json({ error: 'Failed to load reminders' }, { status: 500 });
  }
}
