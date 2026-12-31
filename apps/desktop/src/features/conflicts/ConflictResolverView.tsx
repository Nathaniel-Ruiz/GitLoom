import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronRight,
  FileDiff,
  GitMerge,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
import type {
  ConflictBlock,
  ConflictResolutionChoice,
  ConflictResolutionSuggestion,
  FileConflictsReport,
} from "../../shared/types";
import {
  detectLanguage,
  tokenizeCodeLine,
  type TokenKind,
} from "../diff/diffUtils";

function tokenClass(kind: TokenKind): string {
  switch (kind) {
    case "keyword":
      return "text-[var(--syntax-keyword)]";
    case "string":
      return "text-[var(--syntax-string)]";
    case "comment":
      return "italic text-[var(--syntax-comment)]";
    case "number":
      return "text-[var(--syntax-number)]";
    case "type":
      return "text-[var(--syntax-type)]";
    default:
      return "";
  }
}

function SyntaxCodeBlock({
  code,
  filePath,
  emptyLabel,
  accentClass,
}: {
  code: string;
  filePath: string;
  emptyLabel: string;
  accentClass: string;
}) {
  const lang = useMemo(() => detectLanguage(filePath), [filePath]);
  const lines = useMemo(() => (code ? code.split("\n") : []), [code]);

  if (!code) {
    return (
      <div
        className={`rounded-b-lg border-x border-b px-3 py-3 font-sans text-[11px] italic text-tx-muted ${accentClass}`}
      >
        {emptyLabel}
      </div>
    );
  }

  return (
    <pre
      className={`max-h-56 overflow-auto rounded-b-lg border-x border-b p-2.5 font-mono-code text-[11px] leading-relaxed text-tx-primary ${accentClass}`}
    >
      {lines.map((line, lineIdx) => {
        const tokens = tokenizeCodeLine(line, lang);
        return (
          <div key={lineIdx} className="min-h-[1.15rem] whitespace-pre">
            {tokens.length === 0
              ? "\n"
              : tokens.map((tok, tokIdx) =>
                  tok.kind === "plain" ? (
                    <span key={tokIdx}>{tok.text}</span>
                  ) : (
                    <span key={tokIdx} className={tokenClass(tok.kind)}>
                      {tok.text}
                    </span>
                  )
                )}
          </div>
        );
      })}
    </pre>
  );
}

interface BlockSuggestionState {
  explanation: string;
  draftContent: string;
}

interface ConflictResolverViewProps {
  report: FileConflictsReport | null;
  loading: boolean;
  busy: boolean;
  suggestingBlockIndex: number | null;
  aiSuggestionEvent?: {
    seq: number;
    filePath: string;
    blockIndex: number;
    suggestion: ConflictResolutionSuggestion;
  } | null;
  onResolveBlock: (
    blockIndex: number,
    choice: ConflictResolutionChoice
  ) => Promise<void>;
  onRequestAiSuggestion: (blockIndex: number) => void;
  onMarkResolvedAndStage: () => Promise<void>;
  onViewRawDiff?: () => void;
}

export function ConflictResolverView({
  report,
  loading,
  busy,
  suggestingBlockIndex,
  aiSuggestionEvent = null,
  onResolveBlock,
  onRequestAiSuggestion,
  onMarkResolvedAndStage,
  onViewRawDiff,
}: ConflictResolverViewProps) {
  const [suggestions, setSuggestions] = useState<
    Record<number, BlockSuggestionState>
  >({});

  // Reset inline suggestion drafts when switching files or when blocks shift after a resolution
  useEffect(() => {
    setSuggestions({});
  }, [report?.filePath, report?.blocks.length]);

  useEffect(() => {
    if (!aiSuggestionEvent || !report) return;
    if (aiSuggestionEvent.filePath !== report.filePath) return;

    setSuggestions((prev) => ({
      ...prev,
      [aiSuggestionEvent.blockIndex]: {
        explanation: aiSuggestionEvent.suggestion.explanation,
        draftContent: aiSuggestionEvent.suggestion.resolvedContent,
      },
    }));
  }, [aiSuggestionEvent, report]);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center bg-surface-1 text-xs text-tx-muted">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--accent-amber-fg)]" />
        Analizando marcadores de conflicto...
      </div>
    );
  }

  if (!report) {
    return (
      <div className="flex h-full items-center justify-center bg-surface-1 px-4 text-center text-xs text-tx-muted">
        Selecciona un archivo en conflicto para abrir el asistente de resolución.
      </div>
    );
  }

  const conflictCount = report.blocks.length;

  const dismissSuggestion = (blockIndex: number) => {
    setSuggestions((prev) => {
      const next = { ...prev };
      delete next[blockIndex];
      return next;
    });
  };

  const renderConflictCard = (block: ConflictBlock) => {
    const isSuggesting = suggestingBlockIndex === block.index;
    const suggestion = suggestions[block.index];
    const oursTitle = block.oursLabel || "HEAD";
    const theirsTitle = block.theirsLabel || "incoming";
    const hasContext =
      Boolean(block.contextBefore.trim()) ||
      Boolean(block.contextAfter.trim()) ||
      Boolean(block.baseContent?.trim());

    return (
      <article
        key={`${block.id}-${block.startLine}`}
        className="overflow-hidden rounded-xl border border-border-subtle bg-surface-1 shadow-xs"
      >
        {/* Block Header & 1-Click Quick Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle bg-surface-2 px-3 py-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] px-2 py-0.5 font-mono-code text-[10px] font-semibold text-[var(--accent-amber-fg)]">
              <AlertTriangle className="h-3 w-3" />
              Bloque #{block.index + 1}
            </span>
            <span className="font-mono-code text-[10px] text-tx-muted">
              Líneas {block.startLine}–{block.endLine}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              disabled={busy || isSuggesting}
              onClick={() =>
                void onResolveBlock(block.index, { kind: "ours" })
              }
              title={`Conservar los cambios de ${oursTitle}`}
              className="rounded-md border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] px-2 py-1 text-[10px] font-semibold text-[var(--accent-emerald-fg)] transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              Accept Current
            </button>

            <button
              type="button"
              disabled={busy || isSuggesting}
              onClick={() =>
                void onResolveBlock(block.index, { kind: "theirs" })
              }
              title={`Conservar los cambios entrantes de ${theirsTitle}`}
              className="rounded-md border border-[var(--accent-sky-border)] bg-[var(--accent-sky-bg)] px-2 py-1 text-[10px] font-semibold text-[var(--accent-sky-fg)] transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              Accept Incoming
            </button>

            <button
              type="button"
              disabled={busy || isSuggesting}
              onClick={() =>
                void onResolveBlock(block.index, { kind: "both" })
              }
              title="Conservar ambos bloques en orden (Current seguido de Incoming)"
              className="rounded-md border border-border-strong bg-surface-3 px-2 py-1 text-[10px] font-semibold text-tx-primary transition-colors hover:bg-surface-hover disabled:opacity-40"
            >
              Accept Both
            </button>

            <button
              type="button"
              disabled={busy || isSuggesting}
              onClick={() => onRequestAiSuggestion(block.index)}
              title="Pedir a la IA Local una fusión inteligente con explicación y vista previa"
              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[10px] font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-40"
            >
              {isSuggesting ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Sparkles className="h-3 w-3" />
              )}
              <span>
                {isSuggesting ? "Analizando..." : "Suggest AI Merge"}
              </span>
            </button>
          </div>
        </div>

        {/* Size-Aware Side-by-Side or Stacked Current vs Incoming */}
        <div className="space-y-3 p-3">
          <div className="conflict-sides-grid">
            {/* Current (Ours) */}
            <div className="flex min-w-0 flex-col">
              <div className="flex items-center justify-between rounded-t-lg border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] px-2.5 py-1 text-[10px] font-semibold text-[var(--accent-emerald-fg)]">
                <span className="truncate">Current ({oursTitle})</span>
                <span className="font-mono-code opacity-80">OURS</span>
              </div>
              <SyntaxCodeBlock
                code={block.oursContent}
                filePath={report.filePath}
                emptyLabel="(Sin líneas en Current — eliminadas en tu rama)"
                accentClass="border-[var(--accent-emerald-border)] bg-surface-0"
              />
            </div>

            {/* Incoming (Theirs) */}
            <div className="flex min-w-0 flex-col">
              <div className="flex items-center justify-between rounded-t-lg border border-[var(--accent-sky-border)] bg-[var(--accent-sky-bg)] px-2.5 py-1 text-[10px] font-semibold text-[var(--accent-sky-fg)]">
                <span className="truncate">Incoming ({theirsTitle})</span>
                <span className="font-mono-code opacity-80">THEIRS</span>
              </div>
              <SyntaxCodeBlock
                code={block.theirsContent}
                filePath={report.filePath}
                emptyLabel="(Sin líneas en Incoming — eliminadas en la rama entrante)"
                accentClass="border-[var(--accent-sky-border)] bg-surface-0"
              />
            </div>
          </div>

          {/* Optional Nearby Context Disclosure */}
          {hasContext && (
            <details className="log-entry-details rounded-lg border border-border-subtle bg-surface-2">
              <summary className="flex cursor-pointer items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-tx-muted hover:text-tx-primary select-none">
                <ChevronRight className="log-chevron h-3.5 w-3.5 shrink-0 text-tx-dim" />
                <span>Ver contexto adyacente enviado a la IA</span>
              </summary>
              <div className="space-y-2 border-t border-border-subtle p-2.5 font-mono-code text-[10px] text-tx-secondary">
                {block.contextBefore && (
                  <div>
                    <span className="mb-1 block font-sans text-[9px] font-semibold uppercase tracking-wider text-tx-dim">
                      Antes del conflicto
                    </span>
                    <pre className="overflow-x-auto rounded bg-surface-0 p-2 whitespace-pre">
                      {block.contextBefore}
                    </pre>
                  </div>
                )}
                {block.baseContent && (
                  <div>
                    <span className="mb-1 block font-sans text-[9px] font-semibold uppercase tracking-wider text-tx-dim">
                      Base común (diff3)
                    </span>
                    <pre className="overflow-x-auto rounded bg-surface-0 p-2 whitespace-pre">
                      {block.baseContent}
                    </pre>
                  </div>
                )}
                {block.contextAfter && (
                  <div>
                    <span className="mb-1 block font-sans text-[9px] font-semibold uppercase tracking-wider text-tx-dim">
                      Después del conflicto
                    </span>
                    <pre className="overflow-x-auto rounded bg-surface-0 p-2 whitespace-pre">
                      {block.contextAfter}
                    </pre>
                  </div>
                )}
              </div>
            </details>
          )}

          {/* Local AI Merge Suggestion Preview & Editable Application Box */}
          {suggestion && (
            <div className="space-y-2.5 rounded-xl border border-[var(--accent-emerald-border)] bg-surface-2 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-emerald-fg)]" />
                  <div>
                    <span className="block text-[11px] font-semibold text-[var(--accent-emerald-fg)]">
                      Resolución propuesta por IA Local
                    </span>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-tx-secondary">
                      {suggestion.explanation}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => dismissSuggestion(block.index)}
                  aria-label="Descartar sugerencia de IA"
                  className="rounded p-1 text-tx-muted hover:bg-surface-hover hover:text-tx-primary"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <textarea
                aria-label={`Código fusionado propuesto para bloque ${block.index + 1}`}
                value={suggestion.draftContent}
                onChange={(e) =>
                  setSuggestions((prev) => ({
                    ...prev,
                    [block.index]: {
                      ...suggestion,
                      draftContent: e.target.value,
                    },
                  }))
                }
                rows={Math.min(
                  12,
                  Math.max(3, suggestion.draftContent.split("\n").length + 1)
                )}
                spellCheck={false}
                className="w-full rounded-lg border border-border-subtle bg-surface-0 p-2.5 font-mono-code text-[11px] leading-relaxed text-tx-primary focus:border-emerald-500/60 focus:outline-none"
              />

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => dismissSuggestion(block.index)}
                  className="rounded-lg border border-border-subtle px-2.5 py-1 text-[11px] text-tx-secondary hover:bg-surface-hover disabled:opacity-40"
                >
                  Dismiss
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void onResolveBlock(block.index, {
                      kind: "custom",
                      value: suggestion.draftContent,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                >
                  <Check className="h-3.5 w-3.5" />
                  Apply Suggestion
                </button>
              </div>
            </div>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="conflict-pane-container flex h-full flex-col bg-surface-0">
      {/* Top Bar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border-subtle bg-surface-1 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <GitMerge className="h-4 w-4 shrink-0 text-[var(--accent-amber-fg)]" />
          <span className="truncate font-mono-code text-xs font-semibold text-tx-primary">
            {report.filePath}
          </span>
          {conflictCount > 0 ? (
            <span className="shrink-0 rounded-full border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-amber-fg)]">
              {conflictCount}{" "}
              {conflictCount === 1
                ? "conflicto pendiente"
                : "conflictos pendientes"}
            </span>
          ) : (
            <span className="shrink-0 rounded-full border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-emerald-fg)]">
              0 conflictos
            </span>
          )}
        </div>

        {onViewRawDiff && (
          <button
            type="button"
            onClick={onViewRawDiff}
            title="Alternar a la vista de Diff tradicional"
            className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-surface-2 px-2 py-1 text-[10px] font-medium text-tx-secondary hover:bg-surface-hover hover:text-tx-primary"
          >
            <FileDiff className="h-3 w-3" />
            Ver Diff
          </button>
        )}
      </header>

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {conflictCount === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 rounded-2xl border border-[var(--accent-emerald-border)] bg-surface-1 p-6 text-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] text-[var(--accent-emerald-fg)]">
              <CheckCircle2 className="h-5 w-5" />
            </span>
            <div className="max-w-sm space-y-1">
              <p className="text-xs font-semibold text-tx-primary">
                ¡Archivo libre de marcadores de conflicto!
              </p>
              <p className="text-[11px] text-tx-muted">
                Quedan <strong className="text-tx-secondary">0 bloques</strong>{" "}
                por resolver en{" "}
                <code className="font-mono-code">{report.filePath}</code>. Márcalo como resuelto para pasarlo a Staged.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onMarkResolvedAndStage()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-40"
            >
              <CheckCircle2 className="h-4 w-4" />
              Mark Resolved & Stage
            </button>
          </div>
        ) : (
          <div className="space-y-3">{report.blocks.map(renderConflictCard)}</div>
        )}
      </div>
    </div>
  );
}
