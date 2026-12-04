import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export interface SearchFoodResult {
  text: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  vitamin_c_mg: number | null;
  vitamin_a_iu: number | null;
  potassium_mg: number | null;
  folate_mcg: number | null;
  vitamin_e_mg: number | null;
  source_urls: string[];
  confidence: 'high' | 'medium' | 'low';
}

function buildExactPrompt(userInput: string): string {
  return `You are a nutrition lookup assistant. The user typed: "${userInput}"

Find the nutrition facts for this food. Use Google Search to find reliable sources (USDA, FatSecret, Nutritionix, MyFitnessPal, NHS, or reputable recipe sites).

Return the answer in this exact format:

"${userInput}" contains approximately [X] calories, [X]g protein, [X]g carbs, and [X]g fat.

Estimated Breakdown for [QUANTITY]:

Calories: ~[X] kcal (range [X]–[X] depending on preparation)

Protein: ~[X] g

Carbohydrates: ~[X] g

Fat: ~[X] g

Micronutrients (per [QUANTITY]):

Vitamin C: [X] mg

Vitamin A: [X] IU

Potassium: [X] mg

Folate: [X] mcg

Vitamin E: [X] mg

Sources: [list the source URLs]

If the food is ambiguous, state the most common preparation. If no reliable source is found, say "No reliable nutrition data found for this food."

Do not invent numbers. Only report what the sources say.`;
}

function parseNumericToken(raw: string | undefined | null): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function extractMacro(text: string, patterns: RegExp[], roundDecimals = 1): number {
  for (const re of patterns) {
    const m = text.match(re);
    if (m && m[1]) {
      const val = parseNumericToken(m[1]);
      if (val !== null && val >= 0) {
        if (roundDecimals === 0) return Math.round(val);
        const factor = Math.pow(10, roundDecimals);
        return Math.round(val * factor) / factor;
      }
    }
  }
  return 0;
}

function extractMicronutrient(text: string, pattern: RegExp): number | null {
  const m = text.match(pattern);
  if (!m || !m[1]) return null;
  const val = parseNumericToken(m[1]);
  if (val === null || val < 0) return null;
  return Math.round(val * 10) / 10;
}

function cleanUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/[.,;:!?)\]]+$/, '');
}

function extractSourceUrls(
  rawText: string,
  groundingChunks: Array<{ web?: { uri?: string; title?: string } }>
): string[] {
  const directUrls = new Set<string>();
  const redirectUrls = new Set<string>();

  const urlMatches = rawText.match(/https?:\/\/[^\s\]\)>,;"'`]+/gi) || [];
  for (const raw of urlMatches) {
    const cleaned = cleanUrl(raw);
    if (cleaned.startsWith('http://') || cleaned.startsWith('https://')) {
      if (cleaned.includes('vertexaisearch.cloud.google.com/grounding-api-redirect')) {
        redirectUrls.add(cleaned);
      } else {
        directUrls.add(cleaned);
      }
    }
  }

  for (const chunk of groundingChunks) {
    const uri = typeof chunk?.web?.uri === 'string' ? cleanUrl(chunk.web.uri) : '';
    if (!uri || (!uri.startsWith('http://') && !uri.startsWith('https://'))) continue;
    if (uri.includes('vertexaisearch.cloud.google.com/grounding-api-redirect')) {
      redirectUrls.add(uri);
    } else {
      directUrls.add(uri);
    }
  }

  if (directUrls.size > 0) {
    return Array.from(directUrls);
  }
  return Array.from(redirectUrls);
}

function determineConfidence(
  rawText: string,
  sourceUrls: string[],
  groundingChunks: Array<{ web?: { uri?: string; title?: string } }>
): 'high' | 'medium' | 'low' {
  if (/no reliable nutrition data found/i.test(rawText)) {
    return 'low';
  }

  // Calculated from a recipe that serves multiple people -> low
  if (
    /\b(?:serves\s+(?:\d+|multiple|several)|multi[- ]serving|calculated\s+from\s+a\s+recipe|yields\s+\d+\s+servings|per\s+whole\s+recipe)\b/i.test(
      rawText
    )
  ) {
    return 'low';
  }

  const hostnames: string[] = [];
  for (const url of sourceUrls) {
    try {
      const u = new URL(url);
      hostnames.push(u.hostname.toLowerCase());
    } catch {
      // ignore invalid URL
    }
  }

  const titlesText = [
    ...groundingChunks.map((c) => `${c?.web?.title || ''} ${c?.web?.uri || ''}`),
    ...(rawText.match(/Sources?:[\s\S]*$/i) || []),
  ]
    .join(' ')
    .toLowerCase();

  const highDomains = [
    'usda.gov',
    'fatsecret.com',
    'fatsecret.',
    'nutritionix.com',
    'nutritionix.',
    'nhs.uk',
    'cdc.gov',
    'nih.gov',
    'medlineplus.gov',
    'fda.gov',
    'health.gov',
    'canada.ca',
    'foodstandards.gov.au',
    'foodstandards.gov.uk',
    'efsa.europa.eu',
    'anses.fr',
  ];

  const mediumDomains = [
    'myfitnesspal.com',
    'myfitnesspal.',
    'bbcgoodfood.com',
    'allrecipes.com',
    'seriouseats.com',
  ];

  const isHighHost = hostnames.some((h) =>
    highDomains.some((d) => (d.endsWith('.') ? h.includes(d) : h === d || h.endsWith('.' + d)))
  );
  const isHighTitle = /\b(usda|fooddata central|fatsecret|nutritionix|nhs|national health)\b/i.test(
    titlesText
  );

  if (isHighHost || isHighTitle) {
    return 'high';
  }

  const isMediumHost = hostnames.some((h) =>
    mediumDomains.some((d) => (d.endsWith('.') ? h.includes(d) : h === d || h.endsWith('.' + d)))
  );
  const isMediumTitle = /\b(myfitnesspal|bbc good food|allrecipes|serious eats)\b/i.test(
    titlesText
  );

  if (isMediumHost || isMediumTitle) {
    return 'medium';
  }

  return 'low';
}

function parseGeminiNutritionResponse(
  rawText: string,
  groundingChunks: Array<{ web?: { uri?: string; title?: string } }>
): SearchFoodResult {
  const text = rawText.trim();

  const kcal = extractMacro(
    text,
    [
      /Calories:\s*~?\s*([\d,.]+)\s*kcal/i,
      /contains\s+approximately\s+([\d,.]+)\s*calories/i,
      /Calories:\s*~?\s*([\d,.]+)/i,
    ],
    0
  );

  const protein = extractMacro(
    text,
    [
      /Protein:\s*~?\s*([\d,.]+)\s*g/i,
      /([\d,.]+)\s*g\s*protein\b/i,
      /Protein:\s*~?\s*([\d,.]+)/i,
    ],
    1
  );

  const carbs = extractMacro(
    text,
    [
      /Carbohydrates?:\s*~?\s*([\d,.]+)\s*g/i,
      /([\d,.]+)\s*g\s*carbs?\b/i,
      /Carbohydrates?:\s*~?\s*([\d,.]+)/i,
    ],
    1
  );

  const fat = extractMacro(
    text,
    [
      /Fat:\s*~?\s*([\d,.]+)\s*g/i,
      /([\d,.]+)\s*g\s*fat\b/i,
      /Fat:\s*~?\s*([\d,.]+)/i,
    ],
    1
  );

  const vitamin_c_mg = extractMicronutrient(
    text,
    /Vitamin\s*C:\s*~?\s*([\d,.]+)\s*mg/i
  );
  const vitamin_a_iu = extractMicronutrient(
    text,
    /Vitamin\s*A:\s*~?\s*([\d,.]+)\s*IU/i
  );
  const potassium_mg = extractMicronutrient(
    text,
    /Potassium:\s*~?\s*([\d,.]+)\s*mg/i
  );
  const folate_mcg = extractMicronutrient(
    text,
    /Folate:\s*~?\s*([\d,.]+)\s*(?:mcg|µg|ug)/i
  );
  const vitamin_e_mg = extractMicronutrient(
    text,
    /Vitamin\s*E:\s*~?\s*([\d,.]+)\s*mg/i
  );

  const source_urls = extractSourceUrls(text, groundingChunks);
  const confidence = determineConfidence(text, source_urls, groundingChunks);

  return {
    text,
    kcal,
    protein,
    carbs,
    fat,
    vitamin_c_mg,
    vitamin_a_iu,
    potassium_mg,
    folate_mcg,
    vitamin_e_mg,
    source_urls,
    confidence,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const userInput = typeof body?.query === 'string'
      ? body.query.trim()
      : typeof body?.userInput === 'string'
      ? body.userInput.trim()
      : '';

    if (!userInput) {
      return new Response(JSON.stringify({ error: 'missing_query' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const cacheKey = `v2:${userInput.toLowerCase()}`;
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseKey =
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY') || '';

    // Check food_cache first (< 7 days)
    if (supabaseUrl && supabaseKey) {
      try {
        const supabase = createClient(supabaseUrl, supabaseKey);
        const { data: cached, error: cacheErr } = await supabase
          .from('food_cache')
          .select('result, created_at')
          .eq('query', cacheKey)
          .maybeSingle();

        if (!cacheErr && cached?.result && cached?.created_at && typeof cached.result.text === 'string') {
          const ageMs = Date.now() - new Date(cached.created_at).getTime();
          const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
          if (ageMs < SEVEN_DAYS_MS) {
            return new Response(JSON.stringify(cached.result), {
              status: 200,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
          }
        }
      } catch (err: any) {
        console.warn('food_cache lookup warning:', err?.message || err);
      }
    }

    const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim();
    if (!geminiKey) {
      return new Response(JSON.stringify({ error: 'missing_gemini_api_key' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const promptText = buildExactPrompt(userInput);
    const requestPayload = {
      contents: [
        {
          parts: [{ text: promptText }],
        },
      ],
      tools: [{ googleSearch: {} }],
    };

    const modelsToTry = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-flash-latest'];
    let geminiData: any = null;
    let lastStatus = 500;
    let lastErrorDetail = '';

    for (const modelName of modelsToTry) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(
        geminiKey
      )}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestPayload),
      });

      lastStatus = res.status;
      if (res.ok) {
        geminiData = await res.json();
        break;
      } else {
        const errBody = await res.text().catch(() => '');
        lastErrorDetail = errBody;
        console.error(`search-food Gemini call failed (${modelName}, status=${res.status}):`, errBody);
      }
    }

    if (!geminiData) {
      return new Response(
        JSON.stringify({
          error: `gemini_error_${lastStatus}`,
          detail: lastErrorDetail || `Gemini API returned status ${lastStatus}`,
        }),
        {
          status: 502,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const candidate = geminiData?.candidates?.[0];
    const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
    const rawText = parts
      .map((p: any) => (typeof p?.text === 'string' ? p.text : ''))
      .filter(Boolean)
      .join('\n')
      .trim();

    const groundingChunks = Array.isArray(candidate?.groundingMetadata?.groundingChunks)
      ? candidate.groundingMetadata.groundingChunks
      : [];

    const result = parseGeminiNutritionResponse(
      rawText || 'No reliable nutrition data found for this food.',
      groundingChunks
    );

    if (supabaseUrl && supabaseKey && result.text && !/no reliable nutrition data found/i.test(result.text)) {
      try {
        const supabase = createClient(supabaseUrl, supabaseKey);
        await supabase.from('food_cache').upsert(
          {
            query: cacheKey,
            result,
            created_at: new Date().toISOString(),
          },
          { onConflict: 'query' }
        );
      } catch (err: any) {
        console.warn('food_cache write warning:', err?.message || err);
      }
    }

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err?.message || 'internal_error' }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
