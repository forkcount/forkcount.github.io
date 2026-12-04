import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Plus,
  Trash2,
  Check,
  Sparkles,
  Mic,
  MicOff,
  Camera,
  Scan,
  AlertTriangle,
  Pencil,
  ChevronRight,
  ArrowLeft,
  Loader2,
  FileImage,
  Flame,
  Info,
  Bookmark,
  Globe,
  ExternalLink
} from 'lucide-react';
import { useApp } from '../context/AppContext.js';
import { api } from '../services/api.js';
import { supabase } from '../services/supabase.js';
import { BarcodeScannerModal } from './BarcodeScannerModal.js';
import type { BarcodeProduct } from '../services/barcodeService.js';
import {
  recalculateDecipheredFoodWithGrams,
  parseQuantityAndFoodName,
  DecipheredFoodResult,
  DecipheredFoodItem
} from '../utils/localAiEngine.js';
import type { FoodSearchResponse } from '../utils/foodSearch.js';
import type { MealType } from '../types/index.js';
import { SmartAiFoodInput } from './SmartAiFoodInput.js';

interface AddFoodModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultMeal: MealType;
}

interface ScannedMenuDish {
  id: string;
  name: string;
  description?: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  grams: number;
  servingLabel: string;
  statedOnMenu: boolean;
  goodToEatScore: 'green' | 'amber' | 'red';
  scoreReason: string;
}

const REPEAT_SEARCH_CACHE_KEY = 'forkcount_repeat_food_search_v1';
const memoryRepeatSearchCache = new Map<string, FoodSearchResponse>();

function getRepeatSearchCache(queryKey: string): FoodSearchResponse | null {
  const mem = memoryRepeatSearchCache.get(queryKey);
  if (mem) return mem;
  try {
    const raw = localStorage.getItem(REPEAT_SEARCH_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, { data: FoodSearchResponse; ts: number }>;
    const entry = parsed?.[queryKey];
    if (entry?.data && typeof entry.data.text === 'string') {
      memoryRepeatSearchCache.set(queryKey, entry.data);
      return entry.data;
    }
  } catch {
    // ignore storage read issues
  }
  return null;
}

function setRepeatSearchCache(queryKey: string, data: FoodSearchResponse): void {
  memoryRepeatSearchCache.set(queryKey, data);
  try {
    const raw = localStorage.getItem(REPEAT_SEARCH_CACHE_KEY);
    const parsed: Record<string, { data: FoodSearchResponse; ts: number }> = raw ? JSON.parse(raw) : {};
    const keys = Object.keys(parsed);
    if (keys.length >= 60) {
      keys
        .sort((a, b) => (parsed[a]?.ts || 0) - (parsed[b]?.ts || 0))
        .slice(0, keys.length - 59)
        .forEach((k) => delete parsed[k]);
    }
    parsed[queryKey] = { data, ts: Date.now() };
    localStorage.setItem(REPEAT_SEARCH_CACHE_KEY, JSON.stringify(parsed));
  } catch {
    // ignore storage write issues
  }
}

function renderFormattedTextWithLinks(text: string): React.ReactNode {
  const urlRegex = /(https?:\/\/[^\s\]\)>,;"'`]+)/gi;
  const parts = text.split(urlRegex);
  return parts.map((part, idx) => {
    if (/^https?:\/\//i.test(part)) {
      const cleaned = part.replace(/[.,;:!?)\]]+$/, '');
      const trailing = part.slice(cleaned.length);
      return (
        <React.Fragment key={idx}>
          <a
            href={cleaned}
            target="_blank"
            rel="noopener noreferrer"
            className="text-teal-400 hover:text-teal-300 underline break-all"
            onClick={(e) => e.stopPropagation()}
          >
            {cleaned}
          </a>
          {trailing}
        </React.Fragment>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

interface PhotoFoodCardItem {
  id: string;
  name: string;
  baseGrams: number;
  grams: number;
  baseKcal: number;
  baseProtein: number;
  baseCarbs: number;
  baseFat: number;
}

export const AddFoodModal: React.FC<AddFoodModalProps> = ({ isOpen, onClose, defaultMeal }) => {
  const {
    activeDate,
    diaryItems,
    addFoodItem,
    macroTarget,
    profile,
    lastSelectedMeal,
    setLastSelectedMeal,
    isGuest,
    openGuestLock,
    consumeGuestAiCall,
    showErrorToast
  } = useApp();

  const [mealType, setMealType] = useState<MealType>(defaultMeal || lastSelectedMeal || 'breakfast');
  const [inputText, setInputText] = useState('');
  const [rawTypedText, setRawTypedText] = useState('');
  const [parsedResult, setParsedResult] = useState<DecipheredFoodResult | null>(null);
  const [gramOverrides, setGramOverrides] = useState<Record<number, number>>({});
  const [editingWeightIndex, setEditingWeightIndex] = useState<number | null>(null);
  const [userServingsEaten, setUserServingsEaten] = useState<string>('1');
  const [isSaving, setIsSaving] = useState(false);
  const [isSavingMeal, setIsSavingMeal] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [recipeServingsOverride, setRecipeServingsOverride] = useState<number | null>(null);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Google Search Grounding Food Lookup State (`search-food`)
  const [isSearchingFood, setIsSearchingFood] = useState(false);
  const [foodSearchResult, setFoodSearchResult] = useState<FoodSearchResponse | null>(null);
  const [foodSearchError, setFoodSearchError] = useState<string | null>(null);
  const [logFoodName, setLogFoodName] = useState('');
  const [logKcal, setLogKcal] = useState('');
  const [logProtein, setLogProtein] = useState('');
  const [logCarbs, setLogCarbs] = useState('');
  const [logFat, setLogFat] = useState('');
  const foodSearchSeqRef = useRef(0);

  // Speech Recognition State
  const [isListening, setIsListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(true);
  const recognitionRef = useRef<any>(null);

  // Menu Scanner State
  const [isScanningMenu, setIsScanningMenu] = useState(false);
  const [menuPhotos, setMenuPhotos] = useState<Array<{ base64Image: string; mimeType: string }>>([]);
  const [isAnalyzingMenu, setIsAnalyzingMenu] = useState(false);
  const [scannedDishes, setScannedDishes] = useState<ScannedMenuDish[]>([]);
  const [menuAdjustments, setMenuAdjustments] = useState<Record<string, number>>({}); // multiplier e.g. 1.0
  const [addedDishIds, setAddedDishIds] = useState<Record<string, boolean>>({});

  // Photo Log State (Supabase Edge Function `analyze-food-photo`)
  const [isAnalyzingFoodPhoto, setIsAnalyzingFoodPhoto] = useState(false);
  const [photoFoodItems, setPhotoFoodItems] = useState<PhotoFoodCardItem[]>([]);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [isLoggingPhotoItems, setIsLoggingPhotoItems] = useState(false);

  // Barcode quick scanner
  const [isBarcodeOpen, setIsBarcodeOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const foodPhotoInputRef = useRef<HTMLInputElement>(null);

  // Remaining macros & user goal for menu recommendations
  const remainingMacros = useMemo(() => {
    const consumedKcal = (diaryItems || []).reduce((acc, i) => acc + (i.calories || 0), 0);
    const consumedP = (diaryItems || []).reduce((acc, i) => acc + (i.protein || 0), 0);
    const consumedC = (diaryItems || []).reduce((acc, i) => acc + (i.carbs || 0), 0);
    const consumedF = (diaryItems || []).reduce((acc, i) => acc + (i.fat || 0), 0);

    const targetKcal = macroTarget?.calories || 2000;
    const targetP = macroTarget?.proteinGrams || 140;
    const targetC = macroTarget?.carbsGrams || 200;
    const targetF = macroTarget?.fatGrams || 65;

    return {
      calories: Math.max(0, targetKcal - consumedKcal),
      protein: Math.max(0, targetP - consumedP),
      carbs: Math.max(0, targetC - consumedC),
      fat: Math.max(0, targetF - consumedF)
    };
  }, [diaryItems, macroTarget]);

  const userGoal = useMemo(() => {
    const g = profile?.goal || profile?.goalSpeed || '';
    if (typeof g === 'string') {
      if (g.toLowerCase().includes('lose')) return 'Lose';
      if (g.toLowerCase().includes('gain')) return 'Gain';
      if (g.toLowerCase().includes('recomp')) return 'Recomp';
    }
    return 'Maintain';
  }, [profile]);

  // Check Web Speech API support
  useEffect(() => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSpeechSupported(false);
    }
  }, []);

  // Reset form on open
  useEffect(() => {
    if (isOpen) {
      setMealType(defaultMeal || lastSelectedMeal || 'breakfast');
      setInputText('');
      setRawTypedText('');
      setParsedResult(null);
      setGramOverrides({});
      setEditingWeightIndex(null);
      setUserServingsEaten('1');
      setIsSaving(false);
      setSaveSuccessMsg(null);
      setIsScanningMenu(false);
      setMenuPhotos([]);
      setScannedDishes([]);
      setAddedDishIds({});
      setIsSearchingFood(false);
      setFoodSearchResult(null);
      setFoodSearchError(null);
      setLogFoodName('');
      setLogKcal('');
      setLogProtein('');
      setLogCarbs('');
      setLogFat('');
      setIsAnalyzingFoodPhoto(false);
      setPhotoFoodItems([]);
      setPhotoPreviewUrl(null);
      setIsLoggingPhotoItems(false);
    }
  }, [isOpen, defaultMeal, lastSelectedMeal]);

  // Speech Recognition Handler
  const toggleSpeechRecognition = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    if (isListening) {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = 'en-US';

      recognition.onstart = () => {
        setIsListening(true);
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        if (transcript) {
          setInputText((prev) => {
            const next = prev.trim() ? `${prev.trim()} ${transcript}` : transcript;
            setRawTypedText(next);
            return next;
          });
        }
      };

      recognition.onerror = () => {
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
    }
  };

  // Recalculate parsed result whenever gram overrides change
  const activeResult = useMemo(() => {
    if (!parsedResult) return null;
    if (Object.keys(gramOverrides).length === 0) return parsedResult;
    return recalculateDecipheredFoodWithGrams(
      parsedResult,
      gramOverrides,
      macroTarget?.calories || 2000,
      mealType
    );
  }, [parsedResult, gramOverrides, macroTarget, mealType]);

  // Helper to calculate recipe scaling from servings, fractions, or free-text gram weights
  const calculateRecipeScale = (
    inputVal: string,
    totalGrams: number,
    totalCalories: number,
    defaultServings: number = 4
  ) => {
    const v = (inputVal || '1').trim();
    const lower = v.toLowerCase();

    // Fraction check
    if (lower === '½' || lower === '1/2' || lower === '0.5') {
      const scale = 0.5;
      return {
        scale,
        label: '½ of recipe',
        eatenGrams: Math.round(totalGrams * scale),
        eatenCalories: Math.round(totalCalories * scale)
      };
    }
    if (lower === '¼' || lower === '1/4' || lower === '0.25') {
      const scale = 0.25;
      return {
        scale,
        label: '¼ of recipe',
        eatenGrams: Math.round(totalGrams * scale),
        eatenCalories: Math.round(totalCalories * scale)
      };
    }
    if (lower === '⅓' || lower === '1/3') {
      const scale = 1 / 3;
      return {
        scale,
        label: '⅓ of recipe',
        eatenGrams: Math.round(totalGrams * scale),
        eatenCalories: Math.round(totalCalories * scale)
      };
    }
    if (lower === '¾' || lower === '3/4' || lower === '0.75') {
      const scale = 0.75;
      return {
        scale,
        label: '¾ of recipe',
        eatenGrams: Math.round(totalGrams * scale),
        eatenCalories: Math.round(totalCalories * scale)
      };
    }
    if (lower === 'all' || lower === 'whole' || lower === '100%') {
      return {
        scale: 1.0,
        label: 'Entire recipe',
        eatenGrams: totalGrams,
        eatenCalories: totalCalories
      };
    }

    // Free-text grams check: e.g. "120g", "120 grams", "100 g", or free-text number greater than defaultServings
    const gramMatch = lower.match(/^(\d+(?:[.,]\d+)?)\s*(?:g|grams?)?$/i);
    const num = parseFloat(v.replace(',', '.'));
    if (gramMatch && !Number.isNaN(num) && (num > defaultServings || lower.includes('g'))) {
      const safeG = Math.max(1, num);
      const scale = totalGrams > 0 ? safeG / totalGrams : 1.0;
      return {
        scale,
        label: `${Math.round(safeG)}g portion`,
        eatenGrams: Math.round(safeG),
        eatenCalories: Math.round(totalCalories * scale)
      };
    }

    // Servings number input
    if (!Number.isNaN(num) && num > 0) {
      const scale = num / defaultServings;
      return {
        scale,
        label: `${num} of ${defaultServings} servings`,
        eatenGrams: Math.round(totalGrams * scale),
        eatenCalories: Math.round(totalCalories * scale)
      };
    }

    const scale = 1 / defaultServings;
    return {
      scale,
      label: `1 of ${defaultServings} servings`,
      eatenGrams: Math.round(totalGrams * scale),
      eatenCalories: Math.round(totalCalories * scale)
    };
  };

  useEffect(() => {
    if (isOpen) {
      setIsSubmitted(false);
      setIsSaving(false);
      setFormError(null);
    }
  }, [isOpen]);

  const parsedFoodQuery = useMemo(() => parseQuantityAndFoodName(rawTypedText), [rawTypedText]);

  const applyFoodSearchResult = (queryText: string, result: FoodSearchResponse) => {
    setFoodSearchResult(result);
    setFoodSearchError(null);
    setParsedResult(null);
    setGramOverrides({});
    setLogFoodName(queryText.trim());
    setLogKcal(String(Math.max(0, Math.round(Number(result.kcal) || 0))));
    setLogProtein(String(Math.max(0, Math.round((Number(result.protein) || 0) * 10) / 10)));
    setLogCarbs(String(Math.max(0, Math.round((Number(result.carbs) || 0) * 10) / 10)));
    setLogFat(String(Math.max(0, Math.round((Number(result.fat) || 0) * 10) / 10)));
  };

  const executeFoodSearch = async (queryText: string, seq: number) => {
    const trimmed = queryText.trim();
    if (!trimmed || trimmed.length < 2) return;

    const cacheKey = trimmed.toLowerCase();
    const cached = getRepeatSearchCache(cacheKey);
    if (cached) {
      if (seq === foodSearchSeqRef.current) {
        applyFoodSearchResult(trimmed, cached);
        setIsSearchingFood(false);
      }
      return;
    }

    setIsSearchingFood(true);
    setFoodSearchError(null);

    try {
      let payload: FoodSearchResponse | null = null;
      let actualSearchError = '';
      const { data: edgeData, error: edgeErr } = await supabase.functions.invoke('search-food', {
        body: { query: trimmed }
      });

      if (!edgeErr && edgeData && typeof edgeData.text === 'string') {
        payload = edgeData as FoodSearchResponse;
      } else {
        if (edgeErr) {
          let statusCode: number | undefined;
          let responseBody: any = null;
          try {
            const ctx = (edgeErr as any)?.context;
            if (ctx && typeof ctx.status === 'number') {
              statusCode = ctx.status;
            }
            if (ctx && typeof ctx.clone === 'function') {
              const cloned = ctx.clone();
              responseBody = await cloned.json().catch(async () => await ctx.clone().text().catch(() => null));
            }
          } catch (ctxErr) {
            console.error('search-food error context parse failed:', ctxErr);
          }
          console.error('search-food Edge Function error:', {
            error: edgeErr,
            name: edgeErr?.name,
            message: edgeErr?.message,
            statusCode,
            responseBody,
            edgeData
          });
          const bodyMsg =
            typeof responseBody === 'string'
              ? responseBody
              : responseBody?.detail || responseBody?.message || responseBody?.error || '';
          const statusLabel = statusCode ? `HTTP ${statusCode}` : '';
          actualSearchError = [statusLabel, bodyMsg || edgeErr?.message].filter(Boolean).join(' — ');
        } else if (edgeData && typeof (edgeData as any)?.error === 'string') {
          console.error('search-food returned error payload:', edgeData);
          actualSearchError = (edgeData as any).detail || (edgeData as any).error;
        } else {
          console.error('search-food returned unexpected payload:', edgeData);
          actualSearchError = 'Unexpected empty response from search-food Edge Function.';
        }

        const isLocalDev =
          typeof window !== 'undefined' &&
          (window.location.hostname === 'localhost' ||
            window.location.hostname === '127.0.0.1' ||
            window.location.hostname.endsWith('.run.app'));

        if (isLocalDev) {
          const fallbackRes = await fetch('/api/food/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: trimmed })
          });
          if (fallbackRes.ok) {
            const fbData = await fallbackRes.json();
            if (fbData && typeof fbData.text === 'string') {
              payload = fbData as FoodSearchResponse;
            }
          } else {
            const fbErr = await fallbackRes.json().catch(() => ({}));
            console.error('Local /api/food/search fallback failed:', fallbackRes.status, fbErr);
            if (!actualSearchError) {
              actualSearchError = `HTTP ${fallbackRes.status} — ${fbErr?.error || 'Local food search failed'}`;
            }
          }
        }
      }

      if (seq !== foodSearchSeqRef.current) return;

      if (payload) {
        if (!/no reliable nutrition data found/i.test(payload.text)) {
          setRepeatSearchCache(cacheKey, payload);
        }
        applyFoodSearchResult(trimmed, payload);
      } else {
        setFoodSearchResult(null);
        setFoodSearchError(
          actualSearchError
            ? `Food search error: ${actualSearchError}`
            : 'Food search failed: Edge Function search-food returned no result.'
        );
      }
    } catch (searchErr: any) {
      console.error('Google Search food lookup failed:', searchErr);
      if (seq !== foodSearchSeqRef.current) return;
      setFoodSearchResult(null);
      setFoodSearchError(searchErr?.message || 'Food search failed. Please try again.');
    } finally {
      if (seq === foodSearchSeqRef.current) {
        setIsSearchingFood(false);
      }
    }
  };

  // Debounced Google Search Grounding (`search-food`) whenever user types anything into Add Food.
  // Built-in 60-food list is removed as primary source; repeat searches use instant cache.
  useEffect(() => {
    if (!isOpen) return;

    const trimmed = rawTypedText.trim();
    if (!trimmed || trimmed.length < 2) {
      foodSearchSeqRef.current += 1;
      setIsSearchingFood(false);
      setFoodSearchResult(null);
      setFoodSearchError(null);
      return;
    }

    const cacheKey = trimmed.toLowerCase();
    const cached = getRepeatSearchCache(cacheKey);
    if (cached) {
      foodSearchSeqRef.current += 1;
      setIsSearchingFood(false);
      applyFoodSearchResult(trimmed, cached);
      return;
    }

    const seq = ++foodSearchSeqRef.current;
    setIsSearchingFood(true);
    setFoodSearchError(null);
    setFoodSearchResult(null);

    const timer = setTimeout(() => {
      void executeFoodSearch(trimmed, seq);
    }, 600);

    return () => clearTimeout(timer);
  }, [isOpen, rawTypedText]);

  // Check if form has valid food items with nutrition data (from Google Search result or Barcode)
  const hasValidItems = useMemo(() => {
    if (foodSearchResult) {
      const k = Number(logKcal) || 0;
      const p = Number(logProtein) || 0;
      const c = Number(logCarbs) || 0;
      const f = Number(logFat) || 0;
      return k > 0 || p > 0 || c > 0 || f > 0;
    }
    if (activeResult && activeResult.items.length > 0) {
      const cal = activeResult.items.reduce((s, i) => s + (i.calories || 0), 0);
      const p = activeResult.items.reduce((s, i) => s + (i.protein || 0), 0);
      const c = activeResult.items.reduce((s, i) => s + (i.carbs || 0), 0);
      const f = activeResult.items.reduce((s, i) => s + (i.fat || 0), 0);
      return cal > 0 || p > 0 || c > 0 || f > 0;
    }
    return false;
  }, [foodSearchResult, logKcal, logProtein, logCarbs, logFat, activeResult]);

  // Check if user has entered food with parsed items (e.g. from barcode scan)
  const hasParsedItems = useMemo(() => {
    return Boolean(
      !foodSearchResult &&
      activeResult &&
      activeResult.items &&
      activeResult.items.length > 0 &&
      activeResult.items.some(
        (it) => it.name && it.name.trim().length > 0 && (it.calories > 0 || it.grams > 0 || it.protein > 0 || it.carbs > 0 || it.fat > 0)
      )
    );
  }, [foodSearchResult, activeResult]);

  const handleLogSearchResult = async () => {
    if (isSaving || !foodSearchResult) return;

    if (isGuest && !consumeGuestAiCall()) {
      openGuestLock();
      return;
    }

    const kcalVal = Math.max(0, Math.round(Number(logKcal) || 0));
    const proteinVal = Math.max(0, Math.round((Number(logProtein) || 0) * 10) / 10);
    const carbsVal = Math.max(0, Math.round((Number(logCarbs) || 0) * 10) / 10);
    const fatVal = Math.max(0, Math.round((Number(logFat) || 0) * 10) / 10);

    if (kcalVal <= 0 && proteinVal <= 0 && carbsVal <= 0 && fatVal <= 0) {
      setFormError('Enter nutrition values above 0 before logging.');
      return;
    }

    const finalName = logFoodName.trim() || rawTypedText.trim() || 'Food Item';
    const servingLabel = parsedFoodQuery.quantity || '1 serving';

    setIsSaving(true);
    setFormError(null);

    try {
      await addFoodItem({
        name: finalName,
        calories: kcalVal,
        protein: proteinVal,
        carbs: carbsVal,
        fat: fatVal,
        serving: servingLabel,
        mealType,
        date: activeDate,
        source: 'ai'
      });

      if (typeof document !== 'undefined' && document.activeElement && 'blur' in document.activeElement) {
        (document.activeElement as HTMLElement).blur();
      }

      setIsSubmitted(true);
      onClose();
      setInputText('');
      setRawTypedText('');
      setFoodSearchResult(null);
    } catch (err: any) {
      console.error('Failed to log searched food:', err);
      const msg = err?.message || 'Failed to save food.';
      setFormError(msg);
      showErrorToast(msg);
      setIsSaving(false);
    }
  };

  // Unified Log action: logs edited search result or barcode/manual items to diary
  const handleLogAndSave = async (eOrExplicitText?: React.FormEvent | string) => {
    if (eOrExplicitText && typeof eOrExplicitText !== 'string' && 'preventDefault' in eOrExplicitText) {
      eOrExplicitText.preventDefault();
    }
    if (isSaving) return;

    if (foodSearchResult) {
      await handleLogSearchResult();
      return;
    }

    if (isGuest && !consumeGuestAiCall()) {
      openGuestLock();
      return;
    }

    const explicitText = typeof eOrExplicitText === 'string' ? eOrExplicitText : rawTypedText || inputText;
    const trimmed = explicitText.trim();

    if (!activeResult || activeResult.items.length === 0) {
      if (trimmed.length >= 2) {
        const seq = ++foodSearchSeqRef.current;
        await executeFoodSearch(trimmed, seq);
        return;
      }
      setFormError('Type a food to search first.');
      return;
    }

    const allTotalCal = activeResult.items.reduce((s, i) => s + (i.calories || 0), 0);
    const allTotalP = activeResult.items.reduce((s, i) => s + (i.protein || 0), 0);
    const allTotalC = activeResult.items.reduce((s, i) => s + (i.carbs || 0), 0);
    const allTotalF = activeResult.items.reduce((s, i) => s + (i.fat || 0), 0);
    if (allTotalCal <= 0 && allTotalP <= 0 && allTotalC <= 0 && allTotalF <= 0) {
      setFormError('Add a food first.');
      return;
    }

    setIsSaving(true);
    setFormError(null);

    try {
      const targetResult = activeResult;
      const isRecipe = Boolean(targetResult.isRecipe);
      const totalRecipeGrams = targetResult.totalRecipeGrams || targetResult.items.reduce((s, i) => s + (i.grams || 0), 0);
      const servingsCount = recipeServingsOverride || targetResult.recipeServings || 4;

      if (isRecipe) {
        const portion = calculateRecipeScale(
          userServingsEaten,
          totalRecipeGrams,
          targetResult.totalCalories,
          servingsCount
        );
        const recipeScale = portion.scale;

        await addFoodItem({
          name: `${targetResult.mealSummaryName || 'Recipe'} (${portion.label})`,
          calories: Math.round(targetResult.totalCalories * recipeScale),
          protein: Math.round(targetResult.totalProtein * recipeScale * 10) / 10,
          carbs: Math.round(targetResult.totalCarbs * recipeScale * 10) / 10,
          fat: Math.round(targetResult.totalFat * recipeScale * 10) / 10,
          fiber: Math.round(targetResult.totalFiber * recipeScale * 10) / 10,
          sugar: Math.round(targetResult.totalSugar * recipeScale * 10) / 10,
          sodium: Math.round(targetResult.totalSodiumMg * recipeScale),
          serving: `${portion.eatenGrams}g`,
          mealType,
          date: activeDate,
          source: 'recipe'
        });
      } else {
        for (const item of targetResult.items) {
          await addFoodItem({
            name: item.name,
            calories: item.calories,
            protein: item.protein,
            carbs: item.carbs,
            fat: item.fat,
            fiber: item.fiber,
            sugar: item.sugar,
            sodium: item.sodiumMg,
            serving: item.servingLabel,
            mealType,
            date: activeDate,
            source: 'ai'
          });
        }
      }

      if (typeof document !== 'undefined' && document.activeElement && 'blur' in document.activeElement) {
        (document.activeElement as HTMLElement).blur();
      }

      setIsSubmitted(true);
      onClose();
      setInputText('');
      setParsedResult(null);
      setGramOverrides({});
      setUserServingsEaten('1');
    } catch (err: any) {
      console.error('Failed to log food:', err);
      const msg = err?.message || 'Failed to save food.';
      setFormError(msg);
      showErrorToast(msg);
      setIsSaving(false);
    }
  };

  const handleSaveMeal = async () => {
    if (!hasValidItems || isSavingMeal) return;
    setIsSavingMeal(true);
    setSaveSuccessMsg(null);
    setFormError(null);
    try {
      if (foodSearchResult) {
        const mealName = logFoodName.trim() || rawTypedText.trim() || 'Saved Meal';
        await api.saveMealDirect(mealName, [
          {
            name: mealName,
            calories: Math.max(0, Math.round(Number(logKcal) || 0)),
            protein: Math.max(0, Math.round((Number(logProtein) || 0) * 10) / 10),
            carbs: Math.max(0, Math.round((Number(logCarbs) || 0) * 10) / 10),
            fat: Math.max(0, Math.round((Number(logFat) || 0) * 10) / 10),
            serving: parsedFoodQuery.quantity || '1 serving',
            mealType
          }
        ]);
        setSaveSuccessMsg(`Saved "${mealName}" to your saved meals!`);
        setTimeout(() => setSaveSuccessMsg(null), 4000);
        return;
      }

      if (!activeResult) return;
      const mealName = activeResult.mealSummaryName || 'Saved Meal';
      const itemsToSave = activeResult.items.map((it, idx) => {
        const grams = Object.prototype.hasOwnProperty.call(gramOverrides, idx) ? gramOverrides[idx] : it.grams;
        const scale = it.grams > 0 ? grams / it.grams : 1;
        return {
          name: it.name,
          calories: Math.round(it.calories * scale),
          protein: Math.round(it.protein * scale * 10) / 10,
          carbs: Math.round(it.carbs * scale * 10) / 10,
          fat: Math.round(it.fat * scale * 10) / 10,
          serving: `${grams}g`,
          mealType
        };
      });

      await api.saveMealDirect(mealName, itemsToSave);
      setSaveSuccessMsg(`Saved "${mealName}" to your saved meals!`);
      setTimeout(() => setSaveSuccessMsg(null), 4000);
    } catch (err: any) {
      console.error('Failed to save meal:', err);
      const msg = err?.message || 'Failed to save meal.';
      setFormError(msg);
      showErrorToast(msg);
    } finally {
      setIsSavingMeal(false);
    }
  };

  // Compress/resize food photo before sending to Edge Function / API
  const compressImageFileToBase64 = (file: File): Promise<{ dataUrl: string; mimeType: string }> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.onload = () => {
        const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!rawDataUrl) {
          reject(new Error('Empty image file.'));
          return;
        }
        const img = new Image();
        img.onerror = () => resolve({ dataUrl: rawDataUrl, mimeType: file.type || 'image/jpeg' });
        img.onload = () => {
          try {
            const maxDim = 1024;
            let width = img.width || 800;
            let height = img.height || 800;
            if (width > maxDim || height > maxDim) {
              const ratio = Math.min(maxDim / width, maxDim / height);
              width = Math.max(1, Math.round(width * ratio));
              height = Math.max(1, Math.round(height * ratio));
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve({ dataUrl: rawDataUrl, mimeType: file.type || 'image/jpeg' });
              return;
            }
            ctx.drawImage(img, 0, 0, width, height);
            const compressed = canvas.toDataURL('image/jpeg', 0.82);
            resolve({ dataUrl: compressed, mimeType: 'image/jpeg' });
          } catch {
            resolve({ dataUrl: rawDataUrl, mimeType: file.type || 'image/jpeg' });
          }
        };
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    });
  };

  // Photo Log upload & AI vision analysis (`analyze-food-photo`)
  const handleFoodPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || isAnalyzingFoodPhoto) return;

    if (isGuest && !consumeGuestAiCall()) {
      openGuestLock();
      return;
    }

    setFormError(null);
    setIsAnalyzingFoodPhoto(true);
    setPhotoFoodItems([]);

    try {
      const { dataUrl, mimeType } = await compressImageFileToBase64(file);
      setPhotoPreviewUrl(dataUrl);
      const res = await api.analyzeFoodPhoto(dataUrl, mimeType);
      const detected = Array.isArray(res?.items) ? res.items : [];
      if (detected.length === 0) {
        setFormError('No food items recognized in photo. Try a clearer angle or type the food name.');
      } else {
        setPhotoFoodItems(
          detected.map((it, idx) => {
            const safeGrams = Math.max(1, Math.round(Number(it.grams) || 100));
            return {
              id: `photo_food_${Date.now()}_${idx}`,
              name: String(it.name || 'Food').trim(),
              baseGrams: safeGrams,
              grams: safeGrams,
              baseKcal: Math.max(0, Math.round(Number(it.kcal) || 0)),
              baseProtein: Math.max(0, Math.round((Number(it.protein) || 0) * 10) / 10),
              baseCarbs: Math.max(0, Math.round((Number(it.carbs) || 0) * 10) / 10),
              baseFat: Math.max(0, Math.round((Number(it.fat) || 0) * 10) / 10)
            };
          })
        );
      }
    } catch (err: any) {
      console.error('Food photo analysis failed:', err);
      const msg = err?.message || 'Could not analyze food photo. Please try again.';
      setFormError(msg);
      showErrorToast(msg);
    } finally {
      setIsAnalyzingFoodPhoto(false);
    }
  };

  // Confirm Photo Log editable cards -> write to diary_entries
  const handleConfirmPhotoItems = async () => {
    if (photoFoodItems.length === 0 || isLoggingPhotoItems) return;
    setIsLoggingPhotoItems(true);
    setFormError(null);
    try {
      for (const item of photoFoodItems) {
        const safeGrams = Math.max(1, Math.round(Number(item.grams) || item.baseGrams || 100));
        const ratio = item.baseGrams > 0 ? safeGrams / item.baseGrams : 1;
        const scaledKcal = Math.max(0, Math.round(item.baseKcal * ratio));
        const scaledProtein = Math.max(0, Math.round(item.baseProtein * ratio * 10) / 10);
        const scaledCarbs = Math.max(0, Math.round(item.baseCarbs * ratio * 10) / 10);
        const scaledFat = Math.max(0, Math.round(item.baseFat * ratio * 10) / 10);

        await addFoodItem({
          name: item.name.trim() || 'Food Item',
          calories: scaledKcal,
          protein: scaledProtein,
          carbs: scaledCarbs,
          fat: scaledFat,
          serving: `${safeGrams}g`,
          mealType,
          date: activeDate,
          source: 'photo'
        });
      }
      setPhotoFoodItems([]);
      setPhotoPreviewUrl(null);
      setIsSubmitted(true);
      onClose();
    } catch (err: any) {
      console.error('Failed to save photo items to diary:', err);
      const msg = err?.message || 'Failed to save photo items to diary.';
      setFormError(msg);
      showErrorToast(msg);
      setIsLoggingPhotoItems(false);
    }
  };

  // Menu photo upload handler
  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const newPhotos: Array<{ base64Image: string; mimeType: string }> = [];
    const readNext = (idx: number) => {
      if (idx >= files.length) {
        setMenuPhotos((prev) => [...prev, ...newPhotos]);
        return;
      }
      const file = files[idx];
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          newPhotos.push({
            base64Image: reader.result,
            mimeType: file.type || 'image/jpeg'
          });
        }
        readNext(idx + 1);
      };
      reader.readAsDataURL(file);
    };
    readNext(0);
    // Reset file input value so user can re-upload if needed
    e.target.value = '';
  };

  // Analyze menu photos
  const handleAnalyzeMenu = async () => {
    if (menuPhotos.length === 0 || isAnalyzingMenu) return;

    if (isGuest && !consumeGuestAiCall()) {
      openGuestLock();
      return;
    }

    setIsAnalyzingMenu(true);
    try {
      const res = await api.scanMenu(menuPhotos, userGoal, remainingMacros);
      if (res && Array.isArray(res.dishes)) {
        setScannedDishes(res.dishes);
      }
    } catch (err: any) {
      console.error('Error analyzing menu:', err);
      const msg = err?.message || 'Could not analyze menu photo.';
      setFormError(msg);
      showErrorToast(msg);
    } finally {
      setIsAnalyzingMenu(false);
    }
  };

  // Add individual dish from scanned menu
  const handleAddScannedDish = async (dish: ScannedMenuDish) => {
    const factor = menuAdjustments[dish.id] || 1.0;
    const finalKcal = Math.round(dish.calories * factor);
    const finalP = Math.round(dish.protein * factor * 10) / 10;
    const finalC = Math.round(dish.carbs * factor * 10) / 10;
    const finalF = Math.round(dish.fat * factor * 10) / 10;
    const finalGrams = Math.round(dish.grams * factor);

    try {
      await addFoodItem({
        name: dish.name,
        calories: finalKcal,
        protein: finalP,
        carbs: finalC,
        fat: finalF,
        serving: `${finalGrams}g (${dish.servingLabel})`,
        mealType,
        date: activeDate,
        source: 'restaurant'
      });
      setAddedDishIds((prev) => ({ ...prev, [dish.id]: true }));
    } catch (err: any) {
      console.error('Failed to add dish:', err);
      showErrorToast(err?.message || 'Failed to add menu dish.');
    }
  };

  if (!isOpen || isSubmitted) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex flex-col justify-end sm:justify-center items-center overflow-hidden h-[100dvh]">
      <div className="bg-zinc-900 border-t sm:border border-zinc-800 rounded-t-2xl sm:rounded-2xl max-w-lg w-full h-[100dvh] sm:h-auto sm:max-h-[92vh] flex flex-col shadow-2xl relative overflow-hidden">
        {/* Modal Header */}
        <div className="p-4 border-b border-zinc-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-zinc-100">Add to</span>
            <select
              value={mealType}
              onChange={(e) => {
                const next = e.target.value as MealType;
                setMealType(next);
                setLastSelectedMeal(next);
              }}
              aria-label="Select meal slot"
              className="bg-zinc-800 border border-zinc-700 text-teal-400 font-semibold text-xs rounded-lg px-2.5 py-1 focus:outline-none focus:border-teal-500 capitalize"
            >
              <option value="breakfast">Breakfast</option>
              <option value="lunch">Lunch</option>
              <option value="dinner">Dinner</option>
              <option value="snack">Snacks</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 transition-colors"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body / Content area */}
        <div
          className="content p-4 overflow-y-auto flex-1 space-y-4 pb-[120px]"
          style={{ scrollBehavior: 'auto' }}
        >
          {saveSuccessMsg && (
            <div className="p-3 bg-teal-950/80 border border-teal-500/50 rounded-xl flex items-center gap-2 text-teal-300 text-xs font-semibold animate-in fade-in duration-200">
              <Check className="w-4 h-4 text-teal-400" />
              <span>{saveSuccessMsg}</span>
            </div>
          )}

          {/* MENU SCANNER VIEW */}
          {isScanningMenu ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setIsScanningMenu(false)}
                  className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Smart AI Box</span>
                </button>
                <span className="text-xs font-semibold text-teal-400">Menu Scanner</span>
              </div>

              {/* Upload Multiple Photos */}
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-semibold text-zinc-200">Menu Photos</h3>
                    <p className="text-[11px] text-zinc-400">
                      Snap or upload multiple pages for full menus.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-2.5 py-1.5 bg-zinc-800 hover:bg-zinc-750 text-zinc-200 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5 text-teal-400" />
                    <span>Add Photo</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={handlePhotoSelect}
                  />
                </div>

                {menuPhotos.length === 0 ? (
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-zinc-800 hover:border-teal-500/50 rounded-xl p-6 text-center cursor-pointer transition-colors bg-zinc-900/40"
                  >
                    <Camera className="w-8 h-8 text-zinc-500 mx-auto mb-2" />
                    <p className="text-xs font-medium text-zinc-300">Tap to upload menu photos</p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">Take photos of multiple pages</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 overflow-x-auto pb-1">
                      {menuPhotos.map((photo, idx) => (
                        <div key={idx} className="relative shrink-0 w-20 h-24 rounded-lg overflow-hidden border border-zinc-700 bg-zinc-900 group">
                          <img src={photo.base64Image} alt={`Menu page ${idx + 1}`} className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={() => setMenuPhotos((prev) => prev.filter((_, i) => i !== idx))}
                            className="absolute top-1 right-1 p-1 rounded-md bg-black/70 hover:bg-rose-900 text-rose-300 transition-colors"
                            title="Remove photo"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                          <span className="absolute bottom-1 left-1 px-1 py-0.5 bg-black/70 text-[9px] font-mono text-zinc-300 rounded">
                            Pg {idx + 1}
                          </span>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="w-20 h-24 shrink-0 rounded-lg border border-dashed border-zinc-700 hover:border-teal-500/50 flex flex-col items-center justify-center gap-1 text-zinc-400 hover:text-teal-300 transition-colors"
                      >
                        <Plus className="w-4 h-4" />
                        <span className="text-[10px]">Add page</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={isAnalyzingMenu}
                      onClick={handleAnalyzeMenu}
                      className="w-full py-2.5 bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-zinc-950 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-colors shadow-lg shadow-teal-500/20"
                    >
                      {isAnalyzingMenu ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Reading menu with AI...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4" />
                          <span>Analyze Menu ({menuPhotos.length} {menuPhotos.length === 1 ? 'page' : 'pages'})</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>

              {/* Scanned Dishes Results */}
              {scannedDishes.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-teal-400">
                      Identified Dishes ({scannedDishes.length})
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      Goal: <strong className="text-zinc-200">{userGoal}</strong> · Remaining: <strong className="text-teal-300">{remainingMacros.calories} kcal</strong>
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {scannedDishes.map((dish) => {
                      const factor = menuAdjustments[dish.id] || 1.0;
                      const kcal = Math.round(dish.calories * factor);
                      const p = Math.round(dish.protein * factor * 10) / 10;
                      const c = Math.round(dish.carbs * factor * 10) / 10;
                      const f = Math.round(dish.fat * factor * 10) / 10;
                      const grams = Math.round(dish.grams * factor);
                      const isAdded = Boolean(addedDishIds[dish.id]);

                      const scoreBadgeClass =
                        dish.goodToEatScore === 'green'
                          ? 'bg-teal-500/20 text-teal-300 border-teal-500/40'
                          : dish.goodToEatScore === 'amber'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-rose-500/20 text-rose-300 border-rose-500/40';

                      const scoreLabel =
                        dish.goodToEatScore === 'green'
                          ? 'Good to eat'
                          : dish.goodToEatScore === 'amber'
                          ? 'Moderate fit'
                          : 'Heavy choice';

                      return (
                        <div
                          key={dish.id}
                          className="p-3 bg-zinc-950 border border-zinc-800 rounded-xl space-y-2 transition-colors hover:border-zinc-700"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <h4 className="text-xs font-bold text-zinc-100 truncate">{dish.name}</h4>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${scoreBadgeClass}`}>
                                  {scoreLabel}
                                </span>
                              </div>
                              {dish.description && (
                                <p className="text-[11px] text-zinc-400 line-clamp-2 mt-0.5">{dish.description}</p>
                              )}
                            </div>
                            <span className="text-xs font-mono font-bold text-teal-400 shrink-0">
                              {kcal} kcal
                            </span>
                          </div>

                          {/* Nutrition and score reason */}
                          <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400 bg-zinc-900/70 px-2.5 py-1.5 rounded-lg border border-zinc-850">
                            <span>{grams}g</span>
                            <span>{p}g protein</span>
                            <span>{c}g carbs</span>
                            <span>{f}g fat</span>
                            <span className="text-[10px] text-zinc-500">
                              {dish.statedOnMenu ? 'Menu stats' : 'Estimated'}
                            </span>
                          </div>

                          <p className="text-[11px] text-zinc-400 italic">
                            💡 {dish.scoreReason}
                          </p>

                          {/* Portion adjuster and Add Button */}
                          <div className="flex items-center justify-between pt-1 gap-2">
                            <div className="flex items-center gap-1 text-[11px]">
                              <span className="text-zinc-500 text-[10px]">Portion:</span>
                              {[0.5, 1.0, 1.5].map((mult) => (
                                <button
                                  key={mult}
                                  type="button"
                                  onClick={() => setMenuAdjustments((prev) => ({ ...prev, [dish.id]: mult }))}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono transition-colors ${
                                    factor === mult
                                      ? 'bg-teal-500/30 text-teal-300 border border-teal-500/50'
                                      : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                                  }`}
                                >
                                  {mult === 0.5 ? '½' : mult === 1.0 ? '1x' : '1.5x'}
                                </button>
                              ))}
                            </div>

                            <button
                              type="button"
                              disabled={isAdded}
                              onClick={() => handleAddScannedDish(dish)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors ${
                                isAdded
                                  ? 'bg-zinc-800 text-teal-400 cursor-default'
                                  : 'bg-teal-500 hover:bg-teal-400 text-zinc-950'
                              }`}
                            >
                              {isAdded ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Added</span>
                                </>
                              ) : (
                                <>
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>Add</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* SMART AI BOX (The Only Input) */
            <div className="space-y-4">
              <div className="space-y-2.5">
                <input
                  ref={foodPhotoInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={handleFoodPhotoUpload}
                />

                <SmartAiFoodInput
                  value={inputText}
                  onRawChange={(val) => {
                    setRawTypedText(val);
                    if (!val.trim()) {
                      setParsedResult(null);
                      setGramOverrides({});
                      setFoodSearchResult(null);
                      setFoodSearchError(null);
                    }
                    if (formError) setFormError(null);
                  }}
                  onChange={(val) => {
                    setInputText(val);
                    if (formError) setFormError(null);
                  }}
                  onSubmit={(val) => handleLogAndSave(val)}
                  onClear={() => {
                    foodSearchSeqRef.current += 1;
                    setInputText('');
                    setRawTypedText('');
                    setParsedResult(null);
                    setFormError(null);
                    setGramOverrides({});
                    setIsSearchingFood(false);
                    setFoodSearchResult(null);
                    setFoodSearchError(null);
                    setLogFoodName('');
                    setLogKcal('');
                    setLogProtein('');
                    setLogCarbs('');
                    setLogFat('');
                  }}
                  isListening={isListening}
                  speechSupported={speechSupported}
                  onToggleSpeech={toggleSpeechRecognition}
                />

                {/* Quick Camera & Barcode Row directly next to Smart AI Input */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={isAnalyzingFoodPhoto}
                    onClick={() => foodPhotoInputRef.current?.click()}
                    className="py-2.5 px-3 rounded-xl bg-zinc-950 hover:bg-zinc-850 disabled:opacity-50 border border-teal-500/35 text-teal-300 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    {isAnalyzingFoodPhoto ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-teal-400" />
                        <span>Analyzing Photo...</span>
                      </>
                    ) : (
                      <>
                        <Camera className="w-4 h-4 text-teal-400" />
                        <span>Take Photo</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsBarcodeOpen(true)}
                    className="py-2.5 px-3 rounded-xl bg-zinc-950 hover:bg-zinc-850 border border-zinc-800 hover:border-teal-500/40 text-zinc-200 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Scan className="w-4 h-4 text-teal-400" />
                    <span>Scan Barcode</span>
                  </button>
                </div>

                {/* PHOTO LOG ANALYSIS & EDITABLE CARDS */}
                {isAnalyzingFoodPhoto && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="p-4 bg-zinc-950 border border-teal-500/35 rounded-2xl flex items-center gap-3 text-xs text-teal-300"
                  >
                    {photoPreviewUrl && (
                      <img
                        src={photoPreviewUrl}
                        alt="Selected meal"
                        className="w-12 h-12 rounded-xl object-cover border border-zinc-800 shrink-0"
                      />
                    )}
                    <div className="flex items-center gap-2 font-semibold">
                      <Loader2 className="w-4 h-4 animate-spin text-teal-400 shrink-0" />
                      <span>Identifying foods and estimating portion weights...</span>
                    </div>
                  </div>
                )}

                {!isAnalyzingFoodPhoto && photoFoodItems.length > 0 && (
                  <div className="bg-zinc-950 border border-teal-500/40 rounded-2xl p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {photoPreviewUrl && (
                          <img
                            src={photoPreviewUrl}
                            alt="Meal preview"
                            className="w-10 h-10 rounded-lg object-cover border border-zinc-800 shrink-0"
                          />
                        )}
                        <div>
                          <span className="text-xs font-bold text-teal-300 block">
                            Photo Analysis ({photoFoodItems.length} {photoFoodItems.length === 1 ? 'item' : 'items'})
                          </span>
                          <span className="text-[11px] text-zinc-400">
                            Adjust grams below before confirming
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPhotoFoodItems([]);
                          setPhotoPreviewUrl(null);
                        }}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-200 transition-colors"
                        aria-label="Clear photo analysis"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="space-y-2">
                      {photoFoodItems.map((item) => {
                        const ratio = item.baseGrams > 0 ? item.grams / item.baseGrams : 1;
                        const dispKcal = Math.max(0, Math.round(item.baseKcal * ratio));
                        const dispP = Math.max(0, Math.round(item.baseProtein * ratio * 10) / 10);
                        const dispC = Math.max(0, Math.round(item.baseCarbs * ratio * 10) / 10);
                        const dispF = Math.max(0, Math.round(item.baseFat * ratio * 10) / 10);

                        return (
                          <div
                            key={item.id}
                            className="p-3 bg-zinc-900 border border-zinc-800 rounded-xl space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <input
                                type="text"
                                value={item.name}
                                onChange={(e) => {
                                  const nextName = e.target.value;
                                  setPhotoFoodItems((prev) =>
                                    prev.map((p) => (p.id === item.id ? { ...p, name: nextName } : p))
                                  );
                                }}
                                aria-label="Food item name"
                                className="flex-1 bg-transparent text-xs font-bold text-zinc-100 focus:outline-none focus:border-b focus:border-teal-500"
                              />
                              <span className="text-xs font-mono font-bold text-teal-400 shrink-0">
                                {dispKcal} kcal
                              </span>
                              {photoFoodItems.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPhotoFoodItems((prev) => prev.filter((p) => p.id !== item.id))
                                  }
                                  className="p-1 text-zinc-500 hover:text-rose-400 transition-colors"
                                  aria-label={`Remove ${item.name}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-800/80">
                              <div className="text-[11px] font-mono text-zinc-400">
                                {dispP}g P · {dispC}g C · {dispF}g F
                              </div>

                              <label className="flex items-center gap-1.5 text-xs font-mono text-zinc-300">
                                <span className="text-[10px] text-zinc-500">Portion:</span>
                                <input
                                  type="number"
                                  min="1"
                                  max="5000"
                                  value={item.grams}
                                  onChange={(e) => {
                                    const nextGrams = Math.max(1, parseInt(e.target.value, 10) || 1);
                                    setPhotoFoodItems((prev) =>
                                      prev.map((p) => (p.id === item.id ? { ...p, grams: nextGrams } : p))
                                    );
                                  }}
                                  className="w-16 bg-zinc-950 border border-zinc-700 focus:border-teal-500 rounded-lg px-2 py-1 text-right text-xs font-mono text-teal-300 focus:outline-none"
                                />
                                <span className="text-[11px] text-zinc-400">g</span>
                              </label>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      disabled={isLoggingPhotoItems}
                      onClick={handleConfirmPhotoItems}
                      className="w-full py-2.5 px-4 bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-zinc-950 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-colors shadow-lg shadow-teal-500/20"
                    >
                      {isLoggingPhotoItems ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Saving to {mealType}...</span>
                        </>
                      ) : (
                        <>
                          <Check className="w-4 h-4" />
                          <span>Confirm &amp; Log Photo to {mealType}</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

                {formError && (
                  <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-300 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                {/* Google Search Grounding Food Lookup (`search-food`) */}
                {rawTypedText.trim().length >= 2 && (
                  <div className="space-y-3">
                    {isSearchingFood ? (
                      <div
                        role="status"
                        aria-live="polite"
                        className="p-4 bg-zinc-950 border border-teal-500/30 rounded-2xl flex items-center justify-center gap-2 text-xs font-semibold text-teal-300"
                      >
                        <Loader2 className="w-4 h-4 animate-spin text-teal-400 shrink-0" />
                        <span>Searching...</span>
                      </div>
                    ) : foodSearchError ? (
                      <div className="p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-2xl text-xs text-rose-300 flex items-center justify-between gap-2">
                        <span>{foodSearchError}</span>
                        <button
                          type="button"
                          onClick={() => {
                            const seq = ++foodSearchSeqRef.current;
                            void executeFoodSearch(rawTypedText, seq);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-semibold shrink-0 transition-colors"
                        >
                          Retry
                        </button>
                      </div>
                    ) : foodSearchResult ? (
                      <div className="bg-zinc-950 border border-teal-500/40 rounded-2xl p-4 space-y-4">
                        {/* Header & Confidence Badge */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Globe className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                            <span className="text-[11px] font-bold uppercase tracking-wider text-teal-400">
                              Nutrition Lookup
                            </span>
                          </div>
                          {foodSearchResult.confidence === 'high' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                              <Check className="w-3 h-3" />
                              <span>High confidence</span>
                            </span>
                          ) : foodSearchResult.confidence === 'medium' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                              <Info className="w-3 h-3" />
                              <span>Medium confidence</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/30">
                              <AlertTriangle className="w-3 h-3" />
                              <span>Low confidence</span>
                            </span>
                          )}
                        </div>

                        {/* Exact Formatted Text (selectable & copyable, with clickable source URLs) */}
                        <div
                          className="select-text p-3.5 rounded-xl bg-zinc-900/90 border border-zinc-800 text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap break-words"
                          style={{ userSelect: 'text', WebkitUserSelect: 'text' }}
                        >
                          {renderFormattedTextWithLinks(foodSearchResult.text)}
                        </div>

                        {/* Clickable Source Links */}
                        {foodSearchResult.source_urls.length > 0 && (
                          <div
                            className="select-text space-y-1.5 pt-1"
                            style={{ userSelect: 'text', WebkitUserSelect: 'text' }}
                          >
                            <span className="text-[11px] font-semibold text-zinc-400 block">
                              Sources:
                            </span>
                            <div className="flex flex-col gap-1">
                              {foodSearchResult.source_urls.map((url, idx) => (
                                <a
                                  key={`${url}-${idx}`}
                                  href={url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 text-[11px] text-teal-400 hover:text-teal-300 hover:underline break-all"
                                >
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                  <span>{url}</span>
                                </a>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Log this: Editable kcal, protein, carbs, fat fields */}
                        <div className="pt-3 border-t border-zinc-800 space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider text-teal-400">
                              Log this
                            </span>
                            <span className="text-[10px] text-zinc-400">
                              Adjust values before logging
                            </span>
                          </div>

                          <div>
                            <label className="text-[11px] text-zinc-400 block mb-1">
                              Food Name
                            </label>
                            <input
                              type="text"
                              value={logFoodName}
                              onChange={(e) => setLogFoodName(e.target.value)}
                              aria-label="Food name to log"
                              className="w-full bg-zinc-900 border border-zinc-700 focus:border-teal-500 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-100 focus:outline-none"
                            />
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <label className="bg-zinc-900 border border-zinc-800 rounded-xl p-2 block">
                              <span className="text-[10px] text-zinc-400 uppercase block mb-1">
                                Kcal
                              </span>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={logKcal}
                                onChange={(e) => setLogKcal(e.target.value)}
                                aria-label="Calories (kcal)"
                                className="w-full bg-zinc-950 border border-zinc-700 focus:border-teal-500 rounded-lg px-2 py-1 text-xs font-mono font-bold text-zinc-100 focus:outline-none"
                              />
                            </label>
                            <label className="bg-zinc-900 border border-zinc-800 rounded-xl p-2 block">
                              <span className="text-[10px] text-teal-400 uppercase block mb-1">
                                Protein (g)
                              </span>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={logProtein}
                                onChange={(e) => setLogProtein(e.target.value)}
                                aria-label="Protein (g)"
                                className="w-full bg-zinc-950 border border-zinc-700 focus:border-teal-500 rounded-lg px-2 py-1 text-xs font-mono font-bold text-teal-300 focus:outline-none"
                              />
                            </label>
                            <label className="bg-zinc-900 border border-zinc-800 rounded-xl p-2 block">
                              <span className="text-[10px] text-blue-400 uppercase block mb-1">
                                Carbs (g)
                              </span>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={logCarbs}
                                onChange={(e) => setLogCarbs(e.target.value)}
                                aria-label="Carbs (g)"
                                className="w-full bg-zinc-950 border border-zinc-700 focus:border-teal-500 rounded-lg px-2 py-1 text-xs font-mono font-bold text-blue-300 focus:outline-none"
                              />
                            </label>
                            <label className="bg-zinc-900 border border-zinc-800 rounded-xl p-2 block">
                              <span className="text-[10px] text-amber-400 uppercase block mb-1">
                                Fat (g)
                              </span>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={logFat}
                                onChange={(e) => setLogFat(e.target.value)}
                                aria-label="Fat (g)"
                                className="w-full bg-zinc-950 border border-zinc-700 focus:border-teal-500 rounded-lg px-2 py-1 text-xs font-mono font-bold text-amber-300 focus:outline-none"
                              />
                            </label>
                          </div>

                          <button
                            type="button"
                            disabled={isSaving || !hasValidItems}
                            onClick={() => void handleLogSearchResult()}
                            className="w-full py-2.5 px-4 bg-teal-500 hover:bg-teal-400 disabled:opacity-40 text-zinc-950 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-colors shadow-lg shadow-teal-500/20"
                          >
                            {isSaving ? (
                              <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>Logging...</span>
                              </>
                            ) : (
                              <>
                                <Check className="w-4 h-4" />
                                <span>Log this to {mealType}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                )}

                {/* Actions: Scan Menu Button */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsScanningMenu(true)}
                    className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors shrink-0"
                    title="Scan restaurant menu photos"
                  >
                    <Camera className="w-4 h-4 text-teal-400" />
                    <span>Scan Menu</span>
                  </button>
                </div>
              </div>

              {/* NUTRITION BREAKDOWN PANEL: Visible at all times below Smart AI input */}
              {hasParsedItems && activeResult ? (
                <div className="bg-zinc-950 border border-teal-500/40 rounded-2xl p-4 space-y-4 animate-in fade-in duration-200">
                  {/* Result Header */}
                  <div className="flex items-start justify-between gap-2 border-b border-zinc-850 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold text-zinc-100">
                          {activeResult.mealSummaryName}
                        </h3>
                        {activeResult.isRecipe && (
                          <span className="px-2 py-0.5 rounded-full bg-teal-500/20 border border-teal-500/40 text-teal-300 text-[10px] font-bold">
                            Recipe ({activeResult.recipeServings || 4} servings)
                          </span>
                        )}
                        {!activeResult.isRecipe && activeResult.items.length > 1 && (
                          <span className="px-2 py-0.5 rounded-full bg-zinc-800 border border-zinc-700 text-zinc-300 text-[10px] font-medium">
                            {activeResult.items.length} items
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        {activeResult.isRecipe
                          ? 'Parsed entire recipe with per-serving & total macro breakdown'
                          : 'Calculated nutritional breakdown from weight'}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-lg font-mono font-extrabold text-teal-400 block">
                        {activeResult.isRecipe
                          ? `${Math.round(activeResult.totalCalories / (activeResult.recipeServings || 4))} kcal`
                          : `${activeResult.totalCalories} kcal`}
                      </span>
                      <span className="text-[10px] text-zinc-500">
                        {activeResult.isRecipe ? 'per serving' : 'total'}
                      </span>
                    </div>
                  </div>

                  {/* Total Macros Bar */}
                  <div className="grid grid-cols-4 gap-2 bg-zinc-900/80 p-2.5 rounded-xl border border-zinc-850 text-center font-mono">
                    <div>
                      <span className="text-[10px] text-zinc-500 uppercase block">Calories</span>
                      <span className="text-xs font-bold text-zinc-200">{activeResult.totalCalories}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-teal-400 uppercase block">Protein</span>
                      <span className="text-xs font-bold text-teal-300">{activeResult.totalProtein}g</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-blue-400 uppercase block">Carbs</span>
                      <span className="text-xs font-bold text-blue-300">{activeResult.totalCarbs}g</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-amber-400 uppercase block">Fat</span>
                      <span className="text-xs font-bold text-amber-300">{activeResult.totalFat}g</span>
                    </div>
                  </div>

                  {/* Confirm Weights Step (Editable item portions) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-zinc-300 uppercase tracking-wider">
                        Confirm Weights &amp; Items
                      </span>
                      <span className="text-[10px] text-zinc-500">Tap weight to edit portion</span>
                    </div>

                    <div className="space-y-1.5">
                      {activeResult.items.map((item, idx) => {
                        const hasOverride = Object.prototype.hasOwnProperty.call(gramOverrides, idx);
                        const currentGrams = hasOverride ? gramOverrides[idx] : item.grams;
                        const isEditing = editingWeightIndex === idx;

                        return (
                          <div
                            key={idx}
                            className={`p-2.5 rounded-xl bg-zinc-900/80 border transition-colors ${
                              item.needsWeightConfirmation
                                ? 'border-amber-500/50 bg-amber-950/20'
                                : 'border-zinc-800'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <span className="text-xs font-semibold text-zinc-200 block truncate">
                                  {item.name}
                                </span>
                                <span className="text-[10px] font-mono text-zinc-400 block truncate">
                                  {item.calories} kcal · {item.protein}p · {item.carbs}c · {item.fat}f
                                </span>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {isEditing ? (
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="number"
                                      min="0"
                                      step="any"
                                      aria-label={`Grams for ${item.name}`}
                                      value={currentGrams === 0 && !hasOverride ? '' : currentGrams}
                                      placeholder="100"
                                      onChange={(e) => {
                                        const raw = e.target.value;
                                        const num = raw === '' ? 0 : Math.max(0, parseFloat(raw) || 0);
                                        setGramOverrides((prev) => ({ ...prev, [idx]: num }));
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          setEditingWeightIndex(null);
                                        }
                                      }}
                                      onBlur={() => {
                                        setEditingWeightIndex(null);
                                      }}
                                      className="w-16 bg-zinc-950 border border-teal-500 rounded px-1.5 py-0.5 text-right font-mono text-xs text-zinc-100 focus:outline-none"
                                    />
                                    <span className="text-[11px] font-mono text-zinc-400">g</span>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setEditingWeightIndex(idx)}
                                    className={`px-2 py-1 rounded border text-[11px] font-mono flex items-center gap-1 transition-colors ${
                                      item.needsWeightConfirmation
                                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 hover:bg-amber-500/30'
                                        : 'bg-zinc-950 hover:bg-zinc-800 border-zinc-750 text-zinc-200'
                                    }`}
                                    title="Edit weight"
                                  >
                                    <span>{currentGrams}g</span>
                                    <Pencil className="w-3 h-3 text-teal-400" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Health Rating (out of 10) + One Line of Advice */}
                  <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-200">Health Rating</span>
                      <span
                        className={`text-xs font-mono font-extrabold px-2 py-0.5 rounded-md ${
                          activeResult.healthRating >= 7.5
                            ? 'bg-teal-500/20 text-teal-300 border border-teal-500/40'
                            : activeResult.healthRating >= 5.5
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                            : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                        }`}
                      >
                        {activeResult.healthRating} / 10
                      </span>
                    </div>

                    <div className="w-full h-1.5 bg-zinc-950 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          activeResult.healthRating >= 7.5
                            ? 'bg-teal-400'
                            : activeResult.healthRating >= 5.5
                            ? 'bg-amber-400'
                            : 'bg-rose-400'
                        }`}
                        style={{ width: `${Math.min(100, activeResult.healthRating * 10)}%` }}
                      />
                    </div>

                    <p className="text-[11px] text-zinc-400 leading-relaxed">
                      💡 {activeResult.healthLabel || activeResult.whatToAdd[0] || 'Nutrient-rich, well-portioned choice.'}
                    </p>
                  </div>

                  {/* Recipe Servings Input: "How much did you eat?" (For recipes only) */}
                  {activeResult.isRecipe && (() => {
                    const totalGrams = activeResult.totalRecipeGrams || activeResult.items.reduce((s, i) => s + (i.grams || 0), 0);
                    const portion = calculateRecipeScale(userServingsEaten, totalGrams, activeResult.totalCalories, activeResult.recipeServings || 4);

                    return (
                      <div className="bg-zinc-900/90 border border-teal-500/30 rounded-xl p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-zinc-100 flex items-center gap-1.5">
                            <span>How much did you eat?</span>
                          </label>
                          <span className="text-[11px] font-mono text-teal-400 font-semibold">
                            Total Recipe: {totalGrams}g ({activeResult.totalCalories} kcal)
                          </span>
                        </div>

                        {/* Servings count editor */}
                        <div className="flex items-center justify-between py-1 px-2.5 bg-zinc-950 rounded-lg border border-zinc-850 text-xs">
                          <span className="text-zinc-400">Recipe yields:</span>
                          <div className="flex items-center gap-1.5 font-mono">
                            <input
                              type="number"
                              min="1"
                              max="100"
                              value={recipeServingsOverride || activeResult.recipeServings || 4}
                              onChange={(e) => {
                                const val = Math.max(1, parseInt(e.target.value, 10) || 1);
                                setRecipeServingsOverride(val);
                              }}
                              className="w-14 bg-zinc-900 border border-zinc-700 rounded px-1.5 py-0.5 text-center text-xs font-mono text-teal-300 focus:outline-none focus:border-teal-500"
                            />
                            <span className="text-zinc-500 text-[11px]">servings</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          {['½', '¼', '⅓', '¾', 'All'].map((frac) => (
                            <button
                              key={frac}
                              type="button"
                              onClick={() => setUserServingsEaten(frac)}
                              className={`px-3 py-1 rounded-lg text-xs font-semibold font-mono transition-colors ${
                                userServingsEaten === frac
                                  ? 'bg-teal-500 text-zinc-950 font-bold shadow-sm'
                                  : 'bg-zinc-950 text-zinc-300 hover:bg-zinc-800 border border-zinc-800'
                              }`}
                            >
                              {frac}
                            </button>
                          ))}

                          <div className="flex items-center gap-1 ml-auto">
                            <input
                              type="text"
                              value={userServingsEaten}
                              onChange={(e) => setUserServingsEaten(e.target.value)}
                              placeholder="e.g. 100g, ½, 1"
                              className="w-24 bg-zinc-950 border border-zinc-750 rounded-lg px-2 py-1 text-xs font-mono text-zinc-100 text-right focus:outline-none focus:border-teal-500"
                            />
                            <span className="text-[11px] text-zinc-400 font-mono">portion</span>
                          </div>
                        </div>

                        <div className="text-[11px] font-mono text-zinc-300 flex items-center justify-between pt-1 border-t border-zinc-850">
                          <span className="text-zinc-400">Logging portion ({portion.label}):</span>
                          <strong className="text-teal-300 text-xs">
                            {portion.eatenCalories} kcal ({portion.eatenGrams}g)
                          </strong>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ) : !foodSearchResult && !isSearchingFood ? (
                /* DEFAULT STATE: Waiting prompt before typing */
                <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 space-y-4">
                  <div className="flex items-start justify-between gap-2 border-b border-zinc-850 pb-3">
                    <div>
                      <h3 className="text-sm font-bold text-zinc-300">
                        Google Search Nutrition Lookup
                      </h3>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        Type any food and portion above (e.g. "300g spanish tortilla", "French toast", "buckwheat crepes").
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-lg font-mono font-extrabold text-zinc-600 block">
                        0 kcal
                      </span>
                      <span className="text-[10px] text-zinc-600">total</span>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>

        {/* Save success banner if meal saved */}
        {saveSuccessMsg && (
          <div className="px-4 py-2 bg-teal-950/80 border-t border-teal-500/40 text-teal-300 text-xs flex items-center gap-2 shrink-0">
            <Check className="w-4 h-4 text-teal-400 shrink-0" />
            <span>{saveSuccessMsg}</span>
          </div>
        )}

        {/* Sticky Action Buttons at the bottom (Save meal & Log to [meal]) */}
        <div className="sticky bottom-0 left-0 right-0 p-3 bg-zinc-900/95 backdrop-blur-md border-t border-zinc-800 shrink-0 z-10 flex items-center gap-2">
          <button
            type="button"
            disabled={isSaving || isSavingMeal || !hasValidItems}
            onClick={handleSaveMeal}
            className="flex-1 py-3 bg-zinc-950 hover:bg-zinc-800 disabled:opacity-40 disabled:hover:bg-zinc-950 text-teal-300 border border-teal-500/40 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-colors shadow-sm"
          >
            {isSavingMeal ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Saving meal...</span>
              </>
            ) : (
              <>
                <Bookmark className="w-4 h-4 text-teal-400" />
                <span>Save meal</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isSaving || isSavingMeal || !hasValidItems}
            onClick={() => handleLogAndSave()}
            className="flex-1 py-3 bg-teal-500 hover:bg-teal-400 disabled:opacity-40 disabled:hover:bg-teal-500 text-zinc-950 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-colors shadow-lg shadow-teal-500/20"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Logging to {mealType}...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>Log to {mealType}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Barcode Scanner Modal */}
      <BarcodeScannerModal
        isOpen={isBarcodeOpen}
        onClose={() => setIsBarcodeOpen(false)}
        onDetected={async (_barcodeQuery, product, chosenGrams, confirmDirectLog) => {
          setIsBarcodeOpen(false);
          setFormError(null);
          if (product) {
            const safeGrams = Math.max(
              1,
              Math.round(Number(chosenGrams) || product.servingGrams || 100)
            );
            const scale = safeGrams / 100;
            const scaledKcal = Math.round((product.caloriesPer100g || 0) * scale);
            const scaledProtein = Math.round((product.proteinPer100g || 0) * scale * 10) / 10;
            const scaledCarbs = Math.round((product.carbsPer100g || 0) * scale * 10) / 10;
            const scaledFat = Math.round((product.fatPer100g || 0) * scale * 10) / 10;
            const scaledFiber = product.fiberPer100g
              ? Math.round(product.fiberPer100g * scale * 10) / 10
              : 0;
            const scaledSugar = product.sugarPer100g
              ? Math.round(product.sugarPer100g * scale * 10) / 10
              : 0;
            const scaledSodium = product.sodiumMgPer100g
              ? Math.round(product.sodiumMgPer100g * scale)
              : 0;

            if (confirmDirectLog) {
              try {
                setIsSaving(true);
                await addFoodItem({
                  name: product.name,
                  calories: scaledKcal,
                  protein: scaledProtein,
                  carbs: scaledCarbs,
                  fat: scaledFat,
                  fiber: scaledFiber,
                  sugar: scaledSugar,
                  sodium: scaledSodium,
                  serving: `${safeGrams}g`,
                  mealType,
                  date: activeDate,
                  source: 'packaged'
                });
                setIsSubmitted(true);
                onClose();
                return;
              } catch (err: any) {
                console.error('Failed to log scanned product:', err);
                const msg = err?.message || 'Failed to log scanned product.';
                setFormError(msg);
                showErrorToast(msg);
                setIsSaving(false);
                return;
              }
            }

            setInputText(product.name);
            const item: DecipheredFoodItem = {
              rawText: product.name,
              name: product.name,
              grams: safeGrams,
              needsWeightConfirmation: false,
              servingLabel: `${safeGrams}g`,
              calories: scaledKcal,
              protein: scaledProtein,
              carbs: scaledCarbs,
              fat: scaledFat,
              fiber: scaledFiber,
              sugar: scaledSugar,
              sodiumMg: scaledSodium,
              caffeineMg: 0,
              standardDrinks: 0,
              caloriesPer100g: product.caloriesPer100g,
              proteinPer100g: product.proteinPer100g,
              carbsPer100g: product.carbsPer100g,
              fatPer100g: product.fatPer100g,
              fiberPer100g: product.fiberPer100g,
              sugarPer100g: product.sugarPer100g,
              sodiumMgPer100g: product.sodiumMgPer100g,
              category: 'packaged' as any
            };
            const result: DecipheredFoodResult = {
              mealSummaryName: product.name,
              items: [item],
              needsWeightConfirmation: false,
              hasItemOver5kg: false,
              isOver5000Kcal: false,
              isExtremeCalorieMeal: false,
              usedFallbackReference: false,
              referenceDailyGoal: macroTarget?.calories || 2000,
              totalCalories: scaledKcal,
              totalProtein: scaledProtein,
              totalCarbs: scaledCarbs,
              totalFat: scaledFat,
              totalFiber: scaledFiber,
              totalSugar: scaledSugar,
              totalSodiumMg: scaledSodium,
              totalCaffeineMg: 0,
              totalStandardDrinks: 0,
              healthRating: 8,
              healthLabel: 'Scanned Item',
              whatToAdd: [],
              whatToTakeOut: [],
              isRecipe: false
            };
            setParsedResult(result);
            setGramOverrides({});
          } else {
            setParsedResult(null);
            setFormError('Product not found. Try searching by name.');
          }
        }}
      />
    </div>
  );
};
