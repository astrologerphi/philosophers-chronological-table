export type Gender = 'male' | 'female' | 'unknown';

export interface Work {
  id: string;
  year: number;
  title: string;
  approximate?: boolean;
}

export interface Inheritance {
  id: string;
  /** Matched philosopher ID in the local dataset, or null if not yet in timeline */
  fromId: string | null;
  /** Display name of the influencing philosopher */
  fromName: string;
  /** Editable description of how ideas were inherited or inspired */
  description: string;
}

export interface Philosopher {
  id: string;
  name: string;
  /** Negative years represent BCE (e.g., -470 = 470 BCE) */
  liveFrom: number;
  /** Negative years represent BCE; null represents living / active to present */
  liveUntil: number | null;
  liveFromApprox?: boolean;
  liveUntilApprox?: boolean;
  /** blue: male, pink: female, grey: unknown/other */
  gender: Gender;
  works: Work[];
  inheritances: Inheritance[];
}

export interface GeminiSettings {
  apiKey: string;
  model: string;
}

export interface FetchedInfluencerStub {
  name: string;
  liveFrom: number;
  liveUntil: number | null;
  liveFromApprox?: boolean;
  liveUntilApprox?: boolean;
  gender: Gender;
  works: Array<{ year: number; title: string; approximate?: boolean }>;
  inheritanceDescription: string;
}

export interface FetchedPhilosopherResult {
  name: string;
  liveFrom: number;
  liveUntil: number | null;
  liveFromApprox?: boolean;
  liveUntilApprox?: boolean;
  gender: Gender;
  works: Array<{ year: number; title: string; approximate?: boolean }>;
  inheritances: FetchedInfluencerStub[];
}
