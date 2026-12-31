import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  History,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Undo2,
  X,
} from "lucide-react";
import { formatRelativeTime, gitApi } from "../../shared/ipc";
import type { ReflogEntry, ResetMode } from "../../shared/types";

const RESET_MODES: ReadonlyArray<{
  value: ResetMode;
  label: string;
  flag: string;
  description: string;
  badgeClass: string;
}> = [
  {
    value: "soft",
    label: "Soft (Recomendado)",
    flag: "--soft",
    description:
      "Mueve HEAD y conserva todos los cambios posteriores listos en Staged. Cero pérdida de código.",
    badgeClass:
      "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)]",
  },
  {
    value: "mixed",
    label: "Mixed",
    flag: "--mixed",
    description:
      "Mueve HEAD y conserva tus archivos modificados en el directorio de trabajo (sin stagear).",
    badgeClass: "border-[var(--accent-sky-border)] bg-[var(--accent-sky-bg)]",
  },
  {
    value: "hard",
    label: "Hard (Destructivo)",
    flag: "--hard",
    description:
      "Restaura exactamente los archivos de ese punto y descarta cambios locales sin guardar.",
    badgeClass: "border-[var(--accent-rose-border)] bg-[var(--accent-rose-bg)]",
  },
];

function getActionBadgeClass(action: string): string {
  const lower = action.toLowerCase();
  if (lower.includes("amend")) {
    return "border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] text-[var(--accent-amber-fg)]";
  }
  if (lower.startsWith("commit")) {
    return "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] text-[var(--accent-emerald-fg)]";
  }
  if (lower.startsWith("reset")) {
    return "border-[var(--accent-rose-border)] bg-[var(--accent-rose-bg)] text-[var(--accent-rose-fg)]";
  }
  if (
    lower.startsWith("merge") ||
    lower.startsWith("rebase") ||
    lower.startsWith("pull") ||
    lower.startsWith("cherry-pick")
  ) {
    return "border-[var(--accent-sky-border)] bg-[var(--accent-sky-bg)] text-[var(--accent-sky-fg)]";
  }
  return "border-border-strong bg-surface-3 text-tx-secondary";
}

interface ReflogUndoModalProps {
  open: boolean;
  repoPath: string;
  repoName: string;
  currentBranch: string | null;
  pendingCount: number;
  busy?: boolean;
  onClose: () => void;
  onRestoreEntry: (entry: ReflogEntry, mode: ResetMode) => Promise<boolean>;
  onCopyText: (value: string, label: string) => void;
  onNotify: (kind: "ok" | "error", text: string) => void;
}

export function ReflogUndoModal({
  open,
  repoPath,
  repoName,
  currentBranch,
  pendingCount,
  busy = false,
  onClose,
  onRestoreEntry,
  onCopyText,
  onNotify,
}: ReflogUndoModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const baseId = useId();

  const [entries, setEntries] = useState<ReflogEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [resetMode, setResetMode] = useState<ResetMode>("soft");
  const [confirmTarget, setConfirmTarget] = useState<ReflogEntry | null>(null);

  const loadReflog = useCallback(async () => {
    if (!repoPath) return;
    setLoading(true);
    try {
      const list = await gitApi.getReflog(repoPath, 45);
      setEntries(list);
    } catch (err) {
      onNotify("error", String(err));
    } finally {
      setLoading(false);
    }
  }, [repoPath, onNotify]);

  useEffect(() => {
    if (open) {
      setResetMode("soft");
      setConfirmTarget(null);
      void loadReflog();
    }
  }, [open, loadReflog]);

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

    const handleNativeClose = () => {
      dialog.returnValue = "";
      onClose();
    };
    dialog.addEventListener("close", handleNativeClose);
    return () => dialog.removeEventListener("close", handleNativeClose);
  }, [onClose]);

  const requiresConfirmation = pendingCount > 0 || resetMode === "hard";

  const handleTriggerRestore = async (target: ReflogEntry) => {
    if (busy) return;
    if (requiresConfirmation && confirmTarget?.index !== target.index) {
      setConfirmTarget(target);
      return;
    }

    const ok = await onRestoreEntry(target, resetMode);
    if (ok) {
      setConfirmTarget(null);
      dialogRef.current?.close();
    }
  };

  const currentEntry = entries[0] ?? null;
  const previousEntry = entries[1] ?? null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="w-full max-w-3xl overflow-hidden"
    >
      <div className="flex max-h-[88vh] flex-col bg-surface-1">
        {/* Header */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border-subtle bg-surface-2 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-sky-border)] bg-[var(--accent-sky-bg)] text-[var(--accent-sky-fg)]">
              <Undo2 className="h-4 w-4" />
            </span>
            <div>
              <h1 id={titleId} className="text-sm font-semibold text-tx-primary">
                Undo Seguro &amp; Git Reflog · {repoName}
              </h1>
              <p className="text-[11px] text-tx-muted">
                Revierte commits, amends, merges o resets recientes sobre{" "}
                <code className="font-mono-code text-tx-secondary">
                  {currentBranch ?? "HEAD"}
                </code>{" "}
                sin perder tu código
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={loading || busy}
              onClick={() => void loadReflog()}
              title="Actualizar historial Reflog"
              aria-label="Actualizar historial Reflog"
              className="rounded-lg p-1.5 text-tx-muted hover:bg-surface-hover hover:text-tx-primary disabled:opacity-40"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
            </button>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Cerrar ventana de Undo y Reflog"
              className="rounded-lg p-1.5 text-tx-muted hover:bg-surface-hover hover:text-tx-primary"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          {/* 1. Safe Reset Strategy Radio Group */}
          <fieldset className="space-y-2">
            <legend className="flex items-center gap-1.5 text-xs font-semibold text-tx-primary">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-emerald-fg)]" />
              Modo de restauración al deshacer
            </legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {RESET_MODES.map((opt) => {
                const radioId = `${baseId}-mode-${opt.value}`;
                const selected = resetMode === opt.value;
                return (
                  <div key={opt.value} className="flex">
                    <input
                      id={radioId}
                      type="radio"
                      name="reflogResetMode"
                      value={opt.value}
                      checked={selected}
                      onChange={() => {
                        setResetMode(opt.value);
                        setConfirmTarget(null);
                      }}
                      className="sr-only"
                    />
                    <label
                      htmlFor={radioId}
                      className={`flex w-full cursor-pointer flex-col justify-between rounded-xl border p-3 transition-colors ${
                        selected
                          ? opt.badgeClass
                          : "border-border-subtle bg-surface-2 hover:bg-surface-hover"
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold text-tx-primary">
                            {opt.label}
                          </span>
                          <code className="rounded bg-surface-0 px-1.5 py-0.5 font-mono-code text-[10px] text-tx-muted">
                            {opt.flag}
                          </code>
                        </div>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-tx-muted">
                          {opt.description}
                        </p>
                      </div>
                    </label>
                  </div>
                );
              })}
            </div>
          </fieldset>

          {/* 2. Uncommitted Changes / Hard Reset Safety Notice */}
          {pendingCount > 0 && (
            <div
              role="status"
              className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${
                resetMode === "hard"
                  ? "border-[var(--accent-rose-border)] bg-[var(--accent-rose-bg)] text-[var(--accent-rose-fg)]"
                  : "border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] text-[var(--accent-amber-fg)]"
              }`}
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  Tienes {pendingCount}{" "}
                  {pendingCount === 1
                    ? "archivo con cambios sin guardar"
                    : "archivos con cambios sin guardar"}{" "}
                  en tu árbol de trabajo.
                </p>
                <p className="text-[11px] opacity-90">
                  {resetMode === "hard"
                    ? "Atención: el modo Hard descartará permanentemente tus cambios sin guardar. Se pedirá confirmación explícita."
                    : `En modo ${resetMode === "soft" ? "Soft" : "Mixed"} tus archivos locales se conservan, pero pediremos confirmación en 2 pasos para evitar mezclar cambios por accidente.`}
                </p>
              </div>
            </div>
          )}

          {/* Explicit Confirmation Banner when `confirmTarget` is staged */}
          {confirmTarget && (
            <div
              role="alert"
              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 text-xs ${
                resetMode === "hard"
                  ? "border-[var(--accent-rose-border)] bg-[var(--notice-err-bg)] text-[var(--notice-err-fg)]"
                  : "border-[var(--accent-amber-border)] bg-surface-2 text-tx-primary"
              }`}
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="font-semibold">
                  ¿Confirmar restauración{" "}
                  <code className="font-mono-code uppercase">{resetMode}</code> a{" "}
                  <code className="font-mono-code">
                    HEAD@{"{"}
                    {confirmTarget.index}
                    {"}"}
                  </code>{" "}
                  ({confirmTarget.shortNewOid})?
                </p>
                <p className="truncate text-[11px] opacity-85">
                  Destino: {confirmTarget.message}
                  {resetMode === "hard"
                    ? " — Se descartarán todos los cambios locales no commiteados."
                    : ` — Tus ${pendingCount} cambio(s) actual(es) se conservarán en tu copia local.`}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmTarget(null)}
                  className="rounded-lg border border-border-subtle bg-surface-0 px-2.5 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  autoFocus
                  disabled={busy}
                  onClick={() => void handleTriggerRestore(confirmTarget)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40 ${
                    resetMode === "hard"
                      ? "bg-rose-600 hover:bg-rose-500"
                      : "bg-emerald-600 hover:bg-emerald-500"
                  }`}
                >
                  <Check className="h-3.5 w-3.5" />
                  Confirmar Undo
                </button>
              </div>
            </div>
          )}

          {/* 3. Quick 1-Click Undo Hero Card (`HEAD@{0}` -> `HEAD@{1}`) */}
          {currentEntry && previousEntry && (
            <section className="rounded-xl border border-border-subtle bg-surface-2 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-tx-muted">
                    Deshacer última operación en 1 clic
                  </span>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-0 px-2 py-1">
                      <code className="font-mono-code text-[10px] text-tx-muted">
                        HEAD@{"{0}"}
                      </code>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getActionBadgeClass(
                          currentEntry.action
                        )}`}
                      >
                        {currentEntry.action}
                      </span>
                      <span className="max-w-44 truncate text-tx-secondary">
                        {currentEntry.message}
                      </span>
                    </span>

                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--accent-emerald-fg)]" />

                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] px-2 py-1">
                      <code className="font-mono-code text-[10px] font-semibold text-[var(--accent-emerald-fg)]">
                        HEAD@{"{1}"} · {previousEntry.shortNewOid}
                      </code>
                      <span className="max-w-48 truncate font-medium text-tx-primary">
                        {previousEntry.message}
                      </span>
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  autoFocus={!requiresConfirmation}
                  disabled={busy}
                  onClick={() => void handleTriggerRestore(previousEntry)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-40"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Deshacer a HEAD@{"{1}"}
                </button>
              </div>
            </section>
          )}

          {/* 4. Full Recent HEAD Reflog Timeline */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold text-tx-primary">
                <History className="h-3.5 w-3.5 text-[var(--accent-sky-fg)]" />
                Historial reciente de movimientos de HEAD ({entries.length})
              </h2>
              <span className="text-[11px] text-tx-muted">
                Solo local · Incluso commits huérfanos tras un reset aparecen aquí
              </span>
            </div>

            {loading && entries.length === 0 ? (
              <div className="flex items-center justify-center gap-2 rounded-xl border border-border-subtle bg-surface-2 py-10 text-xs text-tx-muted">
                <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-sky-fg)]" />
                Leyendo Git Reflog...
              </div>
            ) : entries.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border-subtle bg-surface-2 py-8 text-center text-xs text-tx-muted">
                Este repositorio aún no tiene entradas en el Reflog de{" "}
                <code className="font-mono-code">HEAD</code>.
              </div>
            ) : (
              <ul className="divide-y divide-border-subtle overflow-hidden rounded-xl border border-border-subtle bg-surface-2">
                {entries.map((entry) => {
                  const isCurrent = entry.index === 0;
                  const isConfirmingThis = confirmTarget?.index === entry.index;
                  return (
                    <li
                      key={`${entry.index}-${entry.newOid}`}
                      className={`flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs transition-colors ${
                        isConfirmingThis
                          ? "bg-[var(--accent-amber-bg)]"
                          : "hover:bg-surface-hover"
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <code className="rounded border border-border-subtle bg-surface-0 px-1.5 py-0.5 font-mono-code text-[10px] font-semibold text-tx-secondary">
                            HEAD@{"{"}
                            {entry.index}
                            {"}"}
                          </code>
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getActionBadgeClass(
                              entry.action
                            )}`}
                          >
                            {entry.action}
                          </span>
                          <code className="font-mono-code text-[11px] text-[var(--accent-sky-fg)]">
                            {entry.shortNewOid}
                          </code>
                          <span className="min-w-0 truncate font-medium text-tx-primary">
                            {entry.message}
                          </span>
                        </div>
                        <p className="text-[10px] text-tx-dim">
                          {entry.committerName} ·{" "}
                          {formatRelativeTime(entry.timestamp)}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onCopyText(
                              entry.newOid,
                              `Copiado SHA ${entry.shortNewOid}`
                            )
                          }
                          title={`Copiar SHA completo (${entry.shortNewOid})`}
                          aria-label={`Copiar SHA ${entry.shortNewOid}`}
                          className="rounded-md p-1.5 text-tx-muted hover:bg-surface-0 hover:text-tx-primary"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>

                        {isCurrent ? (
                          <span className="rounded-md border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] px-2.5 py-1 text-[10px] font-semibold text-[var(--accent-emerald-fg)]">
                            HEAD actual
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleTriggerRestore(entry)}
                            className="inline-flex items-center gap-1 rounded-lg border border-border-strong bg-surface-0 px-2.5 py-1 text-[11px] font-medium text-tx-primary hover:bg-surface-3 disabled:opacity-40"
                          >
                            <Undo2 className="h-3 w-3 text-[var(--accent-sky-fg)]" />
                            Restaurar aquí
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        {/* Footer */}
        <footer className="flex shrink-0 items-center justify-end border-t border-border-subtle bg-surface-2 px-5 py-3">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="rounded-lg border border-border-subtle px-3.5 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover"
          >
            Cerrar
          </button>
        </footer>
      </div>
    </dialog>
  );
}
