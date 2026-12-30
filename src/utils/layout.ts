import type { Philosopher, Work } from '../types';
import { CURRENT_YEAR, formatYear, getEffectiveEndYear } from './dates';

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

export interface PositionedWorkCluster {
  id: string;
  works: Work[];
  anchorPx: number;
  alignRight: boolean;
  row: number;
  yearRangeLabel: string;
  spansMultipleYears: boolean;
}

const CLUSTER_PROXIMITY_PX = 16;
const MAX_CHIP_WIDTH_PX = 188;

function formatClusterYearRange(works: Work[]): { label: string; spansMultipleYears: boolean } {
  const first = works[0];
  const last = works[works.length - 1];
  if (first.year === last.year) {
    return {
      label: formatYear(first.year, works.length === 1 ? first.approximate : false),
      spansMultipleYears: false,
    };
  }
  if (first.year < 0 && last.year < 0) {
    return {
      label: `${Math.abs(first.year)}–${Math.abs(last.year)} BCE`,
      spansMultipleYears: true,
    };
  }
  return {
    label: `${formatYear(first.year)}–${formatYear(last.year)}`,
    spansMultipleYears: true,
  };
}

/**
 * Optimizes dense work display on an expanded philosopher bar:
 * 1. Groups same-year or closely-spaced works (<= 16px apart at current zoom) into expandable clusters.
 * 2. Flips chips near the right edge of the bar to extend leftward so they stay aligned inside the bar.
 * 3. Assigns unbounded dynamic rows using exact interval collision checks so chips never overlap.
 */
export function layoutWorksForBar(
  works: Work[],
  barStartYear: number,
  barWidthPx: number,
  pxPerYear: number
): { items: PositionedWorkCluster[]; rowCount: number } {
  if (works.length === 0) {
    return { items: [], rowCount: 0 };
  }

  const sorted = [...works].sort((a, b) => a.year - b.year || a.title.localeCompare(b.title));
  const clampAnchor = (year: number) => {
    const raw = (year - barStartYear) * pxPerYear;
    return Math.max(8, Math.min(Math.max(barWidthPx - 8, 16), raw));
  };

  // Stage 1: Zoom-aware proximity / same-year clustering
  const rawClusters: Array<{ works: Work[]; anchors: number[] }> = [];
  for (const work of sorted) {
    const anchor = clampAnchor(work.year);
    const prev = rawClusters[rawClusters.length - 1];
    if (
      prev &&
      (prev.works[prev.works.length - 1].year === work.year ||
        Math.abs(anchor - prev.anchors[prev.anchors.length - 1]) <= CLUSTER_PROXIMITY_PX)
    ) {
      prev.works.push(work);
      prev.anchors.push(anchor);
    } else {
      rawClusters.push({ works: [work], anchors: [anchor] });
    }
  }

  // Stage 2 & 3: Width estimation, right-edge leftward flip, and unbounded interval packing
  const rowIntervals: Array<Array<[number, number]>> = [];
  const items: PositionedWorkCluster[] = [];
  const horizontalGap = 8;

  for (const cluster of rawClusters) {
    const anchorPx =
      cluster.anchors.reduce((sum, x) => sum + x, 0) / cluster.anchors.length;
    const { label: yearRangeLabel, spansMultipleYears } = formatClusterYearRange(cluster.works);

    const estimatedWidth =
      cluster.works.length === 1
        ? Math.min(
            MAX_CHIP_WIDTH_PX,
            Math.max(84, yearRangeLabel.length * 7 + cluster.works[0].title.length * 6.3 + 28)
          )
        : Math.min(
            MAX_CHIP_WIDTH_PX,
            Math.max(96, yearRangeLabel.length * 7 + `${cluster.works.length} works`.length * 6.6 + 38)
          );

    // Flip chip leftward if extending rightward would spill past the bar's right edge
    const alignRight =
      anchorPx + estimatedWidth > barWidthPx - 6 && anchorPx - estimatedWidth >= 4;
    const chipStart = alignRight ? anchorPx - estimatedWidth : anchorPx;
    const chipEnd = alignRight ? anchorPx : anchorPx + estimatedWidth;

    let chosenRow = -1;
    for (let r = 0; r < rowIntervals.length; r++) {
      const collides = rowIntervals[r].some(
        ([a, b]) => chipStart < b + horizontalGap && chipEnd + horizontalGap > a
      );
      if (!collides) {
        chosenRow = r;
        break;
      }
    }

    if (chosenRow === -1) {
      chosenRow = rowIntervals.length;
      rowIntervals.push([]);
    }

    rowIntervals[chosenRow].push([chipStart, chipEnd]);

    items.push({
      id: cluster.works.map((w) => w.id).join('+'),
      works: cluster.works,
      anchorPx,
      alignRight,
      row: chosenRow,
      yearRangeLabel,
      spansMultipleYears,
    });
  }

  return {
    items,
    rowCount: Math.max(1, rowIntervals.length),
  };
}
