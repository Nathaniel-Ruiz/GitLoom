import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  CircleDot,
  Cloud,
  GitBranch,
  GitCommitHorizontal,
  Laptop,
  Tag,
} from "lucide-react";
import { formatRelativeTime } from "../../shared/ipc";
import type {
  CommitGraph,
  CommitRef,
  CommitSummary,
  GraphRow,
} from "../../shared/types";

const LANE_COLORS = [
  "#22d3ee", // cyan
  "#3b82f6", // blue
  "#a855f7", // purple
  "#ec4899", // pink
  "#f97316", // orange
  "#eab308", // amber
  "#22c55e", // emerald
  "#ef4444", // red
];

const ROW_HEIGHT = 34;
const OVERSCAN = 12;
const LANE_WIDTH = 24;
const GRAPH_PAD = 18;
const NODE_RADIUS = 10;
const CORNER_RADIUS = 8;
const REFS_COL_WIDTH = 196;
const MAX_VISIBLE_GRAPH_WIDTH = 240;

function laneColor(index: number): string {
  return LANE_COLORS[index % LANE_COLORS.length];
}

function laneX(lane: number): number {
  return GRAPH_PAD + lane * LANE_WIDTH;
}

function getAuthorInitials(name: string): string {
  const parts = name
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

interface RefSummary {
  primary: CommitRef;
  hasLocal: boolean;
  hasRemote: boolean;
  extraCount: number;
  tooltip: string;
}

function summarizeRefs(refs: CommitRef[]): RefSummary | null {
  if (refs.length === 0) return null;
  const primary = refs[0];
  const hasLocal = primary.kind === "localBranch";
  let hasRemote = primary.kind === "remoteBranch";
  let consumed = 1;

  if (primary.kind === "localBranch") {
    const matchingRemote = refs.find(
      (r) =>
        r.kind === "remoteBranch" &&
        (r.name === `origin/${primary.name}` || r.name.endsWith(`/${primary.name}`))
    );
    if (matchingRemote) {
      hasRemote = true;
      consumed += 1;
    }
  }

  return {
    primary,
    hasLocal,
    hasRemote,
    extraCount: Math.max(0, refs.length - consumed),
    tooltip: refs.map((r) => r.name).join(", "),
  };
}

function LeftRefCell({
  refs,
  color,
  isHeadRow,
}: {
  refs: CommitRef[];
  color: string;
  isHeadRow: boolean;
}) {
  const summary = summarizeRefs(refs);

  return (
    <div
      style={{ width: REFS_COL_WIDTH }}
      className="flex h-full shrink-0 items-center pl-2.5 pr-0"
    >
      {summary ? (
        <div className="flex min-w-0 flex-1 items-center gap-1" title={summary.tooltip}>
          <span
            style={{
              backgroundColor: `color-mix(in oklab, ${color} ${isHeadRow ? "24%" : "16%"}, var(--surface-0))`,
              borderColor: `color-mix(in oklab, ${color} ${isHeadRow ? "62%" : "42%"}, transparent)`,
              color: "var(--text-primary)",
            }}
            className="inline-flex max-w-[146px] shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] leading-none font-medium"
          >
            {summary.primary.isHead && (
              <Check className="h-3 w-3 shrink-0" style={{ color }} />
            )}
            <span className="truncate">{summary.primary.name}</span>
            {summary.primary.kind === "tag" ? (
              <Tag className="h-2.5 w-2.5 shrink-0 opacity-80" />
            ) : (
              <span className="ml-0.5 flex shrink-0 items-center gap-0.5 opacity-80">
                {summary.hasLocal && <Laptop className="h-2.5 w-2.5" />}
                {summary.hasRemote && <Cloud className="h-2.5 w-2.5" />}
                {!summary.hasLocal && !summary.hasRemote && (
                  <GitBranch className="h-2.5 w-2.5" />
                )}
              </span>
            )}
          </span>

          {summary.extraCount > 0 && (
            <span
              style={{
                backgroundColor: `color-mix(in oklab, ${color} 16%, var(--surface-0))`,
                borderColor: `color-mix(in oklab, ${color} 42%, transparent)`,
                color: "var(--text-primary)",
              }}
              className="shrink-0 rounded border px-1 py-0.5 text-[10px] leading-none font-semibold"
            >
              +{summary.extraCount}
            </span>
          )}

          {/* Horizontal connector line continuing into the SVG */}
          <span
            aria-hidden="true"
            style={{
              backgroundColor: color,
              opacity: isHeadRow ? 0.9 : 0.4,
            }}
            className="h-[2px] min-w-[6px] flex-1"
          />
        </div>
      ) : null}
    </div>
  );
}

function buildElbowPath(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  verticalFirst: boolean
): string {
  if (fromX === toX) {
    return `M ${fromX} ${fromY} L ${toX} ${toY}`;
  }
  const dx = toX - fromX;
  const dy = toY - fromY;
  const dirX = Math.sign(dx);
  const dirY = Math.sign(dy);
  const r = Math.min(CORNER_RADIUS, Math.abs(dx) / 2, Math.abs(dy) / 2);

  if (verticalFirst) {
    const cornerY = toY - dirY * r;
    const afterX = fromX + dirX * r;
    return `M ${fromX} ${fromY} L ${fromX} ${cornerY} Q ${fromX} ${toY} ${afterX} ${toY} L ${toX} ${toY}`;
  }

  const cornerX = toX - dirX * r;
  const afterY = fromY + dirY * r;
  return `M ${fromX} ${fromY} L ${cornerX} ${fromY} Q ${toX} ${fromY} ${toX} ${afterY} L ${toX} ${toY}`;
}

function RowGraphSvg({
  row,
  fullGraphWidth,
  visibleGraphWidth,
  graphScrollLeft,
  isHeadRow,
}: {
  row: GraphRow;
  fullGraphWidth: number;
  visibleGraphWidth: number;
  graphScrollLeft: number;
  isHeadRow: boolean;
}) {
  const midY = ROW_HEIGHT / 2;
  const cx = laneX(row.lane);
  const nodeColor = laneColor(row.colorIndex);
  const initials = getAuthorInitials(row.commit.authorName);
  const isMerge = row.commit.parents.length > 1;
  const hasRefs = row.commit.refs.length > 0;

  return (
    <div
      style={{ width: visibleGraphWidth, height: ROW_HEIGHT }}
      className="shrink-0 overflow-hidden"
    >
      <svg
        width={fullGraphWidth}
        height={ROW_HEIGHT}
        style={{
          transform: graphScrollLeft > 0 ? `translateX(-${graphScrollLeft}px)` : undefined,
        }}
        className="block overflow-visible"
        aria-hidden="true"
      >
        {/* Horizontal guide line from left ref badge into commit node */}
        {hasRefs && cx > NODE_RADIUS && (
          <line
            x1={0}
            y1={midY}
            x2={cx - NODE_RADIUS}
            y2={midY}
            stroke={nodeColor}
            strokeWidth={2}
            strokeOpacity={isHeadRow ? 0.9 : 0.4}
          />
        )}

        {/* Pass-through, merge-in, and to-parent edges */}
        {row.edges.map((edge, i) => {
          const x1 = laneX(edge.fromLane);
          const x2 = laneX(edge.toLane);
          const stroke = laneColor(edge.colorIndex);

          if (edge.kind === "passThrough") {
            return (
              <line
                key={i}
                x1={x1}
                y1={0}
                x2={x2}
                y2={ROW_HEIGHT}
                stroke={stroke}
                strokeWidth={2}
                strokeOpacity={0.85}
              />
            );
          }

          if (edge.kind === "mergeIn") {
            return (
              <path
                key={i}
                d={buildElbowPath(x1, 0, x2, midY, true)}
                fill="none"
                stroke={stroke}
                strokeWidth={2}
                strokeOpacity={0.9}
              />
            );
          }

          return (
            <path
              key={i}
              d={buildElbowPath(x1, midY, x2, ROW_HEIGHT, false)}
              fill="none"
              stroke={stroke}
              strokeWidth={2}
              strokeOpacity={0.9}
            />
          );
        })}

        {/* Incoming vertical connector from upper row into commit node */}
        {row.hasIncoming && (
          <line
            x1={cx}
            y1={0}
            x2={cx}
            y2={midY}
            stroke={nodeColor}
            strokeWidth={2}
            strokeOpacity={0.95}
          />
        )}

        {/* Surface-matched halo so crossing lines stay crisp around the avatar */}
        <circle cx={cx} cy={midY} r={NODE_RADIUS + 1.5} fill="var(--surface-0)" />

        {/* Author-initial circular avatar node */}
        <circle
          cx={cx}
          cy={midY}
          r={NODE_RADIUS}
          fill={nodeColor}
          stroke={isMerge ? "var(--text-primary)" : nodeColor}
          strokeWidth={isMerge ? 1.5 : 0}
        />
        <text
          x={cx}
          y={midY}
          textAnchor="middle"
          dominantBaseline="central"
          fill="#071018"
          fontSize={initials.length > 1 ? 8.5 : 9.5}
          fontWeight={700}
          className="select-none"
        >
          {initials}
        </text>
      </svg>
    </div>
  );
}

interface CommitGraphViewProps {
  graph: CommitGraph;
  selectedOid: string | null;
  workingTreeSelected: boolean;
  pendingCount: number;
  searchQuery: string;
  onSelectCommit: (oid: string) => void;
  onSelectWorkingTree: () => void;
  onCommitContextMenu?: (commit: CommitSummary, x: number, y: number) => void;
}

export function CommitGraphView({
  graph,
  selectedOid,
  workingTreeSelected,
  pendingCount,
  searchQuery,
  onSelectCommit,
  onSelectWorkingTree,
  onCommitContextMenu,
}: CommitGraphViewProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const hScrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(600);
  const [graphScrollLeft, setGraphScrollLeft] = useState(0);

  const fullGraphWidth = Math.max(
    64,
    GRAPH_PAD * 2 + Math.max(1, graph.maxLanes - 1) * LANE_WIDTH
  );
  const visibleGraphWidth = Math.min(fullGraphWidth, MAX_VISIBLE_GRAPH_WIDTH);
  const needsHorizontalScroll = fullGraphWidth > visibleGraphWidth;
  const maxHorizontalScroll = Math.max(0, fullGraphWidth - visibleGraphWidth);

  const visibleRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return graph.rows;
    return graph.rows.filter(
      (r) =>
        r.commit.messageSummary.toLowerCase().includes(query) ||
        r.commit.authorName.toLowerCase().includes(query) ||
        r.commit.shortOid.toLowerCase().includes(query) ||
        r.commit.refs.some((ref) => ref.name.toLowerCase().includes(query))
    );
  }, [graph.rows, searchQuery]);

  // Measure viewport height dynamically for virtual scrolling
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    setViewportHeight(el.clientHeight || 600);
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.height > 0) {
          setViewportHeight(entry.contentRect.height);
        }
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Reset vertical scroll when filter changes so results start at the top
  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
    setScrollTop(0);
  }, [searchQuery]);

  // Clamp horizontal scroll when repo/lanes shrink
  useEffect(() => {
    setGraphScrollLeft((prev) => Math.min(prev, maxHorizontalScroll));
    if (hScrollRef.current && hScrollRef.current.scrollLeft > maxHorizontalScroll) {
      hScrollRef.current.scrollLeft = maxHorizontalScroll;
    }
  }, [maxHorizontalScroll]);

  const totalListHeight = visibleRows.length * ROW_HEIGHT;
  // Subtract WIP row height when computing visible commit indices
  const commitScrollTop = Math.max(0, scrollTop - ROW_HEIGHT);
  const startIndex = Math.max(0, Math.floor(commitScrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(viewportHeight / ROW_HEIGHT) + OVERSCAN * 2;
  const endIndex = Math.min(visibleRows.length, startIndex + visibleCount);
  const windowRows = visibleRows.slice(startIndex, endIndex);
  const offsetY = startIndex * ROW_HEIGHT;

  const handleHorizontalWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!needsHorizontalScroll) return;
    const delta = Math.abs(e.deltaX) > 0 ? e.deltaX : e.shiftKey ? e.deltaY : 0;
    if (delta === 0) return;
    const next = Math.max(0, Math.min(maxHorizontalScroll, graphScrollLeft + delta));
    setGraphScrollLeft(next);
    if (hScrollRef.current) {
      hScrollRef.current.scrollLeft = next;
    }
  };

  return (
    <div
      className="flex h-full min-w-0 flex-1 flex-col bg-surface-0"
      onWheel={handleHorizontalWheel}
    >
      {/* Column Header */}
      <div className="flex h-8 shrink-0 items-center border-b border-border-subtle bg-surface-1 text-[11px] font-semibold uppercase tracking-wider text-tx-muted">
        <div style={{ width: REFS_COL_WIDTH }} className="shrink-0 px-3">
          Branch / Tag
        </div>
        <div style={{ width: visibleGraphWidth }} className="shrink-0 px-2">
          Graph
        </div>
        <div className="min-w-0 flex-1 px-3">Commit</div>
        <div className="hidden w-20 shrink-0 px-2 text-right sm:block">When</div>
        <div className="w-16 shrink-0 pr-3 text-right">SHA</div>
      </div>

      {/* Vertically Virtualized Scroll Container */}
      <div
        ref={scrollContainerRef}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        className="flex-1 overflow-y-auto"
      >
        {/* WIP / Working Tree Row */}
        <button
          type="button"
          onClick={onSelectWorkingTree}
          style={{ height: ROW_HEIGHT }}
          className={`flex w-full items-center border-b border-row-divider text-left text-xs transition-colors ${
            workingTreeSelected
              ? "bg-[var(--accent-emerald-bg)] font-medium text-tx-primary"
              : "text-tx-secondary hover:bg-surface-hover"
          }`}
        >
          <div
            style={{ width: REFS_COL_WIDTH }}
            className="flex h-full shrink-0 items-center pl-2.5"
          >
            <span className="inline-flex items-center gap-1 rounded border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-amber-fg)]">
              WIP
            </span>
          </div>
          <div
            style={{ width: visibleGraphWidth, height: ROW_HEIGHT }}
            className="shrink-0 overflow-hidden"
          >
            <svg
              width={fullGraphWidth}
              height={ROW_HEIGHT}
              style={{
                transform:
                  graphScrollLeft > 0 ? `translateX(-${graphScrollLeft}px)` : undefined,
              }}
              aria-hidden="true"
            >
              {pendingCount > 0 && graph.rows.length > 0 && (
                <line
                  x1={laneX(0)}
                  y1={ROW_HEIGHT / 2 + 8}
                  x2={laneX(0)}
                  y2={ROW_HEIGHT}
                  stroke="#fbbf24"
                  strokeWidth={2}
                  strokeDasharray="3 2"
                  strokeOpacity={0.7}
                />
              )}
              <foreignObject
                x={laneX(0) - 9}
                y={ROW_HEIGHT / 2 - 9}
                width={18}
                height={18}
              >
                <div className="flex h-full w-full items-center justify-center">
                  <CircleDot
                    className={`h-4 w-4 ${
                      pendingCount > 0
                        ? "text-[var(--accent-amber-fg)]"
                        : "text-tx-dim"
                    }`}
                  />
                </div>
              </foreignObject>
            </svg>
          </div>
          <span
            aria-hidden="true"
            className="w-[3px] shrink-0 self-stretch bg-amber-400/70"
          />
          <div className="min-w-0 flex-1 truncate px-3 italic">
            {pendingCount > 0
              ? `Working Tree — ${pendingCount} uncommitted ${
                  pendingCount === 1 ? "change" : "changes"
                }`
              : "Working Tree — clean"}
          </div>
          <div className="w-16 shrink-0 pr-3 text-right font-mono-code text-[11px] text-tx-dim">
            WIP
          </div>
        </button>

        {/* Virtualized Commit Rows */}
        {visibleRows.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-xs text-tx-dim">
            <GitCommitHorizontal className="mb-2 h-6 w-6 opacity-50" />
            {graph.rows.length === 0
              ? "No commits yet in this repository."
              : "No commits match your filter."}
          </div>
        ) : (
          <div style={{ height: totalListHeight, position: "relative" }}>
            <div
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                transform: `translateY(${offsetY}px)`,
              }}
            >
              {windowRows.map((row) => {
                const isSelected = !workingTreeSelected && selectedOid === row.commit.oid;
                const isHeadRow = row.commit.refs.some((r) => r.isHead);
                const color = laneColor(row.colorIndex);
                const rowBg = isSelected
                  ? `color-mix(in oklab, ${color} 20%, var(--surface-0))`
                  : isHeadRow
                    ? `color-mix(in oklab, ${color} 11%, var(--surface-0))`
                    : undefined;

                return (
                  <button
                    key={row.commit.oid}
                    type="button"
                    onClick={() => onSelectCommit(row.commit.oid)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onCommitContextMenu?.(row.commit, e.clientX, e.clientY);
                    }}
                    style={{ height: ROW_HEIGHT, backgroundColor: rowBg }}
                    className={`flex w-full items-center border-b border-row-divider text-left text-xs transition-colors ${
                      isSelected
                        ? "font-medium text-tx-primary"
                        : "text-tx-secondary hover:bg-surface-hover"
                    }`}
                  >
                    <LeftRefCell
                      refs={row.commit.refs}
                      color={color}
                      isHeadRow={isHeadRow}
                    />

                    <RowGraphSvg
                      row={row}
                      fullGraphWidth={fullGraphWidth}
                      visibleGraphWidth={visibleGraphWidth}
                      graphScrollLeft={graphScrollLeft}
                      isHeadRow={isHeadRow}
                    />

                    {/* Vertical lane-color accent bar separating graph and commit description */}
                    <span
                      aria-hidden="true"
                      style={{
                        backgroundColor: color,
                        opacity: isSelected || isHeadRow ? 0.95 : 0.6,
                      }}
                      className="w-[3px] shrink-0 self-stretch"
                    />

                    <div className="min-w-0 flex-1 truncate px-3 text-tx-primary">
                      {row.commit.messageSummary}
                    </div>
                    <div className="hidden w-20 shrink-0 px-2 text-right text-[11px] text-tx-dim sm:block">
                      {formatRelativeTime(row.commit.timestamp)}
                    </div>
                    <div className="w-16 shrink-0 pr-3 text-right font-mono-code text-[11px] text-tx-muted">
                      {row.commit.shortOid}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Independent horizontal scrollbar synced exclusively to the Graph lane column */}
      {needsHorizontalScroll && (
        <div className="flex h-3.5 shrink-0 items-center border-t border-border-subtle bg-surface-2">
          <div style={{ width: REFS_COL_WIDTH }} className="shrink-0" />
          <div
            ref={hScrollRef}
            onScroll={(e) => setGraphScrollLeft(e.currentTarget.scrollLeft)}
            style={{ width: visibleGraphWidth }}
            aria-label="Scroll commit graph horizontally"
            className="h-full shrink-0 overflow-x-auto overflow-y-hidden"
          >
            <div style={{ width: fullGraphWidth, height: 1 }} />
          </div>
          <div className="flex-1" />
        </div>
      )}
    </div>
  );
}
