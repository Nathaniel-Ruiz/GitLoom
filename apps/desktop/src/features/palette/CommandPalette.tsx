import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Command, CornerDownLeft, Search, X } from "lucide-react";

export type CommandCategory =
  | "Acciones"
  | "Ramas"
  | "Temas"
  | "Perfiles"
  | "Repositorios Recientes";

export interface CommandPaletteItem {
  id: string;
  category: CommandCategory;
  title: string;
  subtitle?: string;
  keywords?: string;
  shortcut?: string;
  badge?: string;
  icon: ReactNode;
  disabled?: boolean;
  onSelect: () => void;
}

const CATEGORY_ORDER: ReadonlyArray<CommandCategory> = [
  "Acciones",
  "Ramas",
  "Temas",
  "Perfiles",
  "Repositorios Recientes",
];

function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function scoreCommandItem(item: CommandPaletteItem, rawQuery: string): number {
  const q = normalizeText(rawQuery.trim());
  if (!q) return 1;

  const tokens = q.split(/\s+/).filter(Boolean);
  const titleNorm = normalizeText(item.title);
  const subNorm = normalizeText(item.subtitle ?? "");
  const catNorm = normalizeText(item.category);
  const kwNorm = normalizeText(item.keywords ?? "");
  const haystack = `${titleNorm} ${subNorm} ${catNorm} ${kwNorm}`;

  for (const tok of tokens) {
    if (!haystack.includes(tok)) {
      return 0;
    }
  }

  let score = 10;
  if (titleNorm === q) score += 100;
  else if (titleNorm.startsWith(q)) score += 60;
  else if (titleNorm.includes(q)) score += 35;

  for (const tok of tokens) {
    if (titleNorm.startsWith(tok)) score += 20;
    else if (titleNorm.includes(tok)) score += 12;
    else if (subNorm.includes(tok)) score += 6;
  }

  return score;
}

interface CommandPaletteProps {
  open: boolean;
  items: CommandPaletteItem[];
  onClose: () => void;
}

export function CommandPalette({ open, items, onClose }: CommandPaletteProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const titleId = useId();
  const inputId = useId();
  const listboxId = useId();

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const filteredItems = useMemo(() => {
    const enabledOrVisible = items.filter((item) => !item.disabled);
    const trimmed = query.trim();
    if (!trimmed) {
      return CATEGORY_ORDER.flatMap((cat) =>
        enabledOrVisible.filter((i) => i.category === cat)
      );
    }

    const scored = enabledOrVisible
      .map((item) => ({ item, score: scoreCommandItem(item, trimmed) }))
      .filter((entry) => entry.score > 0);

    scored.sort((a, b) => b.score - a.score);
    return scored.map((entry) => entry.item);
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  // Open / close native modal <dialog>
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setQuery("");
      setActiveIndex(0);
      if (!dialog.open) {
        dialog.showModal();
      }
      setTimeout(() => inputRef.current?.focus(), 0);
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Reset returnValue on native close & sync parent state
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

  // Light-dismiss fallback for WebKit/WKWebView engines where `closedby="any"` is not yet supported
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ("closedBy" in HTMLDialogElement.prototype) return;

    const isOutside = (clientX: number, clientY: number) => {
      const rect = dialog.getBoundingClientRect();
      return (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      );
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside =
        e.target === dialog && isOutside(e.clientX, e.clientY);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (
        pressedOutside &&
        e.target === dialog &&
        isOutside(e.clientX, e.clientY)
      ) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener("pointerdown", onPointerDown);
    dialog.addEventListener("pointerup", onPointerUp);
    return () => {
      dialog.removeEventListener("pointerdown", onPointerDown);
      dialog.removeEventListener("pointerup", onPointerUp);
    };
  }, []);

  // Scroll highlighted option into view on keyboard navigation
  const safeActiveIndex =
    filteredItems.length === 0
      ? -1
      : Math.min(activeIndex, filteredItems.length - 1);
  const activeItem =
    safeActiveIndex >= 0 ? filteredItems[safeActiveIndex] : null;

  useEffect(() => {
    if (!open || !activeItem) return;
    itemRefs.current[activeItem.id]?.scrollIntoView({
      block: "nearest",
    });
  }, [open, activeItem]);

  const executeItem = (item: CommandPaletteItem) => {
    dialogRef.current?.close();
    item.onSelect();
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // Guard IME character confirmation (including Safari/WKWebView keyCode 229)
    if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) {
      return;
    }

    if (
      e.key === "ArrowDown" ||
      (e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "n")
    ) {
      e.preventDefault();
      if (filteredItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filteredItems.length);
      }
      return;
    }

    if (
      e.key === "ArrowUp" ||
      (e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "p")
    ) {
      e.preventDefault();
      if (filteredItems.length > 0) {
        setActiveIndex(
          (prev) => (prev - 1 + filteredItems.length) % filteredItems.length
        );
      }
      return;
    }

    if (e.key === "Home" && filteredItems.length > 0 && !query) {
      e.preventDefault();
      setActiveIndex(0);
      return;
    }

    if (e.key === "End" && filteredItems.length > 0 && !query) {
      e.preventDefault();
      setActiveIndex(filteredItems.length - 1);
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      if (activeItem) {
        executeItem(activeItem);
      }
    }
  };

  // Group filtered items preserving display indices for keyboard highlight
  const groupedSections = useMemo(() => {
    const sections: Array<{
      category: CommandCategory;
      entries: Array<{ item: CommandPaletteItem; flatIndex: number }>;
    }> = [];

    filteredItems.forEach((item, flatIndex) => {
      const last = sections[sections.length - 1];
      if (last && last.category === item.category && !query.trim()) {
        last.entries.push({ item, flatIndex });
      } else {
        const existing = query.trim()
          ? null
          : sections.find((s) => s.category === item.category);
        if (existing) {
          existing.entries.push({ item, flatIndex });
        } else if (last && last.category === item.category) {
          last.entries.push({ item, flatIndex });
        } else {
          sections.push({
            category: item.category,
            entries: [{ item, flatIndex }],
          });
        }
      }
    });

    return sections;
  }, [filteredItems, query]);

  const closedByAttr = { closedby: "any" } as Record<string, string>;
  const activeOptionDomId = activeItem
    ? `${listboxId}-opt-${activeItem.id}`
    : undefined;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...closedByAttr}
      className="mt-[11vh] mb-auto w-full max-w-xl overflow-hidden"
    >
      <div className="flex max-h-[72vh] flex-col bg-surface-1">
        <h1 id={titleId} className="sr-only">
          Command Palette de GitLoom
        </h1>

        {/* Search Bar */}
        <search className="shrink-0 border-b border-border-subtle bg-surface-2 px-3.5 py-2.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (activeItem) {
                executeItem(activeItem);
              }
            }}
            className="flex items-center gap-2.5"
          >
            <Search className="h-4 w-4 shrink-0 text-[var(--accent-sky-fg)]" />
            <label htmlFor={inputId} className="sr-only">
              Buscar comando, rama, tema o repositorio
            </label>
            <input
              ref={inputRef}
              id={inputId}
              name="commandQuery"
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-autocomplete="list"
              aria-controls={listboxId}
              aria-activedescendant={activeOptionDomId}
              autoFocus
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleInputKeyDown}
              placeholder="Escribe un comando, rama, tema o repositorio..."
              className="min-w-0 flex-1 bg-transparent py-1 text-xs text-tx-primary placeholder:text-tx-dim focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
                aria-label="Limpiar búsqueda"
                className="rounded-md p-1 text-tx-muted hover:bg-surface-hover hover:text-tx-primary"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            <button type="submit" className="sr-only">
              Ejecutar comando seleccionado
            </button>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Cerrar Command Palette"
              className="rounded-md border border-border-subtle bg-surface-0 px-1.5 py-0.5 font-mono-code text-[10px] text-tx-muted hover:bg-surface-hover hover:text-tx-primary"
            >
              Esc
            </button>
          </form>
        </search>

        {/* Results Listbox */}
        <div
          id={listboxId}
          role="listbox"
          aria-label="Comandos disponibles"
          className="min-h-0 flex-1 overflow-y-auto p-2"
        >
          {filteredItems.length === 0 ? (
            <div className="py-10 text-center text-xs text-tx-muted">
              No se encontraron comandos, ramas ni repositorios para{" "}
              <span className="font-semibold text-tx-primary">
                &ldquo;{query}&rdquo;
              </span>
              .
            </div>
          ) : (
            <div className="space-y-2.5">
              {groupedSections.map((section, secIdx) => (
                <div key={`${section.category}-${secIdx}`}>
                  <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-tx-dim">
                    {section.category}
                  </div>
                  <div className="space-y-0.5">
                    {section.entries.map(({ item, flatIndex }) => {
                      const selected = flatIndex === safeActiveIndex;
                      const optId = `${listboxId}-opt-${item.id}`;
                      return (
                        <button
                          key={item.id}
                          ref={(el) => {
                            itemRefs.current[item.id] = el;
                          }}
                          id={optId}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onMouseEnter={() => setActiveIndex(flatIndex)}
                          onClick={() => executeItem(item)}
                          className={`flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left text-xs transition-colors focus:outline-none ${
                            selected
                              ? "bg-surface-active text-tx-primary"
                              : "text-tx-secondary hover:bg-surface-hover"
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border ${
                                selected
                                  ? "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] text-[var(--accent-emerald-fg)]"
                                  : "border-border-subtle bg-surface-0 text-tx-muted"
                              }`}
                            >
                              {item.icon}
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate font-medium text-tx-primary">
                                {item.title}
                              </span>
                              {item.subtitle && (
                                <span className="block truncate text-[11px] text-tx-muted">
                                  {item.subtitle}
                                </span>
                              )}
                            </span>
                          </span>

                          <span className="flex shrink-0 items-center gap-1.5">
                            {item.badge && (
                              <span className="rounded-md border border-border-subtle bg-surface-0 px-1.5 py-0.5 font-mono-code text-[10px] text-tx-muted">
                                {item.badge}
                              </span>
                            )}
                            {item.shortcut && (
                              <kbd className="rounded border border-border-subtle bg-surface-0 px-1.5 py-0.5 font-mono-code text-[10px] text-tx-muted">
                                {item.shortcut}
                              </kbd>
                            )}
                            {selected && (
                              <CornerDownLeft className="h-3 w-3 text-[var(--accent-emerald-fg)]" />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer Hints */}
        <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-border-subtle bg-surface-2 px-3.5 py-2 text-[10px] text-tx-muted">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-border-subtle bg-surface-0 px-1 py-0.5 font-mono-code">
                ↑↓
              </kbd>{" "}
              navegar
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-border-subtle bg-surface-0 px-1 py-0.5 font-mono-code">
                ↵
              </kbd>{" "}
              ejecutar
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-border-subtle bg-surface-0 px-1 py-0.5 font-mono-code">
                Esc
              </kbd>{" "}
              cerrar
            </span>
          </div>
          <span className="inline-flex items-center gap-1 font-medium text-tx-dim">
            <Command className="h-3 w-3" />
            GitLoom Palette
          </span>
        </footer>
      </div>
    </dialog>
  );
}
