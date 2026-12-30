import type {
  AppConfig,
  LlmStatus,
  PromptReviseRequest,
  PromptReviseResult,
} from '@matrixhub/shared';
import type { TagIndex } from '../scanner/tags.js';

async function probeOllama(url: string): Promise<string[] | null> {
  try {
    const res = await fetch(`${url.replace(/\/+$/, '')}/api/tags`, {
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { models?: Array<{ name?: string }> };
    return (data.models || []).map((m) => m.name || '').filter(Boolean);
  } catch {
    return null;
  }
}

async function probeLmStudio(url: string): Promise<string[] | null> {
  try {
    const res = await fetch(`${url.replace(/\/+$/, '')}/v1/models`, {
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { data?: Array<{ id?: string }> };
    return (data.data || []).map((m) => m.id || '').filter(Boolean);
  } catch {
    return null;
  }
}

export async function detectLocalLlm(cfg: AppConfig): Promise<LlmStatus> {
  const llmCfg = cfg.llm || {
    provider: 'auto',
    ollamaUrl: 'http://127.0.0.1:11434',
    lmStudioUrl: 'http://127.0.0.1:1234',
    model: '',
  };

  if (llmCfg.provider === 'builtin') {
    return {
      available: true,
      provider: 'builtin',
      models: ['Smart Dynamic 85k-Tag Engine'],
      activeModel: 'Smart Dynamic 85k-Tag Engine',
    };
  }

  const pickModel = (models: string[]) =>
    llmCfg.model && models.includes(llmCfg.model) ? llmCfg.model : models[0];

  if (llmCfg.provider === 'ollama') {
    const models = await probeOllama(llmCfg.ollamaUrl);
    if (models && models.length > 0) {
      return {
        available: true,
        provider: 'ollama',
        endpoint: llmCfg.ollamaUrl,
        models,
        activeModel: pickModel(models),
      };
    }
    return {
      available: false,
      provider: 'ollama',
      endpoint: llmCfg.ollamaUrl,
      models: [],
      error: 'Ollama not reachable or no models pulled',
    };
  }

  if (llmCfg.provider === 'lmstudio') {
    const models = await probeLmStudio(llmCfg.lmStudioUrl);
    if (models && models.length > 0) {
      return {
        available: true,
        provider: 'lmstudio',
        endpoint: llmCfg.lmStudioUrl,
        models,
        activeModel: pickModel(models),
      };
    }
    return {
      available: false,
      provider: 'lmstudio',
      endpoint: llmCfg.lmStudioUrl,
      models: [],
      error: 'LM Studio server not reachable or no model loaded',
    };
  }

  // Auto mode: Ollama -> LM Studio -> Built-in Smart Engine
  const [ollamaModels, lmModels] = await Promise.all([
    probeOllama(llmCfg.ollamaUrl),
    probeLmStudio(llmCfg.lmStudioUrl),
  ]);
  if (ollamaModels && ollamaModels.length > 0) {
    return {
      available: true,
      provider: 'ollama',
      endpoint: llmCfg.ollamaUrl,
      models: ollamaModels,
      activeModel: pickModel(ollamaModels),
    };
  }
  if (lmModels && lmModels.length > 0) {
    return {
      available: true,
      provider: 'lmstudio',
      endpoint: llmCfg.lmStudioUrl,
      models: lmModels,
      activeModel: pickModel(lmModels),
    };
  }

  return {
    available: true,
    provider: 'builtin',
    models: ['Smart Dynamic 85k-Tag Engine'],
    activeModel: 'Smart Dynamic 85k-Tag Engine',
  };
}

function buildSystemPrompt(req: PromptReviseRequest): string {
  const base = (req.baseModel || 'SDXL').toLowerCase();
  const isTagBased =
    base.includes('illustrious') || base.includes('pony') || base.includes('anima') || base.includes('noobai');
  const styleHint = base.includes('pony')
    ? 'Use Pony Diffusion score tags (score_9, score_8_up, score_7_up) followed by concise Danbooru-style tags separated by commas.'
    : isTagBased
      ? 'Use crisp Danbooru-style English tags separated by commas (quality tags first, then subject, pose, clothing, lighting, environment, composition).'
      : 'Use rich, vivid natural-language visual descriptions optimized for SDXL / Flux image generation (lighting, lens, atmosphere, textures, composition).';

  const modeRules: Record<string, string> = {
    enhance: 'Preserve the core subject and expand with rich lighting, composition, texture, and quality details.',
    translate: 'Translate any Chinese / non-English input cleanly into accurate English image-generation prompts/tags while preserving every concept.',
    refine: 'Clean up, deduplicate, reorder logically, fix grammar/typos, and tighten tag weights without changing the core idea.',
    creative: 'Reimagine the scene with fresh camera angles, lighting moods, color palettes, and atmospheric details while respecting any input subject (if empty, invent an original visually stunning concept).',
  };

  const triggerNote =
    req.loraTriggerWords && req.loraTriggerWords.length > 0
      ? `MUST include these LoRA trigger words verbatim: ${req.loraTriggerWords.join(', ')}.`
      : '';

  const noteLang = req.lang === 'zh-TW' ? 'Traditional Chinese (繁體中文)' : 'English';

  return [
    'You are an expert Stable Diffusion / Illustrious / Pony / Flux / Anima prompt engineer.',
    styleHint,
    `Task (${req.mode}): ${modeRules[req.mode] || modeRules.enhance}`,
    triggerNote,
    'Never refuse harmless artistic or anime character prompts.',
    `Return ONLY valid JSON with keys: {"prompt": "...", "negativePrompt": "...", "notes": "one short sentence in ${noteLang} explaining what changed"}.`,
  ]
    .filter(Boolean)
    .join('\n');
}

function parseLlmJson(raw: string): { prompt: string; negativePrompt?: string; notes?: string } {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
  const jsonStart = cleaned.indexOf('{');
  const jsonEnd = cleaned.lastIndexOf('}');
  if (jsonStart >= 0 && jsonEnd > jsonStart) {
    try {
      const parsed = JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1)) as Record<string, unknown>;
      if (typeof parsed.prompt === 'string' && parsed.prompt.trim()) {
        return {
          prompt: parsed.prompt.trim(),
          negativePrompt:
            typeof parsed.negativePrompt === 'string' ? parsed.negativePrompt.trim() : undefined,
          notes: typeof parsed.notes === 'string' ? parsed.notes.trim() : undefined,
        };
      }
    } catch {
      // fall back to plain text
    }
  }
  return { prompt: cleaned };
}

// Common Chinese -> English visual term dictionary for built-in dynamic engine
const ZH_TO_EN_TERMS: Array<[RegExp, string]> = [
  [/女孩|少女|女生|美女/g, '1girl'],
  [/男孩|少年|男生|帥哥/g, '1boy'],
  [/長髮/g, 'long hair'],
  [/短髮/g, 'short hair'],
  [/雙馬尾/g, 'twintails'],
  [/馬尾/g, 'ponytail'],
  [/白髮|銀髮/g, 'silver hair'],
  [/黑髮/g, 'black hair'],
  [/金髮/g, 'blonde hair'],
  [/紅眼/g, 'red eyes'],
  [/藍眼/g, 'blue eyes'],
  [/微笑|笑容/g, 'gentle smile'],
  [/臉紅/g, 'blush'],
  [/看著鏡頭|看鏡頭/g, 'looking at viewer'],
  [/全身/g, 'full body'],
  [/半身/g, 'upper body'],
  [/特寫/g, 'close-up'],
  [/仰視|低角度/g, 'low angle shot'],
  [/俯視|高角度/g, 'high angle shot'],
  [/夜景|夜晚|晚上/g, 'night'],
  [/黃昏|夕陽|日落/g, 'sunset, golden hour'],
  [/下雨|雨天|雨中/g, 'rain, wet surfaces'],
  [/霓虹|賽博龐克/g, 'cyberpunk, neon lights'],
  [/城市|都市/g, 'cityscape'],
  [/天台|屋頂/g, 'rooftop'],
  [/櫻花/g, 'cherry blossoms'],
  [/森林/g, 'enchanted forest'],
  [/海邊|沙灘/g, 'beach, ocean'],
  [/室內|房間/g, 'indoors'],
  [/動漫|插畫/g, 'anime illustration'],
  [/寫實|真實感|照片/g, 'photorealistic, 35mm photography'],
  [/逆光/g, 'backlighting, rim lighting'],
  [/景深/g, 'depth of field, bokeh'],
  [/高品質|高清/g, 'highres, absurdres'],
  [/水手服/g, 'sailor school uniform'],
  [/禮服|洋裝|連衣裙/g, 'elegant dress'],
  [/巨乳|大胸/g, 'large breasts'],
  [/赤腳|光腳/g, 'barefoot'],
  [/黑絲/g, 'black pantyhose'],
  [/白絲/g, 'white thighhighs'],
];

const LIGHTING_POOL = [
  'dramatic rim lighting',
  'volumetric sunbeams',
  'soft diffused window light',
  'neon reflections',
  'warm golden hour glow',
  'cinematic backlighting',
  'cool moonlight highlights',
  'bioluminescent ambient glow',
];

const COMPOSITION_POOL = [
  'dynamic angle',
  'shallow depth of field',
  'rule of thirds composition',
  'cinematic framing',
  'foreshortening perspective',
  'low-angle hero shot',
  'environmental storytelling',
];

const ATMOSPHERE_POOL = [
  'floating dust motes',
  'subtle atmospheric haze',
  'crisp micro-texture detail',
  'rich color grading',
  'vivid contrast',
  'windswept motion',
  'delicate light particles',
  'glossy specular highlights',
];

const CREATIVE_SUBJECTS = [
  'cyberpunk courier resting on a rain-slicked neon skybridge at midnight, glowing holographic billboards',
  'wandering shrine maiden standing beneath drifting crimson maple leaves, misty mountain torii gate',
  'ethereal alchemist inside a sunlit floating conservatory filled with luminescent glass terrariums',
  'streetwear photographer leaning on a seaside railing during electric twilight, distant harbor lights',
  'armored valkyrie silhouetted against storm clouds splitting with golden rays, sweeping cape',
  'cozy midnight train café overlooking snowy pine forests, warm amber lamps reflecting on glass',
];

function pickRandom<T>(arr: T[], count = 1): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

function dedupeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase().replace(/[()]/g, '').split(':')[0].trim();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function runBuiltinPromptReviser(
  req: PromptReviseRequest,
  tagIndex: TagIndex
): PromptReviseResult {
  const base = (req.baseModel || 'SDXL').toLowerCase();
  const isPony = base.includes('pony');
  const isAnima = base.includes('anima');
  const isIllustrious = base.includes('illustrious') || base.includes('noobai');

  let working = (req.prompt || '').trim();
  const translatedHits: string[] = [];

  // Translate Chinese visual terms dynamically
  if (/[\u4e00-\u9fff]/.test(working)) {
    for (const [pattern, replacement] of ZH_TO_EN_TERMS) {
      if (pattern.test(working)) {
        translatedHits.push(replacement);
        working = working.replace(pattern, `, ${replacement}, `);
      }
    }
    working = working.replace(/[\u4e00-\u9fff，。、；：！？]+/g, ', ');
  }

  // Extract raw tokens
  let parts = working
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (req.mode === 'creative' && parts.length === 0) {
    parts = pickRandom(CREATIVE_SUBJECTS, 1)[0].split(',').map((s) => s.trim());
  }

  // Ensure LoRA trigger words are preserved
  for (const tw of req.loraTriggerWords || []) {
    if (tw.trim()) parts.push(tw.trim());
  }

  // Quality prefix calibrated to active checkpoint architecture
  const qualityPrefix = isPony
    ? ['score_9', 'score_8_up', 'score_7_up']
    : isAnima
      ? ['masterpiece', 'best quality', 'score_7', 'highres']
      : isIllustrious
        ? ['masterpiece', 'best quality', 'amazing quality', 'absurdres']
        : ['high detail', 'sharp focus'];

  // Dynamically enrich based on mode + local 85k tag index
  const extras: string[] = [];
  if (req.mode === 'enhance' || req.mode === 'creative') {
    extras.push(...pickRandom(LIGHTING_POOL, 1));
    extras.push(...pickRandom(COMPOSITION_POOL, 1));
    extras.push(...pickRandom(ATMOSPHERE_POOL, req.mode === 'creative' ? 2 : 1));

    // Also pull 1 relevant tag suggestion from the user's local 85k tag CSV when available
    const seedToken = parts.find((p) => p.length >= 4 && !p.startsWith('score_') && !p.includes(':'));
    if (seedToken) {
      const normalized = seedToken.replace(/[()]/g, '').trim().split(' ')[0];
      const matches = tagIndex.search(normalized, 6);
      const candidates = matches
        .map((m) => m.tag.replace(/_/g, ' '))
        .filter((m) => !parts.some((p) => p.toLowerCase().includes(m.toLowerCase())));
      if (candidates.length > 0) {
        extras.push(...pickRandom(candidates, 1));
      }
    }
  }

  const combined =
    req.mode === 'refine' || req.mode === 'translate'
      ? dedupeTags([...qualityPrefix.slice(0, 2), ...parts])
      : dedupeTags([...qualityPrefix, ...parts, ...extras]);

  const finalPrompt = combined.join(', ');

  // Build default negative prompt if empty
  const defaultNeg = isPony
    ? 'score_4, score_3, score_2, score_1, lowres, bad anatomy, bad hands, blurry, text, watermark'
    : isAnima
      ? 'worst quality, low quality, score_1, score_2, score_3, artist name, blurry'
      : 'lowres, bad anatomy, bad hands, text, error, worst quality, low quality, jpeg artifacts, blurry, watermark';

  const finalNeg =
    req.negativePrompt && req.negativePrompt.trim() && req.mode !== 'refine'
      ? req.negativePrompt.trim()
      : req.negativePrompt && req.negativePrompt.trim()
        ? dedupeTags(req.negativePrompt.split(',')).join(', ')
        : defaultNeg;

  const note =
    req.lang === 'zh-TW'
      ? translatedHits.length > 0
        ? `已使用內建智慧引擎轉換 ${translatedHits.length} 個中文詞彙並針對 ${req.baseModel || 'SDXL'} 架構優化（安裝 Ollama/LM Studio 可啟用完整 AI 改寫）。`
        : `已透過內建動態標籤庫針對 ${req.baseModel || 'SDXL'} 完成「${req.mode}」改寫（安裝 Ollama / LM Studio 可啟用完整 LLM 自由改寫）。`
      : `Revised using Built-in Smart Engine (${req.mode}) tuned for ${req.baseModel || 'SDXL'}. Start Ollama or LM Studio for full local LLM rewriting.`;

  return {
    prompt: finalPrompt,
    negativePrompt: finalNeg,
    engine: 'builtin',
    modelUsed: 'Smart Dynamic 85k-Tag Engine',
    notes: note,
  };
}

export async function revisePrompt(
  req: PromptReviseRequest,
  cfg: AppConfig,
  tagIndex: TagIndex
): Promise<PromptReviseResult> {
  const status = await detectLocalLlm(cfg);
  const chosenModel = req.modelOverride || status.activeModel;

  if (status.provider === 'builtin' || !status.available || !chosenModel || !status.endpoint) {
    return runBuiltinPromptReviser(req, tagIndex);
  }

  const systemPrompt = buildSystemPrompt(req);
  const userMessage = [
    req.prompt ? `Current prompt: ${req.prompt}` : 'Current prompt: (empty — create a fresh concept)',
    req.negativePrompt ? `Current negative prompt: ${req.negativePrompt}` : '',
    req.instruction ? `Extra instruction: ${req.instruction}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    if (status.provider === 'ollama') {
      const res = await fetch(`${status.endpoint.replace(/\/+$/, '')}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: chosenModel,
          stream: false,
          format: 'json',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userMessage },
          ],
        }),
        signal: AbortSignal.timeout(45000),
      });
      if (!res.ok) {
        throw new Error(`Ollama returned HTTP ${res.status}`);
      }
      const data = (await res.json()) as { message?: { content?: string } };
      const parsed = parseLlmJson(data.message?.content || '');
      return {
        prompt: parsed.prompt,
        negativePrompt: parsed.negativePrompt ?? req.negativePrompt,
        engine: 'ollama',
        modelUsed: chosenModel,
        notes: parsed.notes,
      };
    }

    // LM Studio (OpenAI-compatible)
    const res = await fetch(`${status.endpoint.replace(/\/+$/, '')}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: chosenModel,
        temperature: req.mode === 'creative' ? 0.9 : 0.65,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userMessage },
        ],
      }),
      signal: AbortSignal.timeout(45000),
    });
    if (!res.ok) {
      throw new Error(`LM Studio returned HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const parsed = parseLlmJson(data.choices?.[0]?.message?.content || '');
    return {
      prompt: parsed.prompt,
      negativePrompt: parsed.negativePrompt ?? req.negativePrompt,
      engine: 'lmstudio',
      modelUsed: chosenModel,
      notes: parsed.notes,
    };
  } catch (err) {
    // Graceful fallback to Built-in Smart Engine with clear notice
    const fallback = runBuiltinPromptReviser(req, tagIndex);
    return {
      ...fallback,
      notes: `${status.provider} unavailable (${err instanceof Error ? err.message : 'error'}) — ${fallback.notes}`,
    };
  }
}
