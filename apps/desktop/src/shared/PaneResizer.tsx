import { useRef, useState } from "react";

interface PaneResizerProps {
  ariaLabel: string;
  value: number;
  min: number;
  max: number;
  /** +1 when dragging right increases width (left sidebar), -1 when dragging left increases width (right inspector) */
  direction: 1 | -1;
  onChange: (nextWidth: number) => void;
  onReset: () => void;
}

export function PaneResizer({
  ariaLabel,
  value,
  min,
  max,
  direction,
  onChange,
  onReset,
}: PaneResizerProps) {
  const [dragging, setDragging] = useState(false);
  const startRef = useRef<{ x: number; startValue: number } | null>(null);

  const clamp = (n: number) => Math.round(Math.max(min, Math.min(max, n)));

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={ariaLabel}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      tabIndex={0}
      title="Drag to resize (double-click to reset)"
      onDoubleClick={onReset}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        startRef.current = { x: e.clientX, startValue: value };
        setDragging(true);
      }}
      onPointerMove={(e) => {
        if (!startRef.current) return;
        const delta = (e.clientX - startRef.current.x) * direction;
        onChange(clamp(startRef.current.startValue + delta));
      }}
      onPointerUp={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
        startRef.current = null;
        setDragging(false);
      }}
      onLostPointerCapture={() => {
        startRef.current = null;
        setDragging(false);
      }}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 32 : 12;
        if (e.key === "ArrowRight") {
          e.preventDefault();
          onChange(clamp(value + step * direction));
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          onChange(clamp(value - step * direction));
        } else if (e.key === "Home") {
          e.preventDefault();
          onChange(min);
        } else if (e.key === "End") {
          e.preventDefault();
          onChange(max);
        }
      }}
      className="group relative z-10 flex h-full w-1.5 shrink-0 cursor-col-resize touch-none items-center justify-center select-none focus:outline-none"
    >
      <span
        aria-hidden="true"
        className={`h-full w-px transition-colors ${
          dragging
            ? "w-0.5 bg-emerald-500"
            : "bg-border-subtle group-hover:w-0.5 group-hover:bg-sky-500/80 group-focus-visible:w-0.5 group-focus-visible:bg-emerald-500"
        }`}
      />
    </div>
  );
}
