import { useId } from "react";
import {
  CheckCircle2,
  Cpu,
  Download,
  Languages,
  Loader2,
  Moon,
  Sparkles,
  Zap,
} from "lucide-react";
import type {
  AiDownloadProgress,
  AiModelSpec,
  AiModelTier,
  AiOutputLanguage,
  AiRuntimeStatus,
} from "../../shared/types";

export const AI_TIER_STORAGE_KEY = "gitloom.aiTier";

const FALLBACK_CATALOG: AiModelSpec[] = [
  {
    tier: "light",
    label: "Qwen 2.5 Coder 1.5B (Ligero · Recomendado)",
    modelFilename: "Qwen2.5-Coder-1.5B-Instruct-Q4_K_M.gguf",
    downloadUrl: "",
    approxDiskMb: 980,
    approxRamMb: 1200,
    recommended: true,
    description:
      "Mejor comprensión de diffs multi-archivo y bloques de conflicto con fusión semántica precisa.",
  },
  {
    tier: "ultralight",
    label: "Qwen 2.5 Coder 0.5B (Ultraligero)",
    modelFilename: "Qwen2.5-Coder-0.5B-Instruct-Q4_K_M.gguf",
    downloadUrl: "",
    approxDiskMb: 390,
    approxRamMb: 550,
    recommended: false,
    description:
      "Respuesta sub-segundo y huella mínima de memoria para equipos con poca RAM.",
  },
];

interface AiModelManagerSectionProps {
  status: AiRuntimeStatus | null;
  downloadProgress: AiDownloadProgress | null;
  downloading: boolean;
  onSelectTier: (tier: AiModelTier) => Promise<void>;
  onSelectLanguage: (language: AiOutputLanguage) => Promise<void>;
  onDownloadTier: (tier: AiModelTier) => Promise<void>;
  onStopEngine: () => Promise<void>;
  continueLabel?: string;
  onContinueReady?: () => void;
}

export function AiModelManagerSection({
  status,
  downloadProgress,
  downloading,
  onSelectTier,
  onSelectLanguage,
  onDownloadTier,
  onStopEngine,
  continueLabel,
  onContinueReady,
}: AiModelManagerSectionProps) {
  const baseId = useId();
  const progressId = `${baseId}-download-progress`;

  const catalog = status?.catalog?.length ? status.catalog : FALLBACK_CATALOG;
  const preferredTier: AiModelTier = status?.preferredTier ?? "light";
  const preferredLanguage: AiOutputLanguage =
    status?.preferredLanguage ?? "spanish";
  const installedTiers = status?.installedTiers ?? [];
  const sidecarInstalled = status?.sidecarInstalled ?? false;
  const preferredReady =
    sidecarInstalled && installedTiers.includes(preferredTier);
  const isRunning = status?.state === "running";
  const idleMinutes = status
    ? Math.round((status.idleTimeoutSecs / 60) * 10) / 10
    : 2.5;

  const selectedSpec =
    catalog.find((item) => item.tier === preferredTier) ?? catalog[0];

  const isDeterminateProgress =
    Boolean(downloadProgress?.totalBytes) &&
    (downloadProgress?.percent ?? 0) > 0;

  return (
    <div className="space-y-5">
      {/* Engine Live Runtime Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-surface-2 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
              isRunning
                ? "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] text-[var(--accent-emerald-fg)]"
                : "border-border-subtle bg-surface-3 text-tx-secondary"
            }`}
          >
            <Cpu className="h-4 w-4" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-tx-primary">
                Estado del Motor Local (`llama-server`)
              </span>
              {downloading || status?.state === "downloading" ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-sky-border)] bg-[var(--accent-sky-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-sky-fg)]">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Descargando internamente...
                </span>
              ) : isRunning ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-emerald-fg)]">
                  <Zap className="h-3 w-3" />
                  Activo · {status?.activeTier === "ultralight" ? "0.5B" : "1.5B"}
                </span>
              ) : preferredReady ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-border-strong bg-surface-3 px-2 py-0.5 text-[10px] font-medium text-tx-secondary">
                  <Moon className="h-3 w-3 text-[var(--accent-sky-fg)]" />
                  Dormido · 0 MB RAM
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--accent-amber-fg)]">
                  Pendiente de descarga · 0 MB RAM
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-tx-muted">
              {isRunning
                ? `Escuchando solo en ${status?.endpoint ?? "127.0.0.1"} · Se apagará automáticamente tras ${idleMinutes} min sin uso.`
                : preferredReady
                  ? `Listo para despertar bajo demanda y liberar el 100% de la RAM tras ${idleMinutes} min de inactividad.`
                  : "100% privado y local: descarga el motor y modelo elegido en 1 clic sin usar terminal."}
            </p>
          </div>
        </div>

        {isRunning && (
          <button
            type="button"
            disabled={downloading}
            onClick={() => void onStopEngine()}
            className="flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface-3 px-2.5 py-1.5 text-[11px] font-medium text-tx-secondary transition-colors hover:bg-surface-hover hover:text-tx-primary disabled:opacity-40"
          >
            <Moon className="h-3.5 w-3.5 text-[var(--accent-sky-fg)]" />
            Dormir ahora (Liberar RAM)
          </button>
        )}
      </div>

      {/* Commit Output Language Selector (No Spanglish) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-surface-2 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <Languages className="h-4 w-4 shrink-0 text-[var(--accent-sky-fg)]" />
          <div>
            <span className="block text-xs font-semibold text-tx-primary">
              Idioma de redacción para ✨ AI Commit
            </span>
            <span className="block text-[11px] text-tx-muted">
              Fija un solo idioma natural (sin mezclar Spanglish ni copiar slugs de archivos).
            </span>
          </div>
        </div>

        <div
          role="group"
          aria-label="Idioma de redacción de commits"
          className="inline-flex rounded-lg border border-border-subtle bg-surface-0 p-0.5 text-xs"
        >
          {(
            [
              { id: "spanish" as const, label: "Español (ES)" },
              { id: "english" as const, label: "English (EN)" },
            ] as const
          ).map((opt) => {
            const active = preferredLanguage === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => void onSelectLanguage(opt.id)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  active
                    ? "bg-surface-3 text-[var(--accent-emerald-fg)]"
                    : "text-tx-muted hover:text-tx-primary"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Model Tier Picker (1.5B Recommended vs 0.5B Ultralight) */}
      <fieldset className="space-y-2.5" disabled={downloading}>
        <legend className="text-xs font-semibold text-tx-primary">
          Elige el modelo cuantizado GGUF para tu equipo
        </legend>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {catalog.map((spec) => {
            const radioId = `${baseId}-tier-${spec.tier}`;
            const selected = preferredTier === spec.tier;
            const tierInstalled =
              sidecarInstalled && installedTiers.includes(spec.tier);

            return (
              <div key={spec.tier} className="flex">
                <input
                  id={radioId}
                  type="radio"
                  name={`${baseId}-ai-tier`}
                  value={spec.tier}
                  checked={selected}
                  onChange={() => void onSelectTier(spec.tier)}
                  className="sr-only"
                />
                <label
                  htmlFor={radioId}
                  className={`flex w-full cursor-pointer flex-col justify-between rounded-xl border p-4 transition-colors ${
                    selected
                      ? "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)]"
                      : "border-border-subtle bg-surface-2 hover:bg-surface-hover"
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-xs font-semibold text-tx-primary">
                        {spec.tier === "light"
                          ? "Modelo Ligero · 1.5B"
                          : "Modelo Ultraligero · 0.5B"}
                      </span>
                      <div className="flex items-center gap-1">
                        {tierInstalled && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-emerald-border)] bg-surface-0 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-emerald-fg)]">
                            <CheckCircle2 className="h-3 w-3" />
                            Instalado
                          </span>
                        )}
                        <span
                          className={`rounded-full bg-surface-0 px-2 py-0.5 text-[10px] font-semibold ${
                            spec.recommended
                              ? "text-[var(--accent-emerald-fg)]"
                              : "text-[var(--accent-sky-fg)]"
                          }`}
                        >
                          {spec.recommended ? "Recomendado" : "Ultra rápido"}
                        </span>
                      </div>
                    </div>

                    <p className="mt-1 font-mono-code text-[10px] text-tx-muted">
                      {spec.modelFilename}
                    </p>
                    <p className="mt-2 text-[11px] leading-relaxed text-tx-secondary">
                      {spec.description}
                    </p>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-border-subtle pt-2.5 text-[10px] text-tx-muted">
                    <span className="rounded bg-surface-0 px-2 py-0.5">
                      ~{spec.approxDiskMb} MB disco
                    </span>
                    <span className="rounded bg-surface-0 px-2 py-0.5">
                      ~{spec.approxRamMb} MB RAM temporal al generar
                    </span>
                  </div>
                </label>
              </div>
            );
          })}
        </div>
      </fieldset>

      {/* Live Streaming Download Progress */}
      {(downloading || downloadProgress) && (
        <div
          role="status"
          aria-live="polite"
          className="space-y-2 rounded-xl border border-[var(--accent-sky-border)] bg-surface-2 p-3.5"
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <label
              htmlFor={progressId}
              className="flex items-center gap-1.5 font-medium text-tx-primary"
            >
              {downloading ? (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent-sky-fg)]" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent-emerald-fg)]" />
              )}
              <span>
                {downloadProgress?.message ??
                  "Preparando descarga interna del motor y modelo..."}
              </span>
            </label>
            {typeof downloadProgress?.percent === "number" && (
              <span className="shrink-0 font-mono-code text-[11px] font-semibold text-[var(--accent-sky-fg)] tabular-nums">
                {downloadProgress.percent}%
              </span>
            )}
          </div>

          <progress
            id={progressId}
            className="ai-progress-bar"
            max={100}
            value={
              !downloading && downloadProgress?.stage === "complete"
                ? 100
                : isDeterminateProgress
                  ? downloadProgress?.percent
                  : undefined
            }
          />
        </div>
      )}

      {/* Primary Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-surface-2 p-3.5">
        <div className="text-[11px] text-tx-muted">
          {preferredReady ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--accent-emerald-fg)]">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              {selectedSpec.tier === "light" ? "Modelo 1.5B" : "Modelo 0.5B"}{" "}
              listo en tu equipo (sin conexión a servidores externos).
            </span>
          ) : (
            <span>
              {!sidecarInstalled
                ? `Se descargará automáticamente el motor llama-server + ${selectedSpec.modelFilename} (~${selectedSpec.approxDiskMb} MB).`
                : `El motor llama-server ya está instalado; solo se descargará ${selectedSpec.modelFilename} (~${selectedSpec.approxDiskMb} MB).`}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!preferredReady && (
            <button
              type="button"
              disabled={downloading}
              onClick={() => void onDownloadTier(preferredTier)}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-40"
            >
              {downloading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {downloading
                ? "Descargando..."
                : `Descargar e instalar ${
                    preferredTier === "light" ? "1.5B (Recomendado)" : "0.5B Ultraligero"
                  }`}
            </button>
          )}

          {preferredReady && continueLabel && onContinueReady && (
            <button
              type="button"
              disabled={downloading}
              onClick={onContinueReady}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {continueLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
