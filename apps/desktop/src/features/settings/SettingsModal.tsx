import { useEffect, useId, useRef, useState } from "react";
import {
  Check,
  Cpu,
  GitBranch,
  Palette,
  Settings2,
  Sparkles,
  UserCog,
  X,
} from "lucide-react";
import { gitApi } from "../../shared/ipc";
import { THEME_OPTIONS, type AppTheme } from "../../shared/theme";
import type {
  GitPreferences,
  GitProfile,
  MergeStrategy,
  PullStrategy,
} from "../../shared/types";
import { ProfilesManagerSection } from "../profiles/ProfilesManagerSection";

export type SettingsTabId = "appearance" | "git" | "providers" | "ai";
export type LocalAiTierPref = "light" | "ultralight";

const AI_TIER_STORAGE_KEY = "gitloom.aiTier";

const BRANCH_PRESETS = ["main", "master", "develop", "trunk"] as const;

const PULL_STRATEGIES: ReadonlyArray<{
  value: PullStrategy;
  title: string;
  flag: string;
  description: string;
}> = [
  {
    value: "merge",
    title: "Merge (Standard)",
    flag: "--no-rebase",
    description: "Preserves branch history and creates a merge commit if diverged.",
  },
  {
    value: "rebase",
    title: "Rebase",
    flag: "--rebase",
    description: "Replays your local commits cleanly on top of upstream commits.",
  },
  {
    value: "fastForwardOnly",
    title: "Fast-Forward Only",
    flag: "--ff-only",
    description: "Aborts pull safely if the remote branch cannot fast-forward.",
  },
];

const MERGE_STRATEGIES: ReadonlyArray<{
  value: MergeStrategy;
  title: string;
  flag: string;
  description: string;
}> = [
  {
    value: "default",
    title: "Default (Fast-Forward when possible)",
    flag: "git merge",
    description: "Fast-forwards linear branches; creates a merge commit otherwise.",
  },
  {
    value: "noFastForward",
    title: "Always Create Merge Commit",
    flag: "--no-ff",
    description: "Records an explicit 2-parent merge node in the commit graph.",
  },
  {
    value: "squash",
    title: "Squash Commits",
    flag: "--squash",
    description: "Combines branch changes into the working tree/index for a single commit.",
  },
];

function loadStoredAiTier(): LocalAiTierPref {
  try {
    return window.localStorage.getItem(AI_TIER_STORAGE_KEY) === "ultralight"
      ? "ultralight"
      : "light";
  } catch {
    return "light";
  }
}

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTabId;
  theme: AppTheme;
  onChangeTheme: (next: AppTheme) => void;
  preferences: GitPreferences;
  onPreferencesSaved: (next: GitPreferences) => void;
  profiles: GitProfile[];
  activeRepoPath: string | null;
  activeRepoName: string | null;
  activeRepoProfile: GitProfile | null;
  busy?: boolean;
  onClose: () => void;
  onProfilesChanged: (
    nextProfiles: GitProfile[],
    nextActiveProfile: GitProfile | null
  ) => void;
  onAssignRepoProfile: (profileId: string | null) => Promise<void>;
  onNotify?: (kind: "ok" | "error", text: string) => void;
}

export function SettingsModal({
  open,
  initialTab = "appearance",
  theme,
  onChangeTheme,
  preferences,
  onPreferencesSaved,
  profiles,
  activeRepoPath,
  activeRepoName,
  activeRepoProfile,
  busy = false,
  onClose,
  onProfilesChanged,
  onAssignRepoProfile,
  onNotify,
}: SettingsModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const tabRefs = useRef<Record<SettingsTabId, HTMLButtonElement | null>>({
    appearance: null,
    git: null,
    providers: null,
    ai: null,
  });

  const titleId = useId();
  const baseId = useId();

  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);
  const [prefsDraft, setPrefsDraft] = useState<GitPreferences>(preferences);
  const [prefsSaving, setPrefsSaving] = useState(false);
  const [branchError, setBranchError] = useState<string | null>(null);
  const [aiTier, setAiTier] = useState<LocalAiTierPref>(loadStoredAiTier);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setPrefsDraft(preferences);
      setBranchError(null);
    }
  }, [open, initialTab, preferences]);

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

  const tabs: ReadonlyArray<{
    id: SettingsTabId;
    label: string;
    subtitle: string;
    icon: typeof Palette;
  }> = [
    {
      id: "appearance",
      label: "Apariencia",
      subtitle: "Oscuro, Gris y Claro",
      icon: Palette,
    },
    {
      id: "git",
      label: "Git & Flujo",
      subtitle: "Rama inicial, pull y merge",
      icon: GitBranch,
    },
    {
      id: "providers",
      label: "Proveedores & Perfiles",
      subtitle: "SSH, Keychain e identidad",
      icon: UserCog,
    },
    {
      id: "ai",
      label: "IA Local",
      subtitle: "Sidecar 1.5B / 0.5B",
      icon: Sparkles,
    },
  ];

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") {
      nextIdx = (index + 1) % tabs.length;
    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
      nextIdx = (index - 1 + tabs.length) % tabs.length;
    } else if (e.key === "Home") {
      nextIdx = 0;
    } else if (e.key === "End") {
      nextIdx = tabs.length - 1;
    }

    if (nextIdx !== null) {
      e.preventDefault();
      const targetTab = tabs[nextIdx];
      setActiveTab(targetTab.id);
      tabRefs.current[targetTab.id]?.focus();
    }
  };

  const validateBranchName = (raw: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) return "Default branch name cannot be empty.";
    if (/\s/.test(trimmed)) return "Branch name cannot contain spaces.";
    return null;
  };

  const handleSaveGitPreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    if (prefsSaving || busy) return;

    const err = validateBranchName(prefsDraft.defaultBranchName);
    if (err) {
      setBranchError(err);
      return;
    }

    setPrefsSaving(true);
    setBranchError(null);
    try {
      const saved = await gitApi.saveGitPreferences({
        ...prefsDraft,
        defaultBranchName: prefsDraft.defaultBranchName.trim(),
      });
      setPrefsDraft(saved);
      onPreferencesSaved(saved);
      onNotify?.("ok", "Saved Git workflow preferences");
    } catch (saveErr) {
      onNotify?.("error", String(saveErr));
    } finally {
      setPrefsSaving(false);
    }
  };

  const handleSelectAiTier = (tier: LocalAiTierPref) => {
    setAiTier(tier);
    try {
      window.localStorage.setItem(AI_TIER_STORAGE_KEY, tier);
    } catch {
      // Ignore storage errors
    }
    onNotify?.(
      "ok",
      tier === "light"
        ? "Preferred Local AI model set to 1.5B Light (Recommended)"
        : "Preferred Local AI model set to 0.5B Ultralight"
    );
  };

  const switchAttr = { switch: "" } as Record<string, string>;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="w-full max-w-4xl overflow-hidden"
    >
      <div className="flex max-h-[88vh] flex-col bg-surface-1">
        {/* Modal Header */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border-subtle bg-surface-2 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-surface-3 text-[var(--accent-sky-fg)]">
              <Settings2 className="h-4 w-4" />
            </span>
            <div>
              <h1 id={titleId} className="text-sm font-semibold text-tx-primary">
                Configuración de GitLoom
              </h1>
              <p className="text-[11px] text-tx-muted">
                Apariencia, preferencias globales de Git, proveedores multi-cuenta e IA local
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close Settings dialog"
            className="rounded-lg p-1.5 text-tx-muted hover:bg-surface-hover hover:text-tx-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Body: Left Vertical Tablist + Right Tabpanels */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden md:grid-cols-[215px_1fr]">
          <div
            role="tablist"
            aria-orientation="vertical"
            aria-label="Secciones de configuración"
            className="flex shrink-0 gap-1 overflow-x-auto border-b border-border-subtle bg-surface-2 p-2.5 md:flex-col md:overflow-y-auto md:border-r md:border-b-0"
          >
            {tabs.map((tab, idx) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              const tabDomId = `${baseId}-tab-${tab.id}`;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[tab.id] = el;
                  }}
                  id={tabDomId}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`relative flex shrink-0 items-center gap-2.5 rounded-xl border-l-3 px-3 py-2 text-left transition-colors focus:outline-none ${
                    selected
                      ? "border-l-[var(--accent)] bg-surface-3 text-tx-primary"
                      : "border-l-transparent text-tx-secondary hover:bg-surface-hover hover:text-tx-primary"
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      selected ? "text-[var(--accent-emerald-fg)]" : "text-tx-muted"
                    }`}
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold">
                      {tab.label}
                    </span>
                    <span className="hidden truncate text-[10px] text-tx-muted md:block">
                      {tab.subtitle}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="min-h-0 overflow-y-auto">
            {/* TAB 1: Apariencia */}
            <div
              role="tabpanel"
              aria-labelledby={`${baseId}-tab-appearance`}
              hidden={activeTab !== "appearance"}
            >
              <div className="space-y-5 p-6">
                <div>
                  <h2 className="text-sm font-semibold text-tx-primary">
                    Tema Visual
                  </h2>
                  <p className="mt-0.5 text-xs text-tx-muted">
                    Adapta instantáneamente paneles, grafo SVG, diffs, resaltado de sintaxis y barras de desplazamiento sin recargar.
                  </p>
                </div>

                <fieldset className="space-y-2.5">
                  <legend className="sr-only">Seleccionar tema visual</legend>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {THEME_OPTIONS.map((opt) => {
                      const radioId = `${baseId}-theme-${opt.id}`;
                      const selected = theme === opt.id;
                      const isLightPreview = opt.id === "light";
                      return (
                        <div key={opt.id} className="flex">
                          <input
                            id={radioId}
                            type="radio"
                            name="appTheme"
                            value={opt.id}
                            checked={selected}
                            onChange={() => onChangeTheme(opt.id)}
                            className="sr-only"
                          />
                          <label
                            htmlFor={radioId}
                            className={`flex w-full cursor-pointer flex-col justify-between rounded-xl border p-3.5 transition-colors ${
                              selected
                                ? "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)]"
                                : "border-border-subtle bg-surface-2 hover:border-border-strong hover:bg-surface-hover"
                            }`}
                          >
                            {/* Visual Mini-Window Preview */}
                            <div
                              style={{
                                backgroundColor: opt.previewBg,
                                borderColor: opt.previewBorder,
                              }}
                              className="mb-3 overflow-hidden rounded-lg border shadow-sm"
                            >
                              <div
                                style={{
                                  backgroundColor: opt.previewSurface,
                                  borderColor: opt.previewBorder,
                                }}
                                className="flex items-center gap-1.5 border-b px-2.5 py-1.5"
                              >
                                <span className="h-2 w-2 rounded-full bg-rose-400/80" />
                                <span className="h-2 w-2 rounded-full bg-amber-400/80" />
                                <span className="h-2 w-2 rounded-full bg-emerald-400/80" />
                              </div>
                              <div className="space-y-1.5 p-2.5">
                                <div className="flex items-center gap-2">
                                  <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" />
                                  <span
                                    className="h-2 w-20 rounded"
                                    style={{
                                      backgroundColor: isLightPreview
                                        ? "#cbd5e1"
                                        : "#334155",
                                    }}
                                  />
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="h-2.5 w-2.5 rounded-full bg-purple-400" />
                                  <span
                                    className="h-2 w-14 rounded"
                                    style={{
                                      backgroundColor: isLightPreview
                                        ? "#e2e8f0"
                                        : "#1e293b",
                                    }}
                                  />
                                </div>
                              </div>
                            </div>

                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-tx-primary">
                                  Tema {opt.label}
                                </span>
                                {selected && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-surface-0 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-emerald-fg)]">
                                    <Check className="h-3 w-3" />
                                    Activo
                                  </span>
                                )}
                              </div>
                              <p className="mt-1 text-[11px] text-tx-muted">
                                {opt.description}
                              </p>
                            </div>
                          </label>
                        </div>
                      );
                    })}
                  </div>
                </fieldset>
              </div>
            </div>

            {/* TAB 2: Git & Flujo */}
            <div
              role="tabpanel"
              aria-labelledby={`${baseId}-tab-git`}
              hidden={activeTab !== "git"}
            >
              <form
                onSubmit={(e) => void handleSaveGitPreferences(e)}
                noValidate
                className="space-y-5 p-6"
              >
                <div>
                  <h2 className="text-sm font-semibold text-tx-primary">
                    Preferencias de Git &amp; Flujo de Trabajo
                  </h2>
                  <p className="mt-0.5 text-xs text-tx-muted">
                    Configura la rama principal por defecto y el comportamiento estándar de Pull, Merge, Rebase, Fetch y Push.
                  </p>
                </div>

                {/* Default Branch Name */}
                <div className="space-y-2 rounded-xl border border-border-subtle bg-surface-2 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor={`${baseId}-default-branch`}
                      className="text-xs font-semibold text-tx-primary"
                    >
                      Rama principal por defecto (<code className="font-mono-code">init.defaultBranch</code>)
                    </label>
                    <div className="flex items-center gap-1">
                      {BRANCH_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setPrefsDraft((prev) => ({
                              ...prev,
                              defaultBranchName: preset,
                            }));
                            setBranchError(null);
                          }}
                          className={`rounded-md border px-2 py-0.5 font-mono-code text-[10px] transition-colors ${
                            prefsDraft.defaultBranchName.trim() === preset
                              ? "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] font-semibold text-[var(--accent-emerald-fg)]"
                              : "border-border-subtle bg-surface-0 text-tx-muted hover:text-tx-primary"
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    id={`${baseId}-default-branch`}
                    name="defaultBranchName"
                    type="text"
                    required
                    value={prefsDraft.defaultBranchName}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-invalid={Boolean(branchError)}
                    aria-describedby={
                      branchError ? `${baseId}-branch-err` : `${baseId}-branch-help`
                    }
                    onChange={(e) => {
                      setPrefsDraft((prev) => ({
                        ...prev,
                        defaultBranchName: e.target.value,
                      }));
                      if (branchError) setBranchError(null);
                    }}
                    onBlur={() =>
                      setBranchError(validateBranchName(prefsDraft.defaultBranchName))
                    }
                    placeholder="main"
                    className="w-full max-w-xs rounded-lg border border-border-subtle bg-surface-0 px-3 py-1.5 font-mono-code text-xs text-tx-primary placeholder:text-tx-dim focus:border-emerald-500/60 focus:outline-none"
                  />
                  {branchError ? (
                    <p
                      id={`${baseId}-branch-err`}
                      className="text-[11px] text-[var(--accent-rose-fg)]"
                    >
                      {branchError}
                    </p>
                  ) : (
                    <p id={`${baseId}-branch-help`} className="text-[11px] text-tx-muted">
                      Se utiliza al inicializar repositorios nuevos desde GitLoom (<code className="font-mono-code">git init -b</code>).
                    </p>
                  )}
                </div>

                {/* Pull Strategy */}
                <fieldset className="space-y-2">
                  <legend className="text-xs font-semibold text-tx-primary">
                    Preferencia al hacer <code className="font-mono-code">git pull</code>
                  </legend>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {PULL_STRATEGIES.map((opt) => {
                      const radioId = `${baseId}-pull-${opt.value}`;
                      const selected = prefsDraft.pullStrategy === opt.value;
                      return (
                        <div key={opt.value} className="flex">
                          <input
                            id={radioId}
                            type="radio"
                            name="pullStrategy"
                            value={opt.value}
                            checked={selected}
                            onChange={() =>
                              setPrefsDraft((prev) => ({
                                ...prev,
                                pullStrategy: opt.value,
                              }))
                            }
                            className="sr-only"
                          />
                          <label
                            htmlFor={radioId}
                            className={`flex w-full cursor-pointer flex-col justify-between rounded-xl border p-3 transition-colors ${
                              selected
                                ? "border-[var(--accent-sky-border)] bg-[var(--accent-sky-bg)]"
                                : "border-border-subtle bg-surface-2 hover:bg-surface-hover"
                            }`}
                          >
                            <div>
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-xs font-semibold text-tx-primary">
                                  {opt.title}
                                </span>
                              </div>
                              <code className="mt-0.5 inline-block rounded bg-surface-0 px-1.5 py-0.5 font-mono-code text-[10px] text-[var(--accent-sky-fg)]">
                                {opt.flag}
                              </code>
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

                {/* Merge Strategy */}
                <fieldset className="space-y-2">
                  <legend className="text-xs font-semibold text-tx-primary">
                    Preferencia al hacer <code className="font-mono-code">git merge</code>
                  </legend>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {MERGE_STRATEGIES.map((opt) => {
                      const radioId = `${baseId}-merge-${opt.value}`;
                      const selected = prefsDraft.mergeStrategy === opt.value;
                      return (
                        <div key={opt.value} className="flex">
                          <input
                            id={radioId}
                            type="radio"
                            name="mergeStrategy"
                            value={opt.value}
                            checked={selected}
                            onChange={() =>
                              setPrefsDraft((prev) => ({
                                ...prev,
                                mergeStrategy: opt.value,
                              }))
                            }
                            className="sr-only"
                          />
                          <label
                            htmlFor={radioId}
                            className={`flex w-full cursor-pointer flex-col justify-between rounded-xl border p-3 transition-colors ${
                              selected
                                ? "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)]"
                                : "border-border-subtle bg-surface-2 hover:bg-surface-hover"
                            }`}
                          >
                            <div>
                              <span className="block text-xs font-semibold text-tx-primary">
                                {opt.title}
                              </span>
                              <code className="mt-0.5 inline-block rounded bg-surface-0 px-1.5 py-0.5 font-mono-code text-[10px] text-[var(--accent-emerald-fg)]">
                                {opt.flag}
                              </code>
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

                {/* Automation Toggles */}
                <fieldset className="space-y-2.5 rounded-xl border border-border-subtle bg-surface-2 p-4">
                  <legend className="px-1 text-xs font-semibold text-tx-primary">
                    Automatizaciones seguras
                  </legend>

                  <label
                    htmlFor={`${baseId}-auto-upstream`}
                    className="flex cursor-pointer items-start justify-between gap-4 rounded-lg p-1.5 hover:bg-surface-hover"
                  >
                    <div>
                      <span className="block text-xs font-medium text-tx-primary">
                        Configurar upstream automáticamente al hacer Push
                      </span>
                      <span className="block text-[11px] text-tx-muted">
                        Ejecuta <code className="font-mono-code">git push --set-upstream origin HEAD</code> cuando una rama local nueva aún no tiene rama remota vinculada.
                      </span>
                    </div>
                    <input
                      id={`${baseId}-auto-upstream`}
                      name="autoSetUpstreamOnPush"
                      type="checkbox"
                      {...switchAttr}
                      checked={prefsDraft.autoSetUpstreamOnPush}
                      onChange={(e) =>
                        setPrefsDraft((prev) => ({
                          ...prev,
                          autoSetUpstreamOnPush: e.target.checked,
                        }))
                      }
                      className="mt-0.5 shrink-0 cursor-pointer"
                    />
                  </label>

                  <label
                    htmlFor={`${baseId}-auto-stash`}
                    className="flex cursor-pointer items-start justify-between gap-4 rounded-lg p-1.5 hover:bg-surface-hover"
                  >
                    <div>
                      <span className="block text-xs font-medium text-tx-primary">
                        Auto-stash en Pull y Rebase (<code className="font-mono-code">--autostash</code>)
                      </span>
                      <span className="block text-[11px] text-tx-muted">
                        Guarda cambios locales temporalmente antes de actualizar o hacer rebase y los reaplica al terminar.
                      </span>
                    </div>
                    <input
                      id={`${baseId}-auto-stash`}
                      name="autoStash"
                      type="checkbox"
                      {...switchAttr}
                      checked={prefsDraft.autoStash}
                      onChange={(e) =>
                        setPrefsDraft((prev) => ({
                          ...prev,
                          autoStash: e.target.checked,
                        }))
                      }
                      className="mt-0.5 shrink-0 cursor-pointer"
                    />
                  </label>

                  <label
                    htmlFor={`${baseId}-auto-prune`}
                    className="flex cursor-pointer items-start justify-between gap-4 rounded-lg p-1.5 hover:bg-surface-hover"
                  >
                    <div>
                      <span className="block text-xs font-medium text-tx-primary">
                        Limpiar referencias remotas eliminadas al hacer Fetch (<code className="font-mono-code">--prune</code>)
                      </span>
                      <span className="block text-[11px] text-tx-muted">
                        Mantiene la lista de ramas remotas sincronizada eliminando ramas ya borradas en el servidor.
                      </span>
                    </div>
                    <input
                      id={`${baseId}-auto-prune`}
                      name="autoPruneOnFetch"
                      type="checkbox"
                      {...switchAttr}
                      checked={prefsDraft.autoPruneOnFetch}
                      onChange={(e) =>
                        setPrefsDraft((prev) => ({
                          ...prev,
                          autoPruneOnFetch: e.target.checked,
                        }))
                      }
                      className="mt-0.5 shrink-0 cursor-pointer"
                    />
                  </label>

                  <label
                    htmlFor={`${baseId}-protect-main`}
                    className="flex cursor-pointer items-start justify-between gap-4 rounded-lg p-1.5 hover:bg-surface-hover"
                  >
                    <div>
                      <span className="block text-xs font-medium text-tx-primary">
                        Proteger rama principal localmente (<code className="font-mono-code">main</code> / <code className="font-mono-code">master</code>)
                      </span>
                      <span className="block text-[11px] text-tx-muted">
                        Advierte antes de hacer commit directo en la rama principal y ofrece crear una rama nueva en 1 clic para trabajar por Pull Request.
                      </span>
                    </div>
                    <input
                      id={`${baseId}-protect-main`}
                      name="protectMainBranch"
                      type="checkbox"
                      {...switchAttr}
                      checked={prefsDraft.protectMainBranch}
                      onChange={(e) =>
                        setPrefsDraft((prev) => ({
                          ...prev,
                          protectMainBranch: e.target.checked,
                        }))
                      }
                      className="mt-0.5 shrink-0 cursor-pointer"
                    />
                  </label>
                </fieldset>

                <div className="flex justify-end border-t border-border-subtle pt-3">
                  <button
                    type="submit"
                    disabled={prefsSaving || busy}
                    className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-40"
                  >
                    {prefsSaving ? "Guardando..." : "Guardar Preferencias de Git"}
                  </button>
                </div>
              </form>
            </div>

            {/* TAB 3: Proveedores Git & Perfiles */}
            <div
              role="tabpanel"
              aria-labelledby={`${baseId}-tab-providers`}
              hidden={activeTab !== "providers"}
            >
              {open && activeTab === "providers" && (
                <ProfilesManagerSection
                  profiles={profiles}
                  activeRepoPath={activeRepoPath}
                  activeRepoName={activeRepoName}
                  activeRepoProfile={activeRepoProfile}
                  busy={busy}
                  onProfilesChanged={onProfilesChanged}
                  onAssignRepoProfile={onAssignRepoProfile}
                  onNotify={onNotify}
                />
              )}
            </div>

            {/* TAB 4: IA Local (Sidecar On-Demand) */}
            <div
              role="tabpanel"
              aria-labelledby={`${baseId}-tab-ai`}
              hidden={activeTab !== "ai"}
            >
              <div className="space-y-5 p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-tx-primary">
                      Asistente de IA 100% Local (Sidecar On-Demand)
                    </h2>
                    <p className="mt-0.5 text-xs text-tx-muted">
                      Corre en tu equipo para sugerir mensajes de commit, resolver conflictos y redactar Pull Requests sin enviar código a la nube.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface-2 px-2.5 py-1 text-[11px] font-medium text-tx-secondary">
                    <Cpu className="h-3.5 w-3.5 text-[var(--accent-emerald-fg)]" />
                    Motor en reposo · 0 MB RAM extra
                  </span>
                </div>

                <fieldset className="space-y-2.5">
                  <legend className="text-xs font-semibold text-tx-primary">
                    Modelo preferido para descarga interna
                  </legend>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {(
                      [
                        {
                          id: "light" as const,
                          title: "Modelo Ligero · 1.5B",
                          badge: "Recomendado",
                          modelFile: "Qwen2.5-Coder-1.5B-Instruct (Q4_K_M)",
                          disk: "~980 MB disco",
                          ram: "~1.2 GB RAM temporal al generar",
                          desc: "Mejor precisión para entender diffs de código, plantillas de PR y bloques con conflictos de merge.",
                        },
                        {
                          id: "ultralight" as const,
                          title: "Modelo Ultraligero · 0.5B",
                          badge: "Ultra rápido",
                          modelFile: "Qwen2.5-Coder-0.5B-Instruct (Q4_K_M)",
                          disk: "~390 MB disco",
                          ram: "~550 MB RAM temporal (<1s)",
                          desc: "Ideal para laptops con poca memoria o generación instantánea de mensajes Conventional Commits.",
                        },
                      ] as const
                    ).map((tier) => {
                      const radioId = `${baseId}-ai-${tier.id}`;
                      const selected = aiTier === tier.id;
                      return (
                        <div key={tier.id} className="flex">
                          <input
                            id={radioId}
                            type="radio"
                            name="localAiTier"
                            value={tier.id}
                            checked={selected}
                            onChange={() => handleSelectAiTier(tier.id)}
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
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-tx-primary">
                                  {tier.title}
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                    tier.id === "light"
                                      ? "bg-surface-0 text-[var(--accent-emerald-fg)]"
                                      : "bg-surface-0 text-[var(--accent-sky-fg)]"
                                  }`}
                                >
                                  {tier.badge}
                                </span>
                              </div>
                              <p className="mt-1 font-mono-code text-[10px] text-tx-muted">
                                {tier.modelFile}
                              </p>
                              <p className="mt-2 text-[11px] leading-relaxed text-tx-secondary">
                                {tier.desc}
                              </p>
                            </div>
                            <div className="mt-3 flex flex-wrap gap-1.5 border-t border-border-subtle pt-2.5 text-[10px] text-tx-muted">
                              <span className="rounded bg-surface-0 px-2 py-0.5">
                                {tier.disk}
                              </span>
                              <span className="rounded bg-surface-0 px-2 py-0.5">
                                {tier.ram}
                              </span>
                            </div>
                          </label>
                        </div>
                      );
                    })}
                  </div>
                </fieldset>

                <div className="rounded-xl border border-border-subtle bg-surface-2 p-3.5 text-xs text-tx-muted">
                  <p className="font-medium text-tx-secondary">
                    ¿Cómo cuida tu RAM el modo Sidecar On-Demand?
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed">
                    GitLoom mantiene un consumo base ligero (~110 MB). El binario{" "}
                    <code className="font-mono-code">llama-server</code> solo despierta cuando pulsas{" "}
                    <strong className="text-tx-primary">✨ AI Commit</strong>,{" "}
                    <strong className="text-tx-primary">✨ Suggest AI Merge</strong> o{" "}
                    <strong className="text-tx-primary">✨ Fill PR Template</strong>, y se apaga solo tras 2.5 minutos de inactividad liberando toda la memoria.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
