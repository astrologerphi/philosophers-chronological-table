import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minus, Plus, Sparkles, X } from 'lucide-react';
import type { Philosopher, Work } from '../types';
import { formatLifespan, formatYear } from '../utils/dates';
import {
  assignLanes,
  BAR_HEADER_HEIGHT,
  BOTTOM_PADDING,
  COMPACT_LANE_HEIGHT,
  computeTimelineBounds,
  generateAxisTicks,
  HISTORICAL_ERAS,
  LANE_GAP,
  layoutWorksForBar,
  TOP_PADDING,
  WORK_ROW_HEIGHT,
  WORKS_ZOOM_THRESHOLD,
} from '../utils/layout';

interface TimelineCanvasProps {
  philosophers: Philosopher[];
  allPhilosophers: Philosopher[];
  selectedId: string | null;
  isZoomedLineage: boolean;
  onExitZoomLineage: () => void;
  onSelect: (id: string | null) => void;
  focusRequest: { philosopherId: string; targetYear?: number; zoomToWorks?: boolean; nonce: number } | null;
}

interface HoveredArc {
  fromName: string;
  toName: string;
  description: string;
  kind: 'incoming' | 'outgoing';
  x: number;
  y: number;
}

interface HoveredWorkCluster {
  works: Work[];
  yearRangeLabel: string;
  spansMultipleYears: boolean;
  x: number;
  y: number;
}

const MIN_PX_PER_YEAR = 0.22;
const MAX_PX_PER_YEAR = 28;
const RULER_HEIGHT = 46;

function sliderToPxPerYear(val: number): number {
  const minLog = Math.log(MIN_PX_PER_YEAR);
  const maxLog = Math.log(MAX_PX_PER_YEAR);
  return Math.exp(minLog + (val / 100) * (maxLog - minLog));
}

function pxPerYearToSlider(px: number): number {
  const clamped = Math.max(MIN_PX_PER_YEAR, Math.min(MAX_PX_PER_YEAR, px));
  const minLog = Math.log(MIN_PX_PER_YEAR);
  const maxLog = Math.log(MAX_PX_PER_YEAR);
  return ((Math.log(clamped) - minLog) / (maxLog - minLog)) * 100;
}

export const TimelineCanvas: React.FC<TimelineCanvasProps> = ({
  philosophers,
  allPhilosophers,
  selectedId,
  isZoomedLineage,
  onExitZoomLineage,
  onSelect,
  focusRequest,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 600 });
  const [pxPerYear, setPxPerYear] = useState<number>(0.4);
  const [originYear, setOriginYear] = useState<number>(-900);
  const [scrollY, setScrollY] = useState<number>(0);
  const [isDragging, setIsDragging] = useState(false);
  const [hoveredArc, setHoveredArc] = useState<HoveredArc | null>(null);
  const [hoveredCluster, setHoveredCluster] = useState<HoveredWorkCluster | null>(null);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startOriginYear: number;
    startScrollY: number;
    moved: boolean;
    startedOnBar: boolean;
  } | null>(null);
  const justDraggedRef = useRef(false);

  const hasInitializedFit = useRef(false);

  const bounds = useMemo(() => computeTimelineBounds(allPhilosophers), [allPhilosophers]);
  const { placements, laneCount } = useMemo(
    () => assignLanes(philosophers, pxPerYear),
    [philosophers, pxPerYear]
  );

  // Observe real viewport dimensions
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => {
      setViewportSize({ width: el.clientWidth, height: el.clientHeight });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fitAll = useCallback(() => {
    if (viewportSize.width < 120) return;
    const span = Math.max(200, bounds.maxYear - bounds.minYear);
    // Reserve comfortable left padding (for BCE tick labels) and right padding (for rightmost thinker's label)
    const usableW = Math.max(260, viewportSize.width - 265);
    const nextPx = Math.max(MIN_PX_PER_YEAR, Math.min(MAX_PX_PER_YEAR, usableW / span));
    setPxPerYear(nextPx);
    setOriginYear(bounds.minYear - 44 / nextPx);
    setScrollY(0);
  }, [bounds.maxYear, bounds.minYear, viewportSize.width]);

  // Fit all once we have the first real measured width
  useEffect(() => {
    if (!hasInitializedFit.current && viewportSize.width >= 120) {
      hasInitializedFit.current = true;
      fitAll();
    }
  }, [fitAll, viewportSize.width]);

  const yearToX = useCallback(
    (year: number) => (year - originYear) * pxPerYear,
    [originYear, pxPerYear]
  );

  // Precompute expanded works layout ONLY for the clicked/selected bar when zoomed in
  const worksLayoutById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof layoutWorksForBar>>();
    if (!selectedId) return map;
    const pl = placements.find((item) => item.philosopher.id === selectedId);
    if (!pl || pl.philosopher.works.length === 0) return map;
    const barWidthPx = Math.max(18, (pl.endYear - pl.startYear) * pxPerYear);
    if (pxPerYear >= WORKS_ZOOM_THRESHOLD || (barWidthPx >= 240 && pxPerYear >= 1.5)) {
      map.set(
        pl.philosopher.id,
        layoutWorksForBar(pl.philosopher.works, pl.startYear, barWidthPx, pxPerYear)
      );
    }
    return map;
  }, [placements, pxPerYear, selectedId]);

  // Compute dynamic Y offset & height for each lane, evenly distributed in the center area
  const laneMetrics = useMemo(() => {
    const laneMaxRows = new Array<number>(laneCount).fill(0);
    for (const pl of placements) {
      const layout = worksLayoutById.get(pl.philosopher.id);
      if (layout) {
        laneMaxRows[pl.lane] = Math.max(laneMaxRows[pl.lane], layout.rowCount);
      }
    }

    const heights: number[] = [];
    let sumBarH = 0;
    for (let i = 0; i < laneCount; i++) {
      const rows = laneMaxRows[i];
      const h =
        rows > 0
          ? BAR_HEADER_HEIGHT + rows * WORK_ROW_HEIGHT + 16
          : COMPACT_LANE_HEIGHT;
      heights.push(h);
      sumBarH += h;
    }

    const contentViewportH = Math.max(200, viewportSize.height - RULER_HEIGHT);
    const usableH = Math.max(120, contentViewportH - TOP_PADDING - BOTTOM_PADDING);
    const minTotalH = sumBarH + Math.max(0, laneCount - 1) * LANE_GAP;

    let gap = LANE_GAP;
    let startY = TOP_PADDING;

    if (minTotalH < usableH) {
      gap =
        laneCount > 1
          ? Math.min(44, Math.max(LANE_GAP, (usableH - sumBarH) / (laneCount + 1)))
          : 0;
      const blockH = sumBarH + Math.max(0, laneCount - 1) * gap;
      startY = TOP_PADDING + Math.max(0, (usableH - blockH) / 2);
    }

    const tops: number[] = [];
    let currentY = startY;
    for (let i = 0; i < laneCount; i++) {
      tops.push(currentY);
      currentY += heights[i] + gap;
    }

    const naturalBottom =
      laneCount > 0 ? tops[laneCount - 1] + heights[laneCount - 1] + BOTTOM_PADDING : contentViewportH;

    return {
      tops,
      heights,
      totalHeight: Math.max(naturalBottom, contentViewportH),
    };
  }, [laneCount, placements, viewportSize.height, worksLayoutById]);

  const placementById = useMemo(() => {
    const map = new Map<string, { placement: (typeof placements)[number]; top: number; height: number }>();
    for (const pl of placements) {
      map.set(pl.philosopher.id, {
        placement: pl,
        top: laneMetrics.tops[pl.lane],
        height: laneMetrics.heights[pl.lane],
      });
    }
    return map;
  }, [laneMetrics.heights, laneMetrics.tops, placements]);

  // Clamp scrollY when totalHeight shrinks
  useEffect(() => {
    const maxScroll = Math.max(0, laneMetrics.totalHeight - (viewportSize.height - RULER_HEIGHT));
    setScrollY((prev) => Math.max(0, Math.min(maxScroll, prev)));
  }, [laneMetrics.totalHeight, viewportSize.height]);

  const scrollToPhilosopher = useCallback(
    (philosopherId: string) => {
      const entry = placementById.get(philosopherId);
      if (!entry) return;
      const contentViewportH = Math.max(200, viewportSize.height - RULER_HEIGHT);
      const desiredScrollY = entry.top + entry.height / 2 - contentViewportH / 2;
      const maxScroll = Math.max(0, laneMetrics.totalHeight - contentViewportH);
      setScrollY(Math.max(0, Math.min(maxScroll, desiredScrollY)));
    },
    [laneMetrics.totalHeight, placementById, viewportSize.height]
  );

  // Track pending scroll after zoom changes lanes
  const pendingScrollIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (pendingScrollIdRef.current) {
      const id = pendingScrollIdRef.current;
      pendingScrollIdRef.current = null;
      scrollToPhilosopher(id);
    }
  }, [placementById, scrollToPhilosopher]);

  // Handle programmatic focus/zoom requests (from search, inspector, or "Zoom to Works")
  useEffect(() => {
    if (!focusRequest || viewportSize.width < 120) return;
    const target = philosophers.find((p) => p.id === focusRequest.philosopherId);
    if (!target) return;
    const startYear = target.liveFrom;
    const endYear = Math.max(startYear + 10, target.liveUntil ?? new Date().getFullYear());
    const lifespan = Math.max(25, endYear - startYear);

    const nextPx = focusRequest.zoomToWorks
      ? Math.max(WORKS_ZOOM_THRESHOLD * 3.4, Math.min(12, (viewportSize.width * 0.56) / lifespan))
      : Math.max(pxPerYear, 1.4);

    const centerYear =
      focusRequest.targetYear !== undefined
        ? focusRequest.targetYear
        : (startYear + endYear) / 2;

    pendingScrollIdRef.current = target.id;
    setPxPerYear(nextPx);
    setOriginYear(centerYear - viewportSize.width / (2 * nextPx));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest?.nonce]);

  const zoomAtPoint = useCallback(
    (factor: number, clientX?: number) => {
      const el = viewportRef.current;
      const rect = el?.getBoundingClientRect();
      const focalX =
        clientX !== undefined && rect ? clientX - rect.left : viewportSize.width / 2;

      setPxPerYear((prevPx) => {
        const nextPx = Math.max(MIN_PX_PER_YEAR, Math.min(MAX_PX_PER_YEAR, prevPx * factor));
        const focalYear = originYear + focalX / prevPx;
        setOriginYear(focalYear - focalX / nextPx);
        return nextPx;
      });
    },
    [originYear, viewportSize.width]
  );

  // Zone-based mouse wheel interaction (attached non-passively so preventDefault() never warns):
  // - Time axis area (top ruler): scroll down/up shrinks/expands the time axis
  // - Most right area: scroll down/up moves the page up/down
  // - Center area: scroll down/up moves the page right/left
  const handleWheel = useCallback(
    (e: WheelEvent) => {
      e.preventDefault();
      const el = viewportRef.current;
      const rect = el?.getBoundingClientRect();
      const localX = rect ? e.clientX - rect.left : viewportSize.width / 2;
      const localY = rect ? e.clientY - rect.top : RULER_HEIGHT + 100;

      if (e.ctrlKey || localY <= RULER_HEIGHT) {
        const zoomIntensity = e.ctrlKey ? 0.008 : 0.0024;
        const factor = Math.exp(-e.deltaY * zoomIntensity);
        zoomAtPoint(factor, e.clientX);
        return;
      }

      const rightZoneWidth = rect ? Math.min(100, Math.max(72, rect.width * 0.09)) : 84;
      if (rect && localX >= rect.width - rightZoneWidth) {
        const contentViewportH = Math.max(200, viewportSize.height - RULER_HEIGHT);
        const maxScroll = Math.max(0, laneMetrics.totalHeight - contentViewportH);
        setScrollY((prev) => Math.max(0, Math.min(maxScroll, prev + e.deltaY)));
        return;
      }

      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      setOriginYear((prev) => prev + delta / pxPerYear);
    },
    [laneMetrics.totalHeight, pxPerYear, viewportSize.height, viewportSize.width, zoomAtPoint]
  );

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [handleWheel]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('input')) return;
    justDraggedRef.current = false;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startOriginYear: originYear,
      startScrollY: scrollY,
      moved: false,
      startedOnBar: Boolean(target.closest('.phil-bar')),
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (!dragRef.current.moved) {
      if (Math.hypot(dx, dy) <= 5) return;
      dragRef.current.moved = true;
      setIsDragging(true);
      if (!e.currentTarget.hasPointerCapture(dragRef.current.pointerId)) {
        e.currentTarget.setPointerCapture(dragRef.current.pointerId);
      }
    }
    setOriginYear(dragRef.current.startOriginYear - dx / pxPerYear);
    const contentViewportH = Math.max(200, viewportSize.height - RULER_HEIGHT);
    const maxScroll = Math.max(0, laneMetrics.totalHeight - contentViewportH);
    setScrollY(Math.max(0, Math.min(maxScroll, dragRef.current.startScrollY - dy)));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const { moved: wasDrag, startedOnBar, pointerId } = dragRef.current;
    dragRef.current = null;
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(pointerId)) {
      e.currentTarget.releasePointerCapture(pointerId);
    }
    if (wasDrag) {
      justDraggedRef.current = true;
      setTimeout(() => {
        justDraggedRef.current = false;
      }, 0);
      return;
    }
    if (!startedOnBar) {
      onSelect(null);
    }
  };

  const zoomToPhilosopher = useCallback(
    (p: Philosopher) => {
      const startYear = p.liveFrom;
      const endYear = Math.max(startYear + 10, p.liveUntil ?? new Date().getFullYear());
      const lifespan = Math.max(25, endYear - startYear);
      const nextPx = Math.max(
        WORKS_ZOOM_THRESHOLD * 3.5,
        Math.min(12, (viewportSize.width * 0.54) / lifespan)
      );
      const centerYear = (startYear + endYear) / 2;
      pendingScrollIdRef.current = p.id;
      setPxPerYear(nextPx);
      setOriginYear(centerYear - viewportSize.width / (2 * nextPx));
    },
    [viewportSize.width]
  );

  const jumpToEra = (startYear: number, endYear: number) => {
    const span = Math.max(60, endYear - startYear);
    const nextPx = Math.max(
      MIN_PX_PER_YEAR,
      Math.min(MAX_PX_PER_YEAR, (Math.max(300, viewportSize.width) - 80) / span)
    );
    setPxPerYear(nextPx);
    setOriginYear(startYear - 40 / nextPx);
    setScrollY(0);
  };

  const safeWidth = Math.max(320, viewportSize.width);
  const visibleStartYear = originYear - 80 / pxPerYear;
  const visibleEndYear = originYear + (safeWidth + 80) / pxPerYear;
  const ticks = useMemo(
    () => generateAxisTicks(visibleStartYear, visibleEndYear, pxPerYear),
    [visibleStartYear, visibleEndYear, pxPerYear]
  );

  // Compute inheritance edges and related sets
  const { edges, incomingIds, outgoingIds } = useMemo(() => {
    const edgeList: Array<{
      id: string;
      fromId: string;
      toId: string;
      fromName: string;
      toName: string;
      description: string;
      kind: 'incoming' | 'outgoing' | 'ambient';
    }> = [];

    const inc = new Set<string>();
    const out = new Set<string>();

    for (const p of philosophers) {
      for (const inh of p.inheritances) {
        if (!inh.fromId || !placementById.has(inh.fromId) || !placementById.has(p.id)) continue;
        let kind: 'incoming' | 'outgoing' | 'ambient' = 'ambient';
        if (selectedId) {
          if (p.id === selectedId) {
            kind = 'incoming';
            inc.add(inh.fromId);
          } else if (inh.fromId === selectedId) {
            kind = 'outgoing';
            out.add(p.id);
          }
        }
        edgeList.push({
          id: `${inh.fromId}->${p.id}:${inh.id}`,
          fromId: inh.fromId,
          toId: p.id,
          fromName: inh.fromName,
          toName: p.name,
          description: inh.description,
          kind,
        });
      }
    }

    edgeList.sort((a, b) => (a.kind === 'ambient' ? 0 : 1) - (b.kind === 'ambient' ? 0 : 1));
    return { edges: edgeList, incomingIds: inc, outgoingIds: out };
  }, [philosophers, placementById, selectedId]);

  const selectedPhilosopher = useMemo(
    () => (selectedId ? philosophers.find((p) => p.id === selectedId) ?? null : null),
    [philosophers, selectedId]
  );

  const isZoomedIn = pxPerYear >= WORKS_ZOOM_THRESHOLD;
  const worksDetailActive = worksLayoutById.size > 0;
  const showDatesExternally = pxPerYear >= 0.85;

  return (
    <div className="timeline-area">
      {/* Dedicated sleek status ribbon above the timeline — never occludes bars */}
      <div className="timeline-subbar">
        {selectedPhilosopher ? (
          <div className="subbar-content">
            <span className="subbar-text">
              <span className={`dot ${selectedPhilosopher.gender}`} />
              <strong>{selectedPhilosopher.name}</strong>
              <span className="form-hint tabular-nums">{formatLifespan(selectedPhilosopher)}</span>
              <span className="subbar-sep">·</span>
              <span style={{ color: 'var(--inh-incoming)', fontWeight: 600 }}>
                {incomingIds.size} inherited
              </span>
              <span className="subbar-sep">·</span>
              <span style={{ color: 'var(--inh-outgoing)', fontWeight: 600 }}>
                {outgoingIds.size} influenced
              </span>
            </span>
            {isZoomedLineage && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ height: 26, padding: '0 9px', fontSize: 11.5 }}
                onClick={onExitZoomLineage}
              >
                <X size={12} />
                Show All ({allPhilosophers.length})
              </button>
            )}
          </div>
        ) : (
          <div className="subbar-content">
            <span className="subbar-text">
              <Sparkles size={13} />
              Scroll on time axis to zoom · Center to pan left/right · Right edge to scroll up/down · Click any bar for inheritances &amp; works
            </span>
          </div>
        )}
      </div>

      <div
        ref={viewportRef}
        className={`timeline-viewport ${isDragging ? 'dragging' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {/* Era background bands & vertical gridlines */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            overflow: 'hidden',
          }}
        >
          {HISTORICAL_ERAS.map((era) => {
            const x1 = yearToX(era.startYear);
            const x2 = yearToX(era.endYear);
            if (x2 < -40 || x1 > safeWidth + 40) return null;
            return (
              <div
                key={era.id}
                style={{
                  position: 'absolute',
                  left: x1,
                  width: Math.max(0, x2 - x1),
                  top: 0,
                  bottom: 0,
                  background: era.tint,
                  borderRight: '1px solid rgba(150, 140, 120, 0.14)',
                }}
              />
            );
          })}

          {ticks.map((tick) => {
            const x = yearToX(tick.year);
            if (x < -10 || x > safeWidth + 10) return null;
            return (
              <div
                key={`grid-${tick.year}`}
                style={{
                  position: 'absolute',
                  left: x,
                  top: RULER_HEIGHT,
                  bottom: 0,
                  width: 1,
                  background: tick.major
                    ? 'rgba(130, 120, 102, 0.16)'
                    : 'rgba(130, 120, 102, 0.07)',
                }}
              />
            );
          })}
        </div>

        {/* Sticky Top Time Axis Ruler */}
        <div className="timeline-ruler">
          {HISTORICAL_ERAS.map((era) => {
            const x1 = yearToX(era.startYear);
            const x2 = yearToX(era.endYear);
            const visibleLeft = Math.max(8, x1 + 6);
            if (x2 < 40 || x1 > safeWidth - 20 || x2 - visibleLeft < 52) return null;
            return (
              <div key={`era-${era.id}`} className="era-label" style={{ left: visibleLeft }}>
                {x2 - visibleLeft > 140 ? era.label : era.shortLabel}
              </div>
            );
          })}

          {ticks.map((tick) => {
            const x = yearToX(tick.year);
            if (x < 26 || x > safeWidth - 26) return null;
            return (
              <div key={`tick-${tick.year}`} className="ruler-tick" style={{ left: x }}>
                {tick.major && (
                  <span className="ruler-tick-label tabular-nums">
                    {formatYear(tick.year, false, tick.year > 0 && tick.year < 500)}
                  </span>
                )}
                <div className={`ruler-tick-mark ${tick.major ? '' : 'minor'}`} />
              </div>
            );
          })}
        </div>

        {/* Clipped content area strictly below the time axis ruler (prevents axis occlusion) */}
        <div
          className="timeline-body"
          style={{
            position: 'absolute',
            top: RULER_HEIGHT,
            left: 0,
            right: 0,
            bottom: 0,
            overflow: 'hidden',
          }}
        >
          {/* Main Scrollable Layer */}
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: laneMetrics.totalHeight,
              transform: `translateY(${-scrollY}px)`,
              willChange: 'transform',
            }}
          >
          {/* SVG Inheritance Arcs Layer */}
          <svg
            width={safeWidth}
            height={laneMetrics.totalHeight}
            style={{
              position: 'absolute',
              inset: 0,
              overflow: 'visible',
              pointerEvents: 'none',
              zIndex: 4,
            }}
          >
            <defs>
              <marker
                id="arrow-incoming"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6.5"
                markerHeight="6.5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#d97706" />
              </marker>
              <marker
                id="arrow-outgoing"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6.5"
                markerHeight="6.5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#0d9488" />
              </marker>
              <marker
                id="arrow-ambient"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="rgba(100,116,139,0.45)" />
              </marker>
            </defs>

            {edges.map((edge) => {
              const fromEntry = placementById.get(edge.fromId);
              const toEntry = placementById.get(edge.toId);
              if (!fromEntry || !toEntry) return null;

              const fromX = yearToX(fromEntry.placement.endYear);
              const fromY = fromEntry.top + Math.min(12, fromEntry.height / 2);
              const toX = yearToX(toEntry.placement.startYear);
              const toY = toEntry.top + Math.min(12, toEntry.height / 2);

              if (Math.max(fromX, toX) < -200 || Math.min(fromX, toX) > safeWidth + 200) {
                return null;
              }

              const dx = toX - fromX;
              const ctrlOffset = Math.max(44, Math.min(210, Math.abs(dx) * 0.42));
              const verticalCurveLift =
                Math.abs(toY - fromY) < 16 ? (fromY < 48 ? 34 : -38) : 0;
              const pathD = `M ${fromX} ${fromY} C ${fromX + ctrlOffset} ${fromY + verticalCurveLift}, ${
                toX - ctrlOffset
              } ${toY + verticalCurveLift}, ${toX} ${toY}`;

              const isHighlighted = edge.kind !== 'ambient';
              const stroke =
                edge.kind === 'incoming'
                  ? '#d97706'
                  : edge.kind === 'outgoing'
                  ? '#0d9488'
                  : 'rgba(100, 116, 139, 0.22)';

              const opacity = selectedId ? (isHighlighted ? 0.94 : 0.06) : 0.2;
              const strokeWidth = isHighlighted ? 2.5 : 1.15;
              const markerEnd =
                edge.kind === 'incoming'
                  ? 'url(#arrow-incoming)'
                  : edge.kind === 'outgoing'
                  ? 'url(#arrow-outgoing)'
                  : 'url(#arrow-ambient)';

              const midX = (fromX + toX) / 2;
              const midY = (fromY + toY) / 2 + verticalCurveLift * 0.72;

              return (
                <g key={edge.id}>
                  {isHighlighted && (
                    <path
                      d={pathD}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={16}
                      style={{ pointerEvents: 'stroke', cursor: 'help' }}
                      onMouseEnter={(ev) =>
                        setHoveredArc({
                          fromName: edge.fromName,
                          toName: edge.toName,
                          description: edge.description,
                          kind: edge.kind as 'incoming' | 'outgoing',
                          x: ev.clientX,
                          y: ev.clientY,
                        })
                      }
                      onMouseMove={(ev) =>
                        setHoveredArc((prev) =>
                          prev ? { ...prev, x: ev.clientX, y: ev.clientY } : null
                        )
                      }
                      onMouseLeave={() => setHoveredArc(null)}
                    />
                  )}
                  <path
                    d={pathD}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={strokeWidth}
                    strokeDasharray={edge.kind === 'outgoing' ? '6 3' : undefined}
                    opacity={opacity}
                    markerEnd={markerEnd}
                    style={{ transition: 'opacity 0.2s ease' }}
                  />
                  {isHighlighted && midX > 20 && midX < safeWidth - 20 && (
                    <g
                      transform={`translate(${midX}, ${midY})`}
                      style={{ pointerEvents: 'auto', cursor: 'help' }}
                      onMouseEnter={(ev) =>
                        setHoveredArc({
                          fromName: edge.fromName,
                          toName: edge.toName,
                          description: edge.description,
                          kind: edge.kind as 'incoming' | 'outgoing',
                          x: ev.clientX,
                          y: ev.clientY,
                        })
                      }
                      onMouseLeave={() => setHoveredArc(null)}
                    >
                      <circle
                        r={8}
                        fill={edge.kind === 'incoming' ? '#fffbeb' : '#f0fdfa'}
                        stroke={stroke}
                        strokeWidth={1.8}
                      />
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={10}
                        fontWeight={700}
                        fill={stroke}
                      >
                        i
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Philosopher Lifespan Bars */}
          {placements.map((pl) => {
            const p = pl.philosopher;
            const left = yearToX(pl.startYear);
            const rawWidth = (pl.endYear - pl.startYear) * pxPerYear;
            const width = Math.max(18, rawWidth);

            if (left + width < -320 || left > safeWidth + 260) {
              return null;
            }

            const top = laneMetrics.tops[pl.lane];
            const worksLayout = worksLayoutById.get(p.id);
            const isExpanded = Boolean(worksLayout);
            const barHeight = isExpanded
              ? laneMetrics.heights[pl.lane] - 4
              : COMPACT_LANE_HEIGHT - 4;
            const isSelected = selectedId === p.id;
            const isIncoming = incomingIds.has(p.id);
            const isOutgoing = outgoingIds.has(p.id);
            const isDimmed = Boolean(selectedId && !isSelected && !isIncoming && !isOutgoing);

            const fitsInside = width >= 150;

            return (
              <div
                key={p.id}
                className={[
                  'phil-bar',
                  `gender-${p.gender}`,
                  isExpanded ? 'expanded' : '',
                  isSelected ? 'selected' : '',
                  isIncoming ? 'related-incoming' : '',
                  isOutgoing ? 'related-outgoing' : '',
                  isDimmed ? 'dimmed' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={{
                  left,
                  top,
                  width,
                  height: barHeight,
                }}
                title={`${p.name} (${formatLifespan(p)}) — ${p.works.length} works`}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelect(p.id);
                  }
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (justDraggedRef.current) return;
                  onSelect(p.id);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (justDraggedRef.current) return;
                  onSelect(p.id);
                  zoomToPhilosopher(p);
                }}
              >
                <div className="phil-bar-accent" />

                <div className="phil-bar-header">
                  {fitsInside ? (
                    <div className="phil-bar-identity" style={{ overflow: 'hidden', maxWidth: '100%' }}>
                      {isIncoming && <span className="inline-rel-dot incoming" title="Inherited from" />}
                      {isOutgoing && <span className="inline-rel-dot outgoing" title="Influenced" />}
                      <span
                        className="phil-bar-name"
                        style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}
                      >
                        {p.name}
                      </span>
                      {width >= 210 && (
                        <span className="phil-bar-dates tabular-nums">{formatLifespan(p)}</span>
                      )}
                    </div>
                  ) : (
                    <div className="phil-bar-external-label">
                      {isIncoming && <span className="inline-rel-dot incoming" title="Inherited from" />}
                      {isOutgoing && <span className="inline-rel-dot outgoing" title="Influenced" />}
                      <span className="phil-bar-name">{p.name}</span>
                      {(showDatesExternally || isSelected || isIncoming || isOutgoing) && (
                        <span className="phil-bar-dates tabular-nums">{formatLifespan(p)}</span>
                      )}
                    </div>
                  )}
                </div>

                {/* Zoomed-in mode: clustered/staggered works anchored to publication years */}
                {isExpanded && worksLayout && (
                  <div className="phil-works-stage">
                    {worksLayout.items.map((item) => {
                      const topOffset = 8 + item.row * WORK_ROW_HEIGHT;
                      const isCluster = item.works.length > 1;
                      const singleWork = item.works[0];
                      return (
                        <div
                          key={item.id}
                          className={`phil-work-pin ${item.alignRight ? 'align-right' : ''}`}
                          style={{ left: item.anchorPx, top: topOffset }}
                          title={
                            isCluster
                              ? item.works
                                  .map((w) => `${formatYear(w.year, w.approximate)} — ${w.title}`)
                                  .join('\n')
                              : `${formatYear(singleWork.year, singleWork.approximate)} — ${singleWork.title}`
                          }
                          onMouseEnter={(ev) => {
                            if (!isCluster) return;
                            setHoveredCluster({
                              works: item.works,
                              yearRangeLabel: item.yearRangeLabel,
                              spansMultipleYears: item.spansMultipleYears,
                              x: ev.clientX,
                              y: ev.clientY,
                            });
                          }}
                          onMouseMove={(ev) => {
                            if (!isCluster) return;
                            setHoveredCluster((prev) =>
                              prev ? { ...prev, x: ev.clientX, y: ev.clientY } : null
                            );
                          }}
                          onMouseLeave={() => {
                            if (isCluster) setHoveredCluster(null);
                          }}
                        >
                          <div
                            className="phil-work-stem"
                            style={{ height: topOffset + 2, top: -topOffset }}
                          />
                          <div className={`phil-work-chip ${isCluster ? 'clustered' : ''}`}>
                            <span className="phil-work-year tabular-nums">
                              {item.yearRangeLabel}
                            </span>
                            {isCluster ? (
                              <span className="phil-work-cluster-badge">
                                {item.works.length} works
                              </span>
                            ) : (
                              <span className="phil-work-title">{singleWork.title}</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
          </div>
          {/* Right-edge vertical scroll zone indicator (non-blocking) */}
          {(() => {
            const contentViewportH = Math.max(200, viewportSize.height - RULER_HEIGHT);
            const maxScroll = Math.max(0, laneMetrics.totalHeight - contentViewportH);
            const rightZoneWidth = Math.min(100, Math.max(72, safeWidth * 0.09));
            const thumbH =
              maxScroll > 0
                ? Math.max(32, (contentViewportH / laneMetrics.totalHeight) * (contentViewportH - 16))
                : 0;
            const thumbTop =
              maxScroll > 0
                ? 8 + (scrollY / maxScroll) * (contentViewportH - 16 - thumbH)
                : 8;
            return (
              <div
                className="right-scroll-zone-indicator"
                style={{ width: rightZoneWidth, top: 0 }}
                aria-hidden="true"
              >
                {maxScroll > 0 && (
                  <div className="right-scroll-thumb" style={{ height: thumbH, top: thumbTop }} />
                )}
              </div>
            );
          })()}
        </div>
      </div>

      {/* Hover Tooltip for Clustered Works */}
      {hoveredCluster && (
        <div
          className="arc-tooltip work-cluster-popover"
          style={{
            left: Math.min(window.innerWidth - 340, hoveredCluster.x + 14),
            top: Math.max(12, hoveredCluster.y - 16),
          }}
        >
          <div className="arc-tooltip-header">
            <span>
              {hoveredCluster.yearRangeLabel} · {hoveredCluster.works.length} works
            </span>
          </div>
          <ul className="work-cluster-list">
            {hoveredCluster.works.map((w) => (
              <li key={w.id}>
                <strong className="tabular-nums">{formatYear(w.year, w.approximate)}</strong> —{' '}
                <em>{w.title}</em>
              </li>
            ))}
          </ul>
          {hoveredCluster.spansMultipleYears && (
            <div className="work-cluster-hint">Scroll up on the time axis to separate</div>
          )}
        </div>
      )}

      {/* Hover Tooltip for Inheritance Arcs */}
      {hoveredArc && (
        <div
          className="arc-tooltip"
          style={{
            left: Math.min(window.innerWidth - 340, hoveredArc.x + 14),
            top: Math.max(12, hoveredArc.y - 16),
          }}
        >
          <div className="arc-tooltip-header">
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 99,
                background: hoveredArc.kind === 'incoming' ? '#f59e0b' : '#2dd4bf',
                display: 'inline-block',
              }}
            />
            <span>
              {hoveredArc.fromName} → {hoveredArc.toName}
            </span>
          </div>
          <div>{hoveredArc.description || 'No description yet — edit in the inspector panel.'}</div>
        </div>
      )}

      {/* Bottom Era Jump, Legend, and Zoom Footer */}
      <div className="timeline-footer">
        <div className="era-nav">
          <button type="button" className="era-btn" onClick={fitAll} title="Fit full timeline">
            Fit All
          </button>
          {HISTORICAL_ERAS.map((era) => (
            <button
              key={era.id}
              type="button"
              className="era-btn"
              onClick={() => jumpToEra(era.startYear, era.endYear)}
            >
              {era.shortLabel}
            </button>
          ))}
        </div>

        <div className="legend-strip">
          <span className="legend-item">
            <span className="dot male" /> Male
          </span>
          <span className="legend-item">
            <span className="dot female" /> Female
          </span>
          <span className="legend-item">
            <span className="dot unknown" /> Unknown/Other
          </span>
          <span className="legend-item">
            <span className="dot" style={{ background: 'var(--inh-incoming)' }} /> Inherited from
          </span>
          <span className="legend-item">
            <span className="dot" style={{ background: 'var(--inh-outgoing)' }} /> Influenced
          </span>
        </div>

        <div className="zoom-controls">
          <span className={`zoom-badge ${worksDetailActive ? 'works-active' : ''}`}>
            {worksDetailActive
              ? 'Works Visible'
              : isZoomedIn
              ? 'Click Item for Works'
              : 'Overview'}
          </span>
          <button
            type="button"
            className="btn btn-sm btn-icon"
            onClick={() => zoomAtPoint(0.72)}
            title="Zoom out"
          >
            <Minus size={14} />
          </button>
          <input
            type="range"
            className="zoom-slider"
            min={0}
            max={100}
            step={0.5}
            value={pxPerYearToSlider(pxPerYear)}
            onChange={(e) => {
              const targetPx = sliderToPxPerYear(Number(e.target.value));
              zoomAtPoint(targetPx / pxPerYear);
            }}
            aria-label="Timeline zoom level"
          />
          <button
            type="button"
            className="btn btn-sm btn-icon"
            onClick={() => zoomAtPoint(1.38)}
            title="Zoom in (reveals works)"
          >
            <Plus size={14} />
          </button>
          <button
            type="button"
            className="btn btn-sm btn-icon"
            onClick={fitAll}
            title="Fit entire timeline"
          >
            <Maximize2 size={13} />
          </button>
        </div>
      </div>
    </div>
  );
};
