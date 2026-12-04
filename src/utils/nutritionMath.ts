import type { UserProfile, MacroTarget, WeightRecord } from '../types/index.js';

export function hasCompleteProfileStats(profile?: UserProfile | null): boolean {
  if (!profile) return false;
  return Boolean(
    profile.name &&
      profile.name.trim().length > 0 &&
      profile.age >= 13 &&
      profile.age <= 120 &&
      profile.heightCm > 0 &&
      profile.currentWeightKg > 0 &&
      profile.goalWeightKg > 0 &&
      (profile.gender === 'male' ||
        profile.gender === 'female' ||
        profile.gender === 'other' ||
        profile.gender === 'prefer_not_to_say') &&
      profile.dailyActivity &&
      (profile.goalSpeed || profile.goal)
  );
}

function computeRawBmr(profile: UserProfile): number {
  const { gender, currentWeightKg, heightCm, age, bodyFatPercent } = profile;

  if (bodyFatPercent && bodyFatPercent > 3 && bodyFatPercent < 60) {
    // Katch-McArdle formula
    const leanMass = currentWeightKg * (1 - bodyFatPercent / 100);
    return 370 + 21.6 * leanMass;
  }

  // Mifflin-St Jeor formula
  const base = 10 * currentWeightKg + 6.25 * heightCm - 5 * age;
  if (gender === 'male') {
    return base + 5;
  }
  if (gender === 'female') {
    return base - 161;
  }
  // Prefer not to say: average of male (+5) and female (-161) formulas = -78
  return base - 78;
}

export function calculateBmr(profile: UserProfile): number {
  if (!hasCompleteProfileStats(profile)) {
    return 0;
  }
  return Math.round(computeRawBmr(profile));
}

export function calculateMaintenanceCalories(profile: UserProfile): number {
  if (!hasCompleteProfileStats(profile)) {
    return 0;
  }
  const bmr = computeRawBmr(profile);
  const activityMultipliers: Record<string, number> = {
    sedentary: 1.2,
    light: 1.375,
    moderate: 1.55,
    active: 1.725,
    athlete: 1.9
  };
  const multiplier = activityMultipliers[profile.dailyActivity];
  if (!multiplier) return 0;
  return Math.round(bmr * multiplier);
}

export function calculateFormulaCalorieTarget(profile: UserProfile): number {
  if (!hasCompleteProfileStats(profile)) {
    return 0;
  }

  const { dailyActivity } = profile;
  const bmr = computeRawBmr(profile);

  const activityMultipliers: Record<string, number> = {
    sedentary: 1.2,
    light: 1.375,
    moderate: 1.55,
    active: 1.725,
    athlete: 1.9
  };

  const multiplier = activityMultipliers[dailyActivity];
  if (!multiplier) return 0;

  const tdee = bmr * multiplier;

  const speedAdjustments: Record<string, number> = {
    lose_slow: -250,
    slow: -250,
    lose_normal: -500,
    lose_medium: -500,
    medium: -500,
    normal: -500,
    lose: -500,
    lose_fast: -750,
    fast: -750,
    lose_aggressive: -1000,
    aggressive: -1000,
    maintain: 0,
    gain_slow: 250,
    gain_normal: 500,
    gain: 500,
    gain_fast: 750,
    recomp: 0
  };

  const minCalorieFloor =
    profile.gender === 'female'
      ? 1200
      : profile.gender === 'male'
        ? 1500
        : 1350;

  const selectedKey = (profile.goalSpeed || profile.goal || 'maintain').toLowerCase();
  if (!(selectedKey in speedAdjustments)) {
    return Math.max(minCalorieFloor, Math.round(tdee));
  }

  // Ensure slow, medium, fast produce distinct targets by applying exact deficit from maintenance
  const adjustment = speedAdjustments[selectedKey] ?? 0;
  const target = Math.max(minCalorieFloor, Math.round(tdee + adjustment));

  return target;
}

export function calculateDailyCalorieTarget(profile: UserProfile, ignoreManualTarget: boolean = false): number {
  // If the user has manually set or overridden their daily calorie target, use that value directly unless forced
  if (!ignoreManualTarget && profile.targetCalories && profile.targetCalories > 0) {
    return Math.round(profile.targetCalories);
  }

  return calculateFormulaCalorieTarget(profile);
}

/**
 * Calculates Lean Body Mass (LBM) in kg:
 * - If body fat % is set: LBM = weight × (1 - bodyFatPercent/100)
 * - If not: LBM = weight × 0.75 (rough estimate)
 */
export function calculateLeanBodyMass(weightKg: number, bodyFatPercent?: number | null): number {
  if (!weightKg || weightKg <= 0) return 0;
  if (bodyFatPercent && bodyFatPercent > 0 && bodyFatPercent < 100) {
    return weightKg * (1 - bodyFatPercent / 100);
  }
  return weightKg * 0.75;
}

/**
 * Minimum protein target = 1.6 g × LBM in kg.
 * Below 1.6 g/kg of lean body mass, users lose muscle faster than fat.
 */
export function calculateProteinFloor(weightKg: number, bodyFatPercent?: number | null): number {
  const lbm = calculateLeanBodyMass(weightKg, bodyFatPercent);
  return Math.round(1.6 * lbm);
}

/**
 * Auto-calculate macros from the calorie goal:
 * Standard: 30% Protein, 30% Fat, 40% Carbs
 * Recomp: 35% Protein, 25% Fat, 40% Carbs
 * Enforces the Protein Floor: minimum 1.6 g per kg of lean body mass.
 * If calculated protein is below this, raise it to the floor and reduce carbs to compensate.
 */
export function calculateMacroTargets(
  targetCalories: number,
  goal?: string,
  weightKg?: number,
  bodyFatPercent?: number | null
): MacroTarget {
  const target = targetCalories;
  const isRecomp = goal === 'recomp';
  const proteinPct = isRecomp ? 35 : 30;
  const fatPct = isRecomp ? 25 : 30;
  const carbsPct = 40;

  if (!target || target <= 0) {
    return {
      calories: 0,
      carbsGrams: 0,
      fatGrams: 0,
      proteinGrams: 0,
      carbsPct,
      fatPct,
      proteinPct
    };
  }

  const targetFatKcal = target * (fatPct / 100);
  const targetProteinKcal = target * (proteinPct / 100);

  let proteinGrams = Math.round(targetProteinKcal / 4);
  let fatGrams = Math.round(targetFatKcal / 9);
  const calculatedProteinGrams = proteinGrams;

  let minProteinGrams = undefined;
  let proteinRaisedToFloor = false;

  if (weightKg && weightKg > 0) {
    minProteinGrams = calculateProteinFloor(weightKg, bodyFatPercent);
    if (proteinGrams < minProteinGrams) {
      proteinGrams = minProteinGrams;
      proteinRaisedToFloor = true;
    }
  }

  // Ensure protein + fat calories do not exceed target
  while (proteinGrams * 4 + fatGrams * 9 > target && fatGrams > 5) {
    fatGrams--;
  }
  while (proteinGrams * 4 + fatGrams * 9 > target && proteinGrams > 10) {
    proteinGrams--;
  }

  // Align fat % 4 to target % 4
  const targetMod = ((target % 4) + 4) % 4;
  const fatMod = ((fatGrams % 4) + 4) % 4;
  const diffMod = (targetMod - fatMod + 4) % 4;
  if (diffMod > 0) {
    if (fatGrams * 9 + diffMod * 9 <= target - proteinGrams * 4) {
      fatGrams += diffMod;
    } else if (fatGrams - (4 - diffMod) >= 0) {
      fatGrams -= (4 - diffMod);
    }
  }

  const remainingKcal = target - (proteinGrams * 4 + fatGrams * 9);
  const carbsGrams = Math.max(0, Math.floor(remainingKcal / 4));

  return {
    calories: target,
    carbsGrams,
    fatGrams,
    proteinGrams,
    carbsPct,
    fatPct,
    proteinPct,
    calculatedProteinGrams,
    minProteinGrams,
    proteinRaisedToFloor
  };
}

export interface ProjectedGoalDetails {
  dateText: string;
  daysNeeded: number;
  weeksNeeded: number;
  diffKg: number;
  calculationText: string;
  isMaintain: boolean;
  basisLabel: 'Based on your last 2 weeks' | 'Based on your goal speed' | '';
  usedActualTrend: boolean;
  ratePerWeekKg: number;
  isCappedAtTwoYears: boolean;
  cappedNote: string;
  whyText: string;
}

/**
 * Calculates projected goal date details using the exact formula:
 * weeks = |current weight − goal weight| ÷ rate per week
 * days = weeks × 7
 * projected date = today + days
 *
 * If goal speed is Lose slow, use 0.25 kg/week.
 * If Lose normal, use 0.5 kg/week.
 * If Lose fast, use 0.75 kg/week.
 * If Build muscle, use the gain rate.
 * If Maintain, hide the projected date entirely and show "—".
 */
export function calculateProjectedGoalDetails(
  profile: UserProfile,
  _weights: WeightRecord[] = [],
  _forceGoalSpeedOverride: boolean = false
): ProjectedGoalDetails {
  const emptyResult: ProjectedGoalDetails = {
    dateText: '',
    daysNeeded: 0,
    weeksNeeded: 0,
    diffKg: 0,
    calculationText: '',
    isMaintain: false,
    basisLabel: '',
    usedActualTrend: false,
    ratePerWeekKg: 0,
    isCappedAtTwoYears: false,
    cappedNote: '',
    whyText: 'We use your goal speed to project. Change your goal speed in the Me tab anytime.'
  };

  if (!hasCompleteProfileStats(profile)) {
    return emptyResult;
  }

  if (profile.goalSpeed === 'maintain') {
    return {
      ...emptyResult,
      dateText: '—',
      isMaintain: true,
      basisLabel: 'Based on your goal speed'
    };
  }

  if (!profile.goalWeightKg || profile.goalWeightKg <= 0) {
    return emptyResult;
  }

  const weeklyRateBySpeed: Record<string, number> = {
    lose_slow: 0.25,
    lose_normal: 0.5,
    lose_fast: 0.75,
    lose_aggressive: 1.0,
    maintain: 0,
    gain_slow: 0.25,
    gain_normal: 0.5
  };

  const diffKg = Math.round(Math.abs(profile.currentWeightKg - profile.goalWeightKg) * 10) / 10;
  if (diffKg < 0.1) {
    return {
      ...emptyResult,
      dateText: '—',
      isMaintain: true,
      basisLabel: 'Based on your goal speed'
    };
  }

  const ratePerWeek = weeklyRateBySpeed[profile.goalSpeed] || 0;
  if (!ratePerWeek || ratePerWeek <= 0) {
    return emptyResult;
  }

  const weeks = diffKg / ratePerWeek;
  const roundedWeeks = Math.max(1, Math.round(weeks));
  const rawDaysNeeded = Math.max(1, Math.round(weeks * 7));

  const MAX_DAYS_TWO_YEARS = 730;
  const isCappedAtTwoYears = rawDaysNeeded > MAX_DAYS_TWO_YEARS;
  const daysNeeded = isCappedAtTwoYears ? MAX_DAYS_TWO_YEARS : rawDaysNeeded;

  const targetDate = new Date();
  targetDate.setDate(targetDate.getDate() + daysNeeded);

  const formattedDate =
    targetDate.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    }) + ` (~${daysNeeded} days)`;

  const calculationText = `${diffKg} kg to go ÷ ${ratePerWeek} kg per week = ${roundedWeeks} ${
    roundedWeeks === 1 ? 'week' : 'weeks'
  }`;

  return {
    dateText: formattedDate,
    daysNeeded,
    weeksNeeded: roundedWeeks,
    diffKg,
    calculationText,
    isMaintain: false,
    basisLabel: 'Based on your goal speed',
    usedActualTrend: false,
    ratePerWeekKg: ratePerWeek,
    isCappedAtTwoYears,
    cappedNote: isCappedAtTwoYears ? 'Long-term trend — keep logging to refine.' : '',
    whyText: 'We use your goal speed to project. Change your goal speed in the Me tab anytime.'
  };
}

/**
 * Calculates projected goal date based on weight difference and weekly rate:
 * weeks = |current weight − goal weight| ÷ rate per week
 * days = weeks × 7
 * projected date = today + days
 * Never invents numbers if required stats are incomplete.
 */
export function calculateProjectedGoalDate(
  profile: UserProfile,
  weights: WeightRecord[] = [],
  forceGoalSpeedOverride: boolean = false
): string {
  return calculateProjectedGoalDetails(profile, weights, forceGoalSpeedOverride).dateText;
}

export function formatWeight(kg: number, unitSystem: 'metric' | 'imperial'): string {
  if (unitSystem === 'imperial') {
    const lbs = Math.round(kg * 2.20462 * 10) / 10;
    return `${lbs} lbs`;
  }
  return `${Math.round(kg * 10) / 10} kg`;
}

function stepDateIso(dateStr: string, deltaDays: number): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
  const d = new Date(parts[0], parts[1] - 1, parts[2] + deltaDays, 12, 0, 0, 0);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Calculates consecutive logging streak from dates with at least 1 meal logged.
 * - If today has entries and yesterday had entries, increments across all consecutive days.
 * - If yesterday had no entries and today has entries, resets to 1.
 * - Tracks longestStreak across history and previous longestStreak.
 */
export function calculateLoggingStreak(
  loggedDatesInput: Iterable<string>,
  todayStr: string,
  previousLongest: number = 0
): {
  currentStreak: number;
  longestStreak: number;
  lastLoggedDate: string | null;
} {
  const validDates = new Set<string>();
  for (const dt of loggedDatesInput) {
    if (typeof dt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dt) && dt <= todayStr) {
      validDates.add(dt);
    }
  }

  if (validDates.size === 0) {
    return {
      currentStreak: 0,
      longestStreak: Math.max(0, previousLongest),
      lastLoggedDate: null
    };
  }

  const sortedAsc = Array.from(validDates).sort();
  const lastLoggedDate = sortedAsc[sortedAsc.length - 1];

  // Historical max run
  let maxHistoricalRun = 1;
  let running = 1;
  for (let i = 1; i < sortedAsc.length; i++) {
    const expectedNext = stepDateIso(sortedAsc[i - 1], 1);
    if (sortedAsc[i] === expectedNext) {
      running += 1;
      if (running > maxHistoricalRun) {
        maxHistoricalRun = running;
      }
    } else {
      running = 1;
    }
  }

  // Current active streak anchored on today (or yesterday if today hasn't been logged yet)
  const yesterdayStr = stepDateIso(todayStr, -1);
  let anchor: string | null = null;
  if (validDates.has(todayStr)) {
    anchor = todayStr;
  } else if (validDates.has(yesterdayStr)) {
    anchor = yesterdayStr;
  }

  let currentStreak = 0;
  if (anchor) {
    let cursor = anchor;
    while (validDates.has(cursor)) {
      currentStreak += 1;
      cursor = stepDateIso(cursor, -1);
    }
  }

  const longestStreak = Math.max(previousLongest, maxHistoricalRun, currentStreak);
  return {
    currentStreak,
    longestStreak,
    lastLoggedDate
  };
}

export interface WeeklyConsistencyResult {
  score: number;
  tier: 'red' | 'amber' | 'green';
  caloriesScore: number;
  proteinScore: number;
  carbsScore: number;
  fatScore: number;
}

/**
 * Weekly macro consistency score across the last 7 days:
 * For each of calories, protein, carbs, fat: (days within ±20% of target) / 7 * 100.
 * Averages the four scores.
 * Colour: red (<50%), amber (50–75%), green (>75%).
 */
export function calculateWeeklyMacroConsistency(
  past7Days: Array<{ calories: number; protein: number; carbs: number; fat: number }>,
  targets: { calories: number; proteinGrams: number; carbsGrams: number; fatGrams: number }
): WeeklyConsistencyResult {
  const windowDays = past7Days.slice(-7);
  const denom = 7;

  const isWithin20Pct = (actual: number, target: number): boolean => {
    if (!target || target <= 0) return false;
    return actual >= target * 0.8 && actual <= target * 1.2;
  };

  const calDays = windowDays.filter((d) => isWithin20Pct(d.calories || 0, targets.calories)).length;
  const proDays = windowDays.filter((d) => isWithin20Pct(d.protein || 0, targets.proteinGrams)).length;
  const carbDays = windowDays.filter((d) => isWithin20Pct(d.carbs || 0, targets.carbsGrams)).length;
  const fatDays = windowDays.filter((d) => isWithin20Pct(d.fat || 0, targets.fatGrams)).length;

  const caloriesScore = (calDays / denom) * 100;
  const proteinScore = (proDays / denom) * 100;
  const carbsScore = (carbDays / denom) * 100;
  const fatScore = (fatDays / denom) * 100;

  const score = Math.round((caloriesScore + proteinScore + carbsScore + fatScore) / 4);
  const tier: 'red' | 'amber' | 'green' =
    score < 50 ? 'red' : score <= 75 ? 'amber' : 'green';

  return {
    score,
    tier,
    caloriesScore: Math.round(caloriesScore),
    proteinScore: Math.round(proteinScore),
    carbsScore: Math.round(carbsScore),
    fatScore: Math.round(fatScore)
  };
}

/**
 * Diary macro progress bar state:
 * - widthPct clamped 0..100 for bar fill
 * - status: 'amber' (<50%), 'green' (50–120%), 'red' (>120%)
 */
export function getMacroProgressBarState(
  eatenGrams: number,
  targetGrams: number
): {
  rawPct: number;
  widthPct: number;
  status: 'amber' | 'green' | 'red';
} {
  if (!targetGrams || targetGrams <= 0) {
    return { rawPct: 0, widthPct: 0, status: 'amber' };
  }
  const rawPct = Math.round((Math.max(0, eatenGrams) / targetGrams) * 100);
  const widthPct = Math.min(100, Math.max(0, rawPct));
  const status: 'amber' | 'green' | 'red' =
    rawPct < 50 ? 'amber' : rawPct <= 120 ? 'green' : 'red';
  return { rawPct, widthPct, status };
}
