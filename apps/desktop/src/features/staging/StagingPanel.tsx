import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { formatShortcut } from "../../shared/platform";
import type {
  AiOutputLanguage,
  FileChange,
  FileChangeStatus,
  WorkingTreeStatus,
} from "../../shared/types";

function statusBadge(status: FileChangeStatus): { label: string; className: string } {
  switch (status) {
    case "added":
    case "untracked":
      return {
        label: "A",
        className:
          "bg-[var(--accent-emerald-bg)] text-[var(--accent-emerald-fg)]",
      };
    case "deleted":
      return {
        label: "D",
        className: "bg-[var(--accent-rose-bg)] text-[var(--accent-rose-fg)]",
      };
    case "renamed":
      return {
        label: "R",
        className: "bg-[var(--accent-sky-bg)] text-[var(--accent-sky-fg)]",
      };
    case "conflicted":
      return {
        label: "!",
        className: "bg-[var(--accent-amber-bg)] text-[var(--accent-amber-fg)]",
      };
    default:
      return {
        label: "M",
        className: "bg-[var(--accent-amber-bg)] text-[var(--accent-amber-fg)]",
      };
  }
}

interface StagingPanelProps {
  status: WorkingTreeStatus;
  selectedFile: { path: string; staged: boolean } | null;
  lastCommitMessage: string | null;
  busy: boolean;
  aiGenerating?: boolean;
  aiReady?: boolean;
  aiLanguage?: AiOutputLanguage;
  aiDraftMessage?: { seq: number; text: string } | null;
  onSelectFile: (file: FileChange) => void;
  onStage: (path: string) => void;
  onUnstage: (path: string) => void;
  onStageAll: () => void;
  onUnstageAll: () => void;
  onRequestDiscard: (file: FileChange) => void;
  onFileContextMenu?: (file: FileChange, x: number, y: number) => void;
  onOpenPurgeHistory?: () => void;
  onRequestAiCommit?: () => void;
  onToggleAiLanguage?: () => void;
  onCommit: (message: string, amend: boolean) => Promise<boolean>;
}

export function StagingPanel({
  status,
  selectedFile,
  lastCommitMessage,
  busy,
  aiGenerating = false,
  aiReady = false,
  aiLanguage = "spanish",
  aiDraftMessage = null,
  onSelectFile,
  onStage,
  onUnstage,
  onStageAll,
  onUnstageAll,
  onRequestDiscard,
  onFileContextMenu,
  onOpenPurgeHistory,
  onRequestAiCommit,
  onToggleAiLanguage,
  onCommit,
}: StagingPanelProps) {
  const [message, setMessage] = useState("");
  const [amend, setAmend] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastAppliedSeqRef = useRef<number>(0);

  useEffect(() => {
    if (aiDraftMessage && aiDraftMessage.seq !== lastAppliedSeqRef.current) {
      lastAppliedSeqRef.current = aiDraftMessage.seq;
      setMessage(aiDraftMessage.text);
      textareaRef.current?.focus();
    }
  }, [aiDraftMessage]);

  const canCommit =
    (amend ? lastCommitMessage !== null : status.staged.length > 0) &&
    message.trim().length > 0 &&
    !busy &&
    !aiGenerating;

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
        onContextMenu={(e) => {
          e.preventDefault();
          onFileContextMenu?.(file, e.clientX, e.clientY);
        }}
        className={`group flex items-center gap-1.5 rounded px-2 py-1 text-xs ${
          active
            ? "bg-[var(--accent-sky-bg)] font-medium text-tx-primary"
            : "text-tx-secondary hover:bg-surface-hover"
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
          title={`${file.path} (right-click for .gitignore / history actions)`}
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
              className="rounded p-1 text-tx-muted hover:bg-[var(--accent-rose-bg)] hover:text-[var(--accent-rose-fg)]"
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
            className="rounded p-1 text-tx-muted hover:bg-[var(--accent-emerald-bg)] hover:text-[var(--accent-emerald-fg)]"
          >
            {file.staged ? <Minus className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-full flex-col bg-surface-2">
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* Unstaged */}
        <section>
          <div className="mb-1 flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-tx-muted">
            <span>Unstaged ({status.unstaged.length})</span>
            <div className="flex items-center gap-1">
              {onOpenPurgeHistory && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onOpenPurgeHistory}
                  title="Purge an accidentally committed file or secret (e.g. .env) from Git history"
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium normal-case text-tx-muted hover:bg-surface-hover hover:text-[var(--accent-amber-fg)]"
                >
                  <ShieldAlert className="h-3 w-3" />
                  Purge history
                </button>
              )}
              {status.unstaged.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onStageAll}
                  className="rounded px-1.5 py-0.5 text-[10px] font-medium normal-case text-[var(--accent-emerald-fg)] hover:bg-[var(--accent-emerald-bg)]"
                >
                  Stage all
                </button>
              )}
            </div>
          </div>
          {status.unstaged.length === 0 ? (
            <p className="px-2 py-2 text-xs text-tx-dim">No unstaged files.</p>
          ) : (
            <div className="space-y-0.5">{status.unstaged.map(renderRow)}</div>
          )}
        </section>

        {/* Staged */}
        <section>
          <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-tx-muted">
            <span>Staged ({status.staged.length})</span>
            {status.staged.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={onUnstageAll}
                className="rounded px-1.5 py-0.5 text-[10px] font-medium normal-case text-[var(--accent-amber-fg)] hover:bg-[var(--accent-amber-bg)]"
              >
                Unstage all
              </button>
            )}
          </div>
          {status.staged.length === 0 ? (
            <p className="px-2 py-2 text-xs text-tx-dim">Nothing staged yet.</p>
          ) : (
            <div className="space-y-0.5">{status.staged.map(renderRow)}</div>
          )}
        </section>
      </div>

      {/* Commit Composer */}
      <form
        onSubmit={handleSubmit}
        className="shrink-0 border-t border-border-subtle bg-surface-1 p-3 space-y-2"
      >
        <div className="flex items-center justify-between gap-2">
          <label className="flex items-center gap-1.5 text-[11px] text-tx-secondary select-none">
            <input
              type="checkbox"
              name="amendCommit"
              checked={amend}
              disabled={busy || aiGenerating || lastCommitMessage === null}
              onChange={(e) => handleToggleAmend(e.target.checked)}
              className="rounded border-border-strong"
            />
            <span>Amend last commit</span>
          </label>

          <div className="flex items-center gap-1.5">
            {amend && (
              <span className="rounded bg-[var(--accent-amber-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-amber-fg)]">
                Amending HEAD
              </span>
            )}
            {onRequestAiCommit && (
              <div className="inline-flex items-center">
                {onToggleAiLanguage && (
                  <button
                    type="button"
                    disabled={busy || aiGenerating}
                    onClick={onToggleAiLanguage}
                    title={`Idioma actual de IA: ${
                      aiLanguage === "spanish" ? "Español" : "English"
                    } (clic para alternar)`}
                    className="rounded-l-md border border-r-0 border-border-subtle bg-surface-2 px-1.5 py-0.5 font-mono-code text-[10px] font-semibold text-tx-secondary transition-colors hover:bg-surface-hover hover:text-tx-primary disabled:opacity-40"
                  >
                    {aiLanguage === "spanish" ? "ES" : "EN"}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy || aiGenerating || (status.staged.length === 0 && aiReady)}
                  onClick={onRequestAiCommit}
                  title={
                    !aiReady
                      ? "Configurar y descargar IA Local en 1 clic (1.5B Recomendado / 0.5B Ultraligero)"
                      : status.staged.length === 0
                        ? "Haz stage de al menos un archivo para generar un Conventional Commit con IA Local"
                        : `Generar Conventional Commit en ${
                            aiLanguage === "spanish" ? "Español" : "English"
                          } con IA 100% Local`
                  }
                  className={`inline-flex items-center gap-1 border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-emerald-fg)] transition-colors hover:opacity-90 disabled:opacity-40 ${
                    onToggleAiLanguage ? "rounded-r-md" : "rounded-md"
                  }`}
                >
                  {aiGenerating ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Sparkles className="h-3 w-3" />
                  )}
                  <span>{aiGenerating ? "Generando..." : "AI Commit"}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <textarea
          ref={textareaRef}
          name="commitMessage"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && canCommit) {
              void handleSubmit(e);
            }
          }}
          rows={3}
          placeholder={`Commit message (${formatShortcut("Enter")} to commit)...`}
          aria-label="Commit message"
          className="w-full resize-none rounded-lg border border-border-subtle bg-surface-0 px-2.5 py-2 text-xs text-tx-primary placeholder:text-tx-dim focus:border-emerald-500/60 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!canCommit}
          className={`flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:bg-surface-3 disabled:text-tx-dim ${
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
