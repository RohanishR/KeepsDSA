import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import dbConnect from '@/lib/dbConnect';
import { User } from '@/models/User';
import { revisionSettingsSchema } from '@/lib/validations/revision';
import {
  normalizeRevisionSettings,
  normalizeScheduleConfig,
  normalizeTimezone,
} from '@/lib/revision-scheduler';
import { getUserRevisionSettings } from '@/lib/revision-service';

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const settings = await getUserRevisionSettings(session.user.id);
    return NextResponse.json({ settings });
  } catch (error) {
    console.error('Revision settings GET error:', error);
    return NextResponse.json({ error: 'Failed to fetch revision settings' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const parsed = revisionSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid settings payload', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    await dbConnect();
    const existing = await getUserRevisionSettings(session.user.id);
    const input = parsed.data;

    const merged = normalizeRevisionSettings({
      timezone: input.timezone ? normalizeTimezone(input.timezone) : existing.timezone,
      remindersEnabled: input.remindersEnabled ?? existing.remindersEnabled,
      showOverdueBanner: input.showOverdueBanner ?? existing.showOverdueBanner,
      maxDailyReminders: input.maxDailyReminders ?? existing.maxDailyReminders,
      dailyGoal: input.dailyGoal ?? existing.dailyGoal,
      defaultTimedMinutes: input.defaultTimedMinutes ?? existing.defaultTimedMinutes,
      scheduleConfig: normalizeScheduleConfig({
        ...existing.scheduleConfig,
        ...(input.scheduleConfig || {}),
      }),
    });

    await User.findByIdAndUpdate(session.user.id, {
      $set: { revisionSettings: merged },
    });

    return NextResponse.json({ success: true, settings: merged });
  } catch (error) {
    console.error('Revision settings PUT error:', error);
    return NextResponse.json({ error: 'Failed to update revision settings' }, { status: 500 });
  }
}
