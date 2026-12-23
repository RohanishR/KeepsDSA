import React, { Suspense } from 'react';
import RevisionCenterClient from '@/components/revision/RevisionCenterClient';

export const metadata = {
  title: 'Revision Center',
  description: 'Spaced repetition Revision Center with blind recall, calendar, analytics, and adaptive scheduling.',
};

export default function RevisionPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center py-20 text-muted-foreground gap-2 text-sm">
          <span className="material-symbols-outlined animate-spin text-primary">progress_activity</span>
          Loading Revision Center...
        </div>
      }
    >
      <RevisionCenterClient />
    </Suspense>
  );
}
