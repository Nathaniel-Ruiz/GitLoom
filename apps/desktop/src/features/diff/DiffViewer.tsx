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
      return "text-[var(--syntax-keyword)]";
    case "string":
      return "text-[var(--syntax-string)]";
    case "comment":
      return "italic text-[var(--syntax-comment)]";
    case "number":
      return "text-[var(--syntax-number)]";
    case "type":
      return "text-[var(--syntax-type)]";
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
    <div className="flex items-center justify-between gap-2 bg-[var(--diff-hunk-bg)] px-3 py-1 text-[var(--diff-hunk-fg)]">
      <span className="truncate">{hunk.header}</span>
      {hunkAction && hunk.rawPatch && (
        <button
          type="button"
          disabled={hunkAction.busy}
          onClick={() => hunkAction.onTrigger(hunk.rawPatch)}
          className={`inline-flex shrink-0 items-center gap-1 rounded border px-2 py-0.5 font-sans text-[10px] font-semibold transition-colors disabled:opacity-40 ${
            hunkAction.mode === "stage"
              ? "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] text-[var(--accent-emerald-fg)] hover:opacity-90"
              : "border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] text-[var(--accent-amber-fg)] hover:opacity-90"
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
      <div className="flex w-1/2 min-w-0 bg-[var(--diff-empty-bg)] select-none">
        <span className="w-9 shrink-0 pr-1.5 text-right text-tx-dim" />
        <span className="w-4 shrink-0" />
        <span className="flex-1" />
      </div>
    );
  }

  const lineno = side === "left" ? line.oldLineno : line.newLineno;
  const isAdd = line.kind === "addition";
  const isDel = line.kind === "deletion";
  const bgCls = isAdd
    ? "bg-[var(--diff-add-bg)] text-[var(--diff-add-fg)]"
    : isDel
      ? "bg-[var(--diff-del-bg)] text-[var(--diff-del-fg)]"
      : "text-tx-secondary";
  const prefix = isAdd ? "+" : isDel ? "-" : " ";

  return (
    <div className={`flex w-1/2 min-w-0 overflow-x-auto whitespace-pre ${bgCls}`}>
      <span className="w-9 shrink-0 select-none pr-1.5 text-right text-tx-dim">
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
          className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-surface-2 px-2 py-1 text-[11px] font-medium text-tx-secondary hover:bg-surface-hover"
        >
          {allExpanded ? (
            <>
              <ChevronsDownUp className="h-3 w-3 text-tx-muted" />
              Collapse all
            </>
          ) : (
            <>
              <ChevronsUpDown className="h-3 w-3 text-tx-muted" />
              Expand all
            </>
          )}
        </button>
      )}

      <div
        role="group"
        aria-label="Diff layout mode"
        className="inline-flex overflow-hidden rounded-md border border-border-subtle bg-surface-0 text-[11px]"
      >
        <button
          type="button"
          aria-pressed={viewMode === "unified"}
          onClick={() => setViewMode("unified")}
          className={`inline-flex items-center gap-1 px-2 py-1 transition-colors ${
            viewMode === "unified"
              ? "bg-[var(--accent-sky-bg)] font-medium text-[var(--accent-sky-fg)]"
              : "text-tx-muted hover:text-tx-primary"
          }`}
        >
          <Rows3 className="h-3 w-3" />
          Unified
        </button>
        <button
          type="button"
          aria-pressed={viewMode === "split"}
          onClick={() => setViewMode("split")}
          className={`inline-flex items-center gap-1 border-l border-border-subtle px-2 py-1 transition-colors ${
            viewMode === "split"
              ? "bg-[var(--accent-sky-bg)] font-medium text-[var(--accent-sky-fg)]"
              : "text-tx-muted hover:text-tx-primary"
          }`}
        >
          <Columns2 className="h-3 w-3" />
          Split
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface-0">
      {commit && (
        <header className="shrink-0 border-b border-border-subtle bg-surface-1 px-4 py-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <h2 className="truncate text-sm font-semibold text-tx-primary">
                  {commit.messageSummary}
                </h2>
                <span className="shrink-0 font-mono-code text-[11px] text-[var(--accent-emerald-fg)]">
                  {commit.shortOid}
                </span>
              </div>
              {commit.messageBody && (
                <p className="mt-1 whitespace-pre-wrap text-xs text-tx-secondary">
                  {commit.messageBody}
                </p>
              )}
            </div>
            {files.length > 0 && renderControls()}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-tx-muted">
            <span>{commit.authorName}</span>
            <span>{commit.authorEmail}</span>
            <span>{new Date(commit.timestamp * 1000).toLocaleString()}</span>
            {files.length > 0 && (
              <span className="text-tx-dim">
                · {files.length} {files.length === 1 ? "file" : "files"}
              </span>
            )}
          </div>
        </header>
      )}

      {!commit && (title || files.length > 0) && (
        <header className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border-subtle bg-surface-1 px-3 text-xs font-medium text-tx-secondary">
          <div className="flex min-w-0 items-center gap-2">
            <FileDiff className="h-3.5 w-3.5 shrink-0 text-[var(--accent-sky-fg)]" />
            <span className="truncate">{title ?? "Diff"}</span>
          </div>
          {files.length > 0 && renderControls()}
        </header>
      )}

      <div className="flex-1 overflow-auto p-3 space-y-3">
        {loading ? (
          <p className="py-10 text-center text-xs text-tx-dim">Loading diff...</p>
        ) : files.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-xs text-tx-dim">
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
                className="overflow-hidden rounded-lg border border-border-subtle bg-surface-0"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 bg-surface-1 px-3 py-1.5 text-xs select-none hover:bg-surface-hover [&::-webkit-details-marker]:hidden">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <ChevronRight
                      className={`h-3.5 w-3.5 shrink-0 text-tx-muted transition-transform duration-150 ${
                        !isCollapsed ? "rotate-90" : ""
                      }`}
                    />
                    <span className="truncate font-mono-code text-tx-primary">
                      {file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
                    </span>
                    {isCollapsed && autoReason && (
                      <span className="shrink-0 rounded border border-border-subtle bg-surface-3 px-1.5 py-0.5 text-[10px] text-tx-muted">
                        auto-collapsed ({autoReason})
                      </span>
                    )}
                  </span>
                  <span className="ml-2 flex shrink-0 items-center gap-2 font-mono-code text-[11px]">
                    <span className="text-[var(--accent-emerald-fg)]">
                      +{file.additions}
                    </span>
                    <span className="text-[var(--accent-rose-fg)]">
                      -{file.deletions}
                    </span>
                  </span>
                </summary>

                {!isCollapsed && (
                  <div className="border-t border-border-subtle">
                    {file.isBinary ? (
                      <p className="px-3 py-4 text-xs italic text-tx-dim">
                        Binary file changed.
                      </p>
                    ) : file.hunks.length === 0 ? (
                      <p className="px-3 py-4 text-xs italic text-tx-dim">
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
                                  ? "bg-[var(--diff-add-bg)] text-[var(--diff-add-fg)]"
                                  : line.kind === "deletion"
                                    ? "bg-[var(--diff-del-bg)] text-[var(--diff-del-fg)]"
                                    : "text-tx-secondary";
                              const prefix =
                                line.kind === "addition"
                                  ? "+"
                                  : line.kind === "deletion"
                                    ? "-"
                                    : " ";
                              return (
                                <div key={lIdx} className={`flex whitespace-pre ${rowCls}`}>
                                  <span className="w-10 shrink-0 select-none pr-2 text-right text-tx-dim">
                                    {line.oldLineno ?? ""}
                                  </span>
                                  <span className="w-10 shrink-0 select-none pr-2 text-right text-tx-dim">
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
                                  className="flex divide-x divide-row-divider"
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
