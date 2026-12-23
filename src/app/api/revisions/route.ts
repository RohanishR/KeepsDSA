import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { auth } from '@/auth';
import dbConnect from '@/lib/dbConnect';
import { Problem } from '@/models/Problem';
import { Revision } from '@/models/Revision';
import { RevisionAttempt } from '@/models/RevisionAttempt';
import { submitRevisionSchema } from '@/lib/validations/revision';
import {
  calculateNextRevision,
  normalizeTimezone,
  previewNextIntervals,
  ratingFromLegacyScore,
  RevisionRating,
} from '@/lib/revision-scheduler';
import { getUserRevisionSettings } from '@/lib/revision-service';

// GET: Fetch due revisions for the current user (kept backwards-compatible)
export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await dbConnect();
    const now = new Date();
    const userId = new mongoose.Types.ObjectId(session.user.id);

    const dueRevisions = await Revision.find({
      userId,
      nextRevisionDate: { $lte: now },
    })
      .populate('problemId', 'title slug difficulty tags revisionStatus confidenceLevel')
      .sort({ nextRevisionDate: 1 })
      .lean();

    return NextResponse.json({ revisions: dueRevisions });
  } catch (error) {
    console.error('Error fetching due revisions:', error);
    return NextResponse.json({ error: 'Failed to fetch due revisions' }, { status: 500 });
  }
}

// POST: Save an immutable RevisionAttempt and schedule the next revision
export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const parsed = submitRevisionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid revision payload', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const data = parsed.data;
    await dbConnect();

    const userId = new mongoose.Types.ObjectId(session.user.id);
    const problemId = new mongoose.Types.ObjectId(data.problemId);

    // Enforce user-level ownership on the target problem
    const problem = await Problem.findOne({ _id: problemId, userId });
    if (!problem) {
      return NextResponse.json({ error: 'Problem not found' }, { status: 404 });
    }

    const settings = await getUserRevisionSettings(session.user.id, data.timezone);
    const timeZone = normalizeTimezone(data.timezone || settings.timezone);

    // Determine normalized rating (supports legacy confidenceScore callers)
    const rating: RevisionRating =
      data.rating ?? ratingFromLegacyScore(data.confidenceScore ?? 4);

    // 1. Idempotency check (explicit key)
    if (data.idempotencyKey) {
      const duplicate = await RevisionAttempt.findOne({
        userId,
        idempotencyKey: data.idempotencyKey,
      }).lean();

      if (duplicate) {
        return NextResponse.json({
          success: true,
          deduplicated: true,
          attempt: duplicate,
          problemRevision: {
            revisionStatus: problem.revisionStatus,
            nextRevisionDate: problem.nextRevisionDate,
            lastRevisionDate: problem.lastRevisionDate,
            revisionInterval: problem.revisionInterval,
            revisionCount: problem.revisionCount,
            successfulRevisionCount: problem.successfulRevisionCount,
            failedRevisionCount: problem.failedRevisionCount,
            consecutiveSuccessCount: problem.consecutiveSuccessCount,
            confidenceLevel: problem.confidenceLevel,
            lastRating: problem.lastRating,
          },
        });
      }
    }

    // 2. Short-window duplicate guard (5s) against rapid double submits
    const fiveSecondsAgo = new Date(Date.now() - 5000);
    const recentSame = await RevisionAttempt.findOne({
      userId,
      problemId,
      rating,
      revisionDate: { $gte: fiveSecondsAgo },
    }).lean();

    if (recentSame && !data.idempotencyKey) {
      return NextResponse.json({
        success: true,
        deduplicated: true,
        attempt: recentSame,
        problemRevision: {
          revisionStatus: problem.revisionStatus,
          nextRevisionDate: problem.nextRevisionDate,
          lastRevisionDate: problem.lastRevisionDate,
          revisionInterval: problem.revisionInterval,
          revisionCount: problem.revisionCount,
          successfulRevisionCount: problem.successfulRevisionCount,
          failedRevisionCount: problem.failedRevisionCount,
          consecutiveSuccessCount: problem.consecutiveSuccessCount,
          confidenceLevel: problem.confidenceLevel,
          lastRating: problem.lastRating,
        },
      });
    }

    // Merge current schedule state from Problem + legacy Revision doc
    const existingRevision = await Revision.findOne({ userId, problemId });

    const prevInterval =
      (problem.revisionCount ?? 0) > 0
        ? problem.revisionInterval ?? 0
        : existingRevision?.interval ?? 0;

    const prevEase =
      (problem.revisionCount ?? 0) > 0
        ? problem.revisionEaseFactor ?? 2.5
        : existingRevision?.easeFactor ?? 2.5;

    const prevConsecutive =
      (problem.revisionCount ?? 0) > 0
        ? problem.consecutiveSuccessCount ?? 0
        : existingRevision?.consecutiveSuccessCount ?? 0;

    const prevNextDate = problem.nextRevisionDate ?? existingRevision?.nextRevisionDate ?? null;

    const now = new Date();
    const schedule = calculateNextRevision(
      rating,
      {
        interval: prevInterval,
        easeFactor: prevEase,
        consecutiveSuccessCount: prevConsecutive,
        revisionCount: problem.revisionCount ?? existingRevision?.revisionCount ?? 0,
      },
      settings.scheduleConfig,
      timeZone,
      now
    );

    const solved =
      typeof data.solved === 'boolean'
        ? data.solved
        : rating === 'good' || rating === 'easy';

    // 3. Persist immutable RevisionAttempt record (never overwrite!)
    let attempt;
    try {
      attempt = await RevisionAttempt.create({
        userId,
        problemId,
        idempotencyKey: data.idempotencyKey || undefined,
        revisionDate: now,
        timeSpentSeconds: Math.max(0, Math.round(data.timeSpentSeconds ?? 0)),
        rating,
        confidenceScore: schedule.confidenceScore,
        solved,
        hintsUsed: data.hintsUsed ?? 0,
        notes: data.notes ?? '',
        recalledPattern: data.recalledPattern ?? '',
        recalledApproach: data.recalledApproach ?? '',
        recalledComplexity: data.recalledComplexity ?? '',
        language: data.language || 'Python',
        codeSubmitted: data.codeSubmitted ?? '',
        mode: data.mode || 'blind',
        timeLimitSeconds: data.timeLimitSeconds ?? null,
        previousInterval: prevInterval,
        newInterval: schedule.newInterval,
        previousNextRevisionDate: prevNextDate,
        nextRevisionDate: schedule.nextRevisionDate,
        timezone: timeZone,
      });
    } catch (err: any) {
      // Handle race condition on unique idempotencyKey index
      if (err?.code === 11000 && data.idempotencyKey) {
        const dup = await RevisionAttempt.findOne({
          userId,
          idempotencyKey: data.idempotencyKey,
        }).lean();
        if (dup) {
          return NextResponse.json({ success: true, deduplicated: true, attempt: dup });
        }
      }
      throw err;
    }

    // 4. Update Problem's question-wise revision metadata
    const baseCount = Math.max(problem.revisionCount ?? 0, existingRevision?.revisionCount ?? 0);
    const baseSuccess = Math.max(
      problem.successfulRevisionCount ?? 0,
      existingRevision?.successfulRevisionCount ?? 0
    );
    const baseFail = Math.max(
      problem.failedRevisionCount ?? 0,
      existingRevision?.failedRevisionCount ?? 0
    );

    const nextCount = baseCount + 1;
    const nextSuccess = baseSuccess + (schedule.isSuccess ? 1 : 0);
    const nextFail = baseFail + (schedule.isFailure ? 1 : 0);

    problem.revisionStatus = schedule.storedStatus;
    problem.lastRevisionDate = now;
    problem.nextRevisionDate = schedule.nextRevisionDate;
    problem.revisionInterval = schedule.newInterval;
    problem.revisionEaseFactor = schedule.newEaseFactor;
    problem.revisionCount = nextCount;
    problem.successfulRevisionCount = nextSuccess;
    problem.failedRevisionCount = nextFail;
    problem.consecutiveSuccessCount = schedule.newConsecutiveSuccessCount;
    problem.confidenceLevel = schedule.confidenceScore;
    problem.lastRating = rating;
    await problem.save();

    // 5. Upsert Revision summary doc so mastery-engine & legacy queries stay synced
    let revisionDoc;
    if (existingRevision) {
      existingRevision.confidenceScore = schedule.confidenceScore;
      existingRevision.easeFactor = schedule.newEaseFactor;
      existingRevision.interval = schedule.newInterval;
      existingRevision.revisionCount = nextCount;
      existingRevision.successfulRevisionCount = nextSuccess;
      existingRevision.failedRevisionCount = nextFail;
      existingRevision.consecutiveSuccessCount = schedule.newConsecutiveSuccessCount;
      existingRevision.lastRating = rating;
      existingRevision.revisionStatus = schedule.storedStatus;
      existingRevision.reviewedAt = now;
      existingRevision.nextRevisionDate = schedule.nextRevisionDate;
      revisionDoc = await existingRevision.save();
    } else {
      revisionDoc = await Revision.create({
        userId,
        problemId,
        confidenceScore: schedule.confidenceScore,
        easeFactor: schedule.newEaseFactor,
        interval: schedule.newInterval,
        revisionCount: nextCount,
        successfulRevisionCount: nextSuccess,
        failedRevisionCount: nextFail,
        consecutiveSuccessCount: schedule.newConsecutiveSuccessCount,
        lastRating: rating,
        revisionStatus: schedule.storedStatus,
        reviewedAt: now,
        nextRevisionDate: schedule.nextRevisionDate,
      });
    }

    const nextIntervals = previewNextIntervals(
      {
        interval: schedule.newInterval,
        easeFactor: schedule.newEaseFactor,
        consecutiveSuccessCount: schedule.newConsecutiveSuccessCount,
        revisionCount: nextCount,
      },
      settings.scheduleConfig,
      timeZone
    );

    return NextResponse.json(
      {
        success: true,
        attempt,
        revision: revisionDoc,
        problemRevision: {
          revisionStatus: 'completed',
          lastRevisionDate: now.toISOString(),
          nextRevisionDate: schedule.nextRevisionDate.toISOString(),
          revisionInterval: schedule.newInterval,
          revisionEaseFactor: schedule.newEaseFactor,
          revisionCount: nextCount,
          successfulRevisionCount: nextSuccess,
          failedRevisionCount: nextFail,
          consecutiveSuccessCount: schedule.newConsecutiveSuccessCount,
          confidenceLevel: schedule.confidenceScore,
          lastRating: rating,
          nextIntervals,
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('Error submitting revision:', error);
    if (error?.name === 'ZodError') {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Failed to submit revision' }, { status: 500 });
  }
}
