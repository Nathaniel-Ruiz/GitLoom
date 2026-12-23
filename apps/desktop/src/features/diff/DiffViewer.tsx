import { FileCode2, FileDiff, Minus, Plus } from "lucide-react";
import type { CommitSummary, DiffFile } from "../../shared/types";

export interface HunkActionConfig {
  mode: "stage" | "unstage";
  busy?: boolean;
  onTrigger: (rawPatch: string) => void;
}

interface DiffViewerProps {
  title?: string;
  commit?: CommitSummary | null;
  files: DiffFile[];
  loading: boolean;
  hunkAction?: HunkActionConfig;
}

export function DiffViewer({
  title,
  commit,
  files,
  loading,
  hunkAction,
}: DiffViewerProps) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0d1117]">
      {commit && (
        <header className="shrink-0 border-b border-[#253042] bg-[#131922] px-4 py-3">
          <div className="flex items-baseline justify-between gap-2">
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
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
            <span>{commit.authorName}</span>
            <span>{commit.authorEmail}</span>
            <span>{new Date(commit.timestamp * 1000).toLocaleString()}</span>
          </div>
        </header>
      )}

      {!commit && title && (
        <header className="flex h-8 shrink-0 items-center gap-2 border-b border-[#253042] bg-[#131922] px-3 text-xs font-medium text-slate-300">
          <FileDiff className="h-3.5 w-3.5 text-sky-400" />
          <span className="truncate">{title}</span>
        </header>
      )}

      <div className="flex-1 overflow-auto p-3 space-y-4">
        {loading ? (
          <p className="py-10 text-center text-xs text-slate-500">Loading diff...</p>
        ) : files.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-xs text-slate-500">
            <FileCode2 className="mb-2 h-6 w-6 opacity-40" />
            Select a commit or file to inspect its diff.
          </div>
        ) : (
          files.map((file) => (
            <article
              key={file.path}
              className="overflow-hidden rounded-lg border border-[#253042] bg-[#10161f]"
            >
              <div className="flex items-center justify-between border-b border-[#253042] bg-[#161e2b] px-3 py-1.5 text-xs">
                <span className="truncate font-mono-code text-slate-200">
                  {file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
                </span>
                <span className="ml-2 flex shrink-0 items-center gap-2 font-mono-code text-[11px]">
                  <span className="text-emerald-400">+{file.additions}</span>
                  <span className="text-rose-400">-{file.deletions}</span>
                </span>
              </div>

              {file.isBinary ? (
                <p className="px-3 py-4 text-xs italic text-slate-500">
                  Binary file changed.
                </p>
              ) : file.hunks.length === 0 ? (
                <p className="px-3 py-4 text-xs italic text-slate-500">
                  No textual diff available.
                </p>
              ) : (
                <div className="overflow-x-auto font-mono-code text-[11px] leading-5">
                  {file.hunks.map((hunk, hIdx) => (
                    <div key={hIdx}>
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
                      {hunk.lines.map((line, lIdx) => {
                        const rowCls =
                          line.kind === "addition"
                            ? "bg-emerald-500/12 text-emerald-200"
                            : line.kind === "deletion"
                            ? "bg-rose-500/12 text-rose-200"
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
                            <span className="pr-4">{line.content}</span>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}
            </article>
          ))
        )}
      </div>
    </div>
  );
}
