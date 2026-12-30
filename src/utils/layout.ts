import type { Philosopher, Work } from '../types';
import { CURRENT_YEAR, getEffectiveEndYear } from './dates';

export interface HistoricalEra {
  id: string;
  label: string;
  shortLabel: string;
  startYear: number;
  endYear: number;
  tint: string;
}

export const HISTORICAL_ERAS: HistoricalEra[] = [
  { id: 'ancient', label: 'Ancient Era', shortLabel: 'Ancient', startYear: -1000, endYear: -500, tint: 'rgba(180, 140, 84, 0.06)' },
  { id: 'classical', label: 'Classical Antiquity', shortLabel: 'Classical', startYear: -500, endYear: 200, tint: 'rgba(120, 140, 165, 0.05)' },
  { id: 'late-antiquity', label: 'Late Antiquity', shortLabel: 'Late Ant.', startYear: 200, endYear: 500, tint: 'rgba(165, 130, 150, 0.05)' },
  { id: 'medieval', label: 'Medieval & Golden Age', shortLabel: 'Medieval', startYear: 500, endYear: 1400, tint: 'rgba(140, 155, 120, 0.05)' },
  { id: 'renaissance', label: 'Renaissance & Sci. Rev.', shortLabel: 'Renaissance', startYear: 1400, endYear: 1700, tint: 'rgba(185, 135, 95, 0.06)' },
  { id: 'enlightenment', label: 'Enlightenment & 19th C.', shortLabel: '1700–1900', startYear: 1700, endYear: 1900, tint: 'rgba(100, 140, 175, 0.05)' },
  { id: 'modern', label: 'Modern & Contemporary', shortLabel: 'Modern', startYear: 1900, endYear: CURRENT_YEAR + 20, tint: 'rgba(125, 125, 165, 0.05)' },
];

export interface LanePlacement {
  philosopher: Philosopher;
  lane: number;
  startYear: number;
  endYear: number;
}

export interface TimelineBounds {
  minYear: number;
  maxYear: number;
}

export const COMPACT_LANE_HEIGHT = 28;
export const WORK_ROW_HEIGHT = 28;
export const BAR_HEADER_HEIGHT = 32;
export const LANE_GAP = 6;
export const TOP_PADDING = 28;
export const BOTTOM_PADDING = 28;
export const WORKS_ZOOM_THRESHOLD = 2.0; // px per year when works detail activates

/**
 * Estimate pixel footprint of a bar plus its external label (if bar is too narrow for internal label)
 * so greedy lane packing prevents label collisions at every zoom level.
 */
function estimateOccupiedRightPx(
  p: Philosopher,
  startYear: number,
  endYear: number,
  pxPerYear: number
): number {
  const startPx = startYear * pxPerYear;
  const barWidthPx = Math.max(18, (endYear - startYear) * pxPerYear);

  if (barWidthPx >= 150) {
    return startPx + barWidthPx + 16;
  }

  // External label shows name only at overview zoom, or name + dates at medium zoom
  const showDatesExternally = pxPerYear >= 0.85;
  const namePx = Math.min(165, p.name.length * 7.2 + 14);
  const datesPx = showDatesExternally ? 82 : 0;
  return startPx + barWidthPx + 8 + namePx + datesPx + 14;
}

/**
 * Assign philosophers to non-overlapping horizontal lanes.
 * Quantizes zoom buckets so lanes stay smooth during micro-zooming while guaranteeing
 * external labels never collide at wide overview zoom.
 */
export function assignLanes(
  philosophers: Philosopher[],
  pxPerYear: number
): {
  placements: LanePlacement[];
  laneCount: number;
} {
  // Bucket pxPerYear on a logarithmic grid to avoid jitter while ensuring collision-free layout
  const bucketPx = Math.pow(1.35, Math.floor(Math.log(Math.max(0.2, pxPerYear)) / Math.log(1.35)));

  const sorted = [...philosophers].sort((a, b) => {
    if (a.liveFrom !== b.liveFrom) return a.liveFrom - b.liveFrom;
    return getEffectiveEndYear(a.liveUntil) - getEffectiveEndYear(b.liveUntil);
  });

  const laneRightEdgePx: number[] = [];
  const placements: LanePlacement[] = [];

  for (const p of sorted) {
    const startYear = p.liveFrom;
    const endYear = Math.max(startYear + 10, getEffectiveEndYear(p.liveUntil));
    const startPx = startYear * bucketPx;
    const occupiedEndPx = estimateOccupiedRightPx(p, startYear, endYear, bucketPx);

    let assignedLane = -1;
    for (let i = 0; i < laneRightEdgePx.length; i++) {
      if (laneRightEdgePx[i] <= startPx) {
        assignedLane = i;
        laneRightEdgePx[i] = occupiedEndPx;
        break;
      }
    }

    if (assignedLane === -1) {
      assignedLane = laneRightEdgePx.length;
      laneRightEdgePx.push(occupiedEndPx);
    }

    placements.push({
      philosopher: p,
      lane: assignedLane,
      startYear,
      endYear,
    });
  }

  const laneCount = Math.max(1, laneRightEdgePx.length);

  // Remap greedy lane indices (0 = densest) center-outward so bars fan evenly
  // around the vertical center across every era instead of hugging the top axis.
  const centerIndex = Math.floor((laneCount - 1) / 2);
  const centerOutwardOrder: number[] = [centerIndex];
  for (let offset = 1; centerOutwardOrder.length < laneCount; offset++) {
    if (centerIndex + offset < laneCount) centerOutwardOrder.push(centerIndex + offset);
    if (centerIndex - offset >= 0) centerOutwardOrder.push(centerIndex - offset);
  }

  for (const pl of placements) {
    pl.lane = centerOutwardOrder[pl.lane];
  }

  return {
    placements,
    laneCount,
  };
}

export function computeTimelineBounds(philosophers: Philosopher[]): TimelineBounds {
  if (philosophers.length === 0) {
    return { minYear: -800, maxYear: CURRENT_YEAR + 10 };
  }
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of philosophers) {
    minY = Math.min(minY, p.liveFrom);
    maxY = Math.max(maxY, getEffectiveEndYear(p.liveUntil));
    for (const w of p.works) {
      minY = Math.min(minY, w.year);
      maxY = Math.max(maxY, w.year);
    }
  }
  return {
    minYear: Math.floor((minY - 60) / 100) * 100,
    maxYear: Math.min(CURRENT_YEAR + 20, Math.ceil((maxY + 20) / 25) * 25),
  };
}

export interface AxisTick {
  year: number;
  major: boolean;
}

export function generateAxisTicks(minYear: number, maxYear: number, pxPerYear: number): AxisTick[] {
  const candidates = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500];
  const targetSpacingPx = 115;
  let majorStep = 500;
  for (const step of candidates) {
    if (step * pxPerYear >= targetSpacingPx) {
      majorStep = step;
      break;
    }
  }
  const minorStep = majorStep >= 100 ? majorStep / 2 : majorStep >= 10 ? majorStep / 2 : majorStep;
  const clampedMax = Math.min(maxYear, CURRENT_YEAR + 60);
  const start = Math.ceil(minYear / minorStep) * minorStep;
  const ticks: AxisTick[] = [];
  for (let y = start; y <= clampedMax; y += minorStep) {
    const isMajor = Math.abs(y % majorStep) < 0.001;
    ticks.push({ year: Math.round(y), major: isMajor });
  }
  return ticks;
}

export interface PositionedWork {
  work: Work;
  offsetPx: number;
  row: number;
}

/**
 * Staggers work chips dynamically across as many sub-rows as needed (up to 4)
 * so closely-dated works (e.g., 1883, 1886, 1887) never overlap horizontally.
 */
export function layoutWorksForBar(
  works: Work[],
  barStartYear: number,
  barWidthPx: number,
  pxPerYear: number
): { items: PositionedWork[]; rowCount: number } {
  const sorted = [...works].sort((a, b) => a.year - b.year);
  const rowLastEndPx: number[] = [];
  const items: PositionedWork[] = [];
  const maxRows = 4;

  for (const work of sorted) {
    const rawOffset = (work.year - barStartYear) * pxPerYear;
    const clampedOffset = Math.max(8, Math.min(Math.max(barWidthPx - 14, 16), rawOffset));
    const approxLabelWidth = Math.min(182, Math.max(88, work.title.length * 6.4 + 54));

    let chosenRow = -1;
    for (let r = 0; r < rowLastEndPx.length; r++) {
      if (clampedOffset >= rowLastEndPx[r] + 8) {
        chosenRow = r;
        break;
      }
    }

    if (chosenRow === -1) {
      if (rowLastEndPx.length < maxRows) {
        chosenRow = rowLastEndPx.length;
        rowLastEndPx.push(-Infinity);
      } else {
        // Pick the row with the earliest ending chip
        chosenRow = 0;
        for (let r = 1; r < rowLastEndPx.length; r++) {
          if (rowLastEndPx[r] < rowLastEndPx[chosenRow]) {
            chosenRow = r;
          }
        }
      }
    }

    rowLastEndPx[chosenRow] = clampedOffset + approxLabelWidth;
    items.push({
      work,
      offsetPx: clampedOffset,
      row: chosenRow,
    });
  }

  return {
    items,
    rowCount: Math.max(1, rowLastEndPx.length),
  };
}
