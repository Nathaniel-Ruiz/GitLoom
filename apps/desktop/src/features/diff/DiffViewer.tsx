import { useEffect, useMemo, useState } from "react";
import {
  ChevronRight,
  Columns2,
  ChevronsDownUp,
  ChevronsUpDown,
  FileCode2,
  FileDiff,
  Minus,
  Plus,
  Rows3,
} from "lucide-react";
import type { CommitSummary, DiffFile, DiffHunk, DiffLine } from "../../shared/types";
import {
  detectLanguage,
  pairHunkLines,
  shouldAutoCollapseFile,
  tokenizeCodeLine,
  type TokenKind,
} from "./diffUtils";

export interface HunkActionConfig {
  mode: "stage" | "unstage";
  busy?: boolean;
  onTrigger: (rawPatch: string) => void;
}

type DiffViewMode = "unified" | "split";

interface DiffViewerProps {
  title?: string;
  commit?: CommitSummary | null;
  files: DiffFile[];
  loading: boolean;
  hunkAction?: HunkActionConfig;
}

function loadViewMode(): DiffViewMode {
  try {
    return window.localStorage.getItem("gitloom.diffViewMode") === "split"
      ? "split"
      : "unified";
  } catch {
    return "unified";
  }
}

function tokenClass(kind: TokenKind): string {
  switch (kind) {
    case "keyword":
      return "text-purple-300";
    case "string":
      return "text-amber-200";
    case "comment":
      return "italic text-slate-500";
    case "number":
      return "text-orange-300";
    case "type":
      return "text-cyan-300";
    default:
      return "";
  }
}

function HighlightedCode({
  content,
  filePath,
}: {
  content: string;
  filePath: string;
}) {
  const lang = detectLanguage(filePath);
  const tokens = useMemo(() => tokenizeCodeLine(content, lang), [content, lang]);

  return (
    <>
      {tokens.map((tok, idx) =>
        tok.kind === "plain" ? (
          <span key={idx}>{tok.text}</span>
        ) : (
          <span key={idx} className={tokenClass(tok.kind)}>
            {tok.text}
          </span>
        )
      )}
    </>
  );
}

function HunkHeaderBar({
  hunk,
  hunkAction,
}: {
  hunk: DiffHunk;
  hunkAction?: HunkActionConfig;
}) {
  return (
    <div className="flex items-center justify-between gap-2 bg-sky-500/10 px-3 py-1 text-sky-300/90">
      <span className="truncate">{hunk.header}</span>
      {hunkAction && hunk.rawPatch && (
        <button
          type="button"
          disabled={hunkAction.busy}
          onClick={() => hunkAction.onTrigger(hunk.rawPatch)}
          className={`inline-flex shrink-0 items-center gap-1 rounded border px-2 py-0.5 font-sans text-[10px] font-semibold transition-colors disabled:opacity-40 ${
            hunkAction.mode === "stage"
              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
              : "border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
          }`}
        >
          {hunkAction.mode === "stage" ? (
            <>
              <Plus className="h-2.5 w-2.5" />
              Stage hunk
            </>
          ) : (
            <>
              <Minus className="h-2.5 w-2.5" />
              Unstage hunk
            </>
          )}
        </button>
      )}
    </div>
  );
}

function SplitSideCell({
  line,
  side,
  filePath,
}: {
  line: DiffLine | null;
  side: "left" | "right";
  filePath: string;
}) {
  if (!line) {
    return (
      <div className="flex w-1/2 min-w-0 bg-[#0b0f15]/70 select-none">
        <span className="w-9 shrink-0 pr-1.5 text-right text-slate-700" />
        <span className="w-4 shrink-0" />
        <span className="flex-1" />
      </div>
    );
  }

  const lineno = side === "left" ? line.oldLineno : line.newLineno;
  const isAdd = line.kind === "addition";
  const isDel = line.kind === "deletion";
  const bgCls = isAdd
    ? "bg-emerald-500/12 text-emerald-100"
    : isDel
      ? "bg-rose-500/12 text-rose-100"
      : "text-slate-300";
  const prefix = isAdd ? "+" : isDel ? "-" : " ";

  return (
    <div className={`flex w-1/2 min-w-0 overflow-x-auto whitespace-pre ${bgCls}`}>
      <span className="w-9 shrink-0 select-none pr-1.5 text-right text-slate-600">
        {lineno ?? ""}
      </span>
      <span className="w-4 shrink-0 select-none text-center opacity-70">{prefix}</span>
      <span className="pr-3">
        <HighlightedCode content={line.content} filePath={filePath} />
      </span>
    </div>
  );
}

export function DiffViewer({
  title,
  commit,
  files,
  loading,
  hunkAction,
}: DiffViewerProps) {
  const [viewMode, setViewMode] = useState<DiffViewMode>(loadViewMode);
  const [collapsedMap, setCollapsedMap] = useState<Record<string, boolean>>({});
  const [autoReasons, setAutoReasons] = useState<Record<string, string>>({});

  useEffect(() => {
    try {
      window.localStorage.setItem("gitloom.diffViewMode", viewMode);
    } catch {
      // Ignore storage errors
    }
  }, [viewMode]);

  // Recompute initial collapse state whenever the inspected file list changes
  const filesSignature = useMemo(
    () =>
      `${commit?.oid ?? title ?? ""}:${files
        .map((f) => `${f.path}:${f.additions}:${f.deletions}`)
        .join("|")}`,
    [commit?.oid, title, files]
  );

  useEffect(() => {
    const nextCollapsed: Record<string, boolean> = {};
    const nextReasons: Record<string, string> = {};
    for (const file of files) {
      const auto = shouldAutoCollapseFile(file, files.length);
      if (auto.collapsed) {
        nextCollapsed[file.path] = true;
        if (auto.reason) nextReasons[file.path] = auto.reason;
      }
    }
    setCollapsedMap(nextCollapsed);
    setAutoReasons(nextReasons);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filesSignature]);

  const allExpanded =
    files.length > 0 && files.every((file) => !collapsedMap[file.path]);

  const handleToggleAll = () => {
    if (allExpanded) {
      const allClosed: Record<string, boolean> = {};
      for (const f of files) allClosed[f.path] = true;
      setCollapsedMap(allClosed);
    } else {
      setCollapsedMap({});
    }
  };

  const toggleFile = (path: string, open: boolean) => {
    setCollapsedMap((prev) => ({
      ...prev,
      [path]: !open,
    }));
  };

  const renderControls = () => (
    <div className="flex shrink-0 items-center gap-1.5">
      {files.length > 1 && (
        <button
          type="button"
          aria-expanded={allExpanded}
          onClick={handleToggleAll}
          title={allExpanded ? "Collapse all files" : "Expand all files"}
          className="inline-flex items-center gap-1 rounded-md border border-[#253042] bg-[#10161f] px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-800"
        >
          {allExpanded ? (
            <>
              <ChevronsDownUp className="h-3 w-3 text-slate-400" />
              Collapse all
            </>
          ) : (
            <>
              <ChevronsUpDown className="h-3 w-3 text-slate-400" />
              Expand all
            </>
          )}
        </button>
      )}

      <div
        role="group"
        aria-label="Diff layout mode"
        className="inline-flex overflow-hidden rounded-md border border-[#253042] bg-[#0d1117] text-[11px]"
      >
        <button
          type="button"
          aria-pressed={viewMode === "unified"}
          onClick={() => setViewMode("unified")}
          className={`inline-flex items-center gap-1 px-2 py-1 transition-colors ${
            viewMode === "unified"
              ? "bg-sky-500/20 font-medium text-sky-200"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <Rows3 className="h-3 w-3" />
          Unified
        </button>
        <button
          type="button"
          aria-pressed={viewMode === "split"}
          onClick={() => setViewMode("split")}
          className={`inline-flex items-center gap-1 border-l border-[#253042] px-2 py-1 transition-colors ${
            viewMode === "split"
              ? "bg-sky-500/20 font-medium text-sky-200"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <Columns2 className="h-3 w-3" />
          Split
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0d1117]">
      {commit && (
        <header className="shrink-0 border-b border-[#253042] bg-[#131922] px-4 py-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <h2 className="truncate text-sm font-semibold text-slate-100">
                  {commit.messageSummary}
                </h2>
                <span className="shrink-0 font-mono-code text-[11px] text-emerald-400">
                  {commit.shortOid}
                </span>
              </div>
              {commit.messageBody && (
                <p className="mt-1 whitespace-pre-wrap text-xs text-slate-300">
                  {commit.messageBody}
                </p>
              )}
            </div>
            {files.length > 0 && renderControls()}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
            <span>{commit.authorName}</span>
            <span>{commit.authorEmail}</span>
            <span>{new Date(commit.timestamp * 1000).toLocaleString()}</span>
            {files.length > 0 && (
              <span className="text-slate-500">
                · {files.length} {files.length === 1 ? "file" : "files"}
              </span>
            )}
          </div>
        </header>
      )}

      {!commit && (title || files.length > 0) && (
        <header className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[#253042] bg-[#131922] px-3 text-xs font-medium text-slate-300">
          <div className="flex min-w-0 items-center gap-2">
            <FileDiff className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            <span className="truncate">{title ?? "Diff"}</span>
          </div>
          {files.length > 0 && renderControls()}
        </header>
      )}

      <div className="flex-1 overflow-auto p-3 space-y-3">
        {loading ? (
          <p className="py-10 text-center text-xs text-slate-500">Loading diff...</p>
        ) : files.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-xs text-slate-500">
            <FileCode2 className="mb-2 h-6 w-6 opacity-40" />
            Select a commit or file to inspect its diff.
          </div>
        ) : (
          files.map((file) => {
            const isCollapsed = Boolean(collapsedMap[file.path]);
            const autoReason = autoReasons[file.path];

            return (
              <details
                key={file.path}
                open={!isCollapsed}
                onToggle={(e) => toggleFile(file.path, e.currentTarget.open)}
                className="overflow-hidden rounded-lg border border-[#253042] bg-[#10161f]"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 bg-[#161e2b] px-3 py-1.5 text-xs select-none hover:bg-[#1b2535] [&::-webkit-details-marker]:hidden">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <ChevronRight
                      className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-150 ${
                        !isCollapsed ? "rotate-90" : ""
                      }`}
                    />
                    <span className="truncate font-mono-code text-slate-200">
                      {file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
                    </span>
                    {isCollapsed && autoReason && (
                      <span className="shrink-0 rounded border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 text-[10px] text-slate-400">
                        auto-collapsed ({autoReason})
                      </span>
                    )}
                  </span>
                  <span className="ml-2 flex shrink-0 items-center gap-2 font-mono-code text-[11px]">
                    <span className="text-emerald-400">+{file.additions}</span>
                    <span className="text-rose-400">-{file.deletions}</span>
                  </span>
                </summary>

                {!isCollapsed && (
                  <div className="border-t border-[#253042]">
                    {file.isBinary ? (
                      <p className="px-3 py-4 text-xs italic text-slate-500">
                        Binary file changed.
                      </p>
                    ) : file.hunks.length === 0 ? (
                      <p className="px-3 py-4 text-xs italic text-slate-500">
                        No textual diff available.
                      </p>
                    ) : viewMode === "unified" ? (
                      <div className="overflow-x-auto font-mono-code text-[11px] leading-5">
                        {file.hunks.map((hunk, hIdx) => (
                          <div key={hIdx}>
                            <HunkHeaderBar hunk={hunk} hunkAction={hunkAction} />
                            {hunk.lines.map((line, lIdx) => {
                              const rowCls =
                                line.kind === "addition"
                                  ? "bg-emerald-500/12 text-emerald-100"
                                  : line.kind === "deletion"
                                    ? "bg-rose-500/12 text-rose-100"
                                    : "text-slate-300";
                              const prefix =
                                line.kind === "addition"
                                  ? "+"
                                  : line.kind === "deletion"
                                    ? "-"
                                    : " ";
                              return (
                                <div key={lIdx} className={`flex whitespace-pre ${rowCls}`}>
                                  <span className="w-10 shrink-0 select-none pr-2 text-right text-slate-600">
                                    {line.oldLineno ?? ""}
                                  </span>
                                  <span className="w-10 shrink-0 select-none pr-2 text-right text-slate-600">
                                    {line.newLineno ?? ""}
                                  </span>
                                  <span className="w-4 shrink-0 select-none text-center opacity-70">
                                    {prefix}
                                  </span>
                                  <span className="pr-4">
                                    <HighlightedCode
                                      content={line.content}
                                      filePath={file.path}
                                    />
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="font-mono-code text-[11px] leading-5">
                        {file.hunks.map((hunk, hIdx) => {
                          const paired = pairHunkLines(hunk.lines);
                          return (
                            <div key={hIdx}>
                              <HunkHeaderBar hunk={hunk} hunkAction={hunkAction} />
                              {paired.map((pair, pIdx) => (
                                <div
                                  key={pIdx}
                                  className="flex divide-x divide-[#1c2432]"
                                >
                                  <SplitSideCell
                                    line={pair.left}
                                    side="left"
                                    filePath={file.oldPath ?? file.path}
                                  />
                                  <SplitSideCell
                                    line={pair.right}
                                    side="right"
                                    filePath={file.path}
                                  />
                                </div>
                              ))}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </details>
            );
          })
        )}
      </div>
    </div>
  );
}
