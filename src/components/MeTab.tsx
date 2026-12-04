import React, { useState, useEffect, useRef } from 'react';
import {
  Scale,
  Award,
  Download,
  AlertTriangle,
  Plus,
  Trash2,
  CheckCircle2,
  TrendingDown,
  Sparkles,
  Shield,
  Sun,
  Moon,
  Clock,
  Trophy,
  Compass,
  Bell,
  Smartphone,
  Calendar,
  BarChart3,
  CalendarCheck,
  Flame,
  BookOpen,
  Bookmark,
  Lock,
  Gift,
  Copy,
  Check,
  Globe,
  Upload,
  KeyRound,
  User,
  Bug,
  LogOut,
  Terminal,
  Flag,
  RefreshCw,
  Pencil,
  AlertCircle,
  Info,
  Mail,
  ExternalLink
} from 'lucide-react';
import { supabase, isStandalonePwa } from '../services/supabase.js';
import { useApp } from '../context/AppContext.js';
import { api } from '../services/api.js';
import { APP_VERSION } from '../utils/i18n.js';
import { SecretFooter } from './SecretFooter.js';
import { validateAndMigrateBackup, CURRENT_BACKUP_SCHEMA_VERSION } from '../utils/backupMigration.js';
import { WeeklyRecapModal } from './WeeklyRecapModal.js';
import { SocialAccountabilitySection } from './SocialAccountabilitySection.js';
import { ConfirmDialog } from './ConfirmDialog.js';
import { SwipeableItem } from './SwipeableItem.js';
import {
  hasCompleteProfileStats,
  calculateBmr,
  calculateMaintenanceCalories,
  calculateFormulaCalorieTarget,
  calculateDailyCalorieTarget,
  calculateMacroTargets,
  calculateProjectedGoalDetails,
  calculateProteinFloor,
  formatWeight
} from '../utils/nutritionMath.js';
import {
  useDebounce,
  validateAge,
  validateHeightCm,
  validateHeightImperial,
  validateWeight,
  validateBodyFat,
  getDateBounds,
  validateDateRange
} from '../utils/validation.js';
import { formatLocalDate, addDaysLocal } from '../utils/dateUtils.js';
import {
  shouldRunVictorySpellcheck,
  applySpellcheckWithOverrides,
  evaluateUserEditAgainstFixes,
  getRejectedWordsSnapshot,
  type AppliedCorrection
} from '../utils/victorySpellcheck.js';
import type { SupportedLanguage } from '../utils/i18n.js';
import type { UserProfile, CommunityPost, ReportedPostRecord } from '../types/index.js';

function cmToFtIn(cm: number): { ft: string; in: string } {
  if (!cm || cm <= 0) return { ft: '', in: '' };
  const totalInches = Math.round(cm / 2.54);
  const ft = Math.floor(totalInches / 12);
  const inc = totalInches % 12;
  return { ft: String(ft), in: String(inc) };
}

const BADGE_DEFINITIONS: Array<{ id: string; title: string; desc: string }> = [
  { id: 'First log', title: 'First Log', desc: 'Logged your first meal' },
  { id: '3-day streak', title: '3-Day Streak', desc: 'Logged consistency 3 days in a row' },
  { id: '7-day streak', title: '7-Day Streak', desc: 'Logged consistency 7 days in a row' },
  { id: '30-day streak', title: '30-Day Streak', desc: '1 month of consistent tracking' },
  { id: '100-day streak', title: '100-Day Streak', desc: 'Mastery of long-term habits' },
  { id: 'First workout', title: 'First Workout', desc: 'Logged your first exercise session' },
  { id: 'Hydrated', title: 'Hydrated', desc: 'Logged daily water consumption' },
  { id: 'First weigh-in', title: 'First Weigh-In', desc: 'Recorded baseline scale weight' },
  { id: 'Weighed 7 times', title: '7 Weigh-Ins', desc: 'Consistent scale monitoring' },
  { id: 'Weighed 30 times', title: '30 Weigh-Ins', desc: 'Comprehensive weight progression' },
  { id: '50 XP', title: '50 XP', desc: 'Earned 50 XP in ForkCount' },
  { id: '200 XP', title: '200 XP', desc: 'Earned 200 XP in ForkCount' },
  { id: '1000 XP', title: '1,000 XP', desc: 'Earned 1,000 XP milestone' },
  { id: '5000 XP', title: '5,000 XP', desc: 'Elite tracking veteran' }
];

interface MeTabProps {
  onOpenDescription?: () => void;
  onOpenPrivacy?: () => void;
  onOpenTerms?: () => void;
  onOpenHealthCheck?: () => void;
}

export const MeTab: React.FC<MeTabProps> = ({
  onOpenDescription,
  onOpenPrivacy,
  onOpenTerms,
  onOpenHealthCheck
}) => {
  const {
    userId,
    isDev,
    profile,
    updateUserProfile,
    weights,
    addWeightLog,
    deleteWeightLog,
    stats,
    victories,
    addVictoryItem,
    deleteVictoryItem,
    isGuest,
    guestRemainingMs,
    openAuthModal,
    resetGuestSession,
    refreshDayData,
    allDiaryItems,
    exercises,
    allExercises,
    waterGlasses,
    signOutUser,
    userEmail,
    showErrorToast
  } = useApp();

  const handleSignOut = async () => {
    try {
      await signOutUser();
      if (!isStandalonePwa() && onOpenDescription) {
        onOpenDescription();
      }
    } catch (err: any) {
      console.error('Sign out error:', err);
      showErrorToast(err?.message || 'Sign out failed.');
    }
  };

  const getBadgeProgress = (badgeId: string): { current: number; target: number; unit: string } => {
    const streak = stats?.foodStreak || 0;
    const xpVal = stats?.xp || 0;
    const weighCount = (weights || []).length;
    const mealCount = (allDiaryItems || []).length;
    const workoutCount = (allExercises || exercises || []).length;
    switch (badgeId) {
      case 'First log':
        return { current: Math.min(1, mealCount), target: 1, unit: 'meal' };
      case '3-day streak':
        return { current: Math.min(3, streak), target: 3, unit: 'days' };
      case '7-day streak':
        return { current: Math.min(7, streak), target: 7, unit: 'days' };
      case '30-day streak':
        return { current: Math.min(30, streak), target: 30, unit: 'days' };
      case '100-day streak':
        return { current: Math.min(100, streak), target: 100, unit: 'days' };
      case 'First workout':
        return { current: Math.min(1, workoutCount), target: 1, unit: 'workout' };
      case 'Hydrated':
        return { current: Math.min(1, waterGlasses > 0 ? 1 : 0), target: 1, unit: 'glass' };
      case 'First weigh-in':
        return { current: Math.min(1, weighCount), target: 1, unit: 'weigh-in' };
      case 'Weighed 7 times':
        return { current: Math.min(7, weighCount), target: 7, unit: 'weigh-ins' };
      case 'Weighed 30 times':
        return { current: Math.min(30, weighCount), target: 30, unit: 'weigh-ins' };
      case '50 XP':
        return { current: Math.min(50, xpVal), target: 50, unit: 'XP' };
      case '200 XP':
        return { current: Math.min(200, xpVal), target: 200, unit: 'XP' };
      case '1000 XP':
        return { current: Math.min(1000, xpVal), target: 1000, unit: 'XP' };
      case '5000 XP':
        return { current: Math.min(5000, xpVal), target: 5000, unit: 'XP' };
      default:
        return { current: 0, target: 1, unit: '' };
    }
  };

  // Account deletion modal state
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [devConfirmInput, setDevConfirmInput] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deletedBanner, setDeletedBanner] = useState<string | null>(() => {
    const msg = sessionStorage.getItem('forkcount_deleted_notice') || sessionStorage.getItem('caloriq_deleted_notice');
    if (msg) {
      sessionStorage.removeItem('forkcount_deleted_notice');
      sessionStorage.removeItem('caloriq_deleted_notice');
      return msg;
    }
    return null;
  });

  // #53, #58 Active sessions & Last signed in
  const [sessionsList, setSessionsList] = useState<Array<{ id: string; deviceLabel: string; ip: string; createdAt: string; lastActiveAt: string; isCurrent: boolean }>>([]);
  const rawLastSignedInAt = localStorage.getItem('forkcount_last_signed_in_at') || localStorage.getItem('caloriq_last_signed_in_at');
  const formattedLastSignedIn = (() => {
    const candidate = rawLastSignedInAt || (sessionsList || []).find((s) => s.isCurrent)?.createdAt || (sessionsList || [])[0]?.createdAt;
    if (!candidate || candidate === 'null' || candidate === 'undefined' || candidate === 'first_session') {
      return new Date().toLocaleDateString();
    }
    const num = Number(candidate);
    const d = !Number.isNaN(num) && num > 0 ? new Date(num) : new Date(String(candidate));
    if (Number.isNaN(d.getTime())) {
      return new Date().toLocaleDateString();
    }
    return d.toLocaleString();
  })();

  const safeProfile: UserProfile = {
    ...(profile || {}),
    name: profile?.name || '',
    username: profile?.username || '',
    age: profile?.age || 0,
    gender: profile?.gender || '',
    heightCm: profile?.heightCm || 0,
    fitnessLevel: profile?.fitnessLevel || '',
    currentWeightKg: profile?.currentWeightKg || 0,
    goalWeightKg: profile?.goalWeightKg || 0,
    dailyActivity: profile?.dailyActivity || '',
    goalSpeed: profile?.goalSpeed || '',
    diet: profile?.diet || 'none',
    exclusions: Array.isArray(profile?.exclusions) ? profile.exclusions : [],
    unitSystem: profile?.unitSystem || 'metric'
  };

  // Form State
  const [formData, setFormData] = useState<UserProfile>(safeProfile);
  const [heightFtInput, setHeightFtInput] = useState<string>(() => cmToFtIn(safeProfile.heightCm).ft);
  const [heightInInput, setHeightInInput] = useState<string>(() => cmToFtIn(safeProfile.heightCm).in);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [showProjectedWhy, setShowProjectedWhy] = useState(false);
  const [localGoalSpeedOverride, setLocalGoalSpeedOverride] = useState(false);
  const debouncedFormData = useDebounce(formData, 400);

  const activeUsername = (safeProfile.username || formData?.username || 'housefly')
    .replace(/^@/, '')
    .split('@')[0];

  const isDevAccount =
    !isGuest &&
    (Boolean(isDev) ||
      Boolean(profile?.isDev) ||
      userId === 'usr_dev_housefly' ||
      userId === 'usr_545648c7-5e38-44fc-adc5-373e0b3e5e18' ||
      activeUsername.toLowerCase() === 'housefly');

  // "Why I started" pinned card state (#42)
  const [whyText, setWhyText] = useState(safeProfile.pinnedWhy || '');
  const [isEditingWhy, setIsEditingWhy] = useState(!safeProfile.pinnedWhy);

  const [isEditingTarget, setIsEditingTarget] = useState(false);
  const [customTargetInput, setCustomTargetInput] = useState('');
  const [isSavingTarget, setIsSavingTarget] = useState(false);
  const [targetSaveSuccess, setTargetSaveSuccess] = useState(false);
  const [bmrWarningData, setBmrWarningData] = useState<{
    enteredKcal: number;
    bmrKcal: number;
  } | null>(null);
  const [showBmrExplainWhy, setShowBmrExplainWhy] = useState(false);

  // Non-scale victories (#41) + AI spellcheck with human override
  const [newVictory, setNewVictory] = useState('');
  const [victoryOriginalBeforeAi, setVictoryOriginalBeforeAi] = useState<string | null>(null);
  const [showVictoryAiHint, setShowVictoryAiHint] = useState(false);
  const currentVictoryTextRef = useRef('');
  const victoryOriginalBeforeAiRef = useRef<string | null>(null);
  const activeVictoryFixesRef = useRef<AppliedCorrection[]>([]);
  const lastSpellcheckedTextRef = useRef<string>('');
  const lastCorrectedWordCountRef = useRef<number>(0);
  const hasCompletedPassRef = useRef<boolean>(false);
  const spellcheckDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spellcheckAbortRef = useRef<AbortController | null>(null);
  const spellcheckSeqRef = useRef<number>(0);
  const skipNextVictoryBlurRef = useRef<boolean>(false);

  // Email change flow state
  const [showEmailChange, setShowEmailChange] = useState(false);
  const [newEmailInput, setNewEmailInput] = useState('');
  const [emailChangeStatus, setEmailChangeStatus] = useState<string | null>(null);
  const [isUpdatingEmail, setIsUpdatingEmail] = useState(false);

  // #55 Username change flow state
  const [showUsernameChange, setShowUsernameChange] = useState(false);
  const [usernameChangeCurrentPwd, setUsernameChangeCurrentPwd] = useState('');
  const [usernameChangeNewUsername, setUsernameChangeNewUsername] = useState('');
  const [usernameChangeStatus, setUsernameChangeStatus] = useState<string | null>(null);
  const [isUpdatingUsername, setIsUpdatingUsername] = useState(false);

  // #56 Password change flow state
  const [showPasswordChange, setShowPasswordChange] = useState(false);
  const [currentPasswordInput, setCurrentPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [passwordChangeStatus, setPasswordChangeStatus] = useState<string | null>(null);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [isExportingData, setIsExportingData] = useState(false);
  const [isFreezingStreak, setIsFreezingStreak] = useState(false);
  const [isSavingWhy, setIsSavingWhy] = useState(false);
  const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);
  const [isRevokingAllSessions, setIsRevokingAllSessions] = useState(false);

  // #62 Report a bug state
  const [bugDescription, setBugDescription] = useState('');
  const [bugStatus, setBugStatus] = useState<string | null>(null);
  const [isSendingBug, setIsSendingBug] = useState(false);

  // #79, #80 Backup import state
  const [backupImportStatus, setBackupImportStatus] = useState<string | null>(null);

  // Referral code state
  const myReferralCode =
    safeProfile.referralCode ||
    `CQ${(userId || 'GUEST').replace(/[^a-zA-Z0-9]/g, '').slice(0, 5).toUpperCase()}`;
  const [friendCodeInput, setFriendCodeInput] = useState('');
  const [referralMsg, setReferralMsg] = useState<string | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);

  // Weight Log input
  const [newWeight, setNewWeight] = useState('');
  const [weightDate, setWeightDate] = useState(formatLocalDate());
  const [weightError, setWeightError] = useState<string | null>(null);
  const debouncedNewWeight = useDebounce(newWeight, 400);
  const { minDate, maxDate } = getDateBounds();

  // Clear confirmation modal
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  // #60 Weekly recap modal trigger
  const [showRecapModal, setShowRecapModal] = useState(false);
  // #57 Custom reminder times
  const [reminders, setReminders] = useState({
    breakfast: safeProfile.reminderTimes?.breakfast || '08:00',
    lunch: safeProfile.reminderTimes?.lunch || '13:00',
    dinner: safeProfile.reminderTimes?.dinner || '19:00',
    water: safeProfile.reminderTimes?.water || '15:00'
  });

  useEffect(() => {
    setFormData(safeProfile);
    setWhyText(safeProfile.pinnedWhy || '');
    const converted = cmToFtIn(safeProfile.heightCm);
    setHeightFtInput(converted.ft);
    setHeightInInput(converted.in);
  }, [profile]);

  useEffect(() => {
    if (!isGuest) {
      api.getSessions()
        .then((res) => setSessionsList(res.sessions || []))
        .catch((err) => {
          console.error('MeTab getSessions error:', err);
        });
    }
  }, [isGuest]);

  // Math recalculations live from form data (only when all required fields are answered)
  const isProfileComplete = hasCompleteProfileStats(formData);
  const currentBmrKcal = calculateBmr(formData);
  const currentMaintenanceKcal = calculateMaintenanceCalories(formData);
  const formulaTargetKcal = calculateFormulaCalorieTarget(formData);
  const isCustomCalorieOverride = Boolean(
    formData.customCalorieTarget ||
      (formData.targetCalories &&
        formulaTargetKcal > 0 &&
        Math.abs(formData.targetCalories - formulaTargetKcal) > 1)
  );
  const currentTargetKcal = isCustomCalorieOverride
    ? calculateDailyCalorieTarget(formData)
    : formulaTargetKcal || calculateDailyCalorieTarget(formData);
  const currentMacros = calculateMacroTargets(
    currentTargetKcal,
    formData.goal,
    formData.currentWeightKg,
    formData.bodyFatPercent
  );
  const projectedGoalDetails = calculateProjectedGoalDetails(
    formData,
    weights,
    localGoalSpeedOverride
  );
  const projectedGoalDate = projectedGoalDetails.dateText;

  const handleSaveWhy = async () => {
    if (isSavingWhy) return;
    setIsSavingWhy(true);
    try {
      await updateUserProfile({ pinnedWhy: whyText.trim() });
      setIsEditingWhy(false);
      setSaveStatus('Saved your "Why I started" statement.');
      setTimeout(() => setSaveStatus(null), 2500);
    } catch (err: any) {
      console.error('handleSaveWhy error:', err);
      showErrorToast(err?.message || 'Could not save your statement.');
    } finally {
      setIsSavingWhy(false);
    }
  };

  // #6 Streak freeze logic (one "protect a missed day" per month)
  const currentMonthPrefix = formatLocalDate().slice(0, 7); // YYYY-MM
  const freezesUsed = safeProfile.streakFreezesUsed || [];
  const usedThisMonth = freezesUsed.find(d => d.startsWith(currentMonthPrefix));

  const handleUseStreakFreeze = async () => {
    if (usedThisMonth || isFreezingStreak) return;
    setIsFreezingStreak(true);
    try {
      const yStr = addDaysLocal(new Date(), -1);
      const nextFreezes = [...freezesUsed, yStr];
      await updateUserProfile({ streakFreezesUsed: nextFreezes });
      setSaveStatus(`Streak freeze activated for ${yStr}`);
      setTimeout(() => setSaveStatus(null), 3000);
    } catch (err: any) {
      console.error('handleUseStreakFreeze error:', err);
      showErrorToast(err?.message || 'Failed to activate streak freeze.');
    } finally {
      setIsFreezingStreak(false);
    }
  };

  // #55 Theme mode toggle (dark | light | auto)
  const currentThemeMode = formData?.themeMode || safeProfile.themeMode || 'dark';
  const handleSetTheme = async (mode: 'dark' | 'light' | 'auto') => {
    try {
      localStorage.setItem('forkcount_theme_mode', mode);
    } catch {
      // ignore
    }
    setFormData(prev => ({ ...prev, themeMode: mode }));
    updateUserProfile({ themeMode: mode }).catch((err: any) => {
      console.error('Theme mode save error:', err);
      showErrorToast(err?.message || 'Could not save theme preference.');
    });
  };

  const cancelPendingVictorySpellcheck = () => {
    if (spellcheckDebounceRef.current) {
      clearTimeout(spellcheckDebounceRef.current);
      spellcheckDebounceRef.current = null;
    }
    if (spellcheckAbortRef.current) {
      spellcheckAbortRef.current.abort();
      spellcheckAbortRef.current = null;
    }
    spellcheckSeqRef.current += 1;
  };

  const resetVictorySpellcheckState = () => {
    cancelPendingVictorySpellcheck();
    currentVictoryTextRef.current = '';
    victoryOriginalBeforeAiRef.current = null;
    activeVictoryFixesRef.current = [];
    lastSpellcheckedTextRef.current = '';
    lastCorrectedWordCountRef.current = 0;
    hasCompletedPassRef.current = false;
    setVictoryOriginalBeforeAi(null);
    setShowVictoryAiHint(false);
  };

  useEffect(() => {
    return () => {
      if (spellcheckDebounceRef.current) {
        clearTimeout(spellcheckDebounceRef.current);
      }
      if (spellcheckAbortRef.current) {
        spellcheckAbortRef.current.abort();
      }
    };
  }, []);

  const runVictorySpellcheck = async (textToCheck: string) => {
    if (!shouldRunVictorySpellcheck(textToCheck)) return;
    if (textToCheck === lastSpellcheckedTextRef.current) return;

    const wordCount = textToCheck.trim().split(/\s+/).filter(Boolean).length;
    if (hasCompletedPassRef.current && wordCount <= lastCorrectedWordCountRef.current) {
      return;
    }

    if (spellcheckAbortRef.current) {
      spellcheckAbortRef.current.abort();
    }
    const controller = new AbortController();
    spellcheckAbortRef.current = controller;
    const seq = ++spellcheckSeqRef.current;
    lastSpellcheckedTextRef.current = textToCheck;

    const aiSuggestion = await api.spellcheckVictory(
      textToCheck,
      getRejectedWordsSnapshot(),
      controller.signal
    );

    if (
      seq !== spellcheckSeqRef.current ||
      controller.signal.aborted ||
      currentVictoryTextRef.current !== textToCheck
    ) {
      return;
    }

    if (!aiSuggestion) return;

    const applied = applySpellcheckWithOverrides(textToCheck, aiSuggestion);
    const nextWordCount = applied.finalText.trim().split(/\s+/).filter(Boolean).length;
    lastCorrectedWordCountRef.current = nextWordCount;

    if (!applied.changed) {
      return;
    }

    hasCompletedPassRef.current = true;
    if (victoryOriginalBeforeAiRef.current === null) {
      victoryOriginalBeforeAiRef.current = textToCheck;
      setVictoryOriginalBeforeAi(textToCheck);
    }

    const mergedFixes = [...activeVictoryFixesRef.current];
    for (const fix of applied.appliedFixes) {
      if (!mergedFixes.some((existing) => existing.originalLower === fix.originalLower)) {
        mergedFixes.push(fix);
      }
    }
    activeVictoryFixesRef.current = mergedFixes;
    lastSpellcheckedTextRef.current = applied.finalText;
    currentVictoryTextRef.current = applied.finalText;
    setNewVictory(applied.finalText);
    setShowVictoryAiHint(true);
  };

  const handleVictoryInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    currentVictoryTextRef.current = val;
    setNewVictory(val);

    if (spellcheckDebounceRef.current) {
      clearTimeout(spellcheckDebounceRef.current);
      spellcheckDebounceRef.current = null;
    }
    if (spellcheckAbortRef.current) {
      spellcheckAbortRef.current.abort();
      spellcheckAbortRef.current = null;
    }

    if (!val.trim()) {
      resetVictorySpellcheckState();
      return;
    }

    if (activeVictoryFixesRef.current.length > 0) {
      const { shouldHideHint } = evaluateUserEditAgainstFixes(
        val,
        activeVictoryFixesRef.current,
        victoryOriginalBeforeAiRef.current
      );
      if (shouldHideHint) {
        setShowVictoryAiHint(false);
      }
    }

    const wordCount = val.trim().split(/\s+/).filter(Boolean).length;
    if (hasCompletedPassRef.current && wordCount <= lastCorrectedWordCountRef.current) {
      return;
    }

    if (shouldRunVictorySpellcheck(val)) {
      spellcheckDebounceRef.current = setTimeout(() => {
        spellcheckDebounceRef.current = null;
        void runVictorySpellcheck(val);
      }, 800);
    }
  };

  const handleVictoryInputBlur = () => {
    if (skipNextVictoryBlurRef.current) {
      skipNextVictoryBlurRef.current = false;
      return;
    }
    if (spellcheckDebounceRef.current) {
      clearTimeout(spellcheckDebounceRef.current);
      spellcheckDebounceRef.current = null;
    }
    const val = currentVictoryTextRef.current;
    if (shouldRunVictorySpellcheck(val)) {
      void runVictorySpellcheck(val);
    }
  };

  const handleAddVictory = async (e: React.FormEvent) => {
    e.preventDefault();
    skipNextVictoryBlurRef.current = false;
    const finalText = newVictory.trim();
    if (!finalText) {
      resetVictorySpellcheckState();
      return;
    }
    if (activeVictoryFixesRef.current.length > 0) {
      evaluateUserEditAgainstFixes(
        newVictory,
        activeVictoryFixesRef.current,
        victoryOriginalBeforeAiRef.current
      );
    }
    try {
      await addVictoryItem(finalText);
      resetVictorySpellcheckState();
      setNewVictory('');
    } catch (err: any) {
      console.error('handleAddVictory error:', err);
      showErrorToast(err?.message || 'Failed to save victory.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);

    const ageErr = validateAge(formData.age);
    if (ageErr) {
      setProfileError(ageErr);
      return;
    }
    const heightErr =
      formData.unitSystem === 'imperial'
        ? validateHeightImperial(heightFtInput, heightInInput || '0')
        : validateHeightCm(formData.heightCm);
    if (heightErr) {
      setProfileError(heightErr);
      return;
    }
    const currWeightVal =
      formData.unitSystem === 'metric'
        ? formData.currentWeightKg
        : Math.round(formData.currentWeightKg * 2.20462 * 10) / 10;
    const weightErr = validateWeight(currWeightVal, formData.unitSystem);
    if (weightErr) {
      setProfileError(weightErr);
      return;
    }
    if (formData.goalWeightKg > 0) {
      const goalVal =
        formData.unitSystem === 'metric'
          ? formData.goalWeightKg
          : Math.round(formData.goalWeightKg * 2.20462 * 10) / 10;
      const goalWeightErr = validateWeight(goalVal, formData.unitSystem);
      if (goalWeightErr) {
        setProfileError(goalWeightErr);
        return;
      }
    }
    const bfErr = validateBodyFat(formData.bodyFatPercent);
    if (bfErr) {
      setProfileError(bfErr);
      return;
    }

    const computedFormulaTarget = calculateFormulaCalorieTarget(formData);
    const nextTargetCalories =
      formData.customCalorieTarget && formData.targetCalories && formData.targetCalories > 0
        ? Math.round(formData.targetCalories)
        : computedFormulaTarget > 0
          ? computedFormulaTarget
          : formData.targetCalories;

    const payload: UserProfile = {
      ...formData,
      targetCalories: nextTargetCalories
    };
    setFormData(payload);
    try {
      await updateUserProfile(payload);
      setSaveStatus('Profile and macro targets updated successfully!');
      setTimeout(() => setSaveStatus(null), 3000);
    } catch (err: any) {
      console.error('handleSaveProfile error:', err);
      setProfileError(err?.message || 'Failed to save profile.');
      showErrorToast(err?.message || 'Failed to save profile.');
    }
  };

  const handleAddWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    setWeightError(null);

    const dateErr = validateDateRange(weightDate);
    if (dateErr) {
      setWeightError(dateErr);
      return;
    }
    const wErr = validateWeight(newWeight, formData.unitSystem);
    if (wErr) {
      setWeightError(wErr);
      return;
    }
    const w = parseFloat(newWeight);
    if (!w || w <= 0) return;

    const weightInKg = formData.unitSystem === 'imperial' ? Math.round((w / 2.20462) * 10) / 10 : w;
    try {
      await addWeightLog(weightInKg, weightDate);
      setNewWeight('');
    } catch (err: any) {
      console.error('handleAddWeight error:', err);
      setWeightError(err?.message || 'Could not log weight.');
      showErrorToast(err?.message || 'Could not log weight.');
    }
  };

  const handleExportData = async () => {
    if (isGuest || isExportingData) return;
    setIsExportingData(true);
    try {
      const [allRes, savedRes, tmplRes] = await Promise.all([
        api.getAllDiary().catch((err) => {
          console.error('Export getAllDiary error:', err);
          return { items: allDiaryItems };
        }),
        api.getSavedFoods().catch((err) => {
          console.error('Export getSavedFoods error:', err);
          return { foods: [] };
        }),
        api.getTemplates().catch((err) => {
          console.error('Export getTemplates error:', err);
          return { templates: [] };
        })
      ]);

      const diaryByDate: Record<string, any[]> = {};
      for (const item of allRes.items || allDiaryItems) {
        if (!diaryByDate[item.date]) diaryByDate[item.date] = [];
        diaryByDate[item.date].push(item);
      }

      let serverExport: any = {};
      try {
        serverExport = await api.exportData();
      } catch (err) {
        console.error('Export api.exportData error:', err);
      }

      const cleanExport = {
        schemaVersion: CURRENT_BACKUP_SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        profile,
        diary: diaryByDate,
        weights,
        water: serverExport.water || { [formatLocalDate()]: waterGlasses },
        savedFoods: savedRes.foods || serverExport.savedFoods || [],
        recipes: serverExport.recipes || [],
        templates: tmplRes.templates || serverExport.templates || [],
        exercise: serverExport.exercise || exercises,
        plans: serverExport.plans || []
      };

      const todayStr = formatLocalDate();
      const blob = new Blob([JSON.stringify(cleanExport, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `forkcount-export-${todayStr}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      console.error('handleExportData error:', err);
      showErrorToast(err?.message || 'Failed to export data.');
    } finally {
      setIsExportingData(false);
    }
  };

  const handleImportBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupImportStatus('Validating backup file...');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const migrated = validateAndMigrateBackup(parsed);
      await api.importBackupData(migrated as unknown as Record<string, unknown>);
      await refreshDayData();
      setBackupImportStatus(
        migrated.migratedFromVersion
          ? `Backup restored and migrated from v${migrated.migratedFromVersion} to v${migrated.schemaVersion}.`
          : 'Backup restored successfully.'
      );
    } catch (err: any) {
      setBackupImportStatus(err?.message || 'Invalid backup JSON file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmitBugReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bugDescription.trim() || isSendingBug) return;
    setIsSendingBug(true);
    setBugStatus(null);
    try {
      const recentErrors = (((window as any).__forkcountConsoleErrors || (window as any).__caloriqConsoleErrors) || []).slice(-5);
      await api.submitBugReport({
        description: bugDescription.trim(),
        browser: navigator.userAgent,
        os: navigator.platform || 'Unknown OS',
        screenSize: `${window.innerWidth}x${window.innerHeight}`,
        route: window.location.pathname,
        consoleErrors: recentErrors
      });
      setBugDescription('');
      setBugStatus('Bug report submitted with diagnostic details. Thank you.');
    } catch (err: any) {
      setBugStatus(err?.message || 'Could not send bug report.');
    } finally {
      setIsSendingBug(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    setDeleteError(null);
    if (isDevAccount && devConfirmInput.trim().toLowerCase() !== 'housefly') {
      setDeleteError('Dev Account Protection: Type "housefly" to confirm deletion.');
      return;
    }
    setIsDeleting(true);
    try {
      await api.deleteAccount();
    } catch (err: any) {
      console.error('Error during account deletion:', err);
    } finally {
      localStorage.clear();
      sessionStorage.clear();
      await signOutUser();
    }
  };

  const handleRedeemReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = friendCodeInput.trim().toUpperCase();
    if (!code) return;
    if (code === myReferralCode) {
      setReferralMsg('You cannot use your own referral code.');
      return;
    }
    const used = safeProfile.usedReferrals || [];
    if (used.includes(code)) {
      setReferralMsg('This referral code has already been used.');
      return;
    }
    const nextXp = (safeProfile.xp || stats.xp || 0) + 500;
    try {
      await updateUserProfile({
        xp: nextXp,
        referralCode: myReferralCode,
        usedReferrals: [...used, code]
      });
      setFriendCodeInput('');
      setReferralMsg('Referral applied. You and your friend both earned +500 XP.');
    } catch (err: any) {
      console.error('handleRedeemReferral error:', err);
      showErrorToast(err?.message || 'Could not redeem referral code.');
    }
  };

  const handleConfirmClear = async () => {
    try {
      await api.clearAllData();
      setShowClearConfirm(false);
      await refreshDayData();
      setSaveStatus('All local tracking data cleared.');
      setTimeout(() => setSaveStatus(null), 3000);
    } catch (err: any) {
      console.error('handleConfirmClear error:', err);
      showErrorToast(err?.message || 'Failed to clear tracking data.');
    }
  };

  // Weight Trend Line (SVG)
  const sortedWeights = [...(weights || [])].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const minWeight = sortedWeights.length > 0 ? Math.min(...sortedWeights.map(w => w.weightKg)) - 1 : 60;
  const maxWeight = sortedWeights.length > 0 ? Math.max(...sortedWeights.map(w => w.weightKg)) + 1 : 75;
  const weightRange = maxWeight - minWeight || 1;

  const points = sortedWeights.map((w, idx) => {
    const x = sortedWeights.length === 1 ? 50 : (idx / (sortedWeights.length - 1)) * 260 + 20;
    const y = 90 - ((w.weightKg - minWeight) / weightRange) * 70;
    return `${x},${y}`;
  }).join(' ');

  // GUEST MODE ME TAB
  if (isGuest) {
    const hoursLeft = Math.max(0, Math.ceil(guestRemainingMs / (1000 * 60 * 60)));
    const h = Math.floor(guestRemainingMs / (1000 * 60 * 60));
    const m = Math.floor((guestRemainingMs % (1000 * 60 * 60)) / (1000 * 60));
    const s = Math.floor((guestRemainingMs % (1000 * 60)) / 1000);

    const lockedFeatures = [
      { label: 'Reports', icon: BarChart3 },
      { label: 'Weight tracking', icon: Scale },
      { label: 'Meal plans', icon: CalendarCheck },
      { label: 'Exercise log', icon: Flame },
      { label: 'Recipes', icon: BookOpen },
      { label: 'Saved foods', icon: Bookmark },
      { label: 'Streaks', icon: Award },
      { label: 'Export', icon: Download }
    ];

    return (
      <div className="space-y-5 pb-8 max-w-md mx-auto">
        {deletedBanner && (
          <div className="p-4 bg-teal-950/60 border border-teal-500/40 rounded-2xl text-xs text-teal-200 font-medium text-center">
            {deletedBanner}
          </div>
        )}

        <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-6 shadow-xl space-y-5 text-center">
          <div className="w-12 h-12 rounded-2xl bg-teal-500/15 border border-teal-500/30 flex items-center justify-center text-teal-400 mx-auto">
            <Clock className="w-6 h-6" />
          </div>

          <div className="space-y-1.5">
            <h2 className="font-display text-lg font-semibold text-zinc-100">
              Guest session — expires in {hoursLeft} {hoursLeft === 1 ? 'hour' : 'hours'}
            </h2>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 font-mono text-sm font-bold text-teal-400">
              <span>
                {String(h).padStart(2, '0')}h : {String(m).padStart(2, '0')}m : {String(s).padStart(2, '0')}s
              </span>
            </div>
            <p className="text-xs text-zinc-400 pt-1">
              Sign up within 24 hours to keep everything you logged today and sync across devices.
            </p>
          </div>

          <button
            type="button"
            onClick={() => openAuthModal()}
            aria-label="Create your account"
            className="w-full min-h-[48px] py-3 bg-teal-500 hover:bg-teal-400 text-zinc-950 font-bold rounded-xl text-sm transition-colors shadow-lg shadow-teal-500/20"
          >
            Create your account
          </button>

          <div className="pt-4 border-t border-zinc-800 text-left space-y-3">
            <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 block">
              What you&apos;ll unlock
            </span>
            <div className="grid grid-cols-2 gap-2">
              {lockedFeatures.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.label}
                    className="p-2.5 rounded-xl bg-zinc-950/70 border border-zinc-800/80 flex items-center gap-2.5 text-zinc-500"
                  >
                    <Icon className="w-4 h-4 text-zinc-600 shrink-0" />
                    <span className="text-xs text-zinc-400">{item.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* #55 Dark / Light / Auto Theme Toggle */}
        <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 shadow-xl flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-300">Appearance Theme</span>
          <div className="flex items-center gap-1 bg-zinc-950 p-1 rounded-lg border border-zinc-800">
            <button
              type="button"
              onClick={() => handleSetTheme('dark')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors ${
                currentThemeMode === 'dark'
                  ? 'bg-teal-500 text-zinc-950 font-semibold'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Moon className="w-3 h-3" />
              Dark
            </button>
            <button
              type="button"
              onClick={() => handleSetTheme('light')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors ${
                currentThemeMode === 'light'
                  ? 'bg-teal-500 text-zinc-950 font-semibold'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Sun className="w-3 h-3" />
              Light
            </button>
            <button
              type="button"
              onClick={() => handleSetTheme('auto')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors ${
                currentThemeMode === 'auto'
                  ? 'bg-teal-500 text-zinc-950 font-semibold'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Clock className="w-3 h-3" />
              Auto
            </button>
          </div>
        </div>

        {/* Legal & Website Links */}
        <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 shadow-xl space-y-2">
          {onOpenDescription && (
            <button
              type="button"
              onClick={onOpenDescription}
              aria-label="View ForkCount landing page"
              className="w-full p-2.5 bg-zinc-950 hover:bg-zinc-850 border border-zinc-800 rounded-xl text-xs font-medium text-teal-300 flex items-center justify-center gap-2 transition-colors"
            >
              <Sparkles className="w-4 h-4 text-teal-400" />
              About ForkCount
            </button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <a
              href="/privacy"
              onClick={(e) => {
                if (onOpenPrivacy) {
                  e.preventDefault();
                  onOpenPrivacy();
                }
              }}
              className="p-2.5 bg-zinc-950 hover:bg-zinc-850 border border-zinc-800 rounded-xl text-xs font-medium text-zinc-300 flex items-center justify-center gap-1.5 transition-colors"
            >
              <Shield className="w-3.5 h-3.5 text-teal-400" />
              Privacy Policy
            </a>
            <a
              href="/terms"
              onClick={(e) => {
                if (onOpenTerms) {
                  e.preventDefault();
                  onOpenTerms();
                }
              }}
              className="p-2.5 bg-zinc-950 hover:bg-zinc-850 border border-zinc-800 rounded-xl text-xs font-medium text-zinc-300 flex items-center justify-center gap-1.5 transition-colors"
            >
              <Lock className="w-3.5 h-3.5 text-teal-400" />
              Terms of Service
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-8 max-w-md mx-auto">
      {deletedBanner && (
        <div className="p-4 bg-teal-950/60 border border-teal-500/40 rounded-2xl text-xs text-teal-200 font-medium text-center">
          {deletedBanner}
        </div>
      )}
      {/* #42 "Why I started" Card — Pinned to the top of the Me tab */}
      <div className="bg-zinc-900/90 border border-teal-500/30 rounded-2xl p-4 shadow-xl space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-teal-400" />
            <h4 className="text-xs font-semibold uppercase tracking-wider text-teal-400">
              Why I Started
            </h4>
          </div>
          {!isEditingWhy && (
            <button
              type="button"
              onClick={() => setIsEditingWhy(true)}
              className="text-[11px] text-zinc-400 hover:text-teal-300 transition-colors"
            >
              Edit
            </button>
          )}
        </div>

        {isEditingWhy ? (
          <div className="space-y-2">
            <input
              type="text"
              value={whyText}
              onChange={(e) => setWhyText(e.target.value)}
              placeholder="Write your core reason once (e.g. Have steady energy for my family)..."
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-teal-500"
            />
            <div className="flex justify-end gap-2">
              {safeProfile.pinnedWhy && (
                <button
                  type="button"
                  onClick={() => {
                    setWhyText(safeProfile.pinnedWhy || '');
                    setIsEditingWhy(false);
                  }}
                  className="px-2.5 py-1 text-xs text-zinc-400 hover:text-zinc-200"
                >
                  Cancel
                </button>
              )}
              <button
                type="button"
                onClick={handleSaveWhy}
                className="px-3 py-1 bg-teal-500 hover:bg-teal-400 text-zinc-950 font-semibold rounded-lg text-xs"
              >
                Pin Reason
              </button>
            </div>
          </div>
        ) : (
          <p className="text-sm font-medium text-zinc-100 leading-relaxed">
            &ldquo;{safeProfile.pinnedWhy}&rdquo;
          </p>
        )}
      </div>

      {/* Profile & Target Header Card */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-teal-500/10 border border-teal-500/20 text-teal-400 flex items-center justify-center font-bold text-lg font-mono">
              {(formData.name || 'U').slice(0, 1).toUpperCase()}
            </div>
            <div>
              <h3 className="text-base font-bold text-zinc-100">{formData.name || 'Set up your profile'}</h3>
              <span className="text-xs text-zinc-500 font-mono">
                Level {stats.level} · {stats.xp} XP · {stats.foodStreak || 0}d streak
              </span>
            </div>
          </div>

          <div className="text-right">
            {isProfileComplete && currentTargetKcal > 0 ? (
              <>
                <span className="text-xl font-extrabold text-teal-400 font-mono block">
                  {currentTargetKcal}
                </span>
                <span className="text-[10px] text-zinc-500 uppercase">kcal / day</span>
              </>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal()}
                className="px-3 py-1.5 bg-teal-500 hover:bg-teal-400 text-zinc-950 font-semibold rounded-xl text-xs transition-colors"
              >
                Finish profile questions
              </button>
            )}
          </div>
        </div>

        {formData.gender === 'prefer_not_to_say' && (
          <div className="p-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-[11px] text-zinc-300">
            Gender is set to &ldquo;Prefer not to say&rdquo; — ForkCount is using the average of the male and female Mifflin-St Jeor calorie formulas.
          </div>
        )}

        {/* Adaptive BMR Floor: Targets updated based on new weight note */}
        {profile.targetsUpdatedFromWeight && (
          <div className="p-3 bg-teal-950/60 border border-teal-500/40 rounded-xl text-xs text-teal-300 flex items-center justify-between gap-2 shadow-sm">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-teal-400 shrink-0" />
              <span className="font-medium">Targets updated based on your new weight.</span>
            </div>
            <button
              type="button"
              onClick={() => {
                updateUserProfile({ targetsUpdatedFromWeight: false }).catch((err: any) => {
                  console.error('Dismiss weight target note error:', err);
                  showErrorToast(err?.message || 'Could not dismiss notice.');
                });
              }}
              className="text-teal-400 hover:text-teal-200 text-xs px-2 py-0.5 rounded hover:bg-teal-900/40"
              title="Dismiss"
            >
              ✕
            </button>
          </div>
        )}

        {/* Medical condition advisory note */}
        {(formData.hasMetabolicCondition || profile.hasMetabolicCondition) && (
          <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span className="leading-relaxed">
              Your calorie target is calculated from a standard formula. It may not fit if you have a metabolic condition. Talk to your doctor before following it.
            </span>
          </div>
        )}

        {/* Calculated BMR, Maintenance, Macros & Projected Goal Date (only shown when all required questions are answered) */}
        {isProfileComplete && currentTargetKcal > 0 && (
          <>
            <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800 grid grid-cols-2 gap-2 text-center text-xs font-mono">
              <div>
                <span className="text-zinc-500 block text-[10px]">BMR (At Rest)</span>
                <span className="font-bold text-zinc-200">{currentBmrKcal} kcal</span>
              </div>
              <div>
                <span className="text-zinc-500 block text-[10px]">Maintenance</span>
                <span className="font-bold text-zinc-200">{currentMaintenanceKcal} kcal</span>
              </div>
            </div>

            <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800 grid grid-cols-3 gap-2 text-center text-xs font-mono">
              <div>
                <span className="text-zinc-500 block text-[10px]">Carbs (40%)</span>
                <span className="font-bold text-blue-400">{currentMacros.carbsGrams}g</span>
              </div>
              <div>
                <span className="text-zinc-500 block text-[10px]">Fat (30%)</span>
                <span className="font-bold text-amber-400">{currentMacros.fatGrams}g</span>
              </div>
              <div>
                <span className="text-zinc-500 block text-[10px]">Protein (30%)</span>
                <span className="font-bold text-red-400">{currentMacros.proteinGrams}g</span>
              </div>
            </div>

            {/* Protein Floor & Muscle Protection */}
            <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800 space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-zinc-300">
                <span className="text-zinc-400">Calculated protein:</span>
                <span className="font-mono font-medium text-zinc-200">
                  {currentMacros.calculatedProteinGrams ?? currentMacros.proteinGrams}g
                </span>
              </div>
              <div className="flex items-center justify-between text-zinc-300">
                <span className="text-zinc-400">Minimum protein:</span>
                <span className="font-mono font-bold text-teal-400">
                  {currentMacros.minProteinGrams ?? calculateProteinFloor(formData.currentWeightKg, formData.bodyFatPercent)}g
                </span>
              </div>
              {currentMacros.proteinRaisedToFloor && (
                <div className="text-[11px] text-teal-300 font-medium flex items-center gap-1.5 pt-0.5">
                  <Shield className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                  <span>Protein target raised to protect muscle mass.</span>
                </div>
              )}
              <p className="text-[11px] text-zinc-500 pt-1 border-t border-zinc-800/80 leading-relaxed">
                Below 1.6 g of protein per kg of lean body mass, users lose muscle faster than fat.
              </p>
            </div>

            {/* Daily Calorie Target Row with inline editor */}
            <div className="bg-zinc-950 p-3.5 rounded-xl border border-zinc-800">
              <div className="flex items-center justify-between gap-3">
                <div
                  onClick={() => {
                    if (!isEditingTarget) {
                      setCustomTargetInput(String(currentTargetKcal));
                      setIsEditingTarget(true);
                    }
                  }}
                  className="cursor-pointer flex-1"
                >
                  <span className="text-xs font-semibold text-zinc-300 block">Daily calorie target</span>
                  <div className="flex items-baseline gap-1.5 mt-0.5">
                    <span className="text-lg font-mono font-bold text-teal-400">
                      {currentTargetKcal.toLocaleString()}
                    </span>
                    <span className="text-xs text-zinc-500 font-mono">kcal / day</span>
                    {isCustomCalorieOverride ? (
                      <span className="ml-2 text-[10px] text-teal-400/80 bg-teal-500/10 px-1.5 py-0.5 rounded font-mono">
                        Custom override
                      </span>
                    ) : (
                      <span className="ml-2 text-[10px] text-zinc-500 bg-zinc-800/40 px-1.5 py-0.5 rounded font-mono">
                        Formula target
                      </span>
                    )}
                  </div>
                </div>

                {!isEditingTarget ? (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomTargetInput(String(currentTargetKcal));
                      setIsEditingTarget(true);
                    }}
                    className="p-2 rounded-xl bg-zinc-855 hover:bg-zinc-800 text-zinc-300 hover:text-teal-300 transition-colors flex items-center gap-1.5 text-xs font-semibold border border-zinc-750"
                    title="Edit daily calorie target"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                ) : (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const val = parseInt(customTargetInput, 10);
                      if (isNaN(val) || val <= 0) return;

                      // Check BMR floor: don't just block, explain and offer 3 options
                      if (currentBmrKcal > 0 && val < currentBmrKcal && !profile.bmrFloorOverridden) {
                        setBmrWarningData({ enteredKcal: val, bmrKcal: currentBmrKcal });
                        setShowBmrExplainWhy(false);
                        return;
                      }

                      setIsSavingTarget(true);
                      try {
                        await updateUserProfile({ targetCalories: val, customCalorieTarget: true });
                        setFormData((prev) => ({ ...prev, targetCalories: val, customCalorieTarget: true }));
                        setIsEditingTarget(false);
                        setTargetSaveSuccess(true);
                        setTimeout(() => setTargetSaveSuccess(false), 3000);
                      } catch (err: any) {
                        console.error('Target save failed:', err);
                        showErrorToast(err?.message || 'Could not save daily calorie target.');
                      } finally {
                        setIsSavingTarget(false);
                      }
                    }}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="number"
                      min="500"
                      max="10000"
                      autoFocus
                      value={customTargetInput}
                      onChange={(e) => setCustomTargetInput(e.target.value)}
                      placeholder="kcal"
                      className="w-24 bg-zinc-900 border border-teal-500 rounded-xl px-2.5 py-1.5 text-xs font-mono text-zinc-100 text-right focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isSavingTarget || !customTargetInput}
                      className="px-3 py-1.5 bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-zinc-950 font-bold text-xs rounded-xl transition-colors"
                    >
                      {isSavingTarget ? 'Saving...' : 'Save'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingTarget(false)}
                      className="px-2 py-1.5 text-zinc-400 hover:text-zinc-200 text-xs"
                    >
                      Cancel
                    </button>
                  </form>
                )}
              </div>
              {targetSaveSuccess && (
                <p className="text-[11px] text-teal-400 mt-2 font-mono flex items-center gap-1">
                  <Check className="w-3 h-3" /> Daily target saved — Diary recalculated immediately.
                </p>
              )}
            </div>

            {/* BMR Floor Explanation Modal / Dialog */}
            {bmrWarningData && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-fadeIn">
                <div className="w-full max-w-md rounded-2xl border border-amber-500/40 bg-zinc-900 p-5 shadow-2xl space-y-4">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-zinc-100">Metabolic Floor Warning</h3>
                      <p className="text-xs text-zinc-300 leading-relaxed">
                        {bmrWarningData.enteredKcal.toLocaleString()} kcal is{' '}
                        {Math.round((bmrWarningData.enteredKcal / bmrWarningData.bmrKcal) * 100)}% of your BMR (
                        {bmrWarningData.bmrKcal.toLocaleString()} kcal). Eating below BMR for weeks can cost you muscle, not just fat.
                      </p>
                    </div>
                  </div>

                  {showBmrExplainWhy && (
                    <div className="p-3 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-zinc-400 leading-relaxed space-y-1.5 animate-fadeIn">
                      <p className="font-semibold text-zinc-200">Why does your body need BMR?</p>
                      <p>
                        Basal Metabolic Rate (BMR) is the minimum energy required to keep vital organs running at complete rest. Consistently eating below BMR slows metabolic adaptation and prompts the body to break down lean muscle tissue for fuel. Eating at or above BMR preserves lean muscle and sustains long-term metabolic health.
                      </p>
                    </div>
                  )}

                  <div className="space-y-2 pt-1">
                    <button
                      type="button"
                      disabled={isSavingTarget}
                      onClick={async () => {
                        const safeTarget = bmrWarningData.bmrKcal;
                        setIsSavingTarget(true);
                        try {
                          await updateUserProfile({ targetCalories: safeTarget, customCalorieTarget: true });
                          setFormData((prev) => ({ ...prev, targetCalories: safeTarget, customCalorieTarget: true }));
                          setCustomTargetInput(String(safeTarget));
                          setBmrWarningData(null);
                          setIsEditingTarget(false);
                          setTargetSaveSuccess(true);
                          setTimeout(() => setTargetSaveSuccess(false), 3000);
                        } catch (err: any) {
                          console.error('Safe BMR target save failed:', err);
                          showErrorToast(err?.message || 'Failed to save target.');
                        } finally {
                          setIsSavingTarget(false);
                        }
                      }}
                      className="w-full py-2.5 px-3 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-zinc-950 text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-lg shadow-teal-500/20"
                    >
                      <Shield className="w-4 h-4" />
                      <span>{isSavingTarget ? 'Saving...' : `Use my safe target (${bmrWarningData.bmrKcal.toLocaleString()} kcal)`}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowBmrExplainWhy((prev) => !prev)}
                      className="w-full py-2 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-750 text-zinc-200 text-xs font-medium border border-zinc-700 transition-all flex items-center justify-center gap-1.5"
                    >
                      <Info className="w-3.5 h-3.5 text-zinc-400" />
                      <span>Explain why</span>
                    </button>

                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setBmrWarningData(null);
                          setShowBmrExplainWhy(false);
                        }}
                        className="text-xs text-zinc-400 hover:text-zinc-200 py-1 px-2"
                      >
                        Cancel
                      </button>

                      <button
                        type="button"
                        disabled={isSavingTarget}
                        onClick={async () => {
                          const overrideTarget = bmrWarningData.enteredKcal;
                          setIsSavingTarget(true);
                          try {
                            await updateUserProfile({
                              targetCalories: overrideTarget,
                              customCalorieTarget: true,
                              bmrFloorOverridden: true,
                              bmrFloorOverriddenAt: Date.now()
                            });
                            setFormData((prev) => ({
                              ...prev,
                              targetCalories: overrideTarget,
                              customCalorieTarget: true,
                              bmrFloorOverridden: true
                            }));
                            setBmrWarningData(null);
                            setIsEditingTarget(false);
                            setTargetSaveSuccess(true);
                            setTimeout(() => setTargetSaveSuccess(false), 3000);
                          } catch (err: any) {
                            console.error('Override BMR target save failed:', err);
                            showErrorToast(err?.message || 'Failed to save override target.');
                          } finally {
                            setIsSavingTarget(false);
                          }
                        }}
                        className="text-xs text-amber-400 hover:text-amber-300 font-semibold py-1 px-2 underline underline-offset-4"
                      >
                        Override anyway
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {projectedGoalDate && (
              <div className="bg-teal-950/40 border border-teal-900/60 rounded-xl p-3 space-y-1.5 text-xs text-teal-300">
                <div className="flex items-start gap-2.5">
                  <TrendingDown className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                  <div className="flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-semibold">Projected Target Date:</span>
                      <span className="text-teal-200 font-mono">
                        {projectedGoalDetails.isMaintain ? '—' : projectedGoalDate}
                      </span>
                    </div>
                    {!projectedGoalDetails.isMaintain && projectedGoalDetails.calculationText && (
                      <p className="text-[11px] text-zinc-400">
                        {projectedGoalDetails.calculationText}
                      </p>
                    )}
                    {!projectedGoalDetails.isMaintain && (
                      <div className="flex items-center gap-2 text-[11px] text-teal-300/90">
                        <span>Based on your goal speed.</span>
                      </div>
                    )}
                    {!projectedGoalDetails.isMaintain && projectedGoalDetails.isCappedAtTwoYears && (
                      <p className="text-[11px] text-amber-300 font-medium">
                        Long-term trend — keep logging to refine.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* #6 Streak Freeze (1 per month) */}
        <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Shield className="w-4 h-4 text-teal-400 shrink-0" />
            <div>
              <span className="text-xs font-semibold text-zinc-200 block">Monthly Streak Freeze</span>
              <span className="text-[11px] text-zinc-500">
                {usedThisMonth
                  ? `Used this month (${usedThisMonth})`
                  : '1 available this month to protect a missed day'}
              </span>
            </div>
          </div>
          <button
            type="button"
            disabled={Boolean(usedThisMonth)}
            onClick={handleUseStreakFreeze}
            className="px-3 py-1.5 bg-teal-500/15 hover:bg-teal-500/25 disabled:opacity-40 border border-teal-500/30 text-teal-300 rounded-xl text-xs font-semibold transition-colors"
          >
            {usedThisMonth ? 'Protected' : 'Protect Missed Day'}
          </button>
        </div>

        {/* #55 Dark / Light / Auto Theme Toggle */}
        <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-300">Appearance Theme</span>
          <div className="flex items-center gap-1 bg-zinc-900 p-1 rounded-lg border border-zinc-800">
            <button
              type="button"
              onClick={() => handleSetTheme('dark')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors ${
                currentThemeMode === 'dark'
                  ? 'bg-teal-500 text-zinc-950 font-semibold'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Moon className="w-3 h-3" />
              Dark
            </button>
            <button
              type="button"
              onClick={() => handleSetTheme('light')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors ${
                currentThemeMode === 'light'
                  ? 'bg-teal-500 text-zinc-950 font-semibold'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Sun className="w-3 h-3" />
              Light
            </button>
            <button
              type="button"
              onClick={() => handleSetTheme('auto')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors ${
                currentThemeMode === 'auto'
                  ? 'bg-teal-500 text-zinc-950 font-semibold'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Clock className="w-3 h-3" />
              Auto
            </button>
          </div>
        </div>
      </div>

      {/* REFERRAL CODE CARD (+500 XP for both friends) */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 shadow-xl space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Gift className="w-4 h-4 text-teal-400" />
            <h4 className="text-sm font-semibold text-zinc-200">Referral Code (+500 XP)</h4>
          </div>
          <span className="text-[10px] font-mono text-teal-400">One-time use per friend</span>
        </div>

        <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 flex items-center justify-between">
          <div>
            <span className="text-[10px] text-zinc-500 uppercase block">Your Invite Code</span>
            <span className="text-sm font-bold font-mono text-teal-300 tracking-wider">
              {myReferralCode}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(myReferralCode);
              setCopiedRef(true);
              setTimeout(() => setCopiedRef(false), 2000);
            }}
            aria-label="Copy referral code"
            className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors"
          >
            {copiedRef ? <Check className="w-3.5 h-3.5 text-teal-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedRef ? 'Copied' : 'Copy'}
          </button>
        </div>

        <form onSubmit={handleRedeemReferral} className="flex gap-2">
          <input
            type="text"
            value={friendCodeInput}
            onChange={(e) => setFriendCodeInput(e.target.value)}
            placeholder="Enter a friend's code for +500 XP..."
            className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 font-mono uppercase placeholder:normal-case placeholder:text-zinc-600 focus:outline-none focus:border-teal-500"
          />
          <button
            type="submit"
            aria-label="Redeem referral code"
            className="px-3 py-2 bg-teal-500 hover:bg-teal-400 text-zinc-950 font-semibold rounded-xl text-xs shrink-0 transition-colors"
          >
            Redeem
          </button>
        </form>

        {referralMsg && (
          <p className="text-[11px] text-teal-300 font-medium">{referralMsg}</p>
        )}
      </div>

      {saveStatus && (
        <div className="p-3 bg-teal-950/60 border border-teal-800/80 rounded-xl text-xs text-teal-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0" />
          <span>{saveStatus}</span>
        </div>
      )}

      {/* #41 Non-Scale Victories */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 shadow-xl space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-teal-400" />
            <h4 className="text-sm font-semibold text-zinc-200">Non-Scale Victories</h4>
          </div>
          <span className="text-[11px] font-mono text-zinc-500">{(victories || []).length} wins</span>
        </div>

        <form onSubmit={handleAddVictory} className="space-y-1.5">
          <div className="flex gap-2">
            <input
              type="text"
              value={newVictory}
              data-original-text={victoryOriginalBeforeAi ?? undefined}
              onChange={handleVictoryInputChange}
              onBlur={handleVictoryInputBlur}
              placeholder="Add Win"
              className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-teal-500"
            />
            <button
              type="submit"
              onMouseDown={() => {
                skipNextVictoryBlurRef.current = true;
              }}
              className="px-3 py-2 bg-teal-500 hover:bg-teal-400 text-zinc-950 font-semibold text-xs rounded-xl flex items-center gap-1 transition-colors shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Win
            </button>
          </div>
          {showVictoryAiHint && (
            <div className="flex items-center gap-1 px-1 text-[11px] text-teal-400/90">
              <Sparkles className="w-3 h-3 shrink-0" />
              <span>AI corrected</span>
            </div>
          )}
        </form>

        {(victories || []).length === 0 ? (
          <p className="text-xs text-zinc-500 text-center py-2">
            Record private milestones beyond the scale.
          </p>
        ) : (
          <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
            {(victories || []).map((v) => (
              <SwipeableItem
                key={v.id}
                itemTitle={v.text}
                onSwipeLeftDelete={() => deleteVictoryItem(v.id)}
              >
                <div className="p-2.5 bg-zinc-950/70 border border-zinc-850 rounded-xl flex items-center justify-between text-xs">
                  <div>
                    <span className="text-zinc-200 font-medium block">{v.text}</span>
                    <span className="text-[10px] text-zinc-500 font-mono">{v.date}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteVictoryItem(v.id)}
                    aria-label={`Delete victory ${v.text}`}
                    className="p-1 text-zinc-600 hover:text-rose-400 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </SwipeableItem>
            ))}
          </div>
        )}
      </div>

      {/* Profile Settings Form */}
      <form onSubmit={handleSaveProfile} className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-semibold text-zinc-200">Physiology & Goal Settings</h4>
          <button
            type="button"
            onClick={() => {
              const nextUnit = formData.unitSystem === 'metric' ? 'imperial' : 'metric';
              if (formData.heightCm > 0) {
                const converted = cmToFtIn(formData.heightCm);
                setHeightFtInput(converted.ft);
                setHeightInInput(converted.in);
              }
              setFormData(prev => ({
                ...prev,
                unitSystem: nextUnit
              }));
              updateUserProfile({ unitSystem: nextUnit }).catch((err: any) => {
                console.error('Unit system save error:', err);
                showErrorToast(err?.message || 'Could not save unit preference.');
              });
            }}
            className="px-2.5 py-1 bg-zinc-950 border border-zinc-800 rounded-lg text-xs font-mono text-teal-400 hover:border-zinc-700 transition-colors"
          >
            {formData.unitSystem.toUpperCase()} UNITS
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Name</label>
            <input
              type="text"
              value={formData.name || ''}
              onChange={(e) => setFormData(p => ({ ...p, name: e.target.value }))}
              placeholder="Your name"
              required
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-teal-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Gender</label>
            <select
              value={formData.gender || ''}
              onChange={(e) => setFormData(p => ({ ...p, gender: e.target.value as any }))}
              required
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-teal-500"
            >
              <option value="">Select gender</option>
              <option value="female">Female (floor 1200 kcal)</option>
              <option value="male">Male (floor 1500 kcal)</option>
              <option value="prefer_not_to_say">Prefer not to say (average of both formulas)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Age</label>
            <input
              type="number"
              min="13"
              max="120"
              value={formData.age > 0 ? formData.age : ''}
              onChange={(e) => setFormData(p => ({ ...p, age: e.target.value ? Number(e.target.value) : 0 }))}
              placeholder="13–120"
              required
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-teal-500 font-mono"
            />
            {debouncedFormData.age > 0 && validateAge(debouncedFormData.age) && (
              <span className="text-[10px] text-rose-400 mt-1 block">
                {validateAge(debouncedFormData.age)}
              </span>
            )}
            {formData.age >= 13 && formData.age < 18 && (
              <span className="text-[10px] text-amber-400 mt-1 block">
                Use ForkCount with a parent or guardian.
              </span>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">
              Height ({formData.unitSystem === 'metric' ? 'cm' : 'ft / in'})
            </label>
            {formData.unitSystem === 'metric' ? (
              <>
                <input
                  type="number"
                  min="50"
                  max="250"
                  step="any"
                  value={formData.heightCm > 0 ? Math.round(formData.heightCm * 10) / 10 : ''}
                  onChange={(e) => {
                    const nextCm = e.target.value ? Number(e.target.value) : 0;
                    setFormData(p => ({ ...p, heightCm: nextCm }));
                    const converted = cmToFtIn(nextCm);
                    setHeightFtInput(converted.ft);
                    setHeightInInput(converted.in);
                  }}
                  placeholder="e.g. 165"
                  required
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-teal-500 font-mono"
                />
                {debouncedFormData.heightCm > 0 && validateHeightCm(debouncedFormData.heightCm) && (
                  <span className="text-[10px] text-rose-400 mt-1 block">
                    {validateHeightCm(debouncedFormData.heightCm)}
                  </span>
                )}
              </>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div className="relative">
                    <input
                      type="number"
                      min="1"
                      max="8"
                      value={heightFtInput}
                      onChange={(e) => {
                        const nextFt = e.target.value;
                        setHeightFtInput(nextFt);
                        const ft = parseFloat(nextFt);
                        const inc = parseFloat(heightInInput || '0');
                        if (!nextFt && !heightInInput) {
                          setFormData(p => ({ ...p, heightCm: 0 }));
                          return;
                        }
                        const totalInches = (!isNaN(ft) ? ft * 12 : 0) + (!isNaN(inc) ? inc : 0);
                        const nextCm = totalInches > 0 ? Math.round(totalInches * 2.54 * 10) / 10 : 0;
                        setFormData(p => ({ ...p, heightCm: nextCm }));
                      }}
                      placeholder="ft"
                      aria-label="Height feet"
                      required
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-2 pr-7 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-teal-500 font-mono"
                    />
                    <span className="absolute right-2.5 top-2 text-[10px] font-mono text-zinc-500 pointer-events-none">
                      ft
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      max="11"
                      value={heightInInput}
                      onChange={(e) => {
                        const nextIn = e.target.value;
                        setHeightInInput(nextIn);
                        const ft = parseFloat(heightFtInput || '0');
                        const inc = parseFloat(nextIn || '0');
                        if (!heightFtInput && !nextIn) {
                          setFormData(p => ({ ...p, heightCm: 0 }));
                          return;
                        }
                        const totalInches = (!isNaN(ft) ? ft * 12 : 0) + (!isNaN(inc) ? inc : 0);
                        const nextCm = totalInches > 0 ? Math.round(totalInches * 2.54 * 10) / 10 : 0;
                        setFormData(p => ({ ...p, heightCm: nextCm }));
                      }}
                      placeholder="in"
                      aria-label="Height inches"
                      required
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-2 pr-7 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-teal-500 font-mono"
                    />
                    <span className="absolute right-2.5 top-2 text-[10px] font-mono text-zinc-500 pointer-events-none">
                      in
                    </span>
                  </div>
                </div>
                {heightFtInput !== '' && validateHeightImperial(heightFtInput, heightInInput || '0') && (
                  <span className="text-[10px] text-rose-400 mt-1 block">
                    {validateHeightImperial(heightFtInput, heightInInput || '0')}
                  </span>
                )}
              </>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">
              Current Weight ({formData.unitSystem === 'metric' ? 'kg' : 'lbs'})
            </label>
            <input
              type="number"
              step="0.1"
              min={formData.unitSystem === 'metric' ? 20 : 44}
              max={formData.unitSystem === 'metric' ? 500 : 1100}
              value={
                formData.currentWeightKg > 0
                  ? formData.unitSystem === 'metric'
                    ? formData.currentWeightKg
                    : Math.round(formData.currentWeightKg * 2.20462 * 10) / 10
                  : ''
              }
              onChange={(e) => {
                if (!e.target.value) {
                  setFormData(p => ({ ...p, currentWeightKg: 0 }));
                  return;
                }
                const val = parseFloat(e.target.value) || 0;
                const inKg = formData.unitSystem === 'metric' ? val : val / 2.20462;
                setFormData(p => ({ ...p, currentWeightKg: Math.round(inKg * 10) / 10 }));
              }}
              placeholder="e.g. 70"
              required
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-teal-500 font-mono"
            />
            {debouncedFormData.currentWeightKg > 0 &&
              validateWeight(
                debouncedFormData.unitSystem === 'metric'
                  ? debouncedFormData.currentWeightKg
                  : Math.round(debouncedFormData.currentWeightKg * 2.20462 * 10) / 10,
                debouncedFormData.unitSystem
              ) && (
                <span className="text-[10px] text-rose-400 mt-1 block">
                  {validateWeight(
                    debouncedFormData.unitSystem === 'metric'
                      ? debouncedFormData.currentWeightKg
                      : Math.round(debouncedFormData.currentWeightKg * 2.20462 * 10) / 10,
                    debouncedFormData.unitSystem
                  )}
                </span>
              )}
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">
              Goal Weight ({formData.unitSystem === 'metric' ? 'kg' : 'lbs'})
            </label>
            <input
              type="number"
              step="0.1"
              min={formData.unitSystem === 'metric' ? 20 : 44}
              max={formData.unitSystem === 'metric' ? 500 : 1100}
              value={
                formData.goalWeightKg > 0
                  ? formData.unitSystem === 'metric'
                    ? formData.goalWeightKg
                    : Math.round(formData.goalWeightKg * 2.20462 * 10) / 10
                  : ''
              }
              onChange={(e) => {
                if (!e.target.value) {
                  setFormData(p => ({ ...p, goalWeightKg: 0 }));
                  return;
                }
                const val = parseFloat(e.target.value) || 0;
                const inKg = formData.unitSystem === 'metric' ? val : val / 2.20462;
                setFormData(p => ({ ...p, goalWeightKg: Math.round(inKg * 10) / 10 }));
              }}
              placeholder=""
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-teal-500 font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Body Fat % (optional)</label>
            <input
              type="number"
              min="3"
              max="60"
              value={formData.bodyFatPercent || ''}
              onChange={(e) => setFormData(p => ({ ...p, bodyFatPercent: e.target.value ? Number(e.target.value) : undefined }))}
              placeholder="e.g. 18 (uses Katch-McArdle)"
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-teal-500 font-mono"
            />
            {debouncedFormData.bodyFatPercent !== undefined &&
              validateBodyFat(debouncedFormData.bodyFatPercent) && (
                <span className="text-[10px] text-rose-400 mt-1 block">
                  {validateBodyFat(debouncedFormData.bodyFatPercent)}
                </span>
              )}
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Fitness Level</label>
            <select
              value={formData.fitnessLevel || ''}
              onChange={(e) => setFormData(p => ({ ...p, fitnessLevel: e.target.value as any }))}
              required
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-teal-500"
            >
              <option value="">Select fitness level</option>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-400 mb-1">Daily Activity Level</label>
          <select
            value={formData.dailyActivity || ''}
            onChange={(e) => setFormData(p => ({ ...p, dailyActivity: e.target.value as any }))}
            required
            className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-teal-500"
          >
            <option value="">Select your activity level</option>
            <option value="sedentary">Sedentary (1.2×) · Desk job, minimal walking</option>
            <option value="light">Lightly Active (1.375×) · 1-3 workouts / week</option>
            <option value="moderate">Moderately Active (1.55×) · 3-5 workouts / week</option>
            <option value="active">Very Active (1.725×) · 6-7 intense sessions</option>
            <option value="athlete">Athlete (1.9×) · Physical job + training</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-400 mb-1">Goal</label>
          <select
            value={formData.goalSpeed || ''}
            onChange={(e) => {
              const nextSpeed = e.target.value as UserProfile['goalSpeed'];
              setLocalGoalSpeedOverride(true);
              setFormData((p) => ({
                ...p,
                goalSpeed: nextSpeed,
                customCalorieTarget: false,
                targetCalories: undefined,
                goalSpeedOverriddenAt: Date.now()
              }));
            }}
            required
            className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-teal-500"
          >
            <option value="">Select your goal</option>
            <option value="lose_slow">Lose Slow (−250 kcal/day · ~0.25 kg/wk)</option>
            <option value="lose_normal">Lose fat — about 0.5 kg per week (−500 kcal/day)</option>
            <option value="lose_fast">Lose Fast (−750 kcal/day · ~0.75 kg/wk)</option>
            <option value="lose_aggressive">Lose faster — up to 1 kg/week (aggressive)</option>
            <option value="maintain">Maintain — eat at your maintenance (0 adjustment)</option>
            <option value="gain_slow">Build muscle — small lean surplus (+250 kcal/day)</option>
            <option value="gain_normal">Gain Normal (+500 kcal/day)</option>
          </select>
          <p className="text-[11px] text-zinc-400 mt-1.5 leading-relaxed">
            Only if you&apos;ve been losing at this rate already and feel well. Not recommended to start here.
          </p>
        </div>

        {/* Dietary Preference & Exclusions (synced with public.profiles.diet & exclusions) */}
        <div className="space-y-3 pt-2 border-t border-zinc-800/80">
          <div>
            <label htmlFor="profile-diet-select" className="block text-xs font-medium text-zinc-400 mb-1">
              Dietary Preference
            </label>
            <select
              id="profile-diet-select"
              aria-label="Dietary Preference"
              value={(formData.diet || 'none').toLowerCase()}
              onChange={(e) => {
                const nextDiet = e.target.value;
                setFormData((p) => ({ ...p, diet: nextDiet }));
                updateUserProfile({ diet: nextDiet, exclusions: formData.exclusions || [] }).catch((err: any) => {
                  console.error('Diet preference save error:', err);
                  showErrorToast(err?.message || 'Could not save dietary preference.');
                });
              }}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-teal-500"
            >
              <option value="none">None (Everything)</option>
              <option value="vegetarian">Vegetarian</option>
              <option value="vegan">Vegan</option>
              <option value="pescatarian">Pescatarian</option>
              <option value="halal">Halal</option>
              <option value="kosher">Kosher</option>
            </select>
          </div>

          <div>
            <span className="block text-xs font-medium text-zinc-400 mb-1.5">Exclusions</span>
            <div className="flex flex-wrap gap-1.5">
              {[
                'No pork',
                'No beef',
                'No seafood',
                'No dairy',
                'No gluten',
                'No nuts',
                'No eggs',
                'No soy',
                'No shellfish'
              ].map((item) => {
                const currentEx = Array.isArray(formData.exclusions) ? formData.exclusions : [];
                const active = currentEx.some((x) => x.toLowerCase() === item.toLowerCase());
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => {
                      const nextEx = active
                        ? currentEx.filter((x) => x.toLowerCase() !== item.toLowerCase())
                        : [...currentEx, item];
                      setFormData((p) => ({ ...p, exclusions: nextEx }));
                      updateUserProfile({ diet: formData.diet || 'none', exclusions: nextEx }).catch((err: any) => {
                        console.error('Dietary exclusions save error:', err);
                        showErrorToast(err?.message || 'Could not save dietary exclusions.');
                      });
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                      active
                        ? 'bg-teal-500/20 text-teal-300 border-teal-500/40'
                        : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {profileError && (
          <div className="p-2.5 bg-rose-950/60 border border-rose-900/60 rounded-xl text-xs text-rose-300">
            {profileError}
          </div>
        )}

        <button
          type="submit"
          className="w-full bg-teal-500 hover:bg-teal-400 text-zinc-950 font-bold py-2.5 rounded-xl text-xs transition-colors shadow-lg shadow-teal-500/20"
        >
          Save Physiology Settings
        </button>
      </form>

      {/* WEIGHT LOG WITH TREND LINE */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4 text-teal-400" />
            <h4 className="text-sm font-semibold text-zinc-200">Weight Progression</h4>
          </div>
          <span className="text-xs text-zinc-400 font-mono">
            {formData.currentWeightKg > 0 ? formatWeight(formData.currentWeightKg, formData.unitSystem) : '—'}
          </span>
        </div>

        {sortedWeights.length >= 2 ? (
          <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-850">
            <div className="h-28 w-full relative">
              <svg className="w-full h-full" viewBox="0 0 300 100" preserveAspectRatio="none">
                <line x1="0" y1="20" x2="300" y2="20" stroke="#27272a" strokeDasharray="3 3" />
                <line x1="0" y1="55" x2="300" y2="55" stroke="#27272a" strokeDasharray="3 3" />
                <line x1="0" y1="90" x2="300" y2="90" stroke="#27272a" strokeDasharray="3 3" />

                <polyline
                  fill="none"
                  stroke="#14b8a6"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={points}
                />

                {sortedWeights.map((w, idx) => {
                  const x = (idx / (sortedWeights.length - 1)) * 260 + 20;
                  const y = 90 - ((w.weightKg - minWeight) / weightRange) * 70;
                  return (
                    <circle
                      key={w.id}
                      cx={x}
                      cy={y}
                      r="4"
                      className="fill-teal-400 stroke-zinc-950 stroke-2"
                    />
                  );
                })}
              </svg>
            </div>
            <div className="flex justify-between text-[10px] text-zinc-500 font-mono mt-1 px-1">
              <span>{sortedWeights[0].date}</span>
              <span>{sortedWeights[sortedWeights.length - 1].date}</span>
            </div>
          </div>
        ) : (
          <p className="text-xs text-zinc-500 text-center py-3 bg-zinc-950/60 border border-zinc-800/80 rounded-xl">
            Log at least 2 weigh-ins to see the trend.
          </p>
        )}

        <form onSubmit={handleAddWeight} className="space-y-2">
          <div className="flex gap-2">
            <input
              type="date"
              min={minDate}
              max={maxDate}
              value={weightDate}
              onChange={(e) => setWeightDate(e.target.value)}
              required
              className="bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-teal-500 font-mono"
            />
            <input
              type="number"
              step="0.1"
              min={formData.unitSystem === 'metric' ? 20 : 44}
              max={formData.unitSystem === 'metric' ? 500 : 1100}
              value={newWeight}
              onChange={(e) => setNewWeight(e.target.value)}
              placeholder={`Weight in ${formData.unitSystem === 'metric' ? 'kg' : 'lbs'}`}
              required
              className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-teal-500 font-mono"
            />
            <button
              type="submit"
              className="px-3 py-1.5 bg-teal-500 hover:bg-teal-400 text-zinc-950 font-semibold text-xs rounded-xl flex items-center gap-1 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Log
            </button>
          </div>
          {(weightError || (debouncedNewWeight !== '' && validateWeight(debouncedNewWeight, formData.unitSystem))) && (
            <p className="text-xs text-rose-400">
              {weightError || validateWeight(debouncedNewWeight, formData.unitSystem)}
            </p>
          )}
        </form>

        {sortedWeights.length === 0 ? (
          <p className="text-xs text-zinc-500 text-center py-3 bg-zinc-950/40 border border-zinc-850 rounded-xl">
            No weigh-ins logged yet. Add your weight above to start tracking your progress.
          </p>
        ) : (
          <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
            {sortedWeights.slice().reverse().map((w) => (
              <SwipeableItem
                key={w.id}
                itemTitle={`Weight on ${w.date}`}
                onSwipeLeftDelete={() => deleteWeightLog(w.id)}
              >
                <div className="p-2 bg-zinc-950/70 border border-zinc-850 rounded-xl flex items-center justify-between text-xs font-mono">
                  <span className="text-zinc-400">{w.date}</span>
                  <div className="flex items-center gap-3">
                    <span className="text-zinc-100 font-bold">
                      {formatWeight(w.weightKg, formData.unitSystem)}
                    </span>
                    <button
                      type="button"
                      onClick={() => deleteWeightLog(w.id)}
                      aria-label={`Delete weight entry on ${w.date}`}
                      className="p-1 text-zinc-600 hover:text-rose-400 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </SwipeableItem>
            ))}
          </div>
        )}
      </div>

      {/* XP & BADGES */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-teal-400" />
            <h4 className="text-sm font-semibold text-zinc-200">Badges & Consistency</h4>
          </div>
          <span className="text-xs font-mono text-teal-400 font-bold">
            Level {stats?.level || 1} ({stats?.xp || 0} XP)
          </span>
        </div>

        {(stats?.badges || []).length === 0 && (
          <p className="text-xs text-zinc-500 bg-zinc-950/60 border border-zinc-800/80 rounded-xl p-2.5 text-center">
            No badges unlocked yet. Log your first meal, water glass, or weigh-in to earn your first badge.
          </p>
        )}

        <div className="grid grid-cols-2 gap-2">
          {BADGE_DEFINITIONS.map((badge) => {
            const prog = getBadgeProgress(badge.id);
            const isUnlocked = (stats?.badges || []).includes(badge.id) || prog.current >= prog.target;
            const pct = Math.min(100, Math.round((prog.current / prog.target) * 100));
            return (
              <div
                key={badge.id}
                className={`p-3 rounded-xl border transition-all flex flex-col justify-between gap-2 ${
                  isUnlocked
                    ? 'bg-zinc-950 border-teal-500/30'
                    : 'bg-zinc-950/60 border-zinc-800/80'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1.5 mb-1">
                    <div className="flex items-center gap-1.5 truncate">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${isUnlocked ? 'bg-teal-400' : 'bg-zinc-600'}`} />
                      <span className={`text-xs font-semibold truncate ${isUnlocked ? 'text-zinc-100' : 'text-zinc-400'}`}>
                        {badge.title}
                      </span>
                    </div>
                    <span
                      className={`text-[9px] font-mono px-1.5 py-0.5 rounded shrink-0 ${
                        isUnlocked
                          ? 'bg-teal-500/15 text-teal-300 border border-teal-500/30'
                          : 'bg-zinc-900 text-zinc-500 border border-zinc-800'
                      }`}
                    >
                      {isUnlocked ? 'Unlocked' : 'Locked'}
                    </span>
                  </div>
                  <p className="text-[10px] text-zinc-500 leading-tight">
                    {badge.desc}
                  </p>
                </div>

                <div className="space-y-1 pt-1">
                  <div className="flex items-center justify-between text-[9px] font-mono text-zinc-400">
                    <span>Progress</span>
                    <span>
                      {prog.current} / {prog.target} {prog.unit}
                    </span>
                  </div>
                  <div className="w-full h-1 bg-zinc-900 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${isUnlocked ? 'bg-teal-400' : 'bg-zinc-600'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* #57 CUSTOM REMINDERS */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 shadow-xl space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-teal-400" />
            <h4 className="text-sm font-semibold text-zinc-200">Custom Daily Reminders</h4>
          </div>
          <span className="text-xs font-mono text-zinc-500">Coming soon.</span>
        </div>
        <p className="text-xs text-zinc-500">
          Coming soon.
        </p>
      </div>

      {/* #54 HOME SCREEN WIDGET & PWA INSTRUCTIONS */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 shadow-xl space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-teal-400" />
            <h4 className="text-sm font-semibold text-zinc-200">Home Screen App & Widget</h4>
          </div>
          <button
            type="button"
            onClick={() => setShowRecapModal(true)}
            className="text-[11px] text-teal-400 hover:underline flex items-center gap-1"
          >
            <Calendar className="w-3 h-3" />
            Weekly Recap
          </button>
        </div>
        <p className="text-xs text-zinc-400 leading-relaxed">
          Install ForkCount to your phone&apos;s home screen for one-tap offline logging and full-screen access:
        </p>
        <div className="grid grid-cols-1 gap-2 text-xs">
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3">
            <span className="font-semibold text-zinc-200 block mb-0.5">iOS (Safari)</span>
            <span className="text-zinc-400 text-[11px]">
              Tap the Share icon in the bottom bar, scroll down, and select &ldquo;Add to Home Screen&rdquo;.
            </span>
          </div>
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3">
            <span className="font-semibold text-zinc-200 block mb-0.5">Android (Chrome)</span>
            <span className="text-zinc-400 text-[11px]">
              Tap the three-dot menu in the top right and select &ldquo;Add to Home screen&rdquo; or &ldquo;Install app&rdquo;.
            </span>
          </div>
        </div>
      </div>

      <WeeklyRecapModal
        forceOpen={showRecapModal}
        onCloseForce={() => setShowRecapModal(false)}
      />

      {/* PHASE 5: SOCIAL & ACCOUNTABILITY (#43, #44, #45, #46, #47) */}
      <SocialAccountabilitySection />

      {/* #53, #55, #56, #58 ACCOUNT SECURITY & ACTIVE SESSIONS */}
      {!isGuest && (
        <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 shadow-xl space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-teal-400" />
              <div>
                <h4 className="text-sm font-semibold text-zinc-200">Account Security &amp; Sessions</h4>
                <span className="text-[11px] text-zinc-400 block">
                  Signed in as @{activeUsername} · Last signed in {formattedLastSignedIn}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-750 text-rose-300 hover:text-rose-200 border border-zinc-700 hover:border-rose-900/50 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              aria-label="Sign out"
            >
              <LogOut className="w-3.5 h-3.5 text-rose-400" />
              <span>Sign out</span>
            </button>
          </div>

          {/* Email Row with Change Dialog */}
          <div className="flex items-center justify-between p-3 bg-zinc-950 border border-zinc-800 rounded-xl">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-zinc-900 border border-zinc-800 text-teal-400">
                <Mail className="w-4 h-4" />
              </div>
              <div>
                <span className="text-[10px] text-zinc-500 uppercase tracking-wider font-semibold block">Email Address</span>
                <span className="text-xs font-medium text-zinc-200">{profile?.email || userEmail || 'No email set'}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowEmailChange((v) => !v);
                setShowUsernameChange(false);
                setShowPasswordChange(false);
                setEmailChangeStatus(null);
              }}
              className="px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-850 border border-zinc-700 rounded-lg text-xs font-semibold text-zinc-200 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Pencil className="w-3 h-3 text-teal-400" />
              <span>Change</span>
            </button>
          </div>

          {/* Change Email Form */}
          {showEmailChange && (
            <div className="p-3.5 bg-zinc-950 border border-zinc-800 rounded-xl space-y-3">
              <h5 className="text-xs font-bold text-zinc-200">Change Email Address</h5>
              <div className="space-y-2">
                <input
                  type="email"
                  value={newEmailInput}
                  onChange={(e) => setNewEmailInput(e.target.value)}
                  placeholder="Enter new email address"
                  aria-label="New email address"
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:border-teal-500 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={isUpdatingEmail}
                  onClick={async () => {
                    setEmailChangeStatus(null);
                    const cleanEmail = newEmailInput.trim().toLowerCase();
                    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
                      setEmailChangeStatus('Please enter a valid email address.');
                      return;
                    }
                    setIsUpdatingEmail(true);
                    try {
                      const { error: authErr } = await supabase.auth.updateUser(
                        { email: cleanEmail },
                        { emailRedirectTo: 'https://forkcount.github.io' }
                      );
                      if (authErr) throw authErr;

                      if (userId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
                        const { error: profErr } = await supabase.from('profiles').update({ email: cleanEmail }).eq('id', userId);
                        if (profErr) console.error('profiles email update error:', profErr);
                      }
                      await updateUserProfile({ email: cleanEmail });
                      setEmailChangeStatus('Confirmation link sent to your new email. Please verify to complete the change.');
                      setNewEmailInput('');
                    } catch (err: any) {
                      console.error('Email update failed:', err);
                      setEmailChangeStatus(err?.message || 'Failed to update email.');
                      showErrorToast(err?.message || 'Failed to update email.');
                    } finally {
                      setIsUpdatingEmail(false);
                    }
                  }}
                  className="w-full py-2 bg-teal-500 hover:bg-teal-400 text-zinc-950 font-bold rounded-lg text-xs disabled:opacity-50 transition-colors"
                >
                  {isUpdatingEmail ? 'Updating...' : 'Update Email'}
                </button>
              </div>
              {emailChangeStatus && (
                <p role="status" aria-live="polite" className="text-[11px] text-teal-300">
                  {emailChangeStatus}
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setShowUsernameChange((v) => !v);
                setShowPasswordChange(false);
                setShowEmailChange(false);
              }}
              aria-label="Change account username"
              className="p-2.5 bg-zinc-950 hover:bg-zinc-850 border border-zinc-800 rounded-xl text-xs font-medium text-zinc-200 flex items-center justify-center gap-1.5 transition-colors"
            >
              <User className="w-3.5 h-3.5 text-teal-400" />
              Change Username
            </button>
            <button
              type="button"
              onClick={() => {
                setShowPasswordChange((v) => !v);
                setShowUsernameChange(false);
              }}
              aria-label="Change account password"
              className="p-2.5 bg-zinc-950 hover:bg-zinc-850 border border-zinc-800 rounded-xl text-xs font-medium text-zinc-200 flex items-center justify-center gap-1.5 transition-colors"
            >
              <KeyRound className="w-3.5 h-3.5 text-teal-400" />
              Change Password
            </button>
          </div>

          {/* #55 Username Change Form */}
          {showUsernameChange && (
            <div className="p-3.5 bg-zinc-950 border border-zinc-800 rounded-xl space-y-3">
              <h5 className="text-xs font-bold text-zinc-200">Change Username</h5>
              <div className="space-y-2">
                <input
                  type="password"
                  value={usernameChangeCurrentPwd}
                  onChange={(e) => setUsernameChangeCurrentPwd(e.target.value)}
                  placeholder="Current password"
                  aria-label="Current password for username change"
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
                />
                <input
                  type="text"
                  value={usernameChangeNewUsername}
                  onChange={(e) => setUsernameChangeNewUsername(e.target.value)}
                  placeholder="New username"
                  aria-label="New username"
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
                />
                <button
                  type="button"
                  disabled={isUpdatingUsername}
                  onClick={async () => {
                    setUsernameChangeStatus(null);
                    setIsUpdatingUsername(true);
                    try {
                      const res = await api.changeUsername(usernameChangeCurrentPwd, usernameChangeNewUsername);
                      await updateUserProfile({ username: res.username });
                      setUsernameChangeStatus((res as any).message || 'Username updated successfully.');
                      setUsernameChangeCurrentPwd('');
                      setUsernameChangeNewUsername('');
                    } catch (err: any) {
                      console.error('Change username error:', err);
                      setUsernameChangeStatus(err?.message || 'Failed to update username.');
                      showErrorToast(err?.message || 'Failed to update username.');
                    } finally {
                      setIsUpdatingUsername(false);
                    }
                  }}
                  className="w-full py-2 bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-zinc-950 font-bold rounded-lg text-xs"
                >
                  {isUpdatingUsername ? 'Updating...' : 'Update Username'}
                </button>
              </div>
              {usernameChangeStatus && (
                <p role="status" aria-live="polite" className="text-[11px] text-teal-300">
                  {usernameChangeStatus}
                </p>
              )}
            </div>
          )}

          {/* #56 Password Change Form */}
          {showPasswordChange && (
            <div className="p-3.5 bg-zinc-950 border border-zinc-800 rounded-xl space-y-2.5">
              <h5 className="text-xs font-bold text-zinc-200">Change Password</h5>
              <input
                type="password"
                value={currentPasswordInput}
                onChange={(e) => setCurrentPasswordInput(e.target.value)}
                placeholder="Current password"
                aria-label="Current password"
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
              />
              <input
                type="password"
                value={newPasswordInput}
                onChange={(e) => setNewPasswordInput(e.target.value)}
                placeholder="New password (at least 6 characters)"
                aria-label="New password"
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
              />
              <button
                type="button"
                disabled={isUpdatingPassword}
                onClick={async () => {
                  setPasswordChangeStatus(null);
                  setIsUpdatingPassword(true);
                  try {
                    const res = await api.changePassword(currentPasswordInput, newPasswordInput);
                    setPasswordChangeStatus(res.message);
                    setCurrentPasswordInput('');
                    setNewPasswordInput('');
                  } catch (err: any) {
                    console.error('Change password error:', err);
                    setPasswordChangeStatus(err?.message || 'Could not update password.');
                    showErrorToast(err?.message || 'Could not update password.');
                  } finally {
                    setIsUpdatingPassword(false);
                  }
                }}
                className="w-full py-2 bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-zinc-950 font-bold rounded-lg text-xs"
              >
                {isUpdatingPassword ? 'Updating...' : 'Update Password'}
              </button>
              {passwordChangeStatus && (
                <p role="status" aria-live="polite" className="text-[11px] text-teal-300">
                  {passwordChangeStatus}
                </p>
              )}
            </div>
          )}

          {/* #58 Active Sessions List */}
          <div className="space-y-2 pt-2 border-t border-zinc-800">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-300">Signed-In Devices</span>
              {(sessionsList || []).length > 1 && (
                <button
                  type="button"
                  disabled={isRevokingAllSessions}
                  onClick={async () => {
                    setIsRevokingAllSessions(true);
                    try {
                      await api.revokeAllSessions();
                      const res = await api.getSessions();
                      setSessionsList(res.sessions || []);
                    } catch (err: any) {
                      console.error('Revoke all sessions error:', err);
                      showErrorToast(err?.message || 'Could not sign out other devices.');
                    } finally {
                      setIsRevokingAllSessions(false);
                    }
                  }}
                  className="text-[11px] text-rose-400 hover:text-rose-300 disabled:opacity-50 underline"
                >
                  {isRevokingAllSessions ? 'Signing out...' : 'Sign out all other devices'}
                </button>
              )}
            </div>
            <div className="space-y-1.5">
              {(sessionsList || []).map((sess) => (
                <div
                  key={sess.id}
                  className="p-2.5 bg-zinc-950 border border-zinc-800 rounded-xl flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-zinc-200 block">
                      {sess.deviceLabel} {sess.isCurrent ? '(This device)' : ''}
                    </span>
                    <span className="text-[10px] font-mono text-zinc-400">
                      Active{' '}
                      {(() => {
                        const raw = sess.lastActiveAt || sess.createdAt;
                        const num = Number(raw);
                        const d = !Number.isNaN(num) && num > 0 ? new Date(num) : new Date(String(raw));
                        return !Number.isNaN(d.getTime()) ? d.toLocaleDateString() : 'recently';
                      })()}
                    </span>
                  </div>
                  {!sess.isCurrent ? (
                    <button
                      type="button"
                      disabled={revokingSessionId === sess.id}
                      onClick={async () => {
                        setRevokingSessionId(sess.id);
                        try {
                          await api.revokeSession(sess.id);
                          setSessionsList((prev) => prev.filter((s) => s.id !== sess.id));
                        } catch (err: any) {
                          console.error('Revoke session error:', err);
                          showErrorToast(err?.message || 'Could not sign out device.');
                        } finally {
                          setRevokingSessionId(null);
                        }
                      }}
                      className="px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 border border-zinc-700 rounded-lg text-[11px] text-zinc-300"
                    >
                      {revokingSessionId === sess.id ? '...' : 'Sign out'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 rounded-lg text-[11px] text-rose-400 hover:text-rose-300 font-medium"
                    >
                      Sign out
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Request a feature link */}
          <div className="pt-2 border-t border-zinc-800">
            <a
              href="https://dev.to/forkcount"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full p-2.5 bg-zinc-950 hover:bg-zinc-850 border border-teal-500/35 rounded-xl text-xs font-semibold text-teal-300 flex items-center justify-center gap-2 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-teal-400" />
              <span>Request a feature</span>
              <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
            </a>
          </div>
        </div>
      )}

      {isGuest && (
        <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 shadow-xl space-y-3">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-teal-400" />
            <h4 className="text-sm font-semibold text-zinc-200">Account Settings</h4>
          </div>
          <a
            href="https://dev.to/forkcount"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full p-2.5 bg-zinc-950 hover:bg-zinc-850 border border-teal-500/35 rounded-xl text-xs font-semibold text-teal-300 flex items-center justify-center gap-2 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-teal-400" />
            <span>Request a feature</span>
            <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
          </a>
        </div>
      )}

      {/* #62 REPORT A BUG FORM */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 shadow-xl space-y-3">
        <div className="flex items-center gap-2">
          <Bug className="w-4 h-4 text-teal-400" />
          <div>
            <h4 className="text-sm font-semibold text-zinc-200">Report a bug</h4>
            <span className="text-[11px] text-zinc-400">
              Automatically includes your browser, OS, screen size, current route, and recent console errors.
            </span>
          </div>
        </div>
        <form onSubmit={handleSubmitBugReport} className="space-y-2.5">
          <textarea
            rows={2}
            value={bugDescription}
            onChange={(e) => setBugDescription(e.target.value)}
            placeholder="Describe what happened and what you expected..."
            aria-label="Describe the bug"
            className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-teal-500 resize-none"
          />
          <button
            type="submit"
            disabled={isSendingBug || !bugDescription.trim()}
            className="w-full py-2 bg-zinc-950 hover:bg-zinc-850 disabled:opacity-50 border border-teal-500/40 text-teal-300 font-semibold rounded-xl text-xs transition-colors"
          >
            {isSendingBug ? 'Sending report...' : 'Submit Bug Report'}
          </button>
          {bugStatus && (
            <p role="status" aria-live="polite" className="text-xs text-teal-300">
              {bugStatus}
            </p>
          )}
        </form>
      </div>

      {/* DATA MANAGEMENT */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 shadow-xl space-y-3">
        <h4 className="text-xs font-semibold text-zinc-300 uppercase tracking-wider">
          Data & Privacy Management
        </h4>

        <div className="flex flex-col gap-2">
          {onOpenDescription && (
            <button
              onClick={onOpenDescription}
              className="w-full p-2.5 bg-zinc-950 hover:bg-zinc-850 border border-teal-500/30 rounded-xl text-xs font-medium text-teal-300 flex items-center justify-center gap-2 transition-colors"
            >
              <Sparkles className="w-4 h-4 text-teal-400" />
              About ForkCount
            </button>
          )}

          <div className="grid grid-cols-2 gap-2">
            <a
              href="/privacy"
              onClick={(e) => {
                if (onOpenPrivacy) {
                  e.preventDefault();
                  onOpenPrivacy();
                }
              }}
              className="w-full p-2.5 bg-zinc-950 hover:bg-zinc-850 border border-zinc-800 rounded-xl text-xs font-medium text-zinc-300 flex items-center justify-center gap-2 transition-colors"
            >
              <Shield className="w-4 h-4 text-teal-400" />
              Privacy Policy
            </a>

            <a
              href="/terms"
              onClick={(e) => {
                if (onOpenTerms) {
                  e.preventDefault();
                  onOpenTerms();
                }
              }}
              className="w-full p-2.5 bg-zinc-950 hover:bg-zinc-850 border border-zinc-800 rounded-xl text-xs font-medium text-zinc-300 flex items-center justify-center gap-2 transition-colors"
            >
              <Lock className="w-4 h-4 text-teal-400" />
              Terms of Service
            </a>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isExportingData}
              onClick={handleExportData}
              aria-label="Export data as JSON"
              className="w-full p-2.5 bg-zinc-950 hover:bg-zinc-850 disabled:opacity-50 border border-zinc-800 rounded-xl text-xs font-medium text-zinc-300 flex items-center justify-center gap-2 transition-colors"
            >
              <Download className="w-4 h-4 text-teal-400" />
              {isExportingData ? 'Exporting...' : 'Export JSON'}
            </button>

            <label className="w-full p-2.5 bg-zinc-950 hover:bg-zinc-850 border border-zinc-800 rounded-xl text-xs font-medium text-zinc-300 flex items-center justify-center gap-2 transition-colors cursor-pointer">
              <Upload className="w-4 h-4 text-teal-400" />
              <span>Restore JSON</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleImportBackupFile}
                aria-label="Restore backup from JSON file"
                className="sr-only"
              />
            </label>
          </div>

          {backupImportStatus && (
            <p role="status" aria-live="polite" className="text-xs text-teal-300 text-center">
              {backupImportStatus}
            </p>
          )}

          <button
            type="button"
            onClick={() => setShowClearConfirm(true)}
            aria-label="Clear all data"
            className="w-full p-2.5 bg-zinc-950 hover:bg-zinc-850 border border-zinc-800 rounded-xl text-xs font-medium text-amber-300 flex items-center justify-center gap-2 transition-colors"
          >
            <Trash2 className="w-4 h-4 text-amber-400" />
            Clear all data
          </button>

          {/* Sign Out Action */}
          <button
            type="button"
            onClick={handleSignOut}
            aria-label="Sign out"
            className="w-full min-h-[44px] p-2.5 bg-zinc-950 hover:bg-zinc-850 border border-zinc-800 text-rose-400 hover:text-rose-300 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer mt-2"
          >
            <LogOut className="w-4 h-4 text-rose-400" />
            <span>Sign out</span>
          </button>

          {/* Destructive Action: Delete Account */}
          <div className="pt-3 border-t border-rose-950/80 mt-4">
            <button
              type="button"
              onClick={() => {
                setShowDeleteModal(true);
                setDevConfirmInput('');
                setDeleteError(null);
              }}
              aria-label="Delete account"
              className="w-full min-h-[44px] p-2.5 bg-rose-950/20 hover:bg-rose-950/40 border border-rose-900/40 text-rose-400 hover:text-rose-300 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4 text-rose-400" />
              <span>Delete account</span>
            </button>
          </div>

          {isDevAccount && onOpenHealthCheck && (
            <div className="pt-2">
              <button
                type="button"
                onClick={onOpenHealthCheck}
                className="w-full p-2.5 bg-teal-500/10 hover:bg-teal-500/20 border border-teal-500/35 rounded-xl text-xs font-bold text-teal-300 flex items-center justify-center gap-2 transition-colors"
              >
                <Shield className="w-4 h-4 text-teal-400" />
                <span>System Health Check (Dev)</span>
              </button>
            </div>
          )}

          <SecretFooter className="pt-2 text-center text-[11px] font-mono text-zinc-400" />
        </div>
      </div>

      {/* Delete Account Confirmation Dialog */}
      {showDeleteModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn"
        >
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-2.5 text-rose-400">
              <AlertTriangle className="w-5 h-5 shrink-0 text-rose-500" />
              <h3 className="font-bold text-base text-zinc-100">Delete your account?</h3>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">
              This will permanently delete your account, your meals, your weight log, your plans, and your community posts. This cannot be undone.
            </p>

            {isDevAccount && (
              <div className="space-y-1.5 pt-1">
                <label className="block text-[11px] font-medium text-amber-300">
                  Dev Account Protection: Type <code className="font-mono text-xs text-amber-200">housefly</code> to confirm.
                </label>
                <input
                  type="text"
                  value={devConfirmInput}
                  onChange={(e) => setDevConfirmInput(e.target.value)}
                  placeholder="Type housefly"
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-rose-500"
                />
              </div>
            )}

            {deleteError && (
              <p role="alert" className="text-xs text-rose-400 font-medium">
                {deleteError}
              </p>
            )}

            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowDeleteModal(false);
                  setDevConfirmInput('');
                  setDeleteError(null);
                }}
                className="flex-1 min-h-[44px] py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting || (isDevAccount && devConfirmInput.trim().toLowerCase() !== 'housefly')}
                onClick={handleConfirmDeleteAccount}
                className="flex-1 min-h-[44px] py-2.5 bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold transition-colors shadow-lg shadow-rose-600/30 cursor-pointer"
              >
                {isDeleting ? 'Deleting...' : 'Delete forever'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* #18 Two-step confirmation for clearing all data */}
      <ConfirmDialog
        isOpen={showClearConfirm}
        title="Clear All Tracking Data?"
        description="This will delete all logged meals, exercises, weights, and recipes. This action cannot be undone."
        confirmLabel="Continue"
        secondStepLabel="Yes, Clear All Data"
        twoStep={true}
        isDestructive={true}
        onConfirm={handleConfirmClear}
        onCancel={() => setShowClearConfirm(false)}
      />
    </div>
  );
};
