'use client';

import React, { useState, useEffect } from 'react';
import { RevisionSettings, DEFAULT_REVISION_SETTINGS } from '@/lib/revision-scheduler';
import { getBrowserTimezone } from './RevisionBadges';

interface RevisionSettingsPanelProps {
  onSaved?: (settings: RevisionSettings) => void;
  compact?: boolean;
}

const COMMON_TIMEZONES = [
  'UTC',
  'Asia/Kolkata',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Paris',
  'Asia/Tokyo',
  'Asia/Singapore',
  'Australia/Sydney',
];

export default function RevisionSettingsPanel({ onSaved, compact = false }: RevisionSettingsPanelProps) {
  const [settings, setSettings] = useState<RevisionSettings>(DEFAULT_REVISION_SETTINGS);
  const [progressionInput, setProgressionInput] = useState('7, 14, 30, 60');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch('/api/revisions/settings');
        const data = await res.json();
        if (res.ok && data.settings) {
          setSettings(data.settings);
          setProgressionInput((data.settings.scheduleConfig?.progressionDays || [7, 14, 30, 60]).join(', '));
        }
      } catch {
        setStatus({ type: 'error', text: 'Failed to load revision preferences.' });
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const timezoneOptions = React.useMemo(() => {
    const browserTz = getBrowserTimezone();
    const list = new Set([...COMMON_TIMEZONES, browserTz, settings.timezone]);
    return Array.from(list).sort();
  }, [settings.timezone]);

  const handleSave = async () => {
    setSaving(true);
    setStatus(null);
    try {
      const parsedProgression = progressionInput
        .split(',')
        .map((s) => Math.max(1, Math.min(365, Math.round(Number(s.trim())))))
        .filter((n) => !Number.isNaN(n) && n > 0);

      const payload: RevisionSettings = {
        ...settings,
        scheduleConfig: {
          ...settings.scheduleConfig,
          progressionDays:
            parsedProgression.length > 0 ? parsedProgression : [7, 14, 30, 60],
        },
      };

      const res = await fetch('/api/revisions/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save preferences');

      setSettings(data.settings);
      setProgressionInput(data.settings.scheduleConfig.progressionDays.join(', '));
      setStatus({ type: 'success', text: 'Revision preferences saved!' });
      onSaved?.(data.settings);
    } catch (err: any) {
      setStatus({ type: 'error', text: err.message || 'Could not save preferences.' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="py-10 flex items-center justify-center text-muted-foreground gap-2 text-sm">
        <span className="material-symbols-outlined animate-spin text-primary">progress_activity</span>
        Loading preferences...
      </div>
    );
  }

  return (
    <div className={`space-y-6 ${compact ? '' : 'max-w-3xl'}`}>
      {status && (
        <div
          className={`px-4 py-3 rounded-xl border text-sm font-medium flex items-center gap-2 ${
            status.type === 'success'
              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
              : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
          }`}
        >
          <span className="material-symbols-outlined text-[18px]">
            {status.type === 'success' ? 'check_circle' : 'error'}
          </span>
          {status.text}
        </div>
      )}

      {/* Reminder Preferences */}
      <div className="bg-card border border-border/40 rounded-2xl p-5 space-y-4">
        <h3 className="text-base font-bold text-foreground flex items-center gap-2">
          <span className="material-symbols-outlined text-primary text-[20px]">notifications</span>
          Reminder Preferences
        </h3>

        <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-background/60 border border-border/25">
          <div>
            <p className="text-sm font-semibold text-foreground">Enable In-App Reminders</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Show a subtle reminder badge in the navbar when questions are due or overdue.
            </p>
          </div>
          <label className="switch shrink-0">
            <input
              type="checkbox"
              checked={settings.remindersEnabled}
              onChange={(e) =>
                setSettings((s) => ({ ...s, remindersEnabled: e.target.checked }))
              }
            />
            <span className="slider" />
          </label>
        </div>

        <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-background/60 border border-border/25">
          <div>
            <p className="text-sm font-semibold text-foreground">Highlight Overdue Questions</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Surface overdue problems inside your reminder dropdown and dashboard summary.
            </p>
          </div>
          <label className="switch shrink-0">
            <input
              type="checkbox"
              checked={settings.showOverdueBanner}
              onChange={(e) =>
                setSettings((s) => ({ ...s, showOverdueBanner: e.target.checked }))
              }
            />
            <span className="slider" />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
              Timezone
            </label>
            <select
              value={settings.timezone}
              onChange={(e) => setSettings((s) => ({ ...s, timezone: e.target.value }))}
              className="w-full bg-background border border-border/40 rounded-lg px-3 py-2 text-xs text-foreground focus:outline-none focus:border-primary"
            >
              {timezoneOptions.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
              Max Reminders Shown
            </label>
            <input
              type="number"
              min={0}
              max={10}
              value={settings.maxDailyReminders}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  maxDailyReminders: Number(e.target.value),
                }))
              }
              className="w-full bg-background border border-border/40 rounded-lg px-3 py-2 text-xs font-mono text-foreground focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
              Daily Goal (Questions)
            </label>
            <input
              type="number"
              min={1}
              max={50}
              value={settings.dailyGoal}
              onChange={(e) =>
                setSettings((s) => ({ ...s, dailyGoal: Number(e.target.value) }))
              }
              className="w-full bg-background border border-border/40 rounded-lg px-3 py-2 text-xs font-mono text-foreground focus:outline-none focus:border-primary"
            />
          </div>
        </div>
      </div>

      {/* Spaced Repetition Schedule Configuration */}
      <div className="bg-card border border-border/40 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-foreground flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-[20px]">tune</span>
            Spaced Repetition Schedule
          </h3>
          <button
            type="button"
            onClick={() => {
              setSettings((s) => ({
                ...s,
                scheduleConfig: DEFAULT_REVISION_SETTINGS.scheduleConfig,
              }));
              setProgressionInput('7, 14, 30, 60');
            }}
            className="no-btn-sweep text-xs text-muted-foreground hover:text-primary transition-colors"
          >
            Reset Defaults
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {(
            [
              { key: 'againDays', label: 'Again (days)', color: 'text-rose-400' },
              { key: 'hardDays', label: 'Hard (days)', color: 'text-amber-400' },
              { key: 'goodDays', label: 'Good (days)', color: 'text-blue-400' },
              { key: 'easyDays', label: 'Easy (days)', color: 'text-emerald-400' },
            ] as const
          ).map((field) => (
            <div key={field.key}>
              <label className={`block text-[11px] font-bold uppercase tracking-wider mb-1.5 ${field.color}`}>
                {field.label}
              </label>
              <input
                type="number"
                min={1}
                max={180}
                value={settings.scheduleConfig[field.key]}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    scheduleConfig: {
                      ...s.scheduleConfig,
                      [field.key]: Math.max(1, Number(e.target.value)),
                    },
                  }))
                }
                className="w-full bg-background border border-border/40 rounded-lg px-3 py-2 text-sm font-mono text-foreground focus:outline-none focus:border-primary"
              />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
              Consecutive Success Progression (days, comma-separated)
            </label>
            <input
              type="text"
              value={progressionInput}
              onChange={(e) => setProgressionInput(e.target.value)}
              placeholder="7, 14, 30, 60"
              className="w-full bg-background border border-border/40 rounded-lg px-3 py-2 text-xs font-mono text-foreground focus:outline-none focus:border-primary"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
              Default Timed Limit (min)
            </label>
            <input
              type="number"
              min={5}
              max={120}
              value={settings.defaultTimedMinutes}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  defaultTimedMinutes: Math.max(5, Number(e.target.value)),
                }))
              }
              className="w-full bg-background border border-border/40 rounded-lg px-3 py-2 text-xs font-mono text-foreground focus:outline-none focus:border-primary"
            />
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="no-btn-sweep inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:opacity-90 transition-opacity disabled:opacity-50"
        >
          <span className={`material-symbols-outlined text-[18px] ${saving ? 'animate-spin' : ''}`}>
            {saving ? 'progress_activity' : 'save'}
          </span>
          {saving ? 'Saving...' : 'Save Preferences'}
        </button>
      </div>
    </div>
  );
}
