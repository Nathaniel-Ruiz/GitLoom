import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  CheckCircle2,
  FileCode2,
  Flame,
  GitBranch,
  Loader2,
  RefreshCw,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { gitApi } from "../../shared/ipc";
import type { BranchInfo, DailyCommitCount, RepoInsights } from "../../shared/types";

const HEATMAP_WEEKS = 20;
const MONTH_LABELS = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Oct",
  "Nov",
  "Dic",
] as const;

interface HeatmapCell {
  ymd: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
  weekIndex: number;
  dayOfWeek: number;
}

function formatLocalYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function buildHeatmapGrid(dailyActivity: DailyCommitCount[]): {
  cells: HeatmapCell[];
  monthHeaders: Array<{ weekIndex: number; label: string }>;
  totalWindowCommits: number;
} {
  const map = new Map<string, number>();
  for (const item of dailyActivity) {
    map.set(item.date, (map.get(item.date) ?? 0) + item.count);
  }

  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const endSundayOffset = today.getDay(); // 0 = Sun .. 6 = Sat
  const startDate = new Date(today);
  startDate.setDate(
    today.getDate() - endSundayOffset - (HEATMAP_WEEKS - 1) * 7
  );

  const rawCells: Array<{
    ymd: string;
    count: number;
    weekIndex: number;
    dayOfWeek: number;
    month: number;
  }> = [];

  let maxCount = 0;
  let totalWindowCommits = 0;

  for (let w = 0; w < HEATMAP_WEEKS; w++) {
    for (let dow = 0; dow < 7; dow++) {
      const cur = new Date(startDate);
      cur.setDate(startDate.getDate() + w * 7 + dow);
      if (cur > today) {
        continue;
      }
      const ymd = formatLocalYmd(cur);
      const count = map.get(ymd) ?? 0;
      if (count > maxCount) maxCount = count;
      totalWindowCommits += count;
      rawCells.push({
        ymd,
        count,
        weekIndex: w,
        dayOfWeek: dow,
        month: cur.getMonth(),
      });
    }
  }

  const computeLevel = (count: number): 0 | 1 | 2 | 3 | 4 => {
    if (count <= 0 || maxCount <= 0) return 0;
    if (maxCount <= 3) {
      return Math.min(4, count + 1) as 1 | 2 | 3 | 4;
    }
    const ratio = count / maxCount;
    if (ratio <= 0.25) return 1;
    if (ratio <= 0.5) return 2;
    if (ratio <= 0.75) return 3;
    return 4;
  };

  const monthHeaders: Array<{ weekIndex: number; label: string }> = [];
  let prevMonth = -1;
  for (let w = 0; w < HEATMAP_WEEKS; w++) {
    const firstOfWeek = rawCells.find((c) => c.weekIndex === w);
    if (firstOfWeek && firstOfWeek.month !== prevMonth) {
      prevMonth = firstOfWeek.month;
      monthHeaders.push({
        weekIndex: w,
        label: MONTH_LABELS[firstOfWeek.month] ?? "",
      });
    }
  }

  const cells: HeatmapCell[] = rawCells.map((c) => ({
    ymd: c.ymd,
    count: c.count,
    level: computeLevel(c.count),
    weekIndex: c.weekIndex,
    dayOfWeek: c.dayOfWeek,
  }));

  return { cells, monthHeaders, totalWindowCommits };
}

function getHeatmapFill(level: 0 | 1 | 2 | 3 | 4): string {
  switch (level) {
    case 0:
      return "var(--surface-0)";
    case 1:
      return "rgb(16 185 129 / 0.26)";
    case 2:
      return "rgb(16 185 129 / 0.48)";
    case 3:
      return "rgb(16 185 129 / 0.74)";
    case 4:
      return "var(--accent)";
  }
}

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

interface RepoInsightsModalProps {
  open: boolean;
  repoPath: string;
  repoName: string;
  defaultBranchName: string;
  branches: BranchInfo[];
  busy?: boolean;
  onClose: () => void;
  onBranchesDeleted: () => Promise<void>;
  onNotify: (kind: "ok" | "error", text: string) => void;
}

export function RepoInsightsModal({
  open,
  repoPath,
  repoName,
  defaultBranchName,
  branches,
  busy = false,
  onClose,
  onBranchesDeleted,
  onNotify,
}: RepoInsightsModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const baseId = useId();

  const [baseBranch, setBaseBranch] = useState<string>(defaultBranchName);
  const [insights, setInsights] = useState<RepoInsights | null>(null);
  const [loading, setLoading] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [selectedMerged, setSelectedMerged] = useState<string[]>([]);

  const localBranches = useMemo(
    () => branches.filter((b) => !b.isRemote),
    [branches]
  );

  const loadInsights = useCallback(
    async (targetBase: string | null) => {
      if (!repoPath) return;
      setLoading(true);
      try {
        const res = await gitApi.getRepoInsights(repoPath, targetBase, 900);
        setInsights(res);
        setBaseBranch(res.baseBranch);
        setSelectedMerged(res.mergedBranches);
      } catch (err) {
        onNotify("error", String(err));
      } finally {
        setLoading(false);
      }
    },
    [repoPath, onNotify]
  );

  useEffect(() => {
    if (open) {
      void loadInsights(defaultBranchName);
    }
  }, [open, defaultBranchName, loadInsights]);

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

  const heatmap = useMemo(
    () => buildHeatmapGrid(insights?.dailyActivity ?? []),
    [insights?.dailyActivity]
  );

  const handleToggleBranch = (branchName: string) => {
    setSelectedMerged((prev) =>
      prev.includes(branchName)
        ? prev.filter((b) => b !== branchName)
        : [...prev, branchName]
    );
  };

  const handleCleanupMerged = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cleaning || busy || selectedMerged.length === 0) return;

    setCleaning(true);
    try {
      const res = await gitApi.deleteMergedBranches(repoPath, selectedMerged);
      await onBranchesDeleted();
      await loadInsights(baseBranch);

      if (res.failed.length > 0) {
        onNotify(
          "error",
          `Eliminadas ${res.deleted.length} ramas; ${res.failed.length} no pudieron borrarse (${res.failed[0]})`
        );
      } else {
        onNotify(
          "ok",
          `Limpiadas ${res.deleted.length} ${
            res.deleted.length === 1
              ? "rama local ya fusionada"
              : "ramas locales ya fusionadas"
          } (git branch -d)`
        );
      }
    } catch (err) {
      onNotify("error", String(err));
    } finally {
      setCleaning(false);
    }
  };

  const CELL_SIZE = 13;
  const CELL_GAP = 3;
  const STEP = CELL_SIZE + CELL_GAP;
  const LEFT_PAD = 28;
  const TOP_PAD = 18;
  const svgWidth = LEFT_PAD + HEATMAP_WEEKS * STEP + 4;
  const svgHeight = TOP_PAD + 7 * STEP + 2;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="w-full max-w-3xl overflow-hidden"
    >
      <div className="flex max-h-[90vh] flex-col bg-surface-1">
        {/* Header */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border-subtle bg-surface-2 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] text-[var(--accent-emerald-fg)]">
              <BarChart3 className="h-4 w-4" />
            </span>
            <div>
              <h1 id={titleId} className="text-sm font-semibold text-tx-primary">
                Estadísticas &amp; Limpieza de Ramas · {repoName}
              </h1>
              <p className="text-[11px] text-tx-muted">
                Actividad de commits, principales contribuciones, archivos frecuentes y ramas ya fusionadas
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={loading || cleaning}
              onClick={() => void loadInsights(baseBranch)}
              title="Recalcular estadísticas"
              aria-label="Recalcular estadísticas"
              className="rounded-lg p-1.5 text-tx-muted hover:bg-surface-hover hover:text-tx-primary disabled:opacity-40"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
            </button>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Cerrar ventana de estadísticas"
              className="rounded-lg p-1.5 text-tx-muted hover:bg-surface-hover hover:text-tx-primary"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Content */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          {loading && !insights ? (
            <div className="flex items-center justify-center gap-2 py-14 text-xs text-tx-muted">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-emerald-fg)]" />
              Calculando actividad del repositorio...
            </div>
          ) : insights ? (
            <>
              {/* 1. KPI Summary Strip */}
              <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-border-subtle bg-surface-2 p-3">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-tx-muted">
                    Commits Escaneados
                  </span>
                  <span className="mt-1 block font-mono-code text-lg font-bold text-tx-primary">
                    {insights.totalCommits}
                  </span>
                </div>
                <div className="rounded-xl border border-border-subtle bg-surface-2 p-3">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-tx-muted">
                    Días con Actividad
                  </span>
                  <span className="mt-1 block font-mono-code text-lg font-bold text-[var(--accent-emerald-fg)]">
                    {insights.dailyActivity.length}
                  </span>
                </div>
                <div className="rounded-xl border border-border-subtle bg-surface-2 p-3">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-tx-muted">
                    Contribuidores
                  </span>
                  <span className="mt-1 block font-mono-code text-lg font-bold text-[var(--accent-sky-fg)]">
                    {insights.topAuthors.length}
                  </span>
                </div>
                <div className="rounded-xl border border-border-subtle bg-surface-2 p-3">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-tx-muted">
                    Ramas Obsoletas
                  </span>
                  <span
                    className={`mt-1 block font-mono-code text-lg font-bold ${
                      insights.mergedBranches.length > 0
                        ? "text-[var(--accent-amber-fg)]"
                        : "text-[var(--accent-emerald-fg)]"
                    }`}
                  >
                    {insights.mergedBranches.length}
                  </span>
                </div>
              </section>

              {/* 2. 20-Week SVG Contribution Heatmap */}
              <section className="rounded-xl border border-border-subtle bg-surface-2 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-1.5 text-xs font-semibold text-tx-primary">
                      <Flame className="h-3.5 w-3.5 text-[var(--accent-emerald-fg)]" />
                      Mapa de Actividad (últimas {HEATMAP_WEEKS} semanas)
                    </h2>
                    <p className="text-[11px] text-tx-muted">
                      {heatmap.totalWindowCommits}{" "}
                      {heatmap.totalWindowCommits === 1 ? "commit" : "commits"}{" "}
                      registrados en este periodo
                    </p>
                  </div>

                  <div className="flex items-center gap-1 text-[10px] text-tx-muted">
                    <span>Menos</span>
                    {([0, 1, 2, 3, 4] as const).map((lvl) => (
                      <span
                        key={lvl}
                        style={{ backgroundColor: getHeatmapFill(lvl) }}
                        className="inline-block h-3 w-3 rounded-[3px] border border-border-subtle"
                      />
                    ))}
                    <span>Más</span>
                  </div>
                </div>

                <div className="overflow-x-auto pb-1">
                  <svg
                    width={svgWidth}
                    height={svgHeight}
                    role="img"
                    aria-label={`Mapa de calor de actividad con ${heatmap.totalWindowCommits} commits en las últimas ${HEATMAP_WEEKS} semanas`}
                    className="block"
                  >
                    {heatmap.monthHeaders.map((m) => (
                      <text
                        key={`month-${m.weekIndex}`}
                        x={LEFT_PAD + m.weekIndex * STEP}
                        y={11}
                        fill="var(--text-muted)"
                        fontSize="10"
                      >
                        {m.label}
                      </text>
                    ))}

                    {[
                      { dow: 1, label: "Lun" },
                      { dow: 3, label: "Mié" },
                      { dow: 5, label: "Vie" },
                    ].map((row) => (
                      <text
                        key={row.label}
                        x={0}
                        y={TOP_PAD + row.dow * STEP + 10}
                        fill="var(--text-dim)"
                        fontSize="9.5"
                      >
                        {row.label}
                      </text>
                    ))}

                    {heatmap.cells.map((cell) => (
                      <rect
                        key={cell.ymd}
                        x={LEFT_PAD + cell.weekIndex * STEP}
                        y={TOP_PAD + cell.dayOfWeek * STEP}
                        width={CELL_SIZE}
                        height={CELL_SIZE}
                        rx={3}
                        fill={getHeatmapFill(cell.level)}
                        stroke="var(--border-subtle)"
                        strokeWidth={0.8}
                      >
                        <title>
                          {cell.ymd} · {cell.count}{" "}
                          {cell.count === 1 ? "commit" : "commits"}
                        </title>
                      </rect>
                    ))}
                  </svg>
                </div>
              </section>

              {/* 3. Top Contributors & Most Frequently Modified Files */}
              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                <section className="rounded-xl border border-border-subtle bg-surface-2 p-4">
                  <h2 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-tx-primary">
                    <Users className="h-3.5 w-3.5 text-[var(--accent-sky-fg)]" />
                    Principales Autores
                  </h2>
                  {insights.topAuthors.length === 0 ? (
                    <p className="text-xs text-tx-muted">Sin commits aún.</p>
                  ) : (
                    <ul className="space-y-2">
                      {insights.topAuthors.slice(0, 6).map((author) => {
                        const pct =
                          insights.totalCommits > 0
                            ? Math.max(
                                4,
                                Math.round(
                                  (author.commits / insights.totalCommits) * 100
                                )
                              )
                            : 0;
                        return (
                          <li
                            key={`${author.name}-${author.email}`}
                            className="space-y-1 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex min-w-0 items-center gap-2">
                                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-3 text-[9px] font-bold text-[var(--accent-sky-fg)]">
                                  {initialsFromName(author.name)}
                                </span>
                                <span className="truncate font-medium text-tx-primary">
                                  {author.name}
                                </span>
                              </span>
                              <span className="shrink-0 font-mono-code text-[11px] text-tx-secondary">
                                {author.commits} ({pct}%)
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-0">
                              <div
                                style={{ width: `${Math.min(100, pct)}%` }}
                                className="h-full rounded-full bg-[var(--accent-sky-fg)]"
                              />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>

                <section className="rounded-xl border border-border-subtle bg-surface-2 p-4">
                  <h2 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-tx-primary">
                    <FileCode2 className="h-3.5 w-3.5 text-[var(--accent-amber-fg)]" />
                    Archivos Más Frecuentes
                  </h2>
                  {insights.hotFiles.length === 0 ? (
                    <p className="text-xs text-tx-muted">
                      Sin archivos modificados detectados.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {insights.hotFiles.map((f) => (
                        <li
                          key={f.path}
                          className="flex items-center justify-between gap-2 rounded-lg bg-surface-0 px-2.5 py-1.5 text-[11px]"
                        >
                          <code
                            title={f.path}
                            className="min-w-0 truncate font-mono-code text-tx-secondary"
                          >
                            {f.path}
                          </code>
                          <span className="shrink-0 rounded border border-border-subtle bg-surface-2 px-1.5 py-0.5 font-mono-code text-[10px] font-semibold text-[var(--accent-amber-fg)]">
                            {f.touches}x
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>

              {/* 4. Safe Merged Local Branch Detector & Batch Cleanup */}
              <section className="rounded-xl border border-border-subtle bg-surface-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-1.5 text-xs font-semibold text-tx-primary">
                      <GitBranch className="h-3.5 w-3.5 text-[var(--accent-emerald-fg)]" />
                      Limpieza Segura de Ramas Locales Fusionadas
                    </h2>
                    <p className="mt-0.5 text-[11px] text-tx-muted">
                      Detecta ramas locales cuyos commits ya forman parte de la rama base y las elimina con{" "}
                      <code className="font-mono-code">git branch -d</code> (nunca toca{" "}
                      <code className="font-mono-code">HEAD</code> ni ramas principales).
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <label
                      htmlFor={`${baseId}-base-select`}
                      className="text-[11px] font-medium text-tx-secondary"
                    >
                      Rama base:
                    </label>
                    <select
                      id={`${baseId}-base-select`}
                      name="insightsBaseBranch"
                      value={baseBranch}
                      onChange={(e) => {
                        const next = e.target.value;
                        setBaseBranch(next);
                        void loadInsights(next);
                      }}
                      className="rounded-lg border border-border-subtle bg-surface-0 px-2.5 py-1 font-mono-code text-xs text-tx-primary focus:border-emerald-500/60 focus:outline-none"
                    >
                      {localBranches.map((b) => (
                        <option key={b.name} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {insights.mergedBranches.length === 0 ? (
                  <div className="mt-3 flex items-center gap-2.5 rounded-xl border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] px-3.5 py-3 text-xs text-[var(--accent-emerald-fg)]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      ¡Todo limpio! No hay ramas locales obsoletas ya fusionadas en{" "}
                      <code className="font-mono-code font-semibold">
                        {insights.baseBranch}
                      </code>
                      .
                    </span>
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => void handleCleanupMerged(e)}
                    className="mt-3 space-y-3"
                  >
                    <fieldset className="space-y-2">
                      <div className="flex items-center justify-between">
                        <legend className="text-[11px] font-semibold text-tx-secondary">
                          Selecciona las ramas ya fusionadas en{" "}
                          <code className="font-mono-code text-[var(--accent-emerald-fg)]">
                            {insights.baseBranch}
                          </code>{" "}
                          para limpiar:
                        </legend>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedMerged((prev) =>
                              prev.length === insights.mergedBranches.length
                                ? []
                                : [...insights.mergedBranches]
                            )
                          }
                          className="text-[11px] font-medium text-[var(--accent-sky-fg)] hover:underline"
                        >
                          {selectedMerged.length ===
                          insights.mergedBranches.length
                            ? "Deseleccionar todas"
                            : "Seleccionar todas"}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {insights.mergedBranches.map((branch) => {
                          const cbId = `${baseId}-merged-${branch}`;
                          const checked = selectedMerged.includes(branch);
                          return (
                            <div
                              key={branch}
                              className="flex items-center gap-2 rounded-lg border border-border-subtle bg-surface-0 px-2.5 py-1.5"
                            >
                              <input
                                id={cbId}
                                type="checkbox"
                                name="mergedBranchesToDelete"
                                value={branch}
                                checked={checked}
                                onChange={() => handleToggleBranch(branch)}
                                className="rounded border-border-strong"
                              />
                              <label
                                htmlFor={cbId}
                                className="min-w-0 flex-1 cursor-pointer truncate font-mono-code text-xs text-tx-primary"
                              >
                                {branch}
                              </label>
                            </div>
                          );
                        })}
                      </div>
                    </fieldset>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={
                          cleaning || busy || selectedMerged.length === 0
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rose-500 disabled:opacity-40"
                      >
                        {cleaning ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Limpiando ramas...
                          </>
                        ) : (
                          <>
                            <Trash2 className="h-3.5 w-3.5" />
                            Limpiar {selectedMerged.length}{" "}
                            {selectedMerged.length === 1
                              ? "rama fusionada"
                              : "ramas fusionadas"}{" "}
                            (git branch -d)
                          </>
                        )}
                      </button>
                    </div>
                  </form>
                )}
              </section>
            </>
          ) : null}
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
