import { CircleDot, GitCommitHorizontal, Tag } from "lucide-react";
import { formatRelativeTime } from "../../shared/ipc";
import type { CommitGraph, CommitRef, GraphRow } from "../../shared/types";

const LANE_COLORS = [
  "#34d399", // emerald
  "#38bdf8", // sky
  "#c084fc", // purple
  "#fbbf24", // amber
  "#fb7185", // rose
  "#2dd4bf", // teal
  "#f97316", // orange
  "#818cf8", // indigo
];

const ROW_HEIGHT = 34;
const LANE_WIDTH = 16;
const GRAPH_PAD = 12;

function laneColor(index: number): string {
  return LANE_COLORS[index % LANE_COLORS.length];
}

function laneX(lane: number): number {
  return GRAPH_PAD + lane * LANE_WIDTH;
}

function RefBadge({ item }: { item: CommitRef }) {
  if (item.kind === "tag") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
        <Tag className="h-2.5 w-2.5" />
        {item.name}
      </span>
    );
  }
  if (item.kind === "remoteBranch") {
    return (
      <span className="inline-flex shrink-0 items-center rounded border border-sky-500/35 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
        {item.name}
      </span>
    );
  }
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
        item.isHead
          ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
          : "border-purple-400/40 bg-purple-500/15 text-purple-200"
      }`}
    >
      {item.name}
    </span>
  );
}

function RowGraphSvg({ row, graphWidth }: { row: GraphRow; graphWidth: number }) {
  const midY = ROW_HEIGHT / 2;
  const cx = laneX(row.lane);

  return (
    <svg
      width={graphWidth}
      height={ROW_HEIGHT}
      className="shrink-0 overflow-visible"
      aria-hidden="true"
    >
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
              strokeOpacity={0.8}
            />
          );
        }

        if (edge.kind === "mergeIn") {
          const d = `M ${x1} 0 C ${x1} ${midY * 0.65}, ${x2} ${midY * 0.35}, ${x2} ${midY}`;
          return (
            <path
              key={i}
              d={d}
              fill="none"
              stroke={stroke}
              strokeWidth={2}
              strokeOpacity={0.85}
            />
          );
        }

        // toParent
        const d =
          x1 === x2
            ? `M ${x1} ${midY} L ${x2} ${ROW_HEIGHT}`
            : `M ${x1} ${midY} C ${x1} ${midY + (ROW_HEIGHT - midY) * 0.65}, ${x2} ${midY + (ROW_HEIGHT - midY) * 0.35}, ${x2} ${ROW_HEIGHT}`;
        return (
          <path
            key={i}
            d={d}
            fill="none"
            stroke={stroke}
            strokeWidth={2}
            strokeOpacity={0.85}
          />
        );
      })}

      {/* Upper half connector if row is not the first commit in its lane */}
      <circle
        cx={cx}
        cy={midY}
        r={row.commit.parents.length > 1 ? 5 : 4}
        fill={row.commit.parents.length > 1 ? "#0d1117" : laneColor(row.colorIndex)}
        stroke={laneColor(row.colorIndex)}
        strokeWidth={2.2}
      />
    </svg>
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
}

export function CommitGraphView({
  graph,
  selectedOid,
  workingTreeSelected,
  pendingCount,
  searchQuery,
  onSelectCommit,
  onSelectWorkingTree,
}: CommitGraphViewProps) {
  const graphWidth = Math.max(44, GRAPH_PAD * 2 + Math.min(graph.maxLanes, 14) * LANE_WIDTH);
  const query = searchQuery.trim().toLowerCase();
  const visibleRows = query
    ? graph.rows.filter(
        (r) =>
          r.commit.messageSummary.toLowerCase().includes(query) ||
          r.commit.authorName.toLowerCase().includes(query) ||
          r.commit.shortOid.toLowerCase().includes(query) ||
          r.commit.refs.some((ref) => ref.name.toLowerCase().includes(query))
      )
    : graph.rows;

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-[#0d1117]">
      {/* Column Header */}
      <div className="flex h-8 shrink-0 items-center border-b border-[#253042] bg-[#131922] px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        <div style={{ width: graphWidth }} className="shrink-0">
          Graph
        </div>
        <div className="min-w-0 flex-1">Commit</div>
        <div className="hidden w-32 shrink-0 px-2 lg:block">Author</div>
        <div className="hidden w-20 shrink-0 px-2 text-right sm:block">When</div>
        <div className="w-16 shrink-0 text-right">SHA</div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {/* WIP / Working Tree Row */}
        <button
          type="button"
          onClick={onSelectWorkingTree}
          style={{ height: ROW_HEIGHT }}
          className={`flex w-full items-center border-b border-[#1c2432] px-3 text-left text-xs transition-colors ${
            workingTreeSelected
              ? "bg-emerald-500/15 text-emerald-100"
              : "text-slate-300 hover:bg-[#151c27]"
          }`}
        >
          <div style={{ width: graphWidth }} className="flex shrink-0 items-center pl-1.5">
            <CircleDot
              className={`h-3.5 w-3.5 ${
                pendingCount > 0 ? "text-amber-400" : "text-slate-600"
              }`}
            />
          </div>
          <div className="min-w-0 flex-1 truncate italic">
            {pendingCount > 0
              ? `Working Tree — ${pendingCount} uncommitted ${
                  pendingCount === 1 ? "change" : "changes"
                }`
              : "Working Tree — clean"}
          </div>
          <div className="w-16 shrink-0 text-right font-mono-code text-[11px] text-slate-500">
            WIP
          </div>
        </button>

        {/* Commits */}
        {visibleRows.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-xs text-slate-500">
            <GitCommitHorizontal className="mb-2 h-6 w-6 opacity-50" />
            {graph.rows.length === 0
              ? "No commits yet in this repository."
              : "No commits match your filter."}
          </div>
        ) : (
          visibleRows.map((row) => {
            const isSelected = !workingTreeSelected && selectedOid === row.commit.oid;
            return (
              <button
                key={row.commit.oid}
                type="button"
                onClick={() => onSelectCommit(row.commit.oid)}
                style={{ height: ROW_HEIGHT }}
                className={`flex w-full items-center border-b border-[#161d28] px-3 text-left text-xs transition-colors ${
                  isSelected
                    ? "bg-sky-500/15 text-white"
                    : "text-slate-300 hover:bg-[#151c27]"
                }`}
              >
                <RowGraphSvg row={row} graphWidth={graphWidth} />
                <div className="flex min-w-0 flex-1 items-center gap-1.5 pr-2">
                  {row.commit.refs.slice(0, 3).map((ref) => (
                    <RefBadge key={`${ref.kind}:${ref.name}`} item={ref} />
                  ))}
                  {row.commit.refs.length > 3 && (
                    <span className="shrink-0 text-[10px] text-slate-400">
                      +{row.commit.refs.length - 3}
                    </span>
                  )}
                  <span className="truncate font-normal text-slate-100">
                    {row.commit.messageSummary}
                  </span>
                </div>
                <div className="hidden w-32 shrink-0 truncate px-2 text-slate-400 lg:block">
                  {row.commit.authorName}
                </div>
                <div className="hidden w-20 shrink-0 px-2 text-right text-[11px] text-slate-500 sm:block">
                  {formatRelativeTime(row.commit.timestamp)}
                </div>
                <div className="w-16 shrink-0 text-right font-mono-code text-[11px] text-slate-400">
                  {row.commit.shortOid}
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
