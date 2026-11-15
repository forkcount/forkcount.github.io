import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface WebFoodResult {
  name: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  source_url: string;
  source_name: string;
  confidence: 'high' | 'medium' | 'low';
}

function parseJsonSafely(raw: string): any {
  if (!raw || typeof raw !== 'string') return null;
  const stripped = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(stripped);
  } catch {
    // Attempt to extract the first JSON object using regex
    const match = stripped.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        return null;
      }
    }
    return null;
  }
}

function determineConfidence(sourceUrl: string, declaredConfidence?: string): 'high' | 'medium' | 'low' {
  if (!sourceUrl || typeof sourceUrl !== 'string') return 'low';

  let hostname = '';
  try {
    const parsed = new URL(sourceUrl.startsWith('http') ? sourceUrl : `https://${sourceUrl}`);
    hostname = parsed.hostname.toLowerCase();
  } catch {
    return 'low';
  }

  const highDomains = [
    'usda.gov',
    'fatsecret.com',
    'nutritionix.com',
    'myfitnesspal.com',
    'nhs.uk',
    'cdc.gov',
  ];

  const mediumDomains = [
    'allrecipes.com',
    'bbcgoodfood.com',
    'seriouseats.com',
    'foodnetwork.com',
  ];

  if (highDomains.some((d) => hostname === d || hostname.endsWith('.' + d))) {
    return 'high';
  }

  if (mediumDomains.some((d) => hostname === d || hostname.endsWith('.' + d))) {
    return 'medium';
  }

  // Anything else or recipe blogs default to low confidence
  return 'low';
}

function deriveSourceName(sourceUrl: string, candidateName?: string): string {
  if (candidateName && typeof candidateName === 'string' && candidateName.trim()) {
    return candidateName.trim();
  }
  if (!sourceUrl) return 'Web Search';
  try {
    const parsed = new URL(sourceUrl.startsWith('http') ? sourceUrl : `https://${sourceUrl}`);
    const host = parsed.hostname.replace(/^www\./i, '');
    const map: Record<string, string> = {
      'usda.gov': 'USDA FoodData Central',
      'fatsecret.com': 'FatSecret',
      'nutritionix.com': 'Nutritionix',
      'myfitnesspal.com': 'MyFitnessPal',
      'nhs.uk': 'NHS',
      'cdc.gov': 'CDC',
      'allrecipes.com': 'Allrecipes',
      'bbcgoodfood.com': 'BBC Good Food',
      'seriouseats.com': 'Serious Eats',
      'foodnetwork.com': 'Food Network',
    };
    for (const [key, val] of Object.entries(map)) {
      if (host === key || host.endsWith('.' + key)) {
        return val;
      }
    }
    return host;
  } catch {
    return 'Web Search';
  }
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
    const rawQuery = typeof body?.query === 'string' ? body.query.trim() : '';
    const quantity = typeof body?.quantity === 'string' ? body.quantity.trim() : '';
    const foodName = typeof body?.foodName === 'string' ? body.foodName.trim() : '';

    const effectiveFoodName = foodName || rawQuery;
    const effectiveQuantity = quantity || '100g';
    const cacheKey = (rawQuery || `${effectiveQuantity} ${effectiveFoodName}`).trim().toLowerCase();

    if (!effectiveFoodName) {
      return new Response(JSON.stringify({ error: 'missing_query' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseKey =
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY') || '';

    // Step 1: Check food_cache table first. If valid cached entry (< 7 days old) exists, return it.
    if (supabaseUrl && supabaseKey) {
      try {
        const supabase = createClient(supabaseUrl, supabaseKey);
        const { data: cached, error: cacheErr } = await supabase
          .from('food_cache')
          .select('result, created_at')
          .eq('query', cacheKey)
          .maybeSingle();

        if (cacheErr) {
          console.warn('food_cache lookup notice (continuing without cache):', cacheErr.message || cacheErr);
        } else if (cached?.result && cached?.created_at) {
          const createdAt = new Date(cached.created_at).getTime();
          const ageMs = Date.now() - createdAt;
          const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
          if (ageMs < SEVEN_DAYS_MS) {
            return new Response(JSON.stringify(cached.result), {
              status: 200,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
          }
        }
      } catch (err: any) {
        console.warn('food_cache check failed (continuing without cache):', err?.message || err);
      }
    }

    // Step 2: Call Gemini API with googleSearch grounding
    const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim();
    if (!geminiKey) {
      return new Response(JSON.stringify({ error: 'missing_gemini_api_key' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const promptText = `Search the web for the nutrition facts of ${effectiveQuantity} of ${effectiveFoodName}. Prefer USDA, FatSecret, Nutritionix, MyFitnessPal. If from a recipe blog, note the portion is an estimate. Return ONLY JSON: {name, kcal, protein, carbs, fat, source_url, source_name, confidence: high|medium|low}`;

    const requestPayload = {
      contents: [
        {
          parts: [{ text: promptText }],
        },
      ],
      tools: [{ googleSearch: {} }],
    };

    const modelsToTry = ['gemini-2.0-flash', 'gemini-3.8-flash'];
    let geminiData: any = null;
    let lastStatus = 500;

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
      }
    }

    if (!geminiData) {
      return new Response(JSON.stringify({ error: `gemini_error_${lastStatus}` }), {
        status: 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const candidate = geminiData?.candidates?.[0];
    const rawText = candidate?.content?.parts?.[0]?.text || '';
    const groundingMetadata = candidate?.groundingMetadata;
    const groundingChunks = Array.isArray(groundingMetadata?.groundingChunks)
      ? groundingMetadata.groundingChunks
      : [];

    const webChunks = groundingChunks
      .map((c: any) => c?.web)
      .filter((w: any) => Boolean(w && w.uri));

    const parsed = parseJsonSafely(rawText) || {};

    const extractedSourceUrl =
      (typeof parsed.source_url === 'string' && parsed.source_url.startsWith('http')
        ? parsed.source_url.trim()
        : '') ||
      webChunks[0]?.uri ||
      '';

    const sourceName = deriveSourceName(
      extractedSourceUrl,
      parsed.source_name || webChunks[0]?.title
    );

    const confidence = determineConfidence(extractedSourceUrl, parsed.confidence);

    const name = String(parsed.name || effectiveFoodName).trim() || effectiveFoodName;
    const kcal = Math.max(0, Math.round(Number(parsed.kcal ?? parsed.calories ?? 0) || 0));
    const protein = Math.max(0, Math.round((Number(parsed.protein ?? 0) || 0) * 10) / 10);
    const carbs = Math.max(0, Math.round((Number(parsed.carbs ?? parsed.carbohydrates ?? 0) || 0) * 10) / 10);
    const fat = Math.max(0, Math.round((Number(parsed.fat ?? 0) || 0) * 10) / 10);

    const result: WebFoodResult = {
      name,
      kcal,
      protein,
      carbs,
      fat,
      source_url: extractedSourceUrl,
      source_name: sourceName,
      confidence,
    };

    // Step 3: Write result to food_cache
    if (supabaseUrl && supabaseKey) {
      try {
        const supabase = createClient(supabaseUrl, supabaseKey);
        const { error: upsertErr } = await supabase.from('food_cache').upsert(
          {
            query: cacheKey,
            result,
            created_at: new Date().toISOString(),
          },
          { onConflict: 'query' }
        );
        if (upsertErr) {
          console.warn('food_cache write warning (continuing):', upsertErr.message || upsertErr);
        }
      } catch (err: any) {
        console.warn('food_cache write error (continuing):', err?.message || err);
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
