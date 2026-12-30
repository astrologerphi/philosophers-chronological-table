import type {
  FetchedInfluencerStub,
  FetchedPhilosopherResult,
  GeminiSettings,
  Gender,
  Inheritance,
  Philosopher,
  Work,
} from '../types';
import { createId, normalizeName } from '../utils/dates';

export interface GeminiModelInfo {
  id: string;
  displayName: string;
}

const DEFAULT_FALLBACK_MODELS = [
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3-flash',
  'gemini-helium',
  'gemini-2.5-flash',
];

let cachedLocalKey: string | null = null;
let cachedAutoModel: string | null = null;

export async function checkLocalGeminiStatus(): Promise<boolean> {
  try {
    const res = await fetch('/api/gemini/local-key');
    if (!res.ok) return false;
    const data = (await res.json()) as { hasLocalKey?: boolean; apiKey?: string };
    cachedLocalKey = data.apiKey?.trim() || null;
    return Boolean(data.hasLocalKey && cachedLocalKey);
  } catch {
    cachedLocalKey = null;
    return false;
  }
}

async function getEffectiveApiKey(explicitKey: string, hasLocalKey: boolean): Promise<string> {
  const trimmed = explicitKey.trim();
  if (trimmed) return trimmed;
  if (cachedLocalKey) return cachedLocalKey;
  if (hasLocalKey) {
    await checkLocalGeminiStatus();
    if (cachedLocalKey) return cachedLocalKey;
  }
  throw new Error('No Gemini API key configured. Open Settings to enter your key or add it to secrets.txt.');
}

function parseApiError(rawText: string, status: number, model?: string): string {
  try {
    const parsed = JSON.parse(rawText) as { error?: { message?: string; status?: string } };
    if (parsed.error?.message) {
      return `${model ? `[${model}] ` : ''}${parsed.error.message} (HTTP ${status})`;
    }
  } catch {
    // non-JSON error body
  }
  return `Gemini API error (${status}${model ? ` on ${model}` : ''}): ${rawText.slice(0, 260)}`;
}

function rankModelId(id: string): number {
  const lower = id.toLowerCase();
  if (/(tts|image|audio|embedding|aqa|vision|robotics|computer-use|deep-research|veo|imagen)/.test(lower)) {
    return 1000;
  }
  if (lower === 'gemini-3.5-flash') return 1;
  if (lower === 'gemini-3.5-flash-lite') return 2;
  if (lower === 'gemini-3.8-flash') return 3;
  if (lower === 'gemini-3-flash' || lower === 'gemini-3.0-flash') return 4;
  if (lower === 'gemini-helium') return 5;
  if (lower === 'gemini-2.5-flash') return 8;
  if (/^gemini-[0-9.]+-flash$/.test(lower)) return 10;
  if (/^gemini-[0-9.]+-flash-lite$/.test(lower)) return 12;
  if (/^gemini-[0-9.]+-pro$/.test(lower)) return 18;
  if (/flash/.test(lower) && !/exp|preview/.test(lower)) return 25;
  if (/flash/.test(lower)) return 35;
  if (/pro/.test(lower) && !/exp|preview/.test(lower)) return 45;
  return 100;
}

export async function listGeminiModels(apiKey: string, hasLocalKey: boolean): Promise<GeminiModelInfo[]> {
  const effectiveKey = await getEffectiveApiKey(apiKey, hasLocalKey);
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
    headers: { 'x-goog-api-key': effectiveKey },
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(parseApiError(errText, res.status));
  }

  const data = (await res.json()) as {
    models?: Array<{
      name?: string;
      displayName?: string;
      supportedGenerationMethods?: string[];
    }>;
  };

  return (data.models ?? [])
    .filter((m) => m.name && m.supportedGenerationMethods?.includes('generateContent'))
    .map((m) => ({
      id: (m.name ?? '').replace(/^models\//, ''),
      displayName: m.displayName || (m.name ?? '').replace(/^models\//, ''),
    }))
    .filter((m) => m.id.startsWith('gemini-') && rankModelId(m.id) < 500)
    .sort((a, b) => rankModelId(a.id) - rankModelId(b.id) || a.id.localeCompare(b.id));
}

async function resolveCandidateModels(settings: GeminiSettings, hasLocalKey: boolean): Promise<string[]> {
  if (settings.model && settings.model !== 'auto') {
    return [settings.model];
  }
  const candidates: string[] = [];
  if (cachedAutoModel) {
    candidates.push(cachedAutoModel);
  } else {
    try {
      const models = await listGeminiModels(settings.apiKey, hasLocalKey);
      for (const m of models.slice(0, 4)) {
        candidates.push(m.id);
      }
    } catch {
      // ListModels may be unavailable in some regions; use curated fallback chain
    }
  }
  for (const fallback of DEFAULT_FALLBACK_MODELS) {
    if (!candidates.includes(fallback)) {
      candidates.push(fallback);
    }
  }
  return candidates;
}

function normalizeGender(value: unknown): Gender {
  if (typeof value !== 'string') return 'unknown';
  const v = value.toLowerCase().trim();
  if (v === 'male' || v === 'm' || v === 'man') return 'male';
  if (v === 'female' || v === 'f' || v === 'woman') return 'female';
  return 'unknown';
}

function sanitizeYear(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.round(n);
}

function sanitizeWorks(raw: unknown): Array<{ year: number; title: string; approximate?: boolean }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const obj = item as Record<string, unknown>;
      const year = sanitizeYear(obj.year);
      const title = typeof obj.title === 'string' ? obj.title.trim() : '';
      if (year === null || !title) return null;
      return {
        year,
        title,
        approximate: Boolean(obj.approximate),
      };
    })
    .filter((w): w is { year: number; title: string; approximate: boolean } => w !== null)
    .sort((a, b) => a.year - b.year);
}

function extractJsonText(responseJson: unknown): string {
  const obj = responseJson as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const parts = obj.candidates?.[0]?.content?.parts ?? [];
  const combined = parts.map((p) => p.text ?? '').join('').trim();
  if (!combined) {
    throw new Error('Gemini returned an empty response.');
  }
  const fenceMatch = combined.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fenceMatch ? fenceMatch[1].trim() : combined;
}

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    name: { type: 'STRING' },
    liveFrom: { type: 'INTEGER' },
    liveUntil: { type: 'INTEGER', nullable: true },
    liveFromApprox: { type: 'BOOLEAN' },
    liveUntilApprox: { type: 'BOOLEAN' },
    gender: { type: 'STRING', enum: ['male', 'female', 'unknown'] },
    works: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          year: { type: 'INTEGER' },
          title: { type: 'STRING' },
          approximate: { type: 'BOOLEAN' },
        },
        required: ['year', 'title'],
      },
    },
    inheritances: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          liveFrom: { type: 'INTEGER' },
          liveUntil: { type: 'INTEGER', nullable: true },
          liveFromApprox: { type: 'BOOLEAN' },
          liveUntilApprox: { type: 'BOOLEAN' },
          gender: { type: 'STRING', enum: ['male', 'female', 'unknown'] },
          works: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                year: { type: 'INTEGER' },
                title: { type: 'STRING' },
                approximate: { type: 'BOOLEAN' },
              },
              required: ['year', 'title'],
            },
          },
          inheritanceDescription: { type: 'STRING' },
        },
        required: ['name', 'liveFrom', 'gender', 'inheritanceDescription'],
      },
    },
  },
  required: ['name', 'liveFrom', 'gender', 'works', 'inheritances'],
};

async function callGeminiGenerateContent(
  payload: unknown,
  settings: GeminiSettings,
  hasLocalKey: boolean
): Promise<{ responseJson: unknown; modelUsed: string }> {
  const effectiveKey = await getEffectiveApiKey(settings.apiKey, hasLocalKey);
  const candidateModels = await resolveCandidateModels(settings, hasLocalKey);

  let responseJson: unknown = null;
  let modelUsed = candidateModels[0];
  let lastError = 'Gemini API request failed.';

  for (const model of candidateModels) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': effectiveKey,
        },
        body: JSON.stringify(payload),
      }
    );

    if (res.ok) {
      responseJson = await res.json();
      modelUsed = model;
      if (settings.model === 'auto') {
        cachedAutoModel = model;
      }
      break;
    }

    const errText = await res.text();
    lastError = parseApiError(errText, res.status, model);

    // If a model is deprecated/unavailable (404), try the next candidate model automatically
    if (res.status === 404 && settings.model === 'auto') {
      if (cachedAutoModel === model) cachedAutoModel = null;
      continue;
    }
    throw new Error(lastError);
  }

  if (!responseJson) {
    throw new Error(lastError);
  }

  return { responseJson, modelUsed };
}

export async function fetchPhilosopherFromGemini(
  queryName: string,
  existingNames: string[],
  settings: GeminiSettings,
  hasLocalKey: boolean
): Promise<{ result: FetchedPhilosopherResult; modelUsed: string }> {
  const existingHint =
    existingNames.length > 0
      ? `\nExisting figures already in the user's table (use their exact spelling if any of them genuinely influenced "${queryName}"):\n${existingNames.slice(0, 80).join(', ')}`
      : '';

  const prompt = `You are a scholarly historian of philosophy, science, mathematics, literature, and civilization.
Return structured JSON data for the historical or contemporary thinker: "${queryName}".

Rules:
1. Years MUST be integer years. Use negative integers for BCE (e.g., -470 for 470 BCE) and positive integers for CE (e.g., 1687). Use null for liveUntil if the person is still living or an ongoing collective.
2. For ancient or uncertain dates, provide the best scholarly estimate and set liveFromApprox / liveUntilApprox to true.
3. gender must be one of "male", "female", or "unknown" (use "unknown" for collectives, anonymous, or genuinely uncertain identity).
4. works: list 3 to 6 of their most influential works with approximate/exact publication or creation year and title.
5. inheritances: list 2 to 5 direct LEVEL-1 intellectual predecessors/influences who inspired or shaped "${queryName}"'s thought.
   - STRICTLY NON-RECURSIVE: do NOT include second-level inheritances of those predecessors.
   - For each level-1 predecessor, include their basic lifespan (liveFrom, liveUntil), gender, 1 to 3 landmark works, and a concise 1-2 sentence inheritanceDescription explaining specifically how they influenced "${queryName}".
   - Never list "${queryName}" as their own influence.${existingHint}`;

  const payload = {
    contents: [
      {
        role: 'user',
        parts: [{ text: prompt }],
      },
    ],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
    },
  };

  const { responseJson, modelUsed } = await callGeminiGenerateContent(payload, settings, hasLocalKey);

  const rawText = extractJsonText(responseJson);
  const parsed = JSON.parse(rawText) as Record<string, unknown>;

  const mainName = typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : queryName.trim();
  const liveFrom = sanitizeYear(parsed.liveFrom);
  if (liveFrom === null) {
    throw new Error('Gemini response did not include a valid birth / start year.');
  }
  const liveUntil = sanitizeYear(parsed.liveUntil);

  const rawInheritances = Array.isArray(parsed.inheritances) ? parsed.inheritances : [];
  const inheritances: FetchedInfluencerStub[] = [];
  const seenNames = new Set<string>([mainName.toLowerCase()]);

  for (const item of rawInheritances) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const inhName = typeof obj.name === 'string' ? obj.name.trim() : '';
    const inhFrom = sanitizeYear(obj.liveFrom);
    if (!inhName || inhFrom === null) continue;
    if (seenNames.has(inhName.toLowerCase())) continue;
    seenNames.add(inhName.toLowerCase());

    inheritances.push({
      name: inhName,
      liveFrom: inhFrom,
      liveUntil: sanitizeYear(obj.liveUntil),
      liveFromApprox: Boolean(obj.liveFromApprox),
      liveUntilApprox: Boolean(obj.liveUntilApprox),
      gender: normalizeGender(obj.gender),
      works: sanitizeWorks(obj.works).slice(0, 4),
      inheritanceDescription:
        typeof obj.inheritanceDescription === 'string' && obj.inheritanceDescription.trim()
          ? obj.inheritanceDescription.trim()
          : `Influenced the work and ideas of ${mainName}.`,
    });
  }

  return {
    modelUsed,
    result: {
      name: mainName,
      liveFrom,
      liveUntil,
      liveFromApprox: Boolean(parsed.liveFromApprox),
      liveUntilApprox: Boolean(parsed.liveUntilApprox),
      gender: normalizeGender(parsed.gender),
      works: sanitizeWorks(parsed.works),
      inheritances,
    },
  };
}

const UPDATE_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING' },
    philosopher: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING' },
        liveFrom: { type: 'INTEGER' },
        liveUntil: { type: 'INTEGER', nullable: true },
        liveFromApprox: { type: 'BOOLEAN' },
        liveUntilApprox: { type: 'BOOLEAN' },
        gender: { type: 'STRING', enum: ['male', 'female', 'unknown'] },
        works: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              year: { type: 'INTEGER' },
              title: { type: 'STRING' },
              approximate: { type: 'BOOLEAN' },
            },
            required: ['year', 'title'],
          },
        },
        inheritances: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              fromName: { type: 'STRING' },
              description: { type: 'STRING' },
            },
            required: ['fromName', 'description'],
          },
        },
      },
      required: ['name', 'liveFrom', 'gender', 'works', 'inheritances'],
    },
  },
  required: ['summary', 'philosopher'],
};

export interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

export async function updatePhilosopherWithGemini(
  philosopher: Philosopher,
  instruction: string,
  chatHistory: ChatTurn[],
  allPhilosophers: Philosopher[],
  settings: GeminiSettings,
  hasLocalKey: boolean
): Promise<{ updated: Philosopher; summary: string; modelUsed: string }> {
  const existingNames = allPhilosophers
    .filter((p) => p.id !== philosopher.id)
    .map((p) => p.name)
    .slice(0, 80);

  const currentSnapshot = {
    name: philosopher.name,
    liveFrom: philosopher.liveFrom,
    liveUntil: philosopher.liveUntil,
    liveFromApprox: Boolean(philosopher.liveFromApprox),
    liveUntilApprox: Boolean(philosopher.liveUntilApprox),
    gender: philosopher.gender,
    works: philosopher.works.map((w) => ({
      year: w.year,
      title: w.title,
      approximate: Boolean(w.approximate),
    })),
    inheritances: philosopher.inheritances.map((i) => ({
      fromName: i.fromName,
      description: i.description,
    })),
  };

  const historyText =
    chatHistory.length > 0
      ? `\nRecent conversation context:\n${chatHistory
          .slice(-6)
          .map((t) => `${t.role === 'user' ? 'User' : 'Assistant'}: ${t.text}`)
          .join('\n')}`
      : '';

  const prompt = `You are a scholarly editor updating a single thinker's structured JSON record in a chronological table of civilization.

Current structured data for "${philosopher.name}":
${JSON.stringify(currentSnapshot, null, 2)}

Other figures currently in the table (use their exact spelling if referencing any of them in inheritances):
${existingNames.join(', ')}${historyText}

User request:
"${instruction}"

Rules:
1. Return the COMPLETE updated philosopher object reflecting the user's request while preserving all unchanged fields, works, and inheritances.
2. Years MUST be integer years (negative for BCE, positive for CE, null for liveUntil if living/ongoing).
3. gender must be "male", "female", or "unknown".
4. Never list the philosopher as inheriting from themselves.
5. Provide a concise 1-sentence "summary" explaining what was changed.`;

  const payload = {
    contents: [
      {
        role: 'user',
        parts: [{ text: prompt }],
      },
    ],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: 'application/json',
      responseSchema: UPDATE_RESPONSE_SCHEMA,
    },
  };

  const { responseJson, modelUsed } = await callGeminiGenerateContent(payload, settings, hasLocalKey);
  const rawText = extractJsonText(responseJson);
  const parsed = JSON.parse(rawText) as { summary?: unknown; philosopher?: Record<string, unknown> };

  const pObj = parsed.philosopher;
  if (!pObj || typeof pObj !== 'object') {
    throw new Error('Gemini response did not include an updated philosopher object.');
  }

  const nextName =
    typeof pObj.name === 'string' && pObj.name.trim() ? pObj.name.trim() : philosopher.name;
  const nextLiveFrom = sanitizeYear(pObj.liveFrom) ?? philosopher.liveFrom;
  const nextLiveUntil =
    pObj.liveUntil === undefined ? philosopher.liveUntil : sanitizeYear(pObj.liveUntil);

  // Preserve existing work IDs when title+year match
  const prevWorkByKey = new Map<string, Work>();
  for (const w of philosopher.works) {
    prevWorkByKey.set(`${w.year}::${w.title.toLowerCase()}`, w);
  }
  const nextWorks: Work[] = sanitizeWorks(pObj.works).map((w) => {
    const existing = prevWorkByKey.get(`${w.year}::${w.title.toLowerCase()}`);
    return {
      id: existing ? existing.id : createId('work'),
      year: w.year,
      title: w.title,
      approximate: w.approximate,
    };
  });

  // Match returned inheritances against existing philosophers in the table
  const byNorm = new Map<string, Philosopher>();
  for (const p of allPhilosophers) {
    if (p.id !== philosopher.id) {
      byNorm.set(normalizeName(p.name), p);
    }
  }
  const prevInhByNorm = new Map<string, Inheritance>();
  for (const inh of philosopher.inheritances) {
    prevInhByNorm.set(normalizeName(inh.fromName), inh);
  }

  const rawInh = Array.isArray(pObj.inheritances) ? pObj.inheritances : [];
  const seenInh = new Set<string>([normalizeName(nextName)]);
  const nextInheritances: Inheritance[] = [];

  for (const item of rawInh) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const fromNameRaw = typeof obj.fromName === 'string' ? obj.fromName.trim() : '';
    if (!fromNameRaw) continue;
    const norm = normalizeName(fromNameRaw);
    if (!norm || seenInh.has(norm)) continue;
    seenInh.add(norm);

    const matched = byNorm.get(norm);
    const prevInh = prevInhByNorm.get(norm);
    const desc =
      typeof obj.description === 'string' && obj.description.trim()
        ? obj.description.trim()
        : prevInh?.description || `Influenced ${nextName}.`;

    nextInheritances.push({
      id: prevInh ? prevInh.id : createId('inh'),
      fromId: matched ? matched.id : null,
      fromName: matched ? matched.name : fromNameRaw,
      description: desc,
    });
  }

  const updated: Philosopher = {
    id: philosopher.id,
    name: nextName,
    liveFrom: nextLiveFrom,
    liveUntil: nextLiveUntil,
    liveFromApprox: Boolean(pObj.liveFromApprox),
    liveUntilApprox: nextLiveUntil === null ? false : Boolean(pObj.liveUntilApprox),
    gender: normalizeGender(pObj.gender ?? philosopher.gender),
    works: nextWorks,
    inheritances: nextInheritances,
  };

  const summary =
    typeof parsed.summary === 'string' && parsed.summary.trim()
      ? parsed.summary.trim()
      : `Updated structured data for ${nextName}.`;

  return { updated, summary, modelUsed };
}
