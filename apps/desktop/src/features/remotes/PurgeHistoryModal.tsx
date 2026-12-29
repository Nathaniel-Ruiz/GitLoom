import { useEffect, useId, useRef, useState } from "react";
import { ShieldAlert, X } from "lucide-react";

interface PurgeHistoryModalProps {
  open: boolean;
  initialFilePath: string;
  repoName: string;
  busy?: boolean;
  onClose: () => void;
  onConfirmPurge: (filePath: string, addToGitignore: boolean) => Promise<boolean>;
}

export function PurgeHistoryModal({
  open,
  initialFilePath,
  repoName,
  busy = false,
  onClose,
  onConfirmPurge,
}: PurgeHistoryModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const pathInputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const baseId = useId();

  const [filePath, setFilePath] = useState(initialFilePath);
  const [addToGitignore, setAddToGitignore] = useState(true);
  const [purging, setPurging] = useState(false);

  useEffect(() => {
    if (open) {
      setFilePath(initialFilePath);
      setAddToGitignore(true);
    }
  }, [open, initialFilePath]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
        window.requestAnimationFrame(() => {
          if (initialFilePath.trim()) {
            cancelBtnRef.current?.focus();
          } else {
            pathInputRef.current?.focus();
          }
        });
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, initialFilePath]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleNativeClose = () => {
      dialog.returnValue = "";
      onClose();
    };
    dialog.addEventListener("close", handleNativeClose);
    return () => dialog.removeEventListener("close", handleNativeClose);
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = filePath.trim();
    if (!cleaned || purging || busy) return;
    setPurging(true);
    try {
      const ok = await onConfirmPurge(cleaned, addToGitignore);
      if (ok) {
        dialogRef.current?.close();
      }
    } finally {
      setPurging(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="w-full max-w-md overflow-hidden"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4 bg-surface-1 p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] text-[var(--accent-amber-fg)]">
              <ShieldAlert className="h-4 w-4" />
            </span>
            <div>
              <h1 id={titleId} className="text-sm font-semibold text-tx-primary">
                Purge File from Git History
              </h1>
              <p className="text-[11px] text-tx-muted">
                Rewrite local commits in {repoName} while preserving your local file
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close Purge History dialog"
            className="rounded-lg p-1 text-tx-muted hover:bg-surface-hover hover:text-tx-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor={`${baseId}-purge-path`}
            className="block text-xs font-medium text-tx-secondary"
          >
            Relative file path in repository
          </label>
          <input
            ref={pathInputRef}
            id={`${baseId}-purge-path`}
            name="purgeFilePath"
            type="text"
            required
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={filePath}
            onChange={(e) => setFilePath(e.target.value)}
            placeholder=".env or config/credentials.json"
            className="w-full rounded-lg border border-border-subtle bg-surface-0 px-3 py-2 font-mono-code text-xs text-tx-primary placeholder:text-tx-dim focus:border-amber-500/60 focus:outline-none"
          />
        </div>

        <div className="space-y-1.5 rounded-xl border border-border-subtle bg-surface-2 p-3 text-[11px] leading-relaxed text-tx-secondary">
          <p>
            <strong className="text-[var(--accent-emerald-fg)]">
              ✓ Local file preserved:
            </strong>{" "}
            Your current file on disk is backed up in memory and restored intact after cleaning Git history.
          </p>
          <p>
            <strong className="text-[var(--accent-amber-fg)]">
              ! Rewrites commit SHAs:
            </strong>{" "}
            Scrubs this file from all local commits and clears{" "}
            <code className="font-mono-code">refs/original/*</code> so Push Protection no longer blocks your push.
          </p>
        </div>

        <label
          htmlFor={`${baseId}-purge-gitignore`}
          className="flex items-center gap-2 text-xs text-tx-secondary"
        >
          <input
            id={`${baseId}-purge-gitignore`}
            name="addToGitignore"
            type="checkbox"
            checked={addToGitignore}
            onChange={(e) => setAddToGitignore(e.target.checked)}
            className="rounded border-border-strong"
          />
          Add path to <code className="font-mono-code">.gitignore</code> permanently
        </label>

        <div className="flex justify-end gap-2 border-t border-border-subtle pt-3">
          <button
            ref={cancelBtnRef}
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={purging || busy || !filePath.trim()}
            className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-40"
          >
            {purging ? "Purging History..." : "Purge from History"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
