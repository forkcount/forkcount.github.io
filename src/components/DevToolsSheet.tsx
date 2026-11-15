import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Terminal,
  X,
  Sparkles,
  Flag,
  RefreshCw,
  Trash2,
  CheckCircle2,
  Search,
  Mail,
  Send,
  Shield,
  AlertTriangle,
  KeyRound,
  Copy,
  Check,
  Users,
  Code,
  Database,
  Activity
} from 'lucide-react';
import { useApp } from '../context/AppContext.js';
import { api } from '../services/api.js';
import type { CommunityPost, ReportedPostRecord } from '../types/index.js';

interface DevToolsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  userEmail?: string | null;
  onOpenHealthCheck?: () => void;
}

function formatSafeTimestamp(value?: any, fallback = 'Not recorded'): string {
  if (value === undefined || value === null || value === '' || value === 'Never') {
    return fallback;
  }
  if (typeof value === 'object') {
    if (typeof value.toDate === 'function') {
      try {
        return value.toDate().toLocaleString();
      } catch {}
    }
    if (typeof value.seconds === 'number') {
      return new Date(value.seconds * 1000).toLocaleString();
    }
    if (typeof value._seconds === 'number') {
      return new Date(value._seconds * 1000).toLocaleString();
    }
  }
  const num = Number(value);
  const d = !Number.isNaN(num) && num > 0 ? new Date(num) : new Date(String(value));
  if (Number.isNaN(d.getTime())) {
    return fallback;
  }
  return d.toLocaleString();
}

export const DevToolsSheet: React.FC<DevToolsSheetProps> = ({
  isOpen,
  onClose,
  userEmail,
  onOpenHealthCheck
}) => {
  const { userId } = useApp();
  const [deleteToast, setDeleteToast] = useState<string | null>(null);

  // 1. Seed Demo Account state
  const [isSeedingDemo, setIsSeedingDemo] = useState(false);
  const [demoSeedResult, setDemoSeedResult] = useState<{
    email: string;
    password: string;
    daysLogged: number;
    mealsLogged: number;
    exercisesLogged: number;
    weightEntries: number;
    waterGlassesTotal: number;
  } | null>(null);
  const [demoSeedError, setDemoSeedError] = useState<string | null>(null);
  const [copiedDemoCreds, setCopiedDemoCreds] = useState(false);

  // 2. Community moderation state
  const [reportedPosts, setReportedPosts] = useState<Array<ReportedPostRecord & { post: CommunityPost }>>([]);
  const [isLoadingReports, setIsLoadingReports] = useState(false);
  const [moderationNotice, setModerationNotice] = useState<string | null>(null);

  // Guest retention & pruning state
  const [isPruningGuests, setIsPruningGuests] = useState(false);
  const [pruningResult, setPruningResult] = useState<string | null>(null);

  // 3. Account Inspector & Manual Code state
  const [inspectEmailInput, setInspectEmailInput] = useState('');
  const [isInspecting, setIsInspecting] = useState(false);
  const [inspectedAccount, setInspectedAccount] = useState<any | null>(null);
  const [inspectMessage, setInspectMessage] = useState<string | null>(null);
  const [isSendingManualCode, setIsSendingManualCode] = useState(false);
  const [showInspectorDebug, setShowInspectorDebug] = useState(false);

  // 4. Send Test Email state
  const [testEmailRecipient, setTestEmailRecipient] = useState('');
  const [testEmailTemplate, setTestEmailTemplate] = useState<
    'verification_code' | 'password_reset' | 'welcome' | 'weekly_recap' | 'suspicious_login_alert'
  >('verification_code');
  const [isSendingTestEmail, setIsSendingTestEmail] = useState(false);
  const [testEmailStatus, setTestEmailStatus] = useState<string | null>(null);
  const [testEmailError, setTestEmailError] = useState(false);

  // 5. Security Events & Recent Backend Errors state
  const [securitySearch, setSecuritySearch] = useState('');
  const [securityEvents, setSecurityEvents] = useState<any[]>([]);
  const [securityAlerts, setSecurityAlerts] = useState<any[]>([]);
  const [isLoadingSecurity, setIsLoadingSecurity] = useState(false);
  const [recentErrors, setRecentErrors] = useState<any[]>([]);
  const [isLoadingErrors, setIsLoadingErrors] = useState(false);

  // 6. Users List state
  const [usersList, setUsersList] = useState<any[]>([]);
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [userPage, setUserPage] = useState(0);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);

  // User deletion state for inline buttons in User List
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const deleteTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    return () => {
      if (deleteTimerRef.current) {
        clearTimeout(deleteTimerRef.current);
      }
    };
  }, []);

  const loadUsersList = useCallback(async () => {
    setIsLoadingUsers(true);
    try {
      const list = await api.devGetUsers();
      // Sort by createdAt, newest first
      list.sort((a, b) => b.createdAt - a.createdAt);
      setUsersList(list);
    } catch (err) {
      console.error('Error loading users list:', err);
    } finally {
      setIsLoadingUsers(false);
    }
  }, []);

  const handleQuickInspect = async (username: string) => {
    setInspectEmailInput(username);
    setIsInspecting(true);
    setInspectMessage(null);
    setInspectedAccount(null);
    try {
      const res = await api.devInspectAccount(username);
      const acc = res.account || (res.userId ? res : null);
      if (acc) {
        console.log('INSPECTION DATA:', acc);
        console.log('email:', acc.email);
        console.log('displayName:', acc.displayName);
        console.log('createdAt:', acc.createdAt);
        console.log('lastSignIn:', acc.lastSignIn);
        console.log('meals:', acc.meals);
        console.log('weights:', acc.weights);
        setInspectedAccount(acc);
        setInspectMessage(`Successfully loaded inspection for @${acc.username || username}`);
      } else {
        setInspectMessage(res.message || 'No account found.');
      }
    } catch (err: any) {
      setInspectMessage(err?.message || 'Could not inspect account.');
    } finally {
      setIsInspecting(false);
    }
  };

  const loadReportedPosts = useCallback(async () => {
    setIsLoadingReports(true);
    try {
      const res = await api.devGetReportedPosts();
      setReportedPosts(res.reports || []);
    } catch (err) {
      console.error('DevToolsSheet loadReportedPosts error:', err);
    } finally {
      setIsLoadingReports(false);
    }
  }, []);

  const loadDiagnostics = useCallback(async (searchQuery?: string) => {
    setIsLoadingSecurity(true);
    setIsLoadingErrors(true);
    try {
      const [secRes, errRes] = await Promise.all([
        api.devGetSecurityEvents({ search: searchQuery, limit: 25 }).catch((err) => {
          console.error('devGetSecurityEvents failed:', err);
          return {
            events: [],
            suspiciousPatterns: { flaggedEventIds: [], eventReasons: {}, alerts: [] }
          };
        }),
        api.devGetRecentErrors().catch((err) => {
          console.error('devGetRecentErrors failed:', err);
          return { errors: [] };
        })
      ]);
      setSecurityEvents(secRes.events || []);
      setSecurityAlerts(secRes.suspiciousPatterns?.alerts || []);
      setRecentErrors(errRes.errors || []);
    } finally {
      setIsLoadingSecurity(false);
      setIsLoadingErrors(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      loadReportedPosts();
      loadDiagnostics();
      loadUsersList();
    }
  }, [isOpen, loadReportedPosts, loadDiagnostics, loadUsersList]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSeedDemoAccount = async () => {
    setIsSeedingDemo(true);
    setDemoSeedError(null);
    try {
      const res = await api.devSeedDemoAccount();
      setDemoSeedResult({
        email: res.email,
        password: res.password,
        daysLogged: res.daysLogged,
        mealsLogged: res.mealsLogged,
        exercisesLogged: res.exercisesLogged,
        weightEntries: res.weightEntries,
        waterGlassesTotal: res.waterGlassesTotal
      });
    } catch (err: any) {
      setDemoSeedError(err?.message || 'Failed to seed demo account.');
    } finally {
      setIsSeedingDemo(false);
    }
  };

  const handlePruneGuests = async (days: number = 3) => {
    setIsPruningGuests(true);
    setPruningResult(null);
    try {
      const res = await api.pruneUnusedGuestAccounts(days);
      setPruningResult(res.summary);
    } catch (err: any) {
      setPruningResult(err?.message || 'Failed to check or prune accounts.');
    } finally {
      setIsPruningGuests(false);
    }
  };

  const handleDeleteReportedPost = async (postId: string) => {
    setModerationNotice(null);
    try {
      const res = await api.devDeleteCommunityPost(postId);
      setReportedPosts(res.reports || []);
      setModerationNotice('Reported post deleted.');
      setTimeout(() => setModerationNotice(null), 3000);
    } catch (err: any) {
      setModerationNotice(err?.message || 'Could not delete post.');
    }
  };

  const handleDismissPostReport = async (reportId: string) => {
    setModerationNotice(null);
    try {
      const res = await api.devDismissCommunityReport(reportId);
      setReportedPosts(res.reports || []);
      setModerationNotice('Report dismissed.');
      setTimeout(() => setModerationNotice(null), 3000);
    } catch (err: any) {
      setModerationNotice(err?.message || 'Could not dismiss report.');
    }
  };

  const handleInspectAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectEmailInput.trim()) return;
    setIsInspecting(true);
    setInspectMessage(null);
    setInspectedAccount(null);
    try {
      const res = await api.devInspectAccount(inspectEmailInput.trim());
      const acc = res.account || (res.userId ? res : null);
      if (acc) {
        console.log('INSPECTION DATA:', acc);
        console.log('email:', acc.email);
        console.log('displayName:', acc.displayName);
        console.log('createdAt:', acc.createdAt);
        console.log('lastSignIn:', acc.lastSignIn);
        console.log('meals:', acc.meals);
        console.log('weights:', acc.weights);
        setInspectedAccount(acc);
        setInspectMessage(`Successfully loaded inspection for @${acc.username || inspectEmailInput.trim()}`);
      } else {
        setInspectMessage(res.message || 'No account found for that username or email.');
      }
    } catch (err: any) {
      setInspectMessage(err?.message || 'Could not inspect account.');
    } finally {
      setIsInspecting(false);
    }
  };

  const handleSendManualCode = async () => {
    if (!inspectEmailInput.trim()) return;
    setIsSendingManualCode(true);
    setInspectMessage(null);
    try {
      const res = await api.devSendManualCode(inspectEmailInput.trim());
      setInspectMessage(
        res.resendResult?.ok
          ? `Verification code sent to ${res.email}.`
          : `Code generated for ${res.email} (simulated / check logs).`
      );
    } catch (err: any) {
      setInspectMessage(err?.message || 'Failed to send manual verification code.');
    } finally {
      setIsSendingManualCode(false);
    }
  };

  const handleSendTestEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testEmailRecipient.trim()) return;
    setIsSendingTestEmail(true);
    setTestEmailStatus(null);
    setTestEmailError(false);
    try {
      const res = await api.devSendTestEmail(testEmailRecipient.trim(), testEmailTemplate);
      const msgIdSuffix = res.resendResult?.messageId ? ` (ID: ${res.resendResult.messageId})` : '';
      if (res.resendResult?.ok && res.resendResult?.sandboxFallback) {
        setTestEmailStatus(
          `Delivered ${res.templateType} email to ${res.resendResult.deliveredTo} (Resend sandbox routed from ${res.recipientEmail})${msgIdSuffix}.`
        );
      } else if (res.resendResult?.ok) {
        setTestEmailStatus(
          `Sent ${res.templateType} email to ${res.recipientEmail}${msgIdSuffix}.`
        );
      } else {
        setTestEmailError(true);
        setTestEmailStatus(
          res.resendResult?.error?.message || `Could not send ${res.templateType} email to ${res.recipientEmail}.`
        );
      }
    } catch (err: any) {
      setTestEmailError(true);
      setTestEmailStatus(err?.message || 'Failed to send test email.');
    } finally {
      setIsSendingTestEmail(false);
    }
  };

  const handleDeleteUserClick = async (userRecord: any) => {
    const isDev = Boolean(
      userRecord.isDev ||
      userRecord.profile?.isDev ||
      (userRecord.username && userRecord.username.toLowerCase() === 'housefly')
    );

    if (isDev) {
      setDeleteToast('Cannot delete the dev account.');
      setTimeout(() => setDeleteToast(null), 4000);
      return;
    }

    if (confirmDeleteId === userRecord.id) {
      // Second tap within 5 seconds -> delete account immediately
      if (deleteTimerRef.current) {
        clearTimeout(deleteTimerRef.current);
        deleteTimerRef.current = null;
      }
      setConfirmDeleteId(null);

      try {
        // Remove row immediately from the UI
        setUsersList((prev) => prev.filter((u) => u.id !== userRecord.id));

        await api.devDeleteUser(userRecord.username, userRecord.id);

        const displayName = userRecord.username ? `@${userRecord.username}` : 'User';
        setDeleteToast(`${displayName} deleted`);
        setTimeout(() => setDeleteToast(null), 4000);

        // Log action to the Security Events collection
        try {
          await api.devLogSecurityEvent({
            id: `sec_${Date.now()}`,
            userId: userId || 'admin',
            username: localStorage.getItem('forkcount_user_email') || 'admin',
            eventType: 'ADMIN_DELETE_USER',
            severity: 'HIGH',
            detail: `Permanently deleted user account @${userRecord.username || userRecord.id} (${userRecord.id}) and all their data.`,
            createdAt: Date.now(),
            ip: '127.0.0.1'
          });
        } catch (secErr) {
          console.error('Failed to log security event:', secErr);
        }
      } catch (err: any) {
        setDeleteToast(err?.message || 'Could not delete user.');
        setTimeout(() => setDeleteToast(null), 4000);
        loadUsersList();
      }
    } else {
      // First tap -> switch to Confirm? state for 5 seconds
      if (deleteTimerRef.current) {
        clearTimeout(deleteTimerRef.current);
      }
      setConfirmDeleteId(userRecord.id);
      deleteTimerRef.current = setTimeout(() => {
        setConfirmDeleteId((cur) => (cur === userRecord.id ? null : cur));
        deleteTimerRef.current = null;
      }, 5000);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Dev Tools Panel"
      className="fixed inset-0 z-[100] bg-zinc-950/95 backdrop-blur-md flex flex-col overflow-hidden"
    >
      {/* Top Sheet Bar */}
      <div className="border-b border-zinc-850 bg-zinc-900/90 px-4 py-3.5 shrink-0">
        <div className="max-w-md mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-teal-500/15 border border-teal-500/30 flex items-center justify-center text-teal-400">
              <Terminal className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-zinc-100">Dev Tools</h2>
                <span className="px-1.5 py-0.5 rounded bg-teal-500/20 border border-teal-500/40 text-[9px] font-mono font-bold text-teal-300 uppercase tracking-wider">
                  isDev = true
                </span>
              </div>
              <span className="text-[11px] text-zinc-400 block">
                Signed in as @{userEmail || 'housefly'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onOpenHealthCheck && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenHealthCheck();
                }}
                aria-label="Open System Health Check"
                className="px-2.5 py-2 rounded-xl bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/40 text-teal-300 transition-colors flex items-center gap-1.5 text-xs font-bold"
              >
                <Activity className="w-3.5 h-3.5" />
                <span>Health Check</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Dev Tools"
              className="p-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-zinc-100 transition-colors flex items-center gap-1 text-xs font-medium"
            >
              <X className="w-4 h-4" />
              <span>Close</span>
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Sheet Content */}
      <div className="flex-1 overflow-y-auto px-4 py-5">
        <div className="max-w-md mx-auto space-y-5 pb-12">
          {/* 1. SEED DEMO ACCOUNT */}
          <div className="bg-zinc-900/90 border border-teal-500/30 rounded-2xl p-4 shadow-xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-teal-400" />
                <div>
                  <h3 className="text-xs font-bold text-zinc-100">Seed Demo Account</h3>
                  <span className="text-[10px] text-zinc-400 block">
                    Generate a populated 7-day demo user with meals, workouts, weights &amp; water
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSeedDemoAccount}
              disabled={isSeedingDemo}
              className="w-full py-2.5 px-4 bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-zinc-950 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-colors shadow-lg shadow-teal-500/20"
            >
              {isSeedingDemo ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  Seeding Demo Account...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  Seed Demo Account
                </>
              )}
            </button>

            {demoSeedError && (
              <p className="text-xs text-rose-300 bg-rose-950/50 border border-rose-900/60 rounded-xl p-2.5">
                {demoSeedError}
              </p>
            )}

            {demoSeedResult && (
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-teal-300 font-semibold">Demo Account Ready</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(
                        `${demoSeedResult.email} / ${demoSeedResult.password}`
                      );
                      setCopiedDemoCreds(true);
                      setTimeout(() => setCopiedDemoCreds(false), 2000);
                    }}
                    className="px-2 py-1 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 rounded-lg text-[10px] text-zinc-200 flex items-center gap-1"
                  >
                    {copiedDemoCreds ? (
                      <>
                        <Check className="w-3 h-3 text-teal-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copy Credentials
                      </>
                    )}
                  </button>
                </div>
                <div className="font-mono text-[11px] text-zinc-200 space-y-0.5">
                  <div>
                    Email / Username: <span className="text-teal-400">{demoSeedResult.email}</span>
                  </div>
                  <div>
                    Password: <span className="text-teal-400">{demoSeedResult.password}</span>
                  </div>
                  <div className="text-zinc-400 pt-1">
                    {demoSeedResult.daysLogged}d logged · {demoSeedResult.mealsLogged} meals ·{' '}
                    {demoSeedResult.exercisesLogged} workouts · {demoSeedResult.weightEntries} weights
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 2. COMMUNITY MODERATION */}
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 shadow-xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Flag className="w-4 h-4 text-amber-400" />
                <div>
                  <h3 className="text-xs font-bold text-zinc-100">Community moderation</h3>
                  <span className="text-[10px] text-zinc-400 block">
                    Review reported posts — delete violating posts or dismiss reports
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={loadReportedPosts}
                disabled={isLoadingReports}
                aria-label="Refresh reported posts"
                className="p-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingReports ? 'animate-spin text-teal-400' : ''}`} />
              </button>
            </div>

            {moderationNotice && (
              <div
                role="status"
                aria-live="polite"
                className="px-3 py-2 rounded-lg bg-teal-950/60 border border-teal-500/40 text-[11px] text-teal-200 font-medium"
              >
                {moderationNotice}
              </div>
            )}

            {isLoadingReports ? (
              <div className="space-y-2 py-2">
                <div className="h-16 rounded-xl bg-zinc-950 animate-pulse" />
              </div>
            ) : reportedPosts.length === 0 ? (
              <div className="py-5 text-center border border-dashed border-zinc-800 rounded-xl bg-zinc-950/60">
                <p className="text-xs text-zinc-400 font-medium">No reported posts in queue</p>
                <p className="text-[10px] text-zinc-500 mt-0.5">
                  Posts reported by community members will appear here.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {reportedPosts.map((report) => (
                  <div
                    key={report.id}
                    className="p-3 bg-zinc-950 border border-zinc-800 rounded-xl space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-zinc-100">
                            @{report.post?.username || 'user'}
                          </span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300">
                            Reported
                          </span>
                        </div>
                        <span className="text-[10px] text-zinc-500 block mt-0.5">
                          Reported by @{report.reportedByUsername} ·{' '}
                          {formatSafeTimestamp(report.createdAt)}
                        </span>
                      </div>
                    </div>

                    <p className="text-xs text-zinc-200 bg-zinc-900 border border-zinc-800/80 rounded-lg p-2.5 whitespace-pre-wrap break-words">
                      {report.post?.text || ''}
                    </p>

                    {report.post?.imageUrl && (
                      <div className="rounded-lg overflow-hidden border border-zinc-800 bg-zinc-900 max-h-36">
                        <img
                          src={report.post.imageUrl}
                          alt="Reported post attachment"
                          className="w-full h-full object-cover max-h-36"
                        />
                      </div>
                    )}

                    {report.reason && (
                      <p className="text-[11px] text-amber-300/90">
                        Reason: <span className="text-zinc-300">{report.reason}</span>
                      </p>
                    )}

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleDeleteReportedPost(report.postId)}
                        className="flex-1 py-2 px-3 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-lg text-xs flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete post
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDismissPostReport(report.id)}
                        className="flex-1 py-2 px-3 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-semibold rounded-lg text-xs flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-teal-400" />
                        Dismiss report
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* USER LIST SECTION */}
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-teal-400" />
                <div>
                  <h3 className="text-xs font-bold text-zinc-100">User List</h3>
                  <span className="text-[10px] text-zinc-400 block">
                    All registered user accounts sorted by registration date
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={loadUsersList}
                disabled={isLoadingUsers}
                className="p-1.5 bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 rounded-xl text-teal-400 transition-colors"
                title="Refresh user list"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingUsers ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {/* Search Box */}
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-zinc-500" />
              <input
                type="text"
                value={userSearchQuery}
                onChange={(e) => {
                  setUserSearchQuery(e.target.value);
                  setUserPage(0); // reset page on search
                }}
                placeholder="Search by username or user ID..."
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-8 pr-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-teal-500"
              />
            </div>

            {isLoadingUsers ? (
              <div className="py-8 text-center text-xs text-zinc-400">Loading user accounts...</div>
            ) : (
              (() => {
                // Filter the list
                const filtered = usersList.filter((u) => {
                  const q = userSearchQuery.toLowerCase();
                  return (
                    (u.username || '').toLowerCase().includes(q) ||
                    (u.id || '').toLowerCase().includes(q)
                  );
                });

                const itemsPerPage = 10;
                const totalPages = Math.ceil(filtered.length / itemsPerPage);
                const startIndex = userPage * itemsPerPage;
                const paginated = filtered.slice(startIndex, startIndex + itemsPerPage);

                return (
                  <div className="space-y-3">
                    <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950">
                      <table className="w-full text-left border-collapse min-w-[550px]">
                        <thead>
                          <tr className="border-b border-zinc-800 text-[10px] uppercase font-bold text-zinc-400 tracking-wider">
                            <th className="py-2.5 px-3">Username</th>
                            <th className="py-2.5 px-3">User ID</th>
                            <th className="py-2.5 px-3">isDev</th>
                            <th className="py-2.5 px-3">Created</th>
                            <th className="py-2.5 px-3">Last Login</th>
                            <th className="py-2.5 px-2 text-center">Inspect</th>
                            <th className="py-2.5 px-2 text-center">Delete</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-800/60 text-xs">
                          {paginated.length === 0 ? (
                            <tr>
                              <td colSpan={7} className="py-6 text-center text-[11px] text-zinc-500">
                                No user accounts match your search.
                              </td>
                            </tr>
                          ) : (
                            paginated.map((u) => (
                              <tr key={u.id} className="hover:bg-zinc-900/40 text-zinc-300">
                                <td className="py-2 px-3 font-semibold text-zinc-100">
                                  @{u.username}
                                </td>
                                <td className="py-2 px-3 font-mono text-[10px] text-zinc-400">
                                  {u.id}
                                </td>
                                <td className="py-2 px-3">
                                  {u.isDev ? (
                                    <span className="text-[10px] font-bold text-teal-400 px-1.5 py-0.5 rounded bg-teal-500/10 border border-teal-500/20">
                                      true
                                    </span>
                                  ) : (
                                    <span className="text-[10px] text-zinc-500 px-1.5 py-0.5 rounded bg-zinc-800/40 border border-zinc-800/50">
                                      false
                                    </span>
                                  )}
                                </td>
                                <td className="py-2 px-3 text-[10px] text-zinc-400">
                                  {formatSafeTimestamp(u.createdAt)}
                                </td>
                                <td className="py-2 px-3 text-[10px] text-zinc-400">
                                  {formatSafeTimestamp(u.updatedAt || u.createdAt)}
                                </td>
                                <td className="py-2 px-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() => handleQuickInspect(u.username)}
                                    className="px-2 py-1 bg-teal-500/10 hover:bg-teal-500 hover:text-zinc-950 border border-teal-500/20 text-teal-400 rounded-lg text-[10px] font-bold transition-all"
                                  >
                                    Inspect
                                  </button>
                                </td>
                                <td className="py-2 px-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteUserClick(u)}
                                    className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-all ${
                                      confirmDeleteId === u.id
                                        ? 'bg-rose-500/20 border border-rose-500 text-rose-400 hover:bg-rose-500 hover:text-white'
                                        : 'bg-zinc-850 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-300'
                                    }`}
                                  >
                                    {confirmDeleteId === u.id ? 'Confirm?' : 'Delete'}
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>

                    {/* Pagination Controls */}
                    {totalPages > 1 && (
                      <div className="flex items-center justify-between text-[11px] pt-1">
                        <span className="text-zinc-400 font-medium">
                          Showing {startIndex + 1}–{Math.min(startIndex + itemsPerPage, filtered.length)} of {filtered.length} users
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={userPage === 0}
                            onClick={() => setUserPage((p) => p - 1)}
                            className="px-2 py-1 bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 disabled:opacity-40 text-zinc-300 rounded-lg transition-colors"
                          >
                            Prev
                          </button>
                          <span className="px-2.5 text-zinc-300 font-mono">
                            Page {userPage + 1} of {totalPages}
                          </span>
                          <button
                            type="button"
                            disabled={userPage >= totalPages - 1}
                            onClick={() => setUserPage((p) => p + 1)}
                            className="px-2 py-1 bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 disabled:opacity-40 text-zinc-300 rounded-lg transition-colors"
                          >
                            Next
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()
            )}
          </div>

          {/* 3. ACCOUNT INSPECTOR & MANUAL CODE */}
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 shadow-xl space-y-3">
            <div className="flex items-center gap-2">
              <Search className="w-4 h-4 text-teal-400" />
              <div>
                <h3 className="text-xs font-bold text-zinc-100">Account Inspector &amp; Verification</h3>
                <span className="text-[10px] text-zinc-400 block">
                  Inspect user stats, last sign-in, or dispatch a manual verification code
                </span>
              </div>
            </div>

            <form onSubmit={handleInspectAccount} className="flex gap-2">
              <input
                type="text"
                value={inspectEmailInput}
                onChange={(e) => setInspectEmailInput(e.target.value)}
                placeholder="Username or email (e.g. housefly)..."
                className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-teal-500"
              />
              <button
                type="submit"
                disabled={isInspecting || !inspectEmailInput.trim()}
                className="px-3 py-2 bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-zinc-950 font-bold rounded-xl text-xs transition-colors"
              >
                {isInspecting ? '...' : 'Inspect'}
              </button>
              <button
                type="button"
                onClick={handleSendManualCode}
                disabled={isSendingManualCode || !inspectEmailInput.trim()}
                title="Send manual 6-digit verification code"
                className="px-2.5 py-2 bg-zinc-950 hover:bg-zinc-800 disabled:opacity-50 border border-zinc-800 text-teal-300 rounded-xl text-xs flex items-center gap-1 transition-colors"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Code</span>
              </button>
            </form>

            {inspectMessage && (
              <p className="text-xs text-teal-300 bg-zinc-950 border border-zinc-800 rounded-xl p-2.5">
                {inspectMessage}
              </p>
            )}

            {inspectedAccount && (
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 space-y-1.5 text-[11px] font-mono text-zinc-300">
                <div>
                  User ID: <span className="text-zinc-100">{inspectedAccount.userId || inspectedAccount.id || 'Not set'}</span>
                </div>
                <div>
                  Email / Username:{' '}
                  <span className="text-teal-400">
                    {inspectedAccount.email || inspectedAccount.username || inspectedAccount.profile?.username || 'Not set'}
                  </span>
                </div>
                <div>
                  Display Name:{' '}
                  <span className="text-zinc-100">
                    {inspectedAccount.displayName || inspectedAccount.name || inspectedAccount.profile?.name || inspectedAccount.username || 'Not set'}
                  </span>
                </div>
                <div>
                  Created:{' '}
                  <span className="text-zinc-100">
                    {formatSafeTimestamp(
                      inspectedAccount.createdAt ?? inspectedAccount.createdDate ?? inspectedAccount.profile?.createdAt,
                      'Not recorded'
                    )}
                  </span>
                </div>
                <div>
                  Last Signed In:{' '}
                  <span className="text-zinc-100">
                    {formatSafeTimestamp(
                      inspectedAccount.lastSignIn ?? inspectedAccount.lastLoginAt ?? inspectedAccount.updatedAt ?? inspectedAccount.createdAt,
                      'This is your first session'
                    )}
                  </span>
                </div>
                <div className="pt-1 text-zinc-400">
                  {(() => {
                    const days = inspectedAccount.daysLogged ?? inspectedAccount.days ?? 0;
                    const meals = inspectedAccount.mealsLogged ?? inspectedAccount.meals ?? inspectedAccount.stats?.mealsLoggedTotal ?? 0;
                    const weights = inspectedAccount.weightEntries ?? inspectedAccount.weights ?? 0;
                    const streak = inspectedAccount.currentStreak ?? inspectedAccount.streak ?? inspectedAccount.stats?.currentStreak ?? 0;
                    const xp = inspectedAccount.totalXP ?? inspectedAccount.totalXp ?? inspectedAccount.xp ?? inspectedAccount.stats?.totalXP ?? inspectedAccount.stats?.xp ?? 0;
                    return `${days} ${days === 1 ? 'day' : 'days'} logged · ${meals} ${meals === 1 ? 'meal' : 'meals'} · ${weights} ${weights === 1 ? 'weight' : 'weights'} · ${streak} day streak · ${xp} XP`;
                  })()}
                </div>

                {/* Debug Button to inspect Raw Database data & computations side by side */}
                <div className="pt-2 border-t border-zinc-900 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setShowInspectorDebug(!showInspectorDebug)}
                    className="px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-850 border border-zinc-750 text-teal-300 font-sans font-medium rounded-lg text-[11px] flex items-center gap-1.5 transition-colors"
                  >
                    <Code className="w-3.5 h-3.5 text-teal-400" />
                    <span>{showInspectorDebug ? 'Hide Raw Database Data' : 'Debug: Compare Raw Data & Calculations'}</span>
                  </button>
                  <span className="text-[10px] text-zinc-500 font-sans">
                    {showInspectorDebug ? 'Showing live comparison' : 'Click to inspect raw documents'}
                  </span>
                </div>

                {showInspectorDebug && inspectedAccount.debug && (
                  <div className="mt-3 pt-3 border-t border-zinc-800 space-y-3 font-sans text-xs">
                    <div className="flex items-center gap-1.5 text-teal-400 font-bold">
                      <Database className="w-3.5 h-3.5" />
                      <span>Raw Database Data &amp; Calculation Breakdown</span>
                    </div>

                    {/* Side-by-Side Comparison */}
                    <div className="overflow-x-auto">
                      <table className="w-full text-[11px] border-collapse">
                        <thead>
                          <tr className="border-b border-zinc-800 text-zinc-400 text-left">
                            <th className="py-1 px-2 font-semibold">Metric</th>
                            <th className="py-1 px-2 font-semibold text-zinc-200">Displayed Value</th>
                            <th className="py-1 px-2 font-semibold text-teal-300">Raw Data &amp; Calculation Formula</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-850 text-zinc-300">
                          <tr>
                            <td className="py-1.5 px-2 font-medium text-zinc-400">Days Logged</td>
                            <td className="py-1.5 px-2 font-mono font-bold text-zinc-100">
                              {inspectedAccount.daysLogged} days
                            </td>
                            <td className="py-1.5 px-2 font-mono text-[10px] text-zinc-400">
                              {inspectedAccount.debug.daysExplanation}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-1.5 px-2 font-medium text-zinc-400">Meals Logged</td>
                            <td className="py-1.5 px-2 font-mono font-bold text-zinc-100">
                              {inspectedAccount.mealsLogged} meals
                            </td>
                            <td className="py-1.5 px-2 font-mono text-[10px] text-zinc-400">
                              {inspectedAccount.debug.totalMealsCount} meal items across {inspectedAccount.debug.diaryEntriesCount} diaryEntries documents
                            </td>
                          </tr>
                          <tr>
                            <td className="py-1.5 px-2 font-medium text-zinc-400">Weight Entries</td>
                            <td className="py-1.5 px-2 font-mono font-bold text-zinc-100">
                              {inspectedAccount.weightEntries} weights
                            </td>
                            <td className="py-1.5 px-2 font-mono text-[10px] text-zinc-400">
                              {inspectedAccount.debug.weightEntriesCount} documents in weightEntries collection
                            </td>
                          </tr>
                          <tr>
                            <td className="py-1.5 px-2 font-medium text-zinc-400">Water Entries</td>
                            <td className="py-1.5 px-2 font-mono font-bold text-zinc-100">
                              {inspectedAccount.waterEntries || 0} water docs
                            </td>
                            <td className="py-1.5 px-2 font-mono text-[10px] text-zinc-400">
                              {inspectedAccount.debug.waterEntriesCount} documents in waterEntries collection
                            </td>
                          </tr>
                          <tr>
                            <td className="py-1.5 px-2 font-medium text-zinc-400">Streak</td>
                            <td className="py-1.5 px-2 font-mono font-bold text-teal-300">
                              {inspectedAccount.currentStreak}d
                            </td>
                            <td className="py-1.5 px-2 font-mono text-[10px] text-zinc-400">
                              {inspectedAccount.debug.streakExplanation}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-1.5 px-2 font-medium text-zinc-400">XP</td>
                            <td className="py-1.5 px-2 font-mono font-bold text-teal-300">
                              {inspectedAccount.totalXP} XP
                            </td>
                            <td className="py-1.5 px-2 font-mono text-[10px] text-zinc-400">
                              {inspectedAccount.debug.xpExplanation}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* Distinct Dates List */}
                    <div className="bg-zinc-900/60 p-2.5 rounded-lg border border-zinc-800 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                        Distinct Diary Dates ({inspectedAccount.debug.distinctDates.length}):
                      </div>
                      <div className="text-[10px] font-mono text-zinc-300 flex flex-wrap gap-1">
                        {inspectedAccount.debug.distinctDates.length > 0 ? (
                          inspectedAccount.debug.distinctDates.map((dateStr: string) => (
                            <span key={dateStr} className="px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-teal-300">
                              {dateStr}
                            </span>
                          ))
                        ) : (
                          <span className="text-zinc-500 italic">No diary entries found for this user</span>
                        )}
                      </div>
                    </div>

                    {/* Raw User Document */}
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                        Raw User Document (users/{inspectedAccount.userId}):
                      </span>
                      <pre className="p-2 rounded-lg bg-black/70 border border-zinc-850 text-[10px] font-mono text-zinc-300 overflow-x-auto max-h-40 leading-tight">
                        {JSON.stringify(inspectedAccount.debug.userDocument, null, 2)}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 4. SEND TEST EMAIL */}
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 shadow-xl space-y-3">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-teal-400" />
              <div>
                <h3 className="text-xs font-bold text-zinc-100">Send Test Email</h3>
                <span className="text-[10px] text-zinc-400 block">
                  Verify transactional email templates via Resend
                </span>
              </div>
            </div>

            <form onSubmit={handleSendTestEmail} className="space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="email"
                  value={testEmailRecipient}
                  onChange={(e) => setTestEmailRecipient(e.target.value)}
                  placeholder="Recipient email..."
                  className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-teal-500"
                />
                <select
                  value={testEmailTemplate}
                  onChange={(e) => setTestEmailTemplate(e.target.value as any)}
                  className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-teal-500"
                >
                  <option value="verification_code">Verification Code</option>
                  <option value="password_reset">Password Reset</option>
                  <option value="welcome">Welcome Email</option>
                  <option value="weekly_recap">Weekly Sunday AI Recap</option>
                  <option value="suspicious_login_alert">Suspicious Login Alert</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={isSendingTestEmail || !testEmailRecipient.trim()}
                className="w-full py-2 bg-zinc-950 hover:bg-zinc-850 disabled:opacity-50 border border-teal-500/40 text-teal-300 font-semibold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
                {isSendingTestEmail ? 'Sending...' : 'Send Test Email'}
              </button>
            </form>

            {testEmailStatus && (
              <p
                className={`text-[11px] font-mono rounded-xl p-2.5 border ${
                  testEmailError
                    ? 'text-rose-300 bg-rose-950/50 border-rose-900/60'
                    : 'text-teal-300 bg-zinc-950 border-zinc-800'
                }`}
              >
                {testEmailStatus}
              </p>
            )}
          </div>

          {/* 5. SECURITY EVENTS & RECENT ERRORS */}
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 shadow-xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-teal-400" />
                <div>
                  <h3 className="text-xs font-bold text-zinc-100">Security Events &amp; Error Logs</h3>
                  <span className="text-[10px] text-zinc-400 block">
                    Live audit trail &amp; recent backend exceptions
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => loadDiagnostics(securitySearch)}
                disabled={isLoadingSecurity || isLoadingErrors}
                aria-label="Refresh logs"
                className="p-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isLoadingSecurity || isLoadingErrors ? 'animate-spin text-teal-400' : ''}`}
                />
              </button>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={securitySearch}
                onChange={(e) => setSecuritySearch(e.target.value)}
                placeholder="Filter security events by user, IP, or type..."
                className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-teal-500"
              />
              <button
                type="button"
                onClick={() => loadDiagnostics(securitySearch)}
                className="px-3 py-1.5 bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 rounded-xl text-xs text-zinc-200"
              >
                Filter
              </button>
            </div>

            {securityAlerts.length > 0 && (
              <div className="space-y-1.5">
                {securityAlerts.map((alert, i) => (
                  <div
                    key={i}
                    className="p-2.5 bg-amber-950/40 border border-amber-500/40 rounded-xl text-[11px] text-amber-200 flex items-start gap-2"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold block">{alert.title}</span>
                      <span className="text-amber-300/90">{alert.detail}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
              {securityEvents.length === 0 ? (
                <p className="text-[11px] text-zinc-500 text-center py-3 bg-zinc-950 rounded-xl border border-zinc-800">
                  No security events matching filter.
                </p>
              ) : (
                securityEvents.slice(0, 12).map((evt) => (
                  <div
                    key={evt.id}
                    className="p-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-[11px] space-y-0.5"
                  >
                    <div className="flex items-center justify-between font-mono text-[10px] text-zinc-400">
                      <span className="text-teal-400 font-semibold">{evt.eventType}</span>
                      <span>{formatSafeTimestamp(evt.timestampMs || evt.timestamp)}</span>
                    </div>
                    <p className="text-zinc-200 text-xs">{evt.summary}</p>
                  </div>
                ))
              )}
            </div>

            {recentErrors.length > 0 && (
              <div className="pt-2 border-t border-zinc-800 space-y-1.5">
                <span className="text-[10px] font-mono uppercase tracking-wider text-rose-400 block">
                  Recent Backend Errors ({recentErrors.length})
                </span>
                <div className="max-h-32 overflow-y-auto space-y-1.5 pr-1">
                  {recentErrors.slice(0, 5).map((err) => (
                    <div
                      key={err.id}
                      className="p-2 bg-rose-950/30 border border-rose-900/50 rounded-lg text-[10px] font-mono text-rose-200"
                    >
                      <div className="flex justify-between text-rose-400">
                        <span>{err.endpoint}</span>
                        <span>{formatSafeTimestamp(err.timestamp)}</span>
                      </div>
                      <div className="truncate">{err.errorMessage}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {deleteToast && (
        <div className="fixed bottom-6 right-6 z-[160] bg-zinc-950 border border-teal-500/30 text-teal-400 px-4 py-3 rounded-xl shadow-2xl text-xs font-semibold flex items-center gap-2 animate-bounce">
          <span className="w-2 h-2 rounded-full bg-teal-400 animate-ping" />
          {deleteToast}
        </div>
      )}
    </div>
  );
};
