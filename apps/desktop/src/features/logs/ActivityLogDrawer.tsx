import { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Globe,
  Loader2,
  Sparkles,
  Terminal,
  Trash2,
} from "lucide-react";
import { formatShortcut } from "../../shared/platform";
import type { ProcessLogEntry, ProcessLogSource } from "../../shared/types";

type LogFilter = "all" | "git" | "hostingApi" | "localAi" | "errors";

const DEFAULT_DRAWER_HEIGHT = 225;
const MIN_DRAWER_HEIGHT = 135;
const MAX_DRAWER_HEIGHT = 500;
const HEIGHT_STORAGE_KEY = "gitloom.logDrawerHeight";

function loadStoredHeight(): number {
  try {
    const raw = window.localStorage.getItem(HEIGHT_STORAGE_KEY);
    if (!raw) return DEFAULT_DRAWER_HEIGHT;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_DRAWER_HEIGHT;
    return Math.max(
      MIN_DRAWER_HEIGHT,
      Math.min(MAX_DRAWER_HEIGHT, Math.round(parsed))
    );
  } catch {
    return DEFAULT_DRAWER_HEIGHT;
  }
}

function formatClockTime(epochMs: number): string {
  const d = new Date(epochMs);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

function formatDuration(durationMs: number | null): string {
  if (durationMs === null) return "en curso...";
  if (durationMs < 1000) return `${durationMs} ms`;
  return `${(durationMs / 1000).toFixed(2)} s`;
}

function sourceMeta(source: ProcessLogSource): {
  label: string;
  badgeClass: string;
  Icon: typeof Terminal;
} {
  switch (source) {
    case "git":
      return {
        label: "GIT",
        badgeClass:
          "border-[var(--accent-sky-border)] bg-[var(--accent-sky-bg)] text-[var(--accent-sky-fg)]",
        Icon: Terminal,
      };
    case "hostingApi":
      return {
        label: "API",
        badgeClass:
          "border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] text-[var(--accent-amber-fg)]",
        Icon: Globe,
      };
    case "localAi":
      return {
        label: "IA",
        badgeClass:
          "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] text-[var(--accent-emerald-fg)]",
        Icon: Sparkles,
      };
  }
}

interface ActivityLogDrawerProps {
  open: boolean;
  entries: ProcessLogEntry[];
  unseenErrorCount: number;
  onToggleOpen: () => void;
  onClear: () => void;
  onCopyText: (value: string, label: string) => void;
}

export function ActivityLogDrawer({
  open,
  entries,
  unseenErrorCount,
  onToggleOpen,
  onClear,
  onCopyText,
}: ActivityLogDrawerProps) {
  const [filter, setFilter] = useState<LogFilter>("all");
  const [height, setHeight] = useState<number>(loadStoredHeight);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ y: number; startHeight: number } | null>(null);

  const updateHeight = (next: number) => {
    const clamped = Math.round(
      Math.max(MIN_DRAWER_HEIGHT, Math.min(MAX_DRAWER_HEIGHT, next))
    );
    setHeight(clamped);
    try {
      window.localStorage.setItem(HEIGHT_STORAGE_KEY, String(clamped));
    } catch {
      // Ignore storage quota errors
    }
  };

  const runningEntries = useMemo(
    () => entries.filter((e) => e.status === "running"),
    [entries]
  );
  const totalErrorCount = useMemo(
    () => entries.filter((e) => e.status === "error").length,
    [entries]
  );

  const filteredEntries = useMemo(() => {
    switch (filter) {
      case "git":
        return entries.filter((e) => e.source === "git");
      case "hostingApi":
        return entries.filter((e) => e.source === "hostingApi");
      case "localAi":
        return entries.filter((e) => e.source === "localAi");
      case "errors":
        return entries.filter((e) => e.status === "error");
      default:
        return entries;
    }
  }, [entries, filter]);

  const latestEntry = entries[0] ?? null;
  const activeProcess = runningEntries[0] ?? null;

  const formatEntryForClipboard = (entry: ProcessLogEntry): string => {
    const lines = [
      `[${formatClockTime(entry.timestampMs)}] (${entry.source.toUpperCase()}) $ ${entry.command}`,
      `Status: ${entry.status.toUpperCase()}${
        entry.exitCode !== null ? ` (code ${entry.exitCode})` : ""
      } · Duration: ${formatDuration(entry.durationMs)}`,
    ];
    if (entry.repoPath) {
      lines.push(`Repo: ${entry.repoPath}`);
    }
    if (entry.stdout) {
      lines.push(`--- stdout ---\n${entry.stdout}`);
    }
    if (entry.stderr) {
      lines.push(`--- stderr ---\n${entry.stderr}`);
    }
    return lines.join("\n");
  };

  const handleCopyAll = () => {
    if (filteredEntries.length === 0) return;
    const dump = filteredEntries.map(formatEntryForClipboard).join("\n\n");
    onCopyText(dump, "Copied process logs to clipboard");
  };

  const filterOptions: ReadonlyArray<{
    id: LogFilter;
    label: string;
    count?: number;
  }> = [
    { id: "all", label: "Todos", count: entries.length },
    {
      id: "git",
      label: "Git",
      count: entries.filter((e) => e.source === "git").length,
    },
    {
      id: "hostingApi",
      label: "API",
      count: entries.filter((e) => e.source === "hostingApi").length,
    },
    {
      id: "localAi",
      label: "IA Local",
      count: entries.filter((e) => e.source === "localAi").length,
    },
    { id: "errors", label: "Errores", count: totalErrorCount },
  ];

  return (
    <section
      aria-label="Consola de procesos en vivo"
      className="flex shrink-0 flex-col border-t border-border-subtle bg-surface-1"
    >
      {/* Horizontal Drag Resizer when Drawer is Expanded */}
      {open && (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Redimensionar consola de procesos"
          aria-valuemin={MIN_DRAWER_HEIGHT}
          aria-valuemax={MAX_DRAWER_HEIGHT}
          aria-valuenow={height}
          tabIndex={0}
          title="Arrastra para redimensionar (doble clic para restablecer)"
          onDoubleClick={() => updateHeight(DEFAULT_DRAWER_HEIGHT)}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            dragStartRef.current = { y: e.clientY, startHeight: height };
            setDragging(true);
          }}
          onPointerMove={(e) => {
            if (!dragStartRef.current) return;
            const delta = dragStartRef.current.y - e.clientY;
            updateHeight(dragStartRef.current.startHeight + delta);
          }}
          onPointerUp={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
            dragStartRef.current = null;
            setDragging(false);
          }}
          onLostPointerCapture={() => {
            dragStartRef.current = null;
            setDragging(false);
          }}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 36 : 14;
            if (e.key === "ArrowUp") {
              e.preventDefault();
              updateHeight(height + step);
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              updateHeight(height - step);
            } else if (e.key === "Home") {
              e.preventDefault();
              updateHeight(MIN_DRAWER_HEIGHT);
            } else if (e.key === "End") {
              e.preventDefault();
              updateHeight(MAX_DRAWER_HEIGHT);
            }
          }}
          className="group flex h-1.5 w-full cursor-row-resize touch-none items-center justify-center select-none focus:outline-none"
        >
          <span
            aria-hidden="true"
            className={`w-full transition-colors ${
              dragging
                ? "h-0.5 bg-emerald-500"
                : "h-px bg-border-subtle group-hover:h-0.5 group-hover:bg-sky-500/80 group-focus-visible:h-0.5 group-focus-visible:bg-emerald-500"
            }`}
          />
        </div>
      )}

      {/* Compact Always-Visible Header / Status Bar */}
      <div className="flex h-7 shrink-0 items-center justify-between gap-3 bg-surface-2 px-3 text-[11px]">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            aria-expanded={open}
            onClick={onToggleOpen}
            title={`Mostrar u ocultar Consola de Procesos (${formatShortcut("J")})`}
            className="flex items-center gap-1.5 rounded px-1.5 py-0.5 font-medium text-tx-secondary transition-colors hover:bg-surface-hover hover:text-tx-primary"
          >
            {open ? (
              <ChevronDown className="h-3.5 w-3.5 text-tx-muted" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5 text-tx-muted" />
            )}
            <Terminal className="h-3.5 w-3.5 text-[var(--accent-sky-fg)]" />
            <span>Procesos</span>
            <span className="rounded bg-surface-3 px-1.5 font-mono-code text-[10px] text-tx-muted">
              {entries.length}
            </span>
          </button>

          {activeProcess && (
            <span className="flex items-center gap-1.5 truncate rounded-full border border-[var(--accent-sky-border)] bg-[var(--accent-sky-bg)] px-2 py-0.5 font-mono-code text-[10px] font-medium text-[var(--accent-sky-fg)]">
              <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
              <span className="max-w-64 truncate">{activeProcess.command}</span>
            </span>
          )}

          {unseenErrorCount > 0 && !open && (
            <button
              type="button"
              onClick={() => {
                setFilter("errors");
                onToggleOpen();
              }}
              className="flex items-center gap-1 rounded-full border border-[var(--accent-rose-border)] bg-[var(--accent-rose-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-rose-fg)] hover:opacity-90"
            >
              <AlertCircle className="h-3 w-3" />
              {unseenErrorCount} {unseenErrorCount === 1 ? "error" : "errores"}
            </button>
          )}
        </div>

        {/* Right Side: Filter & Actions when open, or latest command preview when collapsed */}
        {open ? (
          <div className="flex items-center gap-1.5">
            <div
              role="group"
              aria-label="Filtrar registros por tipo"
              className="flex items-center gap-0.5 rounded-md border border-border-subtle bg-surface-0 p-0.5"
            >
              {filterOptions.map((opt) => {
                const active = filter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilter(opt.id)}
                    className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                      active
                        ? opt.id === "errors"
                          ? "bg-[var(--accent-rose-bg)] text-[var(--accent-rose-fg)]"
                          : "bg-surface-3 text-tx-primary"
                        : "text-tx-muted hover:text-tx-primary"
                    }`}
                  >
                    <span>{opt.label}</span>
                    {typeof opt.count === "number" && opt.count > 0 && (
                      <span className="font-mono-code opacity-75">
                        {opt.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={filteredEntries.length === 0}
              onClick={handleCopyAll}
              title="Copiar registros visibles"
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-tx-muted hover:bg-surface-hover hover:text-tx-primary disabled:opacity-40"
            >
              <Copy className="h-3 w-3" />
              <span className="hidden sm:inline">Copiar</span>
            </button>

            <button
              type="button"
              disabled={entries.length === 0}
              onClick={onClear}
              title="Limpiar consola de procesos"
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-tx-muted hover:bg-surface-hover hover:text-tx-primary disabled:opacity-40"
            >
              <Trash2 className="h-3 w-3" />
              <span className="hidden sm:inline">Limpiar</span>
            </button>
          </div>
        ) : (
          <div className="flex min-w-0 items-center gap-2 text-[10px] text-tx-muted">
            {latestEntry && !activeProcess && (
              <button
                type="button"
                onClick={onToggleOpen}
                className="flex min-w-0 items-center gap-1.5 truncate hover:text-tx-primary"
              >
                {latestEntry.status === "error" ? (
                  <AlertCircle className="h-3 w-3 shrink-0 text-[var(--accent-rose-fg)]" />
                ) : (
                  <CheckCircle2 className="h-3 w-3 shrink-0 text-[var(--accent-emerald-fg)]" />
                )}
                <span className="max-w-72 truncate font-mono-code">
                  {latestEntry.command}
                </span>
                <span className="shrink-0 opacity-70">
                  ({formatDuration(latestEntry.durationMs)})
                </span>
              </button>
            )}
            <span className="hidden shrink-0 rounded border border-border-subtle bg-surface-0 px-1.5 py-0.2 font-mono-code text-[9px] text-tx-dim sm:inline">
              {formatShortcut("J")}
            </span>
          </div>
        )}
      </div>

      {/* Expanded Console Entries List */}
      {open && (
        <div
          style={{ height }}
          className="overflow-y-auto border-t border-border-subtle bg-surface-0 font-mono-code text-xs"
        >
          {filteredEntries.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-1 px-4 text-center font-sans text-xs text-tx-muted">
              <Terminal className="h-5 w-5 text-tx-dim" />
              <p>
                {entries.length === 0
                  ? "Aún no se han ejecutado procesos en esta sesión. Cada comando Git, llamada API o proceso de IA aparecerá aquí en vivo."
                  : "No hay procesos que coincidan con el filtro seleccionado."}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-row-divider">
              {filteredEntries.map((entry) => {
                const meta = sourceMeta(entry.source);
                const hasOutput =
                  Boolean(entry.stdout.trim()) || Boolean(entry.stderr.trim());
                return (
                  <details
                    key={entry.id}
                    open={entry.status === "error"}
                    className="log-entry-details group"
                  >
                    <summary className="flex cursor-pointer items-center justify-between gap-3 px-3 py-1.5 transition-colors hover:bg-surface-hover select-none">
                      <div className="flex min-w-0 items-center gap-2">
                        <ChevronRight className="log-chevron h-3.5 w-3.5 shrink-0 text-tx-dim" />
                        {entry.status === "running" ? (
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent-sky-fg)]" />
                        ) : entry.status === "error" ? (
                          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[var(--accent-rose-fg)]" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent-emerald-fg)]" />
                        )}

                        <span className="shrink-0 text-[10px] text-tx-dim">
                          {formatClockTime(entry.timestampMs)}
                        </span>

                        <span
                          className={`shrink-0 rounded border px-1.5 py-0.2 text-[9px] font-semibold ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>

                        <span
                          className={`truncate text-[11px] ${
                            entry.status === "error"
                              ? "font-semibold text-[var(--accent-rose-fg)]"
                              : "text-tx-primary"
                          }`}
                        >
                          {entry.command}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-2 text-[10px] text-tx-muted">
                        {entry.exitCode !== null && entry.exitCode !== 0 && (
                          <span className="rounded bg-[var(--accent-rose-bg)] px-1.5 py-0.5 font-semibold text-[var(--accent-rose-fg)]">
                            exit {entry.exitCode}
                          </span>
                        )}
                        {!hasOutput && entry.status === "success" && (
                          <span className="text-tx-dim">ok</span>
                        )}
                        <span className="tabular-nums">
                          {formatDuration(entry.durationMs)}
                        </span>
                      </div>
                    </summary>

                    <div className="space-y-2 border-t border-border-subtle/60 bg-surface-1 px-4 py-2.5 text-[11px]">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-tx-muted">
                        <div className="flex flex-wrap items-center gap-2">
                          <span>
                            Comando:{" "}
                            <code className="text-tx-primary">
                              $ {entry.command}
                            </code>
                          </span>
                          {entry.repoPath && (
                            <span className="text-tx-dim">
                              · Repo: {entry.repoPath}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onCopyText(
                              formatEntryForClipboard(entry),
                              "Copied command log entry"
                            )
                          }
                          className="flex items-center gap-1 rounded border border-border-subtle bg-surface-2 px-2 py-0.5 font-sans text-[10px] text-tx-secondary hover:bg-surface-hover hover:text-tx-primary"
                        >
                          <Copy className="h-3 w-3" />
                          Copiar salida
                        </button>
                      </div>

                      {entry.stderr.trim() && (
                        <div className="space-y-1">
                          <span className="block font-sans text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-rose-fg)]">
                            stderr
                          </span>
                          <pre className="max-h-44 overflow-auto rounded-lg border border-[var(--accent-rose-border)] bg-[var(--notice-err-bg)] p-2.5 whitespace-pre-wrap break-words text-[11px] leading-relaxed text-[var(--notice-err-fg)]">
                            {entry.stderr}
                          </pre>
                        </div>
                      )}

                      {entry.stdout.trim() && (
                        <div className="space-y-1">
                          <span className="block font-sans text-[10px] font-semibold uppercase tracking-wider text-tx-muted">
                            stdout
                          </span>
                          <pre className="max-h-44 overflow-auto rounded-lg border border-border-subtle bg-surface-0 p-2.5 whitespace-pre-wrap break-words text-[11px] leading-relaxed text-tx-secondary">
                            {entry.stdout}
                          </pre>
                        </div>
                      )}

                      {!entry.stdout.trim() && !entry.stderr.trim() && (
                        <p className="font-sans text-[11px] italic text-tx-dim">
                          {entry.status === "running"
                            ? "Ejecutando proceso en segundo plano..."
                            : "Proceso completado sin salida en stdout/stderr."}
                        </p>
                      )}
                    </div>
                  </details>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
