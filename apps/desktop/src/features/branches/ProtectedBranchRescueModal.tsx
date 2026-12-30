import { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, GitBranchPlus, ShieldAlert, X } from "lucide-react";

/**
 * Derives a clean Git branch slug from a commit summary (e.g. `feat(ai): define catalog` -> `feat/define-catalog`).
 */
export function suggestBranchNameFromMessage(rawMessage: string): string {
  const firstLine = rawMessage.trim().split("\n")[0]?.trim() ?? "";
  if (!firstLine) {
    return "feat/pending-changes";
  }

  const conventionalMatch = firstLine.match(
    /^(feat|fix|hotfix|chore|refactor|docs|test|perf|ci|build)(?:\([^)]+\))?!?:\s*(.+)$/i
  );
  const prefix = conventionalMatch
    ? conventionalMatch[1].toLowerCase()
    : "feat";
  const body = conventionalMatch ? conventionalMatch[2] : firstLine;

  const slug = body
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42)
    .replace(/-+$/g, "");

  return `${prefix}/${slug || "update"}`;
}

interface ProtectedBranchRescueModalProps {
  open: boolean;
  protectedBranch: string;
  errorDetail: string;
  suggestedBranchName: string;
  busy?: boolean;
  onClose: () => void;
  onConfirmRescue: (
    newBranchName: string,
    pushImmediately: boolean
  ) => Promise<void>;
}

export function ProtectedBranchRescueModal({
  open,
  protectedBranch,
  errorDetail,
  suggestedBranchName,
  busy = false,
  onClose,
  onConfirmRescue,
}: ProtectedBranchRescueModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const inputId = useId();

  const [newBranch, setNewBranch] = useState(suggestedBranchName);
  const [pushImmediately, setPushImmediately] = useState(true);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setNewBranch(suggestedBranchName);
      setPushImmediately(true);
      setValidationError(null);
    }
  }, [open, suggestedBranchName]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = "";
      onClose();
    };
    dialog.addEventListener("close", handleClose);
    return () => dialog.removeEventListener("close", handleClose);
  }, [onClose]);

  const validate = (candidate: string): string | null => {
    const trimmed = candidate.trim();
    if (!trimmed) return "Ingresa un nombre para la nueva rama.";
    if (/\s/.test(trimmed) || trimmed.startsWith("-")) {
      return "El nombre de la rama no puede contener espacios ni iniciar con '-'.";
    }
    if (trimmed === protectedBranch) {
      return `El nombre debe ser distinto de la rama protegida "${protectedBranch}".`;
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validate(newBranch);
    if (err) {
      setValidationError(err);
      return;
    }
    await onConfirmRescue(newBranch.trim(), pushImmediately);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="w-full max-w-lg overflow-hidden"
    >
      <form onSubmit={handleSubmit} className="flex flex-col bg-surface-1">
        <header className="flex items-start justify-between gap-3 border-b border-border-subtle bg-surface-2 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] text-[var(--accent-amber-fg)]">
              <ShieldAlert className="h-4 w-4" />
            </span>
            <div>
              <h1 id={titleId} className="text-sm font-semibold text-tx-primary">
                Rama protegida detectada ({protectedBranch})
              </h1>
              <p className="text-[11px] text-tx-muted">
                El servidor remoto rechazó el push directo y requiere Pull Request
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Cerrar asistente de rescate"
            className="rounded-lg p-1.5 text-tx-muted hover:bg-surface-hover hover:text-tx-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="space-y-4 p-5 text-xs">
          {/* Remote rejection detail */}
          <pre className="max-h-28 overflow-auto rounded-lg border border-[var(--accent-rose-border)] bg-[var(--notice-err-bg)] p-2.5 font-mono-code text-[11px] whitespace-pre-wrap break-words text-[var(--notice-err-fg)]">
            {errorDetail}
          </pre>

          {/* What GitLoom will do in 1 click */}
          <div className="space-y-1.5 rounded-xl border border-border-subtle bg-surface-2 p-3">
            <p className="font-semibold text-tx-primary">
              Rescate quirúrgico en 1 clic (sin perder tus commits):
            </p>
            <ol className="list-inside list-decimal space-y-1 text-[11px] text-tx-secondary">
              <li>
                Crea y cambia a la nueva rama con tus commits locales intactos.
              </li>
              <li>
                Restaura{" "}
                <code className="font-mono-code text-[var(--accent-amber-fg)]">
                  {protectedBranch}
                </code>{" "}
                local a{" "}
                <code className="font-mono-code text-[var(--accent-sky-fg)]">
                  origin/{protectedBranch}
                </code>{" "}
                para limpiarle los commits adelantados (<code className="font-mono-code">⇡</code>).
              </li>
              {pushImmediately && (
                <li>
                  Sube la nueva rama con{" "}
                  <code className="font-mono-code text-[var(--accent-emerald-fg)]">
                    git push -u origin {newBranch.trim() || "<rama>"}
                  </code>{" "}
                  lista para abrir tu Pull Request.
                </li>
              )}
            </ol>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={inputId}
              className="block text-xs font-medium text-tx-secondary"
            >
              Nombre de la nueva rama para tus commits
            </label>
            <div className="flex items-center gap-2">
              <span className="rounded-lg border border-border-subtle bg-surface-2 px-2.5 py-1.5 font-mono-code text-[11px] text-tx-muted">
                {protectedBranch}
              </span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-tx-dim" />
              <input
                id={inputId}
                name="rescueBranchName"
                type="text"
                autoFocus
                required
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={newBranch}
                onChange={(e) => {
                  setNewBranch(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                placeholder="feat/my-changes"
                className="min-w-0 flex-1 rounded-lg border border-border-subtle bg-surface-0 px-3 py-1.5 font-mono-code text-xs text-tx-primary placeholder:text-tx-dim focus:border-emerald-500/60 focus:outline-none"
              />
            </div>
            {validationError && (
              <p className="text-[11px] text-[var(--accent-rose-fg)]">
                {validationError}
              </p>
            )}
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-tx-secondary">
            <input
              type="checkbox"
              checked={pushImmediately}
              onChange={(e) => setPushImmediately(e.target.checked)}
              className="rounded border-border-strong"
            />
            Subir la nueva rama al remoto inmediatamente (<code className="font-mono-code">git push -u</code>)
          </label>
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-border-subtle bg-surface-2 px-5 py-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => dialogRef.current?.close()}
            className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover disabled:opacity-40"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy || !newBranch.trim()}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
          >
            <GitBranchPlus className="h-3.5 w-3.5" />
            {pushImmediately
              ? "Mover commits y hacer Push"
              : "Mover commits a nueva rama"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
