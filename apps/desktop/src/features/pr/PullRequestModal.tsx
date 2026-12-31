import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  ArrowRight,
  ChevronRight,
  ClipboardCheck,
  Copy,
  ExternalLink,
  FileText,
  GitCommitHorizontal,
  GitPullRequestArrow,
  Loader2,
  Settings2,
  Sparkles,
  X,
} from "lucide-react";
import { formatRelativeTime, gitApi } from "../../shared/ipc";
import type {
  AiOutputLanguage,
  BranchComparison,
  BranchInfo,
  GeneratedPrDraft,
  PrChangeKind,
  PrTemplate,
} from "../../shared/types";
import {
  formatPrKindLabel,
  formatPrSourceLabel,
  getPrKindBadgeClass,
} from "./PrTemplatesManagerSection";

function inferKindFromBranchName(branchName: string): PrChangeKind | null {
  const lower = branchName.trim().toLowerCase();
  if (lower.startsWith("hotfix/") || lower.startsWith("incident/")) {
    return "hotfix";
  }
  if (lower.startsWith("fix/") || lower.startsWith("bugfix/")) {
    return "fix";
  }
  if (lower.startsWith("feat/") || lower.startsWith("feature/")) {
    return "feature";
  }
  if (
    lower.startsWith("refactor/") ||
    lower.startsWith("chore/") ||
    lower.startsWith("update/") ||
    lower.startsWith("docs/") ||
    lower.startsWith("perf/")
  ) {
    return "update";
  }
  return null;
}

function deriveInitialTitle(
  headBranch: string,
  comparison: BranchComparison | null
): string {
  if (comparison && comparison.commits.length === 1) {
    return comparison.commits[0].messageSummary;
  }
  const clean = headBranch
    .replace(/^refs\/heads\//, "")
    .replace(/^origin\//, "");
  const slashIdx = clean.indexOf("/");
  if (slashIdx > 0) {
    const prefix = clean.slice(0, slashIdx).toLowerCase();
    const rest = clean
      .slice(slashIdx + 1)
      .replace(/[-_]+/g, " ")
      .trim();
    const mappedType =
      prefix === "feature"
        ? "feat"
        : prefix === "bugfix"
          ? "fix"
          : prefix;
    if (rest) {
      return `${mappedType}: ${rest}`;
    }
  }
  return clean.replace(/[-_]+/g, " ").trim();
}

function pickDefaultBaseBranch(
  branches: BranchInfo[],
  preferredDefault: string,
  headBranch: string
): string {
  const localNames = branches.filter((b) => !b.isRemote).map((b) => b.name);
  const remoteNames = branches.filter((b) => b.isRemote).map((b) => b.name);

  const candidates = [
    preferredDefault.trim(),
    "main",
    "master",
    "develop",
    `origin/${preferredDefault.trim()}`,
    "origin/main",
    "origin/master",
    "origin/develop",
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (
      candidate !== headBranch &&
      (localNames.includes(candidate) || remoteNames.includes(candidate))
    ) {
      return candidate;
    }
  }

  const anyOtherLocal = localNames.find((n) => n !== headBranch);
  if (anyOtherLocal) return anyOtherLocal;

  const anyOtherRemote = remoteNames.find(
    (n) => n !== headBranch && n !== `origin/${headBranch}`
  );
  return anyOtherRemote ?? preferredDefault.trim() ?? "main";
}

export interface PullRequestDraftTrigger {
  seq: number;
  draft: GeneratedPrDraft;
}

interface PullRequestModalProps {
  open: boolean;
  repoPath: string;
  repoName: string;
  currentBranch: string | null;
  initialHeadBranch?: string | null;
  defaultBranchName: string;
  branches: BranchInfo[];
  templatesRefreshToken?: number;
  aiReady: boolean;
  aiGenerating: boolean;
  aiLanguage: AiOutputLanguage;
  aiGeneratedEvent: PullRequestDraftTrigger | null;
  onClose: () => void;
  onRequestAiDraft: (
    baseRef: string,
    headRef: string,
    template: PrTemplate
  ) => Promise<void>;
  onToggleAiLanguage: () => void;
  onOpenTemplatesSettings: () => void;
  onCopyText: (value: string, label: string) => void;
  onNotify: (kind: "ok" | "error", text: string) => void;
}

export function PullRequestModal({
  open,
  repoPath,
  repoName,
  currentBranch,
  initialHeadBranch = null,
  defaultBranchName,
  branches,
  templatesRefreshToken = 0,
  aiReady,
  aiGenerating,
  aiLanguage,
  aiGeneratedEvent,
  onClose,
  onRequestAiDraft,
  onToggleAiLanguage,
  onOpenTemplatesSettings,
  onCopyText,
  onNotify,
}: PullRequestModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const baseId = useId();
  const lastAppliedAiSeqRef = useRef<number>(0);

  const [headRef, setHeadRef] = useState<string>("");
  const [baseRef, setBaseRef] = useState<string>("");
  const [templates, setTemplates] = useState<PrTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");

  const [comparison, setComparison] = useState<BranchComparison | null>(null);
  const [comparing, setComparing] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);

  const [prTitle, setPrTitle] = useState("");
  const [prBody, setPrBody] = useState("");
  const [titleManuallyEdited, setTitleManuallyEdited] = useState(false);

  const localBranches = useMemo(
    () => branches.filter((b) => !b.isRemote),
    [branches]
  );
  const remoteBranches = useMemo(
    () => branches.filter((b) => b.isRemote),
    [branches]
  );

  // Open / close native modal <dialog>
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

  // Initialize head & base branches when opening
  useEffect(() => {
    if (!open) return;

    const initialHead =
      initialHeadBranch ??
      currentBranch ??
      localBranches.find((b) => b.name !== defaultBranchName)?.name ??
      localBranches[0]?.name ??
      "HEAD";
    const initialBase = pickDefaultBaseBranch(
      branches,
      defaultBranchName,
      initialHead
    );

    setHeadRef(initialHead);
    setBaseRef(initialBase);
    setTitleManuallyEdited(false);
    setPrTitle(deriveInitialTitle(initialHead, null));
  }, [open, repoPath, initialHeadBranch]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load templates (repo + builtin + custom) whenever modal opens or templatesRefreshToken bumps
  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    void gitApi
      .listPrTemplates(repoPath)
      .then((list) => {
        if (cancelled) return;
        setTemplates(list);
        if (list.length === 0) return;

        setSelectedTemplateId((prevId) => {
          const stillExists = list.find((t) => t.id === prevId);
          if (stillExists) {
            return stillExists.id;
          }

          // Priority 1: Repository template if present
          const repoTpl = list.find((t) => t.source === "repository");
          if (repoTpl) {
            setPrBody(repoTpl.bodyMarkdown);
            return repoTpl.id;
          }

          // Priority 2: Match inferred branch prefix (`feat/`, `fix/`, `hotfix/`, `refactor/`)
          const inferredKind = inferKindFromBranchName(currentBranch ?? "");
          const matchedBuiltin = inferredKind
            ? list.find((t) => t.kind === inferredKind)
            : null;
          const chosen = matchedBuiltin ?? list[0];
          setPrBody(chosen.bodyMarkdown);
          return chosen.id;
        });
      })
      .catch((err) => {
        if (!cancelled) onNotify("error", String(err));
      });

    return () => {
      cancelled = true;
    };
  }, [open, repoPath, templatesRefreshToken, currentBranch, onNotify]);

  // Run live `git2` branch comparison whenever baseRef or headRef changes
  useEffect(() => {
    if (!open || !repoPath || !baseRef.trim() || !headRef.trim()) return;

    if (baseRef.trim() === headRef.trim()) {
      setComparison(null);
      setCompareError(
        "Elige una rama origen (head) distinta de la rama destino (base) para calcular los cambios del Pull Request."
      );
      return;
    }

    let cancelled = false;
    setComparing(true);
    setCompareError(null);

    void gitApi
      .comparePrBranches(repoPath, baseRef.trim(), headRef.trim())
      .then((res) => {
        if (cancelled) return;
        setComparison(res);
        setPrTitle((prev) =>
          !titleManuallyEdited || !prev.trim()
            ? deriveInitialTitle(headRef, res)
            : prev
        );
      })
      .catch((err) => {
        if (cancelled) return;
        setComparison(null);
        setCompareError(String(err));
      })
      .finally(() => {
        if (!cancelled) setComparing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, repoPath, baseRef, headRef, titleManuallyEdited]);

  // Apply AI-generated draft when `aiGeneratedEvent` arrives
  useEffect(() => {
    if (
      aiGeneratedEvent &&
      aiGeneratedEvent.seq !== lastAppliedAiSeqRef.current
    ) {
      lastAppliedAiSeqRef.current = aiGeneratedEvent.seq;
      if (aiGeneratedEvent.draft.title.trim()) {
        setPrTitle(aiGeneratedEvent.draft.title.trim());
        setTitleManuallyEdited(true);
      }
      if (aiGeneratedEvent.draft.bodyMarkdown.trim()) {
        setPrBody(aiGeneratedEvent.draft.bodyMarkdown.trim());
      }
    }
  }, [aiGeneratedEvent]);

  const selectedTemplate = useMemo(
    () =>
      templates.find((t) => t.id === selectedTemplateId) ?? templates[0] ?? null,
    [templates, selectedTemplateId]
  );

  const handleSelectTemplate = useCallback(
    (templateId: string) => {
      setSelectedTemplateId(templateId);
      const found = templates.find((t) => t.id === templateId);
      if (found) {
        setPrBody(found.bodyMarkdown);
      }
    },
    [templates]
  );

  const handleSwapBranches = () => {
    const prevBase = baseRef;
    const prevHead = headRef;
    setBaseRef(prevHead);
    setHeadRef(prevBase);
  };

  const handleOpenInBrowser = async () => {
    const url = comparison?.compareWebUrl;
    if (!url) return;
    if (prBody.trim()) {
      try {
        await navigator.clipboard.writeText(prBody);
      } catch {
        // Ignore clipboard failure if unfocused
      }
    }
    await gitApi.openExternalUrl(url);
    onNotify(
      "ok",
      prBody.trim()
        ? "Descripción Markdown copiada al portapapeles y URL de PR abierta en el navegador"
        : "URL de creación de Pull Request abierta en el navegador"
    );
  };

  const canGenerateWithAi = Boolean(
    selectedTemplate &&
      comparison &&
      comparison.commits.length > 0 &&
      !comparing &&
      !aiGenerating
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="w-full max-w-4xl overflow-hidden"
    >
      <div className="flex max-h-[90vh] flex-col bg-surface-1">
        {/* Header */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border-subtle bg-surface-2 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] text-[var(--accent-emerald-fg)]">
              <GitPullRequestArrow className="h-4 w-4" />
            </span>
            <div>
              <h1 id={titleId} className="text-sm font-semibold text-tx-primary">
                Preparar Pull Request · {repoName}
              </h1>
              <p className="text-[11px] text-tx-muted">
                Elige ramas, aplica una plantilla estándar o custom y rellena las secciones con{" "}
                <strong className="text-tx-secondary">✨ IA Local</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Cerrar compositor de Pull Request"
            className="rounded-lg p-1.5 text-tx-muted hover:bg-surface-hover hover:text-tx-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Scrollable Content */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          {/* 1. Source (head) -> Target (base) Branch Bar */}
          <section className="rounded-xl border border-border-subtle bg-surface-2 p-3.5">
            <div className="grid grid-cols-1 items-end gap-2.5 md:grid-cols-[1fr_auto_1fr]">
              <div className="space-y-1">
                <label
                  htmlFor={`${baseId}-head-branch`}
                  className="block text-[11px] font-semibold text-tx-secondary"
                >
                  Rama origen (<code className="font-mono-code">head</code> — tus cambios)
                </label>
                <select
                  id={`${baseId}-head-branch`}
                  name="headBranch"
                  autoFocus
                  value={headRef}
                  onChange={(e) => {
                    const nextHead = e.target.value;
                    setHeadRef(nextHead);
                    const inferred = inferKindFromBranchName(nextHead);
                    if (inferred) {
                      const matched = templates.find(
                        (t) => t.source === "builtin" && t.kind === inferred
                      );
                      if (
                        matched &&
                        !templates.some(
                          (t) =>
                            t.id === selectedTemplateId &&
                            t.source === "repository"
                        )
                      ) {
                        handleSelectTemplate(matched.id);
                      }
                    }
                  }}
                  className="w-full rounded-lg border border-border-subtle bg-surface-0 px-2.5 py-1.5 font-mono-code text-xs text-tx-primary focus:border-emerald-500/60 focus:outline-none"
                >
                  {localBranches.length > 0 && (
                    <optgroup label="Ramas locales">
                      {localBranches.map((b) => (
                        <option key={`head-local-${b.name}`} value={b.name}>
                          {b.name}
                          {b.isHead ? " (actual)" : ""}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {remoteBranches.length > 0 && (
                    <optgroup label="Ramas remotas">
                      {remoteBranches.map((b) => (
                        <option key={`head-remote-${b.name}`} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <div className="flex items-center justify-center gap-1 pb-0.5">
                <ArrowRight className="hidden h-4 w-4 text-[var(--accent-emerald-fg)] md:block" />
                <button
                  type="button"
                  onClick={handleSwapBranches}
                  title="Intercambiar rama origen y destino"
                  aria-label="Intercambiar rama origen y destino"
                  className="rounded-lg border border-border-subtle bg-surface-0 p-1.5 text-tx-muted hover:bg-surface-hover hover:text-tx-primary"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${baseId}-base-branch`}
                  className="block text-[11px] font-semibold text-tx-secondary"
                >
                  Rama destino (<code className="font-mono-code">base</code> — hacia donde fusionar)
                </label>
                <select
                  id={`${baseId}-base-branch`}
                  name="baseBranch"
                  value={baseRef}
                  onChange={(e) => setBaseRef(e.target.value)}
                  className="w-full rounded-lg border border-border-subtle bg-surface-0 px-2.5 py-1.5 font-mono-code text-xs text-tx-primary focus:border-sky-500/60 focus:outline-none"
                >
                  {localBranches.length > 0 && (
                    <optgroup label="Ramas locales">
                      {localBranches.map((b) => (
                        <option key={`base-local-${b.name}`} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {remoteBranches.length > 0 && (
                    <optgroup label="Ramas remotas">
                      {remoteBranches.map((b) => (
                        <option key={`base-remote-${b.name}`} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
            </div>

            {/* Comparison Metrics & Collapsible Commit/File Summary */}
            <div className="mt-3 border-t border-border-subtle pt-2.5">
              {comparing ? (
                <p className="flex items-center gap-2 text-xs text-tx-muted">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-sky-fg)]" />
                  Analizando commits y archivos entre{" "}
                  <code className="font-mono-code">{baseRef}</code> y{" "}
                  <code className="font-mono-code">{headRef}</code>...
                </p>
              ) : compareError ? (
                <p
                  role="status"
                  className="rounded-lg border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] px-3 py-2 text-xs text-[var(--accent-amber-fg)]"
                >
                  {compareError}
                </p>
              ) : comparison ? (
                <details className="log-entry-details group">
                  <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded-lg px-1.5 py-1 text-xs hover:bg-surface-hover">
                    <div className="flex flex-wrap items-center gap-2">
                      <ChevronRight className="log-chevron h-3.5 w-3.5 text-tx-muted" />
                      <span className="inline-flex items-center gap-1 rounded-md border border-[var(--accent-sky-border)] bg-[var(--accent-sky-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-sky-fg)]">
                        <GitCommitHorizontal className="h-3.5 w-3.5" />
                        {comparison.commits.length}{" "}
                        {comparison.commits.length === 1 ? "commit" : "commits"}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-surface-0 px-2 py-0.5 text-[11px] font-medium text-tx-secondary">
                        <FileText className="h-3 w-3 text-tx-muted" />
                        {comparison.files.length}{" "}
                        {comparison.files.length === 1 ? "archivo" : "archivos"}
                      </span>
                      <span className="font-mono-code text-[11px]">
                        <span className="font-semibold text-[var(--accent-emerald-fg)]">
                          +{comparison.totalAdditions}
                        </span>{" "}
                        <span className="text-tx-dim">/</span>{" "}
                        <span className="font-semibold text-[var(--accent-rose-fg)]">
                          -{comparison.totalDeletions}
                        </span>
                      </span>
                    </div>

                    <span className="text-[11px] text-tx-muted">
                      {comparison.commits.length === 0
                        ? `Sin commits nuevos en ${comparison.headRef} respecto a ${comparison.baseRef}`
                        : "Ver detalle de commits y archivos"}
                    </span>
                  </summary>

                  {comparison.commits.length > 0 && (
                    <div className="mt-2.5 grid grid-cols-1 gap-3 border-t border-border-subtle pt-2.5 md:grid-cols-2">
                      <div>
                        <h2 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-tx-muted">
                          Commits incluidos ({comparison.commits.length})
                        </h2>
                        <ul className="max-h-36 space-y-1 overflow-y-auto pr-1">
                          {comparison.commits.map((c) => (
                            <li
                              key={c.oid}
                              className="flex items-baseline justify-between gap-2 rounded-md bg-surface-0 px-2 py-1 text-[11px]"
                            >
                              <span className="min-w-0 truncate text-tx-primary">
                                <code className="mr-1.5 font-mono-code text-[10px] text-[var(--accent-sky-fg)]">
                                  {c.shortOid}
                                </code>
                                {c.messageSummary}
                              </span>
                              <span className="shrink-0 text-[10px] text-tx-dim">
                                {formatRelativeTime(c.timestamp)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div>
                        <h2 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-tx-muted">
                          Archivos modificados ({comparison.files.length})
                        </h2>
                        <ul className="max-h-36 space-y-1 overflow-y-auto pr-1">
                          {comparison.files.map((f) => (
                            <li
                              key={f.path}
                              className="flex items-center justify-between gap-2 rounded-md bg-surface-0 px-2 py-1 font-mono-code text-[11px]"
                            >
                              <span className="min-w-0 truncate text-tx-secondary">
                                {f.path}
                              </span>
                              <span className="shrink-0 text-[10px]">
                                <span className="text-[var(--accent-emerald-fg)]">
                                  +{f.additions}
                                </span>{" "}
                                <span className="text-[var(--accent-rose-fg)]">
                                  -{f.deletions}
                                </span>
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}
                </details>
              ) : null}
            </div>
          </section>

          {/* 2. Template Selector + Local AI Action Bar */}
          <section className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-border-subtle bg-surface-2 p-3.5">
            <div className="min-w-[240px] flex-1 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={`${baseId}-pr-template`}
                  className="text-[11px] font-semibold text-tx-secondary"
                >
                  Plantilla de Pull Request
                </label>
                <button
                  type="button"
                  onClick={onOpenTemplatesSettings}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-sky-fg)] hover:underline"
                >
                  <Settings2 className="h-3 w-3" />
                  Gestionar plantillas...
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  id={`${baseId}-pr-template`}
                  name="prTemplate"
                  value={selectedTemplate?.id ?? ""}
                  onChange={(e) => handleSelectTemplate(e.target.value)}
                  className="min-w-[220px] flex-1 rounded-lg border border-border-subtle bg-surface-0 px-2.5 py-1.5 text-xs text-tx-primary focus:border-emerald-500/60 focus:outline-none"
                >
                  {templates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      [{formatPrSourceLabel(tpl.source)}] {tpl.name}
                    </option>
                  ))}
                </select>

                {selectedTemplate && (
                  <span
                    className={`rounded-md border px-2 py-1 text-[10px] font-semibold ${getPrKindBadgeClass(
                      selectedTemplate.kind
                    )}`}
                  >
                    {formatPrKindLabel(selectedTemplate.kind)}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={aiGenerating}
                onClick={onToggleAiLanguage}
                title={
                  aiLanguage === "spanish"
                    ? "Idioma de IA Local: Español (clic para cambiar a English)"
                    : "Local AI language: English (click to switch to Español)"
                }
                className="rounded-lg border border-border-subtle bg-surface-0 px-2.5 py-1.5 font-mono-code text-[11px] font-semibold text-tx-secondary hover:bg-surface-hover hover:text-tx-primary disabled:opacity-40"
              >
                {aiLanguage === "spanish" ? "ES" : "EN"}
              </button>

              <button
                type="button"
                disabled={!canGenerateWithAi}
                onClick={() => {
                  if (selectedTemplate) {
                    void onRequestAiDraft(
                      baseRef.trim(),
                      headRef.trim(),
                      selectedTemplate
                    );
                  }
                }}
                title={
                  !comparison || comparison.commits.length === 0
                    ? "Se requiere al menos 1 commit exclusivo entre las ramas para generar con IA"
                    : aiReady
                      ? "Analiza los commits y el diff con el Sidecar local para rellenar las secciones de esta plantilla"
                      : "Configurar e instalar IA Local para rellenar plantillas de PR"
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-emerald-fg)] transition-colors hover:opacity-90 disabled:opacity-40"
              >
                {aiGenerating ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Redactando PR con IA...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    {aiReady
                      ? "✨ Rellenar con IA Local"
                      : "✨ Activar IA y Rellenar"}
                  </>
                )}
              </button>
            </div>
          </section>

          {/* 3. Editable PR Title + Markdown Body */}
          <section className="space-y-3">
            <div className="space-y-1">
              <label
                htmlFor={`${baseId}-pr-title`}
                className="block text-xs font-semibold text-tx-primary"
              >
                Título del Pull Request
              </label>
              <input
                id={`${baseId}-pr-title`}
                name="prTitle"
                type="text"
                value={prTitle}
                onChange={(e) => {
                  setPrTitle(e.target.value);
                  setTitleManuallyEdited(true);
                }}
                placeholder="feat(scope): resumen conciso del Pull Request"
                className="w-full rounded-lg border border-border-subtle bg-surface-0 px-3 py-2 text-xs font-medium text-tx-primary placeholder:text-tx-dim focus:border-emerald-500/60 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={`${baseId}-pr-body`}
                  className="block text-xs font-semibold text-tx-primary"
                >
                  Descripción Markdown
                </label>
                <span className="text-[11px] text-tx-muted">
                  Editable libremente antes de copiar o abrir en el navegador
                </span>
              </div>
              <textarea
                id={`${baseId}-pr-body`}
                name="prBody"
                rows={13}
                value={prBody}
                onChange={(e) => setPrBody(e.target.value)}
                placeholder="Escribe o genera la descripción Markdown del Pull Request..."
                className="w-full resize-y rounded-xl border border-border-subtle bg-surface-0 p-3.5 font-mono-code text-xs leading-relaxed text-tx-primary placeholder:text-tx-dim focus:border-emerald-500/60 focus:outline-none"
              />
            </div>
          </section>
        </div>

        {/* Footer: 1-Click Copy & Open in Browser */}
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border-subtle bg-surface-2 px-5 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={!prTitle.trim()}
              onClick={() =>
                onCopyText(prTitle.trim(), "Título de PR copiado al portapapeles")
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-0 px-2.5 py-1.5 text-xs font-medium text-tx-secondary hover:bg-surface-hover hover:text-tx-primary disabled:opacity-40"
            >
              <Copy className="h-3.5 w-3.5" />
              Copiar Título
            </button>

            <button
              type="button"
              disabled={!prBody.trim()}
              onClick={() =>
                onCopyText(
                  prBody.trim(),
                  "Descripción Markdown copiada al portapapeles"
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-0 px-2.5 py-1.5 text-xs font-medium text-tx-secondary hover:bg-surface-hover hover:text-tx-primary disabled:opacity-40"
            >
              <Copy className="h-3.5 w-3.5" />
              Copiar Markdown
            </button>

            <button
              type="button"
              disabled={!prTitle.trim() && !prBody.trim()}
              onClick={() =>
                onCopyText(
                  `# ${prTitle.trim()}\n\n${prBody.trim()}`.trim(),
                  "Título y Markdown copiados al portapapeles"
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-0 px-2.5 py-1.5 text-xs font-medium text-tx-secondary hover:bg-surface-hover hover:text-tx-primary disabled:opacity-40"
            >
              <ClipboardCheck className="h-3.5 w-3.5 text-[var(--accent-emerald-fg)]" />
              Copiar Todo
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover"
            >
              Cerrar
            </button>

            <button
              type="button"
              disabled={!comparison?.compareWebUrl}
              onClick={() => void handleOpenInBrowser()}
              title={
                comparison?.compareWebUrl
                  ? `Copia el Markdown y abre ${comparison.compareWebUrl}`
                  : "Configura un remoto origin (GitHub, GitLab o Bitbucket) para abrir el PR en el navegador"
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-40"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Abrir PR en Navegador
            </button>
          </div>
        </footer>
      </div>
    </dialog>
  );
}
