import React, { useMemo } from 'react';
import { ArrowLeft, Scale, Flame, ShieldCheck, ExternalLink, TrendingUp } from 'lucide-react';
import { formatWeight } from '../utils/nutritionMath.js';

export interface ShareWeekDayPoint {
  label: string;
  calories: number;
  isOver: boolean;
}

export interface ShareWeekWeightPoint {
  date: string;
  smoothedKg: number;
}

export interface ShareWeekSnapshot {
  v: 1;
  generatedAt: string;
  displayName?: string;
  avgCalories: number;
  targetCalories: number;
  avgProtein: number;
  proteinTarget: number;
  avgCarbs: number;
  carbsTarget: number;
  avgFat: number;
  fatTarget: number;
  consistencyScore: number;
  streak?: number;
  unitSystem?: 'metric' | 'imperial';
  days: ShareWeekDayPoint[];
  weights: ShareWeekWeightPoint[];
}

function toBase64Url(utf8Str: string): string {
  const bytes = new TextEncoder().encode(utf8Str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(utf8Str, 'utf-8').toString('base64');
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(base64Url: string): string {
  const padded = base64Url
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(base64Url.length / 4) * 4, '=');
  if (typeof atob === 'function') {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(padded, 'base64').toString('utf-8');
}

/**
 * Encodes a weekly summary snapshot for `/share/{userId}?w=...`.
 * Strictly strips any email or private fields; `displayName` is included ONLY when `includeDisplayName` is true.
 */
export function encodeShareWeekSnapshot(
  input: Omit<ShareWeekSnapshot, 'v' | 'displayName'> & { displayName?: string },
  includeDisplayName: boolean = false
): string {
  const safeDisplayName =
    includeDisplayName && input.displayName && !input.displayName.includes('@')
      ? String(input.displayName).trim().slice(0, 40)
      : undefined;

  const payload: ShareWeekSnapshot = {
    v: 1,
    generatedAt: String(input.generatedAt || '').slice(0, 10),
    ...(safeDisplayName ? { displayName: safeDisplayName } : {}),
    avgCalories: Math.max(0, Math.round(Number(input.avgCalories) || 0)),
    targetCalories: Math.max(0, Math.round(Number(input.targetCalories) || 2000)),
    avgProtein: Math.max(0, Math.round((Number(input.avgProtein) || 0) * 10) / 10),
    proteinTarget: Math.max(0, Math.round(Number(input.proteinTarget) || 0)),
    avgCarbs: Math.max(0, Math.round((Number(input.avgCarbs) || 0) * 10) / 10),
    carbsTarget: Math.max(0, Math.round(Number(input.carbsTarget) || 0)),
    avgFat: Math.max(0, Math.round((Number(input.avgFat) || 0) * 10) / 10),
    fatTarget: Math.max(0, Math.round(Number(input.fatTarget) || 0)),
    consistencyScore: Math.min(100, Math.max(0, Math.round(Number(input.consistencyScore) || 0))),
    ...(typeof input.streak === 'number' && input.streak >= 0
      ? { streak: Math.round(input.streak) }
      : {}),
    unitSystem: input.unitSystem === 'imperial' ? 'imperial' : 'metric',
    days: (Array.isArray(input.days) ? input.days : []).slice(0, 7).map((d) => ({
      label: String(d.label || '').slice(0, 6),
      calories: Math.max(0, Math.round(Number(d.calories) || 0)),
      isOver: Boolean(d.isOver)
    })),
    weights: (Array.isArray(input.weights) ? input.weights : []).slice(-14).map((w) => ({
      date: String(w.date || '').slice(0, 10),
      smoothedKg: Math.round((Number(w.smoothedKg) || 0) * 100) / 100
    }))
  };

  return toBase64Url(JSON.stringify(payload));
}

export function decodeShareWeekSnapshot(encoded: string | null | undefined): ShareWeekSnapshot | null {
  if (!encoded || typeof encoded !== 'string') return null;
  try {
    const json = fromBase64Url(encoded.trim());
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object') return null;
    const safeName =
      typeof parsed.displayName === 'string' && !parsed.displayName.includes('@')
        ? parsed.displayName.trim().slice(0, 40)
        : undefined;

    return {
      v: 1,
      generatedAt: String(parsed.generatedAt || ''),
      ...(safeName ? { displayName: safeName } : {}),
      avgCalories: Math.max(0, Math.round(Number(parsed.avgCalories) || 0)),
      targetCalories: Math.max(0, Math.round(Number(parsed.targetCalories) || 2000)),
      avgProtein: Math.max(0, Math.round((Number(parsed.avgProtein) || 0) * 10) / 10),
      proteinTarget: Math.max(0, Math.round(Number(parsed.proteinTarget) || 0)),
      avgCarbs: Math.max(0, Math.round((Number(parsed.avgCarbs) || 0) * 10) / 10),
      carbsTarget: Math.max(0, Math.round(Number(parsed.carbsTarget) || 0)),
      avgFat: Math.max(0, Math.round((Number(parsed.avgFat) || 0) * 10) / 10),
      fatTarget: Math.max(0, Math.round(Number(parsed.fatTarget) || 0)),
      consistencyScore: Math.min(100, Math.max(0, Math.round(Number(parsed.consistencyScore) || 0))),
      streak: typeof parsed.streak === 'number' ? Math.max(0, Math.round(parsed.streak)) : undefined,
      unitSystem: parsed.unitSystem === 'imperial' ? 'imperial' : 'metric',
      days: Array.isArray(parsed.days)
        ? parsed.days.slice(0, 7).map((d: any) => ({
            label: String(d?.label || '').slice(0, 6),
            calories: Math.max(0, Math.round(Number(d?.calories) || 0)),
            isOver: Boolean(d?.isOver)
          }))
        : [],
      weights: Array.isArray(parsed.weights)
        ? parsed.weights
            .slice(-14)
            .filter((w: any) => Number(w?.smoothedKg) > 0)
            .map((w: any) => ({
              date: String(w?.date || '').slice(0, 10),
              smoothedKg: Math.round(Number(w.smoothedKg) * 100) / 100
            }))
        : []
    };
  } catch {
    return null;
  }
}

interface ShareWeekPageProps {
  onOpenApp: () => void;
  onBackToLanding: () => void;
}

export const ShareWeekPage: React.FC<ShareWeekPageProps> = ({ onOpenApp, onBackToLanding }) => {
  const snapshot = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    return decodeShareWeekSnapshot(params.get('w'));
  }, []);

  const consistencyColorClass = useMemo(() => {
    const score = snapshot?.consistencyScore ?? 0;
    if (score < 50) return 'bg-red-500/15 text-red-400 border-red-500/40';
    if (score <= 75) return 'bg-amber-500/15 text-amber-400 border-amber-500/40';
    return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40';
  }, [snapshot?.consistencyScore]);

  const maxBarCalories = useMemo(() => {
    if (!snapshot) return 2200;
    return Math.max(
      snapshot.targetCalories * 1.2,
      ...snapshot.days.map((d) => d.calories),
      1800
    );
  }, [snapshot]);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 font-sans py-8 px-4">
      <div className="max-w-md mx-auto space-y-5">
        {/* Top Bar */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-100 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>ForkCount</span>
          </button>
          <span className="text-[11px] font-mono text-zinc-500">Read-Only Weekly Report</span>
        </div>

        {!snapshot ? (
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 text-center space-y-3 shadow-xl">
            <h1 className="text-base font-bold text-zinc-100">Weekly Summary Unavailable</h1>
            <p className="text-xs text-zinc-400 leading-relaxed">
              This share link is incomplete or expired. Ask the sender to tap &ldquo;Copy link to my week&rdquo; in their Reports tab to generate a fresh link.
            </p>
            <button
              type="button"
              onClick={onOpenApp}
              className="px-4 py-2.5 bg-teal-500 hover:bg-teal-400 text-zinc-950 font-bold text-xs rounded-xl transition-colors"
            >
              Open ForkCount
            </button>
          </div>
        ) : (
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 shadow-2xl space-y-5">
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-zinc-800 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <Flame className="w-4 h-4 text-teal-400" />
                  <h1 className="text-base font-bold text-zinc-100">
                    {snapshot.displayName
                      ? `${snapshot.displayName}'s Week`
                      : 'ForkCount Weekly Summary'}
                  </h1>
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5 font-mono">
                  {snapshot.generatedAt ? `7-day period ending ${snapshot.generatedAt}` : '7-day nutrition summary'}
                  {typeof snapshot.streak === 'number' && snapshot.streak > 0
                    ? ` · 🔥 ${snapshot.streak} day streak`
                    : ''}
                </p>
              </div>

              <span
                className={`px-2.5 py-1 rounded-lg border text-xs font-mono font-bold shrink-0 ${consistencyColorClass}`}
              >
                Consistency: {snapshot.consistencyScore}%
              </span>
            </div>

            {/* Calories & Macros Summary */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3">
                <span className="text-[10px] uppercase tracking-wider text-zinc-500 block">
                  Avg Daily Calories
                </span>
                <span className="text-lg font-mono font-extrabold text-teal-400">
                  {snapshot.avgCalories.toLocaleString()}
                </span>
                <span className="text-[11px] font-mono text-zinc-500 block">
                  Target: {snapshot.targetCalories.toLocaleString()} kcal
                </span>
              </div>

              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 space-y-1 font-mono text-xs">
                <span className="text-[10px] font-sans uppercase tracking-wider text-zinc-500 block">
                  7-Day Avg Macros
                </span>
                <div className="flex justify-between text-zinc-200">
                  <span className="text-zinc-400">Protein</span>
                  <strong>{snapshot.avgProtein} / {snapshot.proteinTarget}g</strong>
                </div>
                <div className="flex justify-between text-zinc-200">
                  <span className="text-zinc-400">Carbs</span>
                  <strong>{snapshot.avgCarbs} / {snapshot.carbsTarget}g</strong>
                </div>
                <div className="flex justify-between text-zinc-200">
                  <span className="text-zinc-400">Fat</span>
                  <strong>{snapshot.avgFat} / {snapshot.fatTarget}g</strong>
                </div>
              </div>
            </div>

            {/* 7-Day Calorie Bars */}
            {snapshot.days.length > 0 && (
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5 text-teal-400" />
                    <span>7-Day Calorie Intake</span>
                  </span>
                  <span className="text-[10px] font-mono text-zinc-500">
                    Goal {snapshot.targetCalories} kcal
                  </span>
                </div>

                <div className="h-32 flex items-end justify-between gap-2 pt-4 px-1 border-b border-zinc-800 relative">
                  <div
                    className="absolute left-0 right-0 border-b border-dashed border-teal-500/40 pointer-events-none"
                    style={{
                      bottom: `${Math.min(95, (snapshot.targetCalories / maxBarCalories) * 100)}%`
                    }}
                  />
                  {snapshot.days.map((d, idx) => {
                    const hPct = Math.min(100, Math.max(6, (d.calories / maxBarCalories) * 100));
                    return (
                      <div key={`${d.label}-${idx}`} className="flex-1 flex flex-col items-center h-full justify-end">
                        <span className="text-[9px] font-mono text-zinc-500 mb-1">
                          {d.calories > 0 ? d.calories : '—'}
                        </span>
                        <div className="w-full max-w-[26px] h-full flex items-end">
                          <div
                            className={`w-full rounded-t-md ${
                              d.isOver
                                ? 'bg-rose-500'
                                : d.calories > 0
                                ? 'bg-teal-500'
                                : 'bg-zinc-800/50'
                            }`}
                            style={{ height: `${hPct}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-mono text-zinc-400 mt-1.5">{d.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Weight Trend */}
            <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                  <Scale className="w-3.5 h-3.5 text-teal-400" />
                  <span>7-Day Rolling Weight Trend</span>
                </span>
                {snapshot.weights.length >= 2 && (
                  <span className="text-[11px] font-mono text-teal-400 font-bold">
                    {(() => {
                      const first = snapshot.weights[0].smoothedKg;
                      const last = snapshot.weights[snapshot.weights.length - 1].smoothedKg;
                      const delta = Math.round((last - first) * 10) / 10;
                      const sign = delta > 0 ? '+' : '';
                      return `${sign}${formatWeight(delta, snapshot.unitSystem || 'metric')}`;
                    })()}
                  </span>
                )}
              </div>

              {snapshot.weights.length >= 2 ? (
                <div>
                  {(() => {
                    const vals = snapshot.weights.map((w) => w.smoothedKg);
                    const minW = Math.min(...vals) - 0.8;
                    const maxW = Math.max(...vals) + 0.8;
                    const range = maxW - minW || 1;
                    const pts = snapshot.weights
                      .map((w, idx) => {
                        const x = (idx / (snapshot.weights.length - 1)) * 260 + 20;
                        const y = 70 - ((w.smoothedKg - minW) / range) * 50;
                        return `${x},${y}`;
                      })
                      .join(' ');
                    const latest = snapshot.weights[snapshot.weights.length - 1];
                    return (
                      <>
                        <svg className="w-full h-20" viewBox="0 0 300 85" preserveAspectRatio="none">
                          <line x1="0" y1="15" x2="300" y2="15" stroke="#27272a" strokeDasharray="3 3" />
                          <line x1="0" y1="70" x2="300" y2="70" stroke="#27272a" strokeDasharray="3 3" />
                          <polyline
                            fill="none"
                            stroke="#14b8a6"
                            strokeWidth="2.75"
                            strokeLinecap="round"
                            points={pts}
                          />
                        </svg>
                        <div className="flex justify-between text-[10px] font-mono text-zinc-500 pt-1">
                          <span>
                            Start: {formatWeight(snapshot.weights[0].smoothedKg, snapshot.unitSystem || 'metric')}
                          </span>
                          <span>
                            Latest: {formatWeight(latest.smoothedKg, snapshot.unitSystem || 'metric')}
                          </span>
                        </div>
                      </>
                    );
                  })()}
                </div>
              ) : (
                <p className="text-[11px] text-zinc-500 py-1">
                  Less than 2 weigh-ins recorded during this period.
                </p>
              )}
            </div>

            {/* Privacy Assurance & CTA */}
            <div className="pt-2 border-t border-zinc-800 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <ShieldCheck className="w-4 h-4 text-teal-400 shrink-0" />
                <span>Private read-only snapshot · No personal account data shared</span>
              </div>
              <button
                type="button"
                onClick={onOpenApp}
                className="w-full sm:w-auto px-3.5 py-2 bg-teal-500 hover:bg-teal-400 text-zinc-950 font-bold text-xs rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors shrink-0"
              >
                <span>Track with ForkCount</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
