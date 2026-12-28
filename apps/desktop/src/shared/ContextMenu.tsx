import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

export interface ContextMenuAction {
  kind?: "action";
  id: string;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  danger?: boolean;
  onSelect: () => void;
}

export interface ContextMenuSeparator {
  kind: "separator";
  id: string;
}

export type ContextMenuEntry = ContextMenuAction | ContextMenuSeparator;

interface ContextMenuProps {
  open: boolean;
  x: number;
  y: number;
  ariaLabel: string;
  header?: string;
  items: ContextMenuEntry[];
  onClose: () => void;
}

export function ContextMenu({
  open,
  x,
  y,
  ariaLabel,
  header,
  items,
  onClose,
}: ContextMenuProps) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const el = popoverRef.current;
    if (!el) return;

    if (!open) {
      if (el.matches(":popover-open")) {
        el.hidePopover();
      }
      return;
    }

    if (!el.matches(":popover-open")) {
      el.showPopover();
    }

    const rect = el.getBoundingClientRect();
    const pad = 8;
    // Offset +2px from cursor so releasing right-click on macOS never triggers hover/click on item 1
    const clampedLeft = Math.max(
      pad,
      Math.min(x + 2, window.innerWidth - (rect.width || 230) - pad)
    );
    const clampedTop = Math.max(
      pad,
      Math.min(y + 2, window.innerHeight - (rect.height || 210) - pad)
    );
    setCoords({ left: clampedLeft, top: clampedTop });

    const firstBtn = el.querySelector<HTMLButtonElement>("button:not(:disabled)");
    firstBtn?.focus();
  }, [open, x, y, items]);

  // Manual dismissal: immune to macOS right-click mouseup/pointerup release
  useEffect(() => {
    if (!open) return;

    let rafId = 0;
    const handlePointerDown = (event: PointerEvent) => {
      const el = popoverRef.current;
      if (!el) return;
      if (!el.contains(event.target as Node)) {
        onClose();
      }
    };

    const handleKeyDownDoc = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };

    const handleWindowDismiss = () => onClose();

    // Attach pointerdown on next frame so the opening right-click pointerdown cannot self-dismiss
    rafId = window.requestAnimationFrame(() => {
      document.addEventListener("pointerdown", handlePointerDown, true);
    });
    document.addEventListener("keydown", handleKeyDownDoc, true);
    window.addEventListener("blur", handleWindowDismiss);
    window.addEventListener("resize", handleWindowDismiss);

    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDownDoc, true);
      window.removeEventListener("blur", handleWindowDismiss);
      window.removeEventListener("resize", handleWindowDismiss);
    };
  }, [open, onClose]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const el = popoverRef.current;
    if (!el) return;
    const buttons = Array.from(
      el.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")
    );
    if (buttons.length === 0) return;

    const currentIdx = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = currentIdx < 0 ? 0 : (currentIdx + 1) % buttons.length;
      buttons[next]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev =
        currentIdx <= 0 ? buttons.length - 1 : (currentIdx - 1) % buttons.length;
      buttons[prev]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      buttons[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      buttons[buttons.length - 1]?.focus();
    }
  };

  return (
    <div
      ref={popoverRef}
      {...({ popover: "manual" } as Record<string, string>)}
      role="menu"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        margin: 0,
        inset: "auto",
        left: `${coords.left}px`,
        top: `${coords.top}px`,
      }}
      className="fixed z-50 min-w-56 rounded-xl border border-border-strong bg-surface-1 p-1.5 text-xs text-tx-primary shadow-2xl"
    >
      {header && (
        <div className="mb-1 truncate border-b border-border-subtle px-2.5 py-1 font-mono-code text-[10px] text-tx-muted">
          {header}
        </div>
      )}
      {items.map((item) => {
        if (item.kind === "separator") {
          return (
            <div
              key={item.id}
              role="separator"
              className="my-1 h-px bg-border-subtle"
            />
          );
        }
        return (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              onClose();
              item.onSelect();
            }}
            className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors focus:outline-none disabled:cursor-not-allowed disabled:opacity-40 ${
              item.danger
                ? "text-[var(--accent-rose-fg)] hover:bg-[var(--accent-rose-bg)] focus:bg-[var(--accent-rose-bg)]"
                : "text-tx-primary hover:bg-surface-hover focus:bg-surface-hover"
            }`}
          >
            {item.icon && <span className="shrink-0 opacity-85">{item.icon}</span>}
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}
