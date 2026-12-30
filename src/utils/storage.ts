import type { GeminiSettings, Philosopher } from '../types';
import { SAMPLE_PHILOSOPHERS } from '../data/sampleData';

const DATA_STORAGE_KEY = 'philosophers-chronological-table:data:v1';
const SETTINGS_STORAGE_KEY = 'philosophers-chronological-table:gemini-settings:v1';

export function loadPhilosophers(): Philosopher[] {
  try {
    const raw = localStorage.getItem(DATA_STORAGE_KEY);
    if (!raw) {
      return structuredClone(SAMPLE_PHILOSOPHERS);
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return structuredClone(SAMPLE_PHILOSOPHERS);
    }
    return parsed as Philosopher[];
  } catch {
    return structuredClone(SAMPLE_PHILOSOPHERS);
  }
}

export function savePhilosophers(list: Philosopher[]): void {
  try {
    localStorage.setItem(DATA_STORAGE_KEY, JSON.stringify(list));
  } catch (err) {
    console.error('Failed to save philosophers to localStorage:', err);
  }
}

export function resetPhilosophers(): Philosopher[] {
  const fresh = structuredClone(SAMPLE_PHILOSOPHERS);
  savePhilosophers(fresh);
  return fresh;
}

export function loadGeminiSettings(): GeminiSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return { apiKey: '', model: 'auto' };
    }
    const parsed = JSON.parse(raw) as Partial<GeminiSettings>;
    return {
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      model: typeof parsed.model === 'string' && parsed.model ? parsed.model : 'auto',
    };
  } catch {
    return { apiKey: '', model: 'auto' };
  }
}

export function saveGeminiSettings(settings: GeminiSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch (err) {
    console.error('Failed to save Gemini settings:', err);
  }
}
