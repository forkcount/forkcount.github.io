import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle2,
  XCircle,
  Loader2,
  RefreshCw,
  ArrowLeft,
  ShieldCheck,
  Activity
} from 'lucide-react';
import { supabase } from '../services/supabase.js';
import { useApp } from '../context/AppContext.js';
import { formatLocalDate } from '../utils/dateUtils.js';

interface SystemHealthCheckPageProps {
  onBack: () => void;
}

type CheckStatus = 'running' | 'pass' | 'fail';

interface HealthCheckResult {
  id: 'supabase_connection' | 'profile_read' | 'diary_write_delete';
  title: string;
  description: string;
  status: CheckStatus;
  latencyMs?: number;
  detail?: string;
  errorMessage?: string;
}

const isUuid = (val: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

export const SystemHealthCheckPage: React.FC<SystemHealthCheckPageProps> = ({ onBack }) => {
  const { isDev, userId, profile, showErrorToast } = useApp();
  const [checks, setChecks] = useState<HealthCheckResult[]>([
    {
      id: 'supabase_connection',
      title: 'Supabase Connection Alive',
      description: 'Verifies active client connection and REST query latency against public.food_cache.',
      status: 'running'
    },
    {
      id: 'profile_read',
      title: 'Read Current User Profile',
      description: 'Reads the signed-in user row from public.profiles via Supabase RLS.',
      status: 'running'
    },
    {
      id: 'diary_write_delete',
      title: 'Insert, Read Back & Delete Test Diary Entry',
      description: 'Inserts a temporary row into public.diary_entries, reads it back, and deletes it.',
      status: 'running'
    }
  ]);
  const [isRunning, setIsRunning] = useState(false);
  const [lastRunAt, setLastRunAt] = useState<string | null>(null);

  const formatSupabaseError = (err: any): string => {
    if (!err) return 'Unknown error';
    if (typeof err === 'string') return err;
    const parts: string[] = [];
    if (err.code) parts.push(`[${err.code}]`);
    if (err.message) parts.push(String(err.message));
    if (err.details) parts.push(`Details: ${err.details}`);
    if (err.hint) parts.push(`Hint: ${err.hint}`);
    return parts.join(' ') || String(err);
  };

  const runHealthChecks = useCallback(async () => {
    setIsRunning(true);
    setChecks((prev) =>
      prev.map((c) => ({ ...c, status: 'running', errorMessage: undefined, detail: undefined }))
    );

    const results: HealthCheckResult[] = [];

    // 1. Is the Supabase connection alive?
    const connStart = performance.now();
    let activeSessionUserId: string | null = null;
    try {
      const [{ data: sessionData, error: sessionErr }, { error: pingErr }] = await Promise.all([
        supabase.auth.getSession(),
        supabase.from('food_cache').select('id').limit(1)
      ]);
      const latencyMs = Math.round(performance.now() - connStart);
      if (sessionErr) throw sessionErr;
      if (pingErr) throw pingErr;
      activeSessionUserId = sessionData?.session?.user?.id || null;
      results.push({
        id: 'supabase_connection',
        title: 'Supabase Connection Alive',
        description: 'Verifies active client connection and REST query latency against public.food_cache.',
        status: 'pass',
        latencyMs,
        detail: activeSessionUserId
          ? `Connected cleanly (${latencyMs}ms). Active auth.uid(): ${activeSessionUserId}`
          : `Connected cleanly (${latencyMs}ms). Note: No active Supabase Auth JWT session.`
      });
    } catch (err: any) {
      const latencyMs = Math.round(performance.now() - connStart);
      console.error('SystemHealthCheck supabase_connection failed:', err);
      results.push({
        id: 'supabase_connection',
        title: 'Supabase Connection Alive',
        description: 'Verifies active client connection and REST query latency against public.food_cache.',
        status: 'fail',
        latencyMs,
        errorMessage: formatSupabaseError(err)
      });
    }

    // 2. Can the app read the current user's profile?
    const profStart = performance.now();
    const candidateId = activeSessionUserId || (isUuid(userId) ? userId : '');
    try {
      if (!candidateId) {
        throw new Error(
          `No authenticated Supabase UUID user found (current userId="${userId || 'none'}"). Sign in with a Supabase account to verify RLS profile read.`
        );
      }
      const { data, error } = await supabase
        .from('profiles')
        .select('id, username, email, is_dev')
        .eq('id', candidateId)
        .maybeSingle();
      const latencyMs = Math.round(performance.now() - profStart);
      if (error) {
        throw new Error(formatSupabaseError(error));
      }
      if (!data) {
        throw new Error(
          `Profile row not found in public.profiles for id=${candidateId}. Check trigger or RLS select policy.`
        );
      }
      results.push({
        id: 'profile_read',
        title: 'Read Current User Profile',
        description: 'Reads the signed-in user row from public.profiles via Supabase RLS.',
        status: 'pass',
        latencyMs,
        detail: `Read profile @${data.username || 'unknown'} (is_dev=${String(data.is_dev)}) in ${latencyMs}ms.`
      });
    } catch (err: any) {
      const latencyMs = Math.round(performance.now() - profStart);
      console.error('SystemHealthCheck profile_read failed:', err);
      results.push({
        id: 'profile_read',
        title: 'Read Current User Profile',
        description: 'Reads the signed-in user row from public.profiles via Supabase RLS.',
        status: 'fail',
        latencyMs,
        errorMessage: err?.message || String(err || 'Failed to read profile')
      });
    }

    // 3. Can the app insert one row into diary_entries, read it back, then delete it?
    const diaryStart = performance.now();
    let insertedTestId: string | null = null;
    try {
      if (!activeSessionUserId) {
        throw new Error(
          `Cannot run RLS diary_entries insert/read/delete check without an active Supabase Auth session (auth.uid() is null; React userId="${userId || 'none'}").`
        );
      }
      const todayStr = formatLocalDate();
      const testId = `${activeSessionUserId}_healthcheck_${Date.now()}`;
      const testPayload = {
        id: testId,
        user_id: activeSessionUserId,
        date: todayStr,
        items: [
          {
            id: `hc_item_${Date.now()}`,
            userId: activeSessionUserId,
            date: todayStr,
            mealType: 'snack',
            name: '__health_check_test__',
            calories: 0,
            protein: 0,
            carbs: 0,
            fat: 0,
            serving: '1 test',
            createdAt: Date.now()
          }
        ],
        updated_at: new Date().toISOString()
      };

      console.log('[SystemHealthCheck diary_entries] Step 1 INSERT payload:', {
        id: testId,
        user_id: testPayload.user_id,
        auth_uid: activeSessionUserId,
        matchesAuthUid: testPayload.user_id === activeSessionUserId
      });

      // Step 1: INSERT
      const { error: insertErr } = await supabase.from('diary_entries').insert(testPayload);
      if (insertErr) {
        console.error('SystemHealthCheck diary Step 1 (INSERT) failed:', insertErr);
        throw new Error(`Step 1 (INSERT) failed: ${formatSupabaseError(insertErr)}`);
      }
      insertedTestId = testId;

      // Step 2: READ BACK
      const { data: readBackRow, error: readErr } = await supabase
        .from('diary_entries')
        .select('id, user_id, date, items, updated_at')
        .eq('id', testId)
        .eq('user_id', activeSessionUserId)
        .maybeSingle();

      if (readErr) {
        console.error('SystemHealthCheck diary Step 2 (READ BACK) failed:', readErr);
        throw new Error(`Step 2 (READ BACK) failed: ${formatSupabaseError(readErr)}`);
      }
      if (!readBackRow) {
        throw new Error(
          `Step 2 (READ BACK) failed: Row "${testId}" was inserted but SELECT returned null (check SELECT RLS policy on diary_entries).`
        );
      }
      if (readBackRow.user_id !== activeSessionUserId) {
        throw new Error(
          `Step 2 (READ BACK) failed: user_id mismatch (expected "${activeSessionUserId}", got "${readBackRow.user_id}").`
        );
      }

      // Step 3: DELETE
      const { error: deleteErr } = await supabase
        .from('diary_entries')
        .delete()
        .eq('id', testId)
        .eq('user_id', activeSessionUserId);
      if (deleteErr) {
        console.error('SystemHealthCheck diary Step 3 (DELETE) failed:', deleteErr);
        throw new Error(`Step 3 (DELETE) failed: ${formatSupabaseError(deleteErr)}`);
      }
      insertedTestId = null;

      const latencyMs = Math.round(performance.now() - diaryStart);
      results.push({
        id: 'diary_write_delete',
        title: 'Insert, Read Back & Delete Test Diary Entry',
        description: 'Inserts a temporary row into public.diary_entries, reads it back, and deletes it.',
        status: 'pass',
        latencyMs,
        detail: `Inserted, read back (${Array.isArray(readBackRow.items) ? readBackRow.items.length : 0} item), and deleted row (${testId}) for user_id=${activeSessionUserId} in ${latencyMs}ms.`
      });
    } catch (err: any) {
      if (insertedTestId && activeSessionUserId) {
        try {
          const { error: cleanupErr } = await supabase
            .from('diary_entries')
            .delete()
            .eq('id', insertedTestId)
            .eq('user_id', activeSessionUserId);
          if (cleanupErr) {
            console.error('SystemHealthCheck cleanup delete failed:', cleanupErr);
          }
        } catch (cleanupEx) {
          console.error('SystemHealthCheck cleanup delete exception:', cleanupEx);
        }
      }
      const latencyMs = Math.round(performance.now() - diaryStart);
      console.error('SystemHealthCheck diary_write_delete failed:', err);
      results.push({
        id: 'diary_write_delete',
        title: 'Insert, Read Back & Delete Test Diary Entry',
        description: 'Inserts a temporary row into public.diary_entries, reads it back, and deletes it.',
        status: 'fail',
        latencyMs,
        errorMessage: err?.message || formatSupabaseError(err)
      });
    }

    setChecks(results);
    setLastRunAt(new Date().toLocaleTimeString());
    setIsRunning(false);
    if (results.some((r) => r.status === 'fail')) {
      showErrorToast('System Health Check detected one or more failing checks.');
    }
  }, [userId, showErrorToast]);

  useEffect(() => {
    if (isDev || profile?.isDev) {
      void runHealthChecks();
    }
  }, [isDev, profile?.isDev, runHealthChecks]);

  if (!isDev && !profile?.isDev) {
    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-zinc-900 border border-rose-500/30 rounded-2xl p-6 text-center space-y-4">
          <XCircle className="size-10 text-rose-400 mx-auto" />
          <h1 className="text-lg font-bold text-white">Access Restricted</h1>
          <p className="text-xs text-zinc-400">
            System Health Check is restricted to verified developer accounts.
          </p>
          <button
            type="button"
            onClick={onBack}
            className="w-full py-2.5 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-semibold transition-colors"
          >
            Back to App
          </button>
        </div>
      </div>
    );
  }

  const passedCount = checks.filter((c) => c.status === 'pass').length;
  const failedCount = checks.filter((c) => c.status === 'fail').length;

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 px-4 py-8">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-xs font-semibold text-zinc-200 transition-colors"
          >
            <ArrowLeft className="size-4" />
            Back to App
          </button>

          <button
            type="button"
            disabled={isRunning}
            onClick={() => void runHealthChecks()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-60 text-zinc-950 text-xs font-bold transition-colors"
          >
            {isRunning ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
            {isRunning ? 'Running checks...' : 'Re-run Health Check'}
          </button>
        </div>

        <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-6 space-y-2">
          <div className="flex items-center gap-2 text-teal-400 text-xs font-bold uppercase tracking-wider">
            <ShieldCheck className="size-4" />
            Developer Self-Diagnostics (isDev Only)
          </div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Activity className="size-5 text-teal-400" />
            System Health Check
          </h1>
          <p className="text-xs text-zinc-400">
            Live verification of Supabase connectivity, profile RLS reads, and diary write/delete permissions.
            {lastRunAt ? ` Last run at ${lastRunAt}.` : ''}
          </p>
          <div className="pt-2 flex flex-wrap gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-semibold">
              {passedCount} Passed
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 font-semibold">
              {failedCount} Failed
            </span>
          </div>
        </div>

        <div className="space-y-3">
          {checks.map((check) => (
            <div
              key={check.id}
              className={`rounded-2xl border p-4 transition-colors ${
                check.status === 'pass'
                  ? 'bg-emerald-950/20 border-emerald-500/30'
                  : check.status === 'fail'
                    ? 'bg-rose-950/25 border-rose-500/40'
                    : 'bg-zinc-900 border-zinc-800'
              }`}
            >
              <div className="flex items-start gap-3">
                <div className="mt-0.5 shrink-0">
                  {check.status === 'running' && (
                    <Loader2 className="size-5 text-teal-400 animate-spin" />
                  )}
                  {check.status === 'pass' && (
                    <CheckCircle2 className="size-5 text-emerald-400" aria-label="Passed" />
                  )}
                  {check.status === 'fail' && (
                    <XCircle className="size-5 text-rose-400" aria-label="Failed" />
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-white">{check.title}</h2>
                    {typeof check.latencyMs === 'number' && (
                      <span className="text-[11px] font-mono text-zinc-400">{check.latencyMs}ms</span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400">{check.description}</p>
                  {check.detail && (
                    <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-2.5 py-1.5 font-mono break-all">
                      {check.detail}
                    </p>
                  )}
                  {check.errorMessage && (
                    <p className="text-xs text-rose-200 bg-rose-500/15 border border-rose-500/30 rounded-lg px-2.5 py-1.5 font-mono break-all">
                      {check.errorMessage}
                    </p>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
