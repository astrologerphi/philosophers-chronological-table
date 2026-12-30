import type { Philosopher } from '../types';

export const CURRENT_YEAR = new Date().getFullYear();

export function getEffectiveEndYear(liveUntil: number | null): number {
  return liveUntil === null ? CURRENT_YEAR : liveUntil;
}

export function formatYear(year: number, approx = false, alwaysShowCE = false): string {
  const prefix = approx ? 'c. ' : '';
  const rounded = Math.round(year);
  if (rounded < 0) {
    return `${prefix}${Math.abs(rounded)} BCE`;
  }
  if (alwaysShowCE || (rounded > 0 && rounded < 1000)) {
    return `${prefix}${rounded} CE`;
  }
  return `${prefix}${rounded}`;
}

export function formatLifespan(p: Pick<Philosopher, 'liveFrom' | 'liveUntil' | 'liveFromApprox' | 'liveUntilApprox'>): string {
  const startApprox = Boolean(p.liveFromApprox);
  const endApprox = Boolean(p.liveUntilApprox);

  if (p.liveUntil === null) {
    return `${formatYear(p.liveFrom, startApprox)} – present`;
  }

  // Both BCE: compact form like "c. 470 – 399 BCE"
  if (p.liveFrom < 0 && p.liveUntil < 0) {
    const startStr = `${startApprox ? 'c. ' : ''}${Math.abs(Math.round(p.liveFrom))}`;
    const endStr = `${endApprox ? 'c. ' : ''}${Math.abs(Math.round(p.liveUntil))} BCE`;
    return `${startStr} – ${endStr}`;
  }

  return `${formatYear(p.liveFrom, startApprox)} – ${formatYear(p.liveUntil, endApprox)}`;
}

export function parseYearInput(raw: string): { year: number | null; approx: boolean } {
  const trimmed = raw.trim();
  if (!trimmed || /^(present|now|living|ongoing)$/i.test(trimmed)) {
    return { year: null, approx: false };
  }

  let s = trimmed;
  let approx = false;
  if (/^(c\.|ca\.|circa|~|≈)\s*/i.test(s)) {
    approx = true;
    s = s.replace(/^(c\.|ca\.|circa|~|≈)\s*/i, '');
  }

  const isBCE = /\b(bce|bc)\b/i.test(s);
  s = s.replace(/\b(bce|bc|ce|ad)\b/gi, '').trim();

  const num = Number(s);
  if (!Number.isFinite(num)) {
    return { year: null, approx };
  }

  const rounded = Math.round(num);
  return {
    year: isBCE ? -Math.abs(rounded) : rounded,
    approx,
  };
}

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
