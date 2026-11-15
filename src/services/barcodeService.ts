export interface BarcodeProduct {
  barcode: string;
  name: string;
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  fiberPer100g: number;
  sugarPer100g: number;
  sodiumMgPer100g: number;
  servingGrams: number;
  servingLabel: string;
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  brand?: string;
}

export const OPEN_FOOD_FACTS_USER_AGENT = 'ForkCount/1.0 (forkcount.github.io)';

async function fetchOpenFoodFactsJson(cleanBarcode: string): Promise<any | null> {
  const url = `https://world.openfoodfacts.org/api/v0/product/${encodeURIComponent(cleanBarcode)}.json`;

  // Primary direct call to Open Food Facts with required User-Agent header
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    const res = await fetch(url, {
      headers: {
        'User-Agent': OPEN_FOOD_FACTS_USER_AGENT,
        Accept: 'application/json'
      },
      signal: controller.signal
    });
    clearTimeout(timer);
    if (res.ok) {
      return await res.json();
    }
    if (res.status === 404) {
      return { status: 0 };
    }
  } catch {
    // Browser CORS preflight fallback: try server proxy (which sends User-Agent) or plain GET
  }

  try {
    const proxyRes = await fetch(`/api/barcode/${encodeURIComponent(cleanBarcode)}`);
    if (proxyRes.ok) {
      const ct = proxyRes.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        return await proxyRes.json();
      }
    }
    if (proxyRes.status === 404) {
      return { status: 0 };
    }
  } catch {
    // Ignore when running on static hosting
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    const fallbackRes = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (fallbackRes.ok) {
      return await fallbackRes.json();
    }
    if (fallbackRes.status === 404) {
      return { status: 0 };
    }
  } catch {
    // Network unreachable
  }

  return null;
}

export async function lookupBarcodeProduct(barcode: string): Promise<BarcodeProduct | null> {
  const clean = barcode.trim().replace(/[^0-9]/g, '');
  if (!clean || clean.length < 6) return null;

  try {
    const data = await fetchOpenFoodFactsJson(clean);
    if (!data || data.status !== 1 || !data.product) return null;

    const p = data.product;
    const rawName =
      p.product_name ||
      p.product_name_en ||
      p.generic_name ||
      (p.brands ? `${p.brands} Product` : '');
    const name = String(rawName || '').trim();
    if (!name || name.toLowerCase() === 'upc' || name.toLowerCase() === 'barcode') return null;

    const n = p.nutriments || {};
    let cal100 = n['energy-kcal_100g'] ?? n['energy-kcal'] ?? n['energy-kcal_value'];
    if (cal100 === undefined && n['energy_100g']) {
      cal100 = Math.round(Number(n['energy_100g']) / 4.184);
    }
    const caloriesPer100g = Math.max(
      0,
      Math.round((typeof cal100 === 'number' ? cal100 : parseFloat(cal100) || 0) * 10) / 10
    );
    const proteinPer100g = Math.max(
      0,
      Math.round((parseFloat(n['proteins_100g'] ?? n['proteins'] ?? 0) || 0) * 10) / 10
    );
    const carbsPer100g = Math.max(
      0,
      Math.round((parseFloat(n['carbohydrates_100g'] ?? n['carbohydrates'] ?? 0) || 0) * 10) / 10
    );
    const fatPer100g = Math.max(
      0,
      Math.round((parseFloat(n['fat_100g'] ?? n['fat'] ?? 0) || 0) * 10) / 10
    );
    const fiberPer100g = Math.max(
      0,
      Math.round((parseFloat(n['fiber_100g'] ?? n['fiber'] ?? 0) || 0) * 10) / 10
    );
    const sugarPer100g = Math.max(
      0,
      Math.round((parseFloat(n['sugars_100g'] ?? n['sugars'] ?? 0) || 0) * 10) / 10
    );
    const sodiumMgPer100g = Math.max(
      0,
      Math.round((parseFloat(n['sodium_100g'] ?? (n['salt_100g'] ? n['salt_100g'] / 2.5 : 0)) || 0) * 1000)
    );

    if (caloriesPer100g <= 0 && proteinPer100g <= 0 && carbsPer100g <= 0 && fatPer100g <= 0) {
      return null;
    }

    // Default portion is 100g per spec ("User sets grams (default 100)")
    const servingGrams = 100;
    const totalCalories = Math.round(caloriesPer100g);
    const totalProtein = proteinPer100g;
    const totalCarbs = carbsPer100g;
    const totalFat = fatPer100g;

    return {
      barcode: clean,
      name,
      brand: p.brands,
      caloriesPer100g: Math.round(caloriesPer100g),
      proteinPer100g,
      carbsPer100g,
      fatPer100g,
      fiberPer100g,
      sugarPer100g,
      sodiumMgPer100g,
      servingGrams,
      servingLabel: '100g',
      totalCalories,
      totalProtein,
      totalCarbs,
      totalFat
    };
  } catch {
    return null;
  }
}

export interface OpenFoodFactsSearchItem {
  name: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  brand?: string;
}

export async function searchOpenFoodFacts(query: string): Promise<OpenFoodFactsSearchItem[]> {
  const clean = String(query || '').trim();
  if (!clean || clean.length < 2) return [];

  const endpoints = [
    `https://world.openfoodfacts.net/api/v2/search?search_terms=${encodeURIComponent(clean)}&page_size=5&fields=product_name,nutriments,brands`,
    `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(clean)}&search_simple=1&action=process&json=1&page_size=5`
  ];

  for (const url of endpoints) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(url, {
        headers: {
          'User-Agent': OPEN_FOOD_FACTS_USER_AGENT,
          Accept: 'application/json'
        },
        signal: controller.signal
      });
      clearTimeout(timer);

      if (!res.ok) continue;
      const data = await res.json();
      const rawProducts = Array.isArray(data?.products) ? data.products : [];
      if (rawProducts.length === 0) continue;

      const items: OpenFoodFactsSearchItem[] = [];
      for (const p of rawProducts) {
        const rawName = p.product_name || p.product_name_en || p.generic_name;
        if (!rawName) continue;
        const n = p.nutriments || {};
        let cal100 = n['energy-kcal_100g'] ?? n['energy-kcal'] ?? n['energy-kcal_value'];
        if (cal100 === undefined && n['energy_100g']) {
          cal100 = Math.round(Number(n['energy_100g']) / 4.184);
        }
        const kcal = Math.max(0, Math.round(Number(cal100) || 0));
        const protein = Math.max(0, Math.round((Number(n['proteins_100g'] ?? 0) || 0) * 10) / 10);
        const carbs = Math.max(0, Math.round((Number(n['carbohydrates_100g'] ?? 0) || 0) * 10) / 10);
        const fat = Math.max(0, Math.round((Number(n['fat_100g'] ?? 0) || 0) * 10) / 10);

        if (kcal > 0 || protein > 0 || carbs > 0 || fat > 0) {
          const brand = typeof p.brands === 'string' && p.brands.trim() ? p.brands.trim() : '';
          const name =
            brand && !rawName.toLowerCase().includes(brand.toLowerCase())
              ? `${rawName.trim()} (${brand})`
              : rawName.trim();

          items.push({ name, kcal, protein, carbs, fat, brand });
        }
      }

      if (items.length > 0) {
        return items;
      }
    } catch {
      // Continue to next endpoint or return empty
    }
  }

  return [];
}

