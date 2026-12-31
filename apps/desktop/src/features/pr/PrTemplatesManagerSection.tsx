import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  BookMarked,
  CopyPlus,
  FileCode2,
  FolderGit2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { gitApi } from "../../shared/ipc";
import type {
  PrChangeKind,
  PrTemplate,
  PrTemplateSource,
} from "../../shared/types";

export const PR_KIND_OPTIONS: ReadonlyArray<{
  value: PrChangeKind;
  label: string;
  badgeClass: string;
}> = [
  {
    value: "feature",
    label: "Feature",
    badgeClass:
      "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] text-[var(--accent-emerald-fg)]",
  },
  {
    value: "fix",
    label: "Fix",
    badgeClass:
      "border-[var(--accent-sky-border)] bg-[var(--accent-sky-bg)] text-[var(--accent-sky-fg)]",
  },
  {
    value: "hotfix",
    label: "Hotfix",
    badgeClass:
      "border-[var(--accent-rose-border)] bg-[var(--accent-rose-bg)] text-[var(--accent-rose-fg)]",
  },
  {
    value: "update",
    label: "Update / Refactor",
    badgeClass:
      "border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] text-[var(--accent-amber-fg)]",
  },
  {
    value: "custom",
    label: "Custom",
    badgeClass: "border-border-strong bg-surface-3 text-tx-secondary",
  },
];

export function formatPrKindLabel(kind: PrChangeKind): string {
  return PR_KIND_OPTIONS.find((k) => k.value === kind)?.label ?? "Custom";
}

export function getPrKindBadgeClass(kind: PrChangeKind): string {
  return (
    PR_KIND_OPTIONS.find((k) => k.value === kind)?.badgeClass ??
    "border-border-strong bg-surface-3 text-tx-secondary"
  );
}

export function formatPrSourceLabel(source: PrTemplateSource): string {
  switch (source) {
    case "repository":
      return "Repo";
    case "builtin":
      return "Estándar";
    case "user":
      return "Custom";
  }
}

const DEFAULT_CUSTOM_BODY = `## Objetivo
Describe el propósito principal de este Pull Request.

## Cambios Realizados
- 

## Plan de Pruebas
- [ ] Compilación y pruebas verificadas localmente`;

interface PrTemplatesManagerSectionProps {
  activeRepoPath: string | null;
  activeRepoName: string | null;
  busy?: boolean;
  onTemplatesChanged?: (templates: PrTemplate[]) => void;
  onNotify?: (kind: "ok" | "error", text: string) => void;
}

export function PrTemplatesManagerSection({
  activeRepoPath,
  activeRepoName,
  busy = false,
  onTemplatesChanged,
  onNotify,
}: PrTemplatesManagerSectionProps) {
  const baseId = useId();
  const nameInputRef = useRef<HTMLInputElement>(null);
  const bodyInputRef = useRef<HTMLTextAreaElement>(null);

  const [templates, setTemplates] = useState<PrTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Editor state: null = viewing/closed, or editing a new/existing custom template
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftKind, setDraftKind] = useState<PrChangeKind>("feature");
  const [draftBody, setDraftBody] = useState(DEFAULT_CUSTOM_BODY);
  const [nameTouched, setNameTouched] = useState(false);
  const [bodyTouched, setBodyTouched] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [bodyError, setBodyError] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const list = await gitApi.listPrTemplates(activeRepoPath);
      setTemplates(list);
      setPreviewId((prev) =>
        prev && list.some((t) => t.id === prev) ? prev : (list[0]?.id ?? null)
      );
    } catch (err) {
      onNotify?.("error", String(err));
    } finally {
      setLoading(false);
    }
  }, [activeRepoPath, onNotify]);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  const resetValidation = () => {
    setNameTouched(false);
    setBodyTouched(false);
    setNameError(null);
    setBodyError(null);
  };

  const handleStartNew = () => {
    const freshId = `custom-${Date.now().toString(36)}`;
    setEditingId(freshId);
    setDraftName("");
    setDraftKind("custom");
    setDraftBody(DEFAULT_CUSTOM_BODY);
    resetValidation();
    setTimeout(() => nameInputRef.current?.focus(), 0);
  };

  const handleDuplicateAsCustom = (tpl: PrTemplate) => {
    const freshId = `custom-${Date.now().toString(36)}`;
    setEditingId(freshId);
    setDraftName(`${tpl.name} (Custom)`);
    setDraftKind(tpl.kind);
    setDraftBody(tpl.bodyMarkdown);
    resetValidation();
    setTimeout(() => nameInputRef.current?.focus(), 0);
  };

  const handleEditCustom = (tpl: PrTemplate) => {
    if (tpl.source !== "user") return;
    setEditingId(tpl.id);
    setDraftName(tpl.name);
    setDraftKind(tpl.kind);
    setDraftBody(tpl.bodyMarkdown);
    resetValidation();
    setTimeout(() => nameInputRef.current?.focus(), 0);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    resetValidation();
  };

  const validateName = (val: string): string | null => {
    if (!val.trim()) {
      return "Ingresa un nombre descriptivo para la plantilla.";
    }
    return null;
  };

  const validateBody = (val: string): string | null => {
    if (!val.trim()) {
      return "La estructura Markdown de la plantilla no puede estar vacía.";
    }
    return null;
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || saving || busy) return;

    const nErr = validateName(draftName);
    const bErr = validateBody(draftBody);
    setNameTouched(true);
    setBodyTouched(true);
    setNameError(nErr);
    setBodyError(bErr);

    if (nErr) {
      nameInputRef.current?.focus();
      return;
    }
    if (bErr) {
      bodyInputRef.current?.focus();
      return;
    }

    setSaving(true);
    try {
      const payload: PrTemplate = {
        id: editingId,
        name: draftName.trim(),
        kind: draftKind,
        source: "user",
        bodyMarkdown: draftBody.trim(),
        isBuiltin: false,
      };
      const updated = await gitApi.saveCustomPrTemplate(
        payload,
        activeRepoPath
      );
      setTemplates(updated);
      setPreviewId(payload.id);
      setEditingId(null);
      resetValidation();
      onTemplatesChanged?.(updated);
      onNotify?.("ok", `Plantilla PR "${payload.name}" guardada`);
    } catch (err) {
      onNotify?.("error", String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async (tpl: PrTemplate) => {
    if (saving || busy || tpl.source !== "user") return;
    setSaving(true);
    try {
      const updated = await gitApi.deleteCustomPrTemplate(
        tpl.id,
        activeRepoPath
      );
      setTemplates(updated);
      setConfirmDeleteId(null);
      if (editingId === tpl.id) {
        setEditingId(null);
      }
      if (previewId === tpl.id) {
        setPreviewId(updated[0]?.id ?? null);
      }
      onTemplatesChanged?.(updated);
      onNotify?.("ok", `Plantilla PR "${tpl.name}" eliminada`);
    } catch (err) {
      onNotify?.("error", String(err));
    } finally {
      setSaving(false);
    }
  };

  const customTemplates = templates.filter((t) => t.source === "user");
  const repoTemplates = templates.filter((t) => t.source === "repository");
  const builtinTemplates = templates.filter((t) => t.source === "builtin");
  const previewTemplate =
    templates.find((t) => t.id === previewId) ?? templates[0] ?? null;

  return (
    <div className="space-y-5 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-tx-primary">
            Plantillas de Pull Request &amp; Merge Request
          </h2>
          <p className="mt-0.5 text-xs text-tx-muted">
            Estándares incluidos (Feature, Fix, Hotfix, Update), detección automática del repositorio y plantillas personalizadas compatibles con{" "}
            <strong className="text-tx-secondary">✨ IA Local</strong>.
          </p>
        </div>

        <button
          type="button"
          disabled={busy || saving}
          onClick={handleStartNew}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
          Nueva Plantilla Custom
        </button>
      </div>

      {/* Custom Template Form (Create / Edit) */}
      {editingId && (
        <form
          onSubmit={(e) => void handleSaveTemplate(e)}
          aria-labelledby={`${baseId}-editor-heading`}
          noValidate
          className="space-y-4 rounded-xl border border-[var(--accent-emerald-border)] bg-surface-2 p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3
              id={`${baseId}-editor-heading`}
              className="flex items-center gap-1.5 text-xs font-semibold text-tx-primary"
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent-emerald-fg)]" />
              {templates.some((t) => t.id === editingId)
                ? "Editar plantilla personalizada"
                : "Crear nueva plantilla personalizada"}
            </h3>
            <span className="font-mono-code text-[10px] text-tx-dim">
              {editingId}
            </span>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={`${baseId}-tpl-name`}
              className="block text-xs font-medium text-tx-primary"
            >
              Nombre de la plantilla <span aria-hidden="true">*</span>
            </label>
            <input
              ref={nameInputRef}
              id={`${baseId}-tpl-name`}
              name="templateName"
              type="text"
              required
              maxLength={80}
              value={draftName}
              aria-invalid={Boolean(nameError)}
              aria-describedby={
                nameError ? `${baseId}-name-err` : `${baseId}-name-help`
              }
              onChange={(e) => {
                const next = e.target.value;
                setDraftName(next);
                if (nameError && !validateName(next)) {
                  setNameError(null);
                }
              }}
              onBlur={() => {
                if (nameTouched || draftName.length > 0) {
                  setNameTouched(true);
                  setNameError(validateName(draftName));
                }
              }}
              placeholder="Ej. Release Cliente / Microservicio Backend"
              className="w-full rounded-lg border border-border-subtle bg-surface-0 px-3 py-1.5 text-xs text-tx-primary placeholder:text-tx-dim focus:border-emerald-500/60 focus:outline-none"
            />
            {nameError ? (
              <p
                id={`${baseId}-name-err`}
                role="status"
                className="text-[11px] text-[var(--accent-rose-fg)]"
              >
                {nameError}
              </p>
            ) : (
              <p id={`${baseId}-name-help`} className="text-[11px] text-tx-muted">
                Aparecerá en el selector rápido del compositor de Pull Requests.
              </p>
            )}
          </div>

          {/* 5 mutually exclusive options -> accessible radio group per Forms Decision Matrix */}
          <fieldset className="space-y-1.5">
            <legend className="text-xs font-medium text-tx-primary">
              Estándar de cambio asociado (guía el enfoque de la IA Local)
            </legend>
            <div className="flex flex-wrap gap-2">
              {PR_KIND_OPTIONS.map((opt) => {
                const radioId = `${baseId}-kind-${opt.value}`;
                const checked = draftKind === opt.value;
                return (
                  <div key={opt.value} className="inline-flex items-center">
                    <input
                      id={radioId}
                      type="radio"
                      name="templateKind"
                      value={opt.value}
                      checked={checked}
                      onChange={() => setDraftKind(opt.value)}
                      className="sr-only"
                    />
                    <label
                      htmlFor={radioId}
                      className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        checked
                          ? opt.badgeClass
                          : "border-border-subtle bg-surface-0 text-tx-muted hover:text-tx-primary"
                      }`}
                    >
                      {opt.label}
                    </label>
                  </div>
                );
              })}
            </div>
          </fieldset>

          <div className="space-y-1.5">
            <label
              htmlFor={`${baseId}-tpl-body`}
              className="block text-xs font-medium text-tx-primary"
            >
              Estructura Markdown <span aria-hidden="true">*</span>
            </label>
            <textarea
              ref={bodyInputRef}
              id={`${baseId}-tpl-body`}
              name="templateBodyMarkdown"
              required
              rows={9}
              value={draftBody}
              aria-invalid={Boolean(bodyError)}
              aria-describedby={
                bodyError ? `${baseId}-body-err` : `${baseId}-body-help`
              }
              onChange={(e) => {
                const next = e.target.value;
                setDraftBody(next);
                if (bodyError && !validateBody(next)) {
                  setBodyError(null);
                }
              }}
              onBlur={() => {
                if (bodyTouched || draftBody.length > 0) {
                  setBodyTouched(true);
                  setBodyError(validateBody(draftBody));
                }
              }}
              className="w-full resize-y rounded-lg border border-border-subtle bg-surface-0 p-3 font-mono-code text-xs leading-relaxed text-tx-primary placeholder:text-tx-dim focus:border-emerald-500/60 focus:outline-none"
            />
            {bodyError ? (
              <p
                id={`${baseId}-body-err`}
                role="status"
                className="text-[11px] text-[var(--accent-rose-fg)]"
              >
                {bodyError}
              </p>
            ) : (
              <p id={`${baseId}-body-help`} className="text-[11px] text-tx-muted">
                Usa encabezados <code className="font-mono-code">## Sección</code> y listas <code className="font-mono-code">- [ ]</code>; la IA respetará exactamente tus secciones al rellenar el borrador.
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-border-subtle pt-3">
            <button
              type="button"
              disabled={saving}
              onClick={handleCancelEdit}
              className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover disabled:opacity-40"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || busy}
              className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
            >
              {saving ? "Guardando..." : "Guardar Plantilla"}
            </button>
          </div>
        </form>
      )}

      {/* Split List + Live Markdown Preview */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.05fr_1fr]">
        <div className="space-y-4">
          {/* Custom User Templates */}
          <section className="space-y-2">
            <h3 className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-tx-muted">
              <span>Mis Plantillas Custom ({customTemplates.length})</span>
            </h3>
            {customTemplates.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border-subtle bg-surface-2 px-3.5 py-4 text-center text-xs text-tx-muted">
                Aún no tienes plantillas personalizadas. Crea una desde cero o duplica cualquiera de las estándar con un clic.
              </div>
            ) : (
              <ul className="space-y-1.5">
                {customTemplates.map((tpl) => {
                  const selected = previewTemplate?.id === tpl.id;
                  const confirming = confirmDeleteId === tpl.id;
                  return (
                    <li
                      key={tpl.id}
                      className={`rounded-xl border p-2.5 transition-colors ${
                        selected
                          ? "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)]"
                          : "border-border-subtle bg-surface-2 hover:bg-surface-hover"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setPreviewId(tpl.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <span className="block truncate text-xs font-semibold text-tx-primary">
                            {tpl.name}
                          </span>
                          <span className="mt-1 inline-flex items-center gap-1.5">
                            <span
                              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${getPrKindBadgeClass(
                                tpl.kind
                              )}`}
                            >
                              {formatPrKindLabel(tpl.kind)}
                            </span>
                            <span className="text-[10px] text-tx-muted">
                              Personalizada
                            </span>
                          </span>
                        </button>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleEditCustom(tpl)}
                            title="Editar plantilla"
                            aria-label={`Editar plantilla ${tpl.name}`}
                            className="rounded-md p-1.5 text-tx-muted hover:bg-surface-0 hover:text-tx-primary"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {confirming ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void handleConfirmDelete(tpl)}
                                className="rounded-md bg-rose-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-rose-500"
                              >
                                Eliminar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-md border border-border-subtle bg-surface-0 px-1.5 py-1 text-[10px] text-tx-secondary"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(tpl.id)}
                              title="Eliminar plantilla"
                              aria-label={`Eliminar plantilla ${tpl.name}`}
                              className="rounded-md p-1.5 text-tx-muted hover:bg-surface-0 hover:text-[var(--accent-rose-fg)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Repository-Discovered Templates */}
          {activeRepoPath && (
            <section className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-tx-muted">
                <FolderGit2 className="h-3.5 w-3.5 text-[var(--accent-sky-fg)]" />
                <span>
                  Detectadas en {activeRepoName ?? "Repositorio"} (
                  {repoTemplates.length})
                </span>
              </h3>
              {repoTemplates.length === 0 ? (
                <p className="rounded-xl border border-border-subtle bg-surface-2 px-3 py-2.5 text-[11px] text-tx-muted">
                  No se detectaron archivos{" "}
                  <code className="font-mono-code">.github/pull_request_template.md</code>{" "}
                  ni{" "}
                  <code className="font-mono-code">.gitlab/merge_request_templates/</code>{" "}
                  en este repositorio.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {repoTemplates.map((tpl) => {
                    const selected = previewTemplate?.id === tpl.id;
                    return (
                      <li
                        key={tpl.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 transition-colors ${
                          selected
                            ? "border-[var(--accent-sky-border)] bg-[var(--accent-sky-bg)]"
                            : "border-border-subtle bg-surface-2 hover:bg-surface-hover"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setPreviewId(tpl.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <span className="block truncate text-xs font-semibold text-tx-primary">
                            {tpl.name}
                          </span>
                          <span className="mt-1 inline-flex items-center gap-1.5">
                            <span
                              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${getPrKindBadgeClass(
                                tpl.kind
                              )}`}
                            >
                              {formatPrKindLabel(tpl.kind)}
                            </span>
                            <span className="text-[10px] text-[var(--accent-sky-fg)]">
                              Repositorio
                            </span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicateAsCustom(tpl)}
                          title="Duplicar como plantilla personalizada"
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border-subtle bg-surface-0 px-2 py-1 text-[10px] font-medium text-tx-secondary hover:text-tx-primary"
                        >
                          <CopyPlus className="h-3 w-3" />
                          Duplicar
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {/* Built-in Standard Templates */}
          <section className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-tx-muted">
              <BookMarked className="h-3.5 w-3.5 text-[var(--accent-emerald-fg)]" />
              <span>Estándares Incluidos ({builtinTemplates.length})</span>
            </h3>
            {loading && builtinTemplates.length === 0 ? (
              <p className="text-xs text-tx-muted">Cargando plantillas...</p>
            ) : (
              <ul className="space-y-1.5">
                {builtinTemplates.map((tpl) => {
                  const selected = previewTemplate?.id === tpl.id;
                  return (
                    <li
                      key={tpl.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 transition-colors ${
                        selected
                          ? "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)]"
                          : "border-border-subtle bg-surface-2 hover:bg-surface-hover"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setPreviewId(tpl.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <span className="block truncate text-xs font-semibold text-tx-primary">
                          {tpl.name}
                        </span>
                        <span className="mt-1 inline-flex items-center gap-1.5">
                          <span
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${getPrKindBadgeClass(
                              tpl.kind
                            )}`}
                          >
                            {formatPrKindLabel(tpl.kind)}
                          </span>
                          <span className="text-[10px] text-tx-muted">
                            Incluida en GitLoom
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicateAsCustom(tpl)}
                        title="Duplicar para personalizar"
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border-subtle bg-surface-0 px-2 py-1 text-[10px] font-medium text-tx-secondary hover:text-tx-primary"
                      >
                        <CopyPlus className="h-3 w-3" />
                        Duplicar
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        {/* Right Preview Card */}
        <div className="flex flex-col rounded-xl border border-border-subtle bg-surface-2">
          <div className="flex items-center justify-between gap-2 border-b border-border-subtle px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent-sky-fg)]" />
              <span className="truncate text-xs font-semibold text-tx-primary">
                {previewTemplate ? previewTemplate.name : "Vista previa Markdown"}
              </span>
            </div>
            {previewTemplate && (
              <span className="shrink-0 rounded-full border border-border-subtle bg-surface-0 px-2 py-0.5 text-[10px] font-medium text-tx-muted">
                {formatPrSourceLabel(previewTemplate.source)}
              </span>
            )}
          </div>
          <pre className="min-h-[260px] flex-1 overflow-auto p-3.5 font-mono-code text-[11px] leading-relaxed whitespace-pre-wrap text-tx-secondary">
            {previewTemplate
              ? previewTemplate.bodyMarkdown
              : "Selecciona una plantilla para inspeccionar su estructura Markdown."}
          </pre>
        </div>
      </div>
    </div>
  );
}
