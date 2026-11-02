const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface AnalyzedFoodItem {
  name: string;
  grams: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

const VISION_PROMPT =
  'Identify every food item in this image. For each, estimate the portion size in grams and the kcal, protein, carbs, and fat. Return JSON only.';

function normalizeItems(parsed: any): AnalyzedFoodItem[] {
  const rawList = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.items)
    ? parsed.items
    : Array.isArray(parsed?.foods)
    ? parsed.foods
    : [];

  return rawList
    .map((item: any) => {
      const name = String(item?.name || item?.food || '').trim();
      const grams = Math.max(1, Math.round(Number(item?.grams ?? item?.portion_grams ?? item?.weight ?? 100) || 100));
      const kcal = Math.max(0, Math.round(Number(item?.kcal ?? item?.calories ?? 0) || 0));
      const protein = Math.max(0, Math.round((Number(item?.protein ?? 0) || 0) * 10) / 10);
      const carbs = Math.max(0, Math.round((Number(item?.carbs ?? item?.carbohydrates ?? 0) || 0) * 10) / 10);
      const fat = Math.max(0, Math.round((Number(item?.fat ?? 0) || 0) * 10) / 10);
      return { name, grams, kcal, protein, carbs, fat };
    })
    .filter((it: AnalyzedFoodItem) => it.name.length > 0);
}

function parseJsonResponseText(rawText: string): any {
  const trimmed = rawText.trim();
  const stripped = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(stripped || '{"items":[]}');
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
    const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim();
    const openAiKey = Deno.env.get('OPENAI_API_KEY')?.trim();

    if (!geminiKey && !openAiKey) {
      return new Response(
        JSON.stringify({ error: 'missing_vision_api_key', items: [] }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawImage = typeof body?.image === 'string' ? body.image : typeof body?.base64Image === 'string' ? body.base64Image : '';
    const mimeType = typeof body?.mimeType === 'string' && body.mimeType.startsWith('image/') ? body.mimeType : 'image/jpeg';

    if (!rawImage.trim()) {
      return new Response(JSON.stringify({ error: 'missing_image', items: [] }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const cleanBase64 = rawImage.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '').trim();

    if (geminiKey) {
      const modelsToTry = ['gemini-3.8-flash', 'gemini-flash-latest'];
      let lastStatus = 500;

      for (const modelName of modelsToTry) {
        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { inline_data: { mime_type: mimeType, data: cleanBase64 } },
                    {
                      text: `${VISION_PROMPT} Format: {"items":[{"name":"string","grams":100,"kcal":150,"protein":10,"carbs":15,"fat":5}]}`,
                    },
                  ],
                },
              ],
              generationConfig: {
                responseMimeType: 'application/json',
              },
            }),
          }
        );

        lastStatus = geminiRes.status;
        if (geminiRes.ok) {
          const data = await geminiRes.json();
          const textOut = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{"items":[]}';
          const parsed = parseJsonResponseText(textOut);
          const items = normalizeItems(parsed);
          return new Response(JSON.stringify({ items }), {
            status: 200,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }

      if (!openAiKey) {
        return new Response(JSON.stringify({ error: `vision_error_${lastStatus}`, items: [] }), {
          status: 502,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    if (openAiKey) {
      const openAiRes = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${openAiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'gpt-4o',
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: `${VISION_PROMPT} Format: {"items":[{"name":"string","grams":100,"kcal":150,"protein":10,"carbs":15,"fat":5}]}`,
                },
                {
                  type: 'image_url',
                  image_url: { url: `data:${mimeType};base64,${cleanBase64}` },
                },
              ],
            },
          ],
        }),
      });

      if (!openAiRes.ok) {
        return new Response(JSON.stringify({ error: `vision_error_${openAiRes.status}`, items: [] }), {
          status: 502,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const oaData = await openAiRes.json();
      const textOut = oaData?.choices?.[0]?.message?.content || '{"items":[]}';
      const parsed = parseJsonResponseText(textOut);
      const items = normalizeItems(parsed);

      return new Response(JSON.stringify({ items }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ items: [] }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch {
    return new Response(JSON.stringify({ error: 'internal_error', items: [] }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
