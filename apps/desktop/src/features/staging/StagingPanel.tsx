import { useState } from "react";
import { Minus, Plus, RotateCcw, CheckCircle2 } from "lucide-react";
import type { FileChange, FileChangeStatus, WorkingTreeStatus } from "../../shared/types";

function statusBadge(status: FileChangeStatus): { label: string; className: string } {
  switch (status) {
    case "added":
    case "untracked":
      return { label: "A", className: "text-emerald-400 bg-emerald-500/15" };
    case "deleted":
      return { label: "D", className: "text-rose-400 bg-rose-500/15" };
    case "renamed":
      return { label: "R", className: "text-sky-400 bg-sky-500/15" };
    case "conflicted":
      return { label: "!", className: "text-amber-300 bg-amber-500/20" };
    default:
      return { label: "M", className: "text-amber-400 bg-amber-500/15" };
  }
}

interface StagingPanelProps {
  status: WorkingTreeStatus;
  selectedFile: { path: string; staged: boolean } | null;
  lastCommitMessage: string | null;
  busy: boolean;
  onSelectFile: (file: FileChange) => void;
  onStage: (path: string) => void;
  onUnstage: (path: string) => void;
  onStageAll: () => void;
  onUnstageAll: () => void;
  onRequestDiscard: (file: FileChange) => void;
  onCommit: (message: string, amend: boolean) => Promise<boolean>;
}

export function StagingPanel({
  status,
  selectedFile,
  lastCommitMessage,
  busy,
  onSelectFile,
  onStage,
  onUnstage,
  onStageAll,
  onUnstageAll,
  onRequestDiscard,
  onCommit,
}: StagingPanelProps) {
  const [message, setMessage] = useState("");
  const [amend, setAmend] = useState(false);

  const canCommit =
    (amend ? lastCommitMessage !== null : status.staged.length > 0) &&
    message.trim().length > 0 &&
    !busy;

  const handleToggleAmend = (checked: boolean) => {
    setAmend(checked);
    if (checked && !message.trim() && lastCommitMessage) {
      setMessage(lastCommitMessage);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCommit) return;
    const ok = await onCommit(message, amend);
    if (ok) {
      setMessage("");
      setAmend(false);
    }
  };

  const renderRow = (file: FileChange) => {
    const badge = statusBadge(file.status);
    const active =
      selectedFile?.path === file.path && selectedFile?.staged === file.staged;
    return (
      <div
        key={`${file.staged ? "s" : "u"}:${file.path}`}
        className={`group flex items-center gap-1.5 rounded px-2 py-1 text-xs ${
          active ? "bg-sky-500/15 text-white" : "text-slate-300 hover:bg-slate-800/70"
        }`}
      >
        <span
          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded font-mono-code text-[10px] font-bold ${badge.className}`}
        >
          {badge.label}
        </span>
        <button
          type="button"
          onClick={() => onSelectFile(file)}
          title={file.path}
          className="min-w-0 flex-1 truncate text-left"
        >
          {file.path}
        </button>
        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          {!file.staged && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onRequestDiscard(file)}
              title="Discard changes"
              aria-label={`Discard ${file.path}`}
              className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => (file.staged ? onUnstage(file.path) : onStage(file.path))}
            title={file.staged ? "Unstage file" : "Stage file"}
            aria-label={file.staged ? `Unstage ${file.path}` : `Stage ${file.path}`}
            className="rounded p-1 text-slate-400 hover:bg-emerald-500/20 hover:text-emerald-300"
          >
            {file.staged ? <Minus className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-full flex-col bg-[#10161f]">
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* Unstaged */}
        <section>
          <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <span>Unstaged ({status.unstaged.length})</span>
            {status.unstaged.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={onStageAll}
                className="rounded px-1.5 py-0.5 text-[10px] font-medium normal-case text-emerald-400 hover:bg-emerald-500/15"
              >
                Stage all
              </button>
            )}
          </div>
          {status.unstaged.length === 0 ? (
            <p className="px-2 py-2 text-xs text-slate-500">No unstaged files.</p>
          ) : (
            <div className="space-y-0.5">{status.unstaged.map(renderRow)}</div>
          )}
        </section>

        {/* Staged */}
        <section>
          <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <span>Staged ({status.staged.length})</span>
            {status.staged.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={onUnstageAll}
                className="rounded px-1.5 py-0.5 text-[10px] font-medium normal-case text-amber-300 hover:bg-amber-500/15"
              >
                Unstage all
              </button>
            )}
          </div>
          {status.staged.length === 0 ? (
            <p className="px-2 py-2 text-xs text-slate-500">Nothing staged yet.</p>
          ) : (
            <div className="space-y-0.5">{status.staged.map(renderRow)}</div>
          )}
        </section>
      </div>

      {/* Commit Composer */}
      <form
        onSubmit={handleSubmit}
        className="shrink-0 border-t border-[#253042] bg-[#131922] p-3 space-y-2"
      >
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-1.5 text-[11px] text-slate-300 select-none">
            <input
              type="checkbox"
              checked={amend}
              disabled={busy || lastCommitMessage === null}
              onChange={(e) => handleToggleAmend(e.target.checked)}
              className="rounded border-slate-600"
            />
            <span>Amend last commit</span>
          </label>
          {amend && (
            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
              Amending HEAD
            </span>
          )}
        </div>
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && canCommit) {
              void handleSubmit(e);
            }
          }}
          rows={3}
          placeholder="Commit message (⌘ + Enter to commit)..."
          aria-label="Commit message"
          className="w-full resize-none rounded-lg border border-[#253042] bg-[#0d1117] px-2.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!canCommit}
          className={`flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 ${
            amend
              ? "bg-amber-600 hover:bg-amber-500"
              : "bg-emerald-600 hover:bg-emerald-500"
          }`}
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          {amend
            ? `Amend Commit${status.staged.length > 0 ? ` (+${status.staged.length} staged)` : ""}`
            : `Commit ${status.staged.length > 0 ? `(${status.staged.length} staged)` : ""}`}
        </button>
      </form>
    </div>
  );
}
