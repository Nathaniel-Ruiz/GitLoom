import { useEffect, useId, useRef } from "react";
import { Sparkles, X } from "lucide-react";
import type {
  AiDownloadProgress,
  AiModelTier,
  AiOutputLanguage,
  AiRuntimeStatus,
} from "../../shared/types";
import { AiModelManagerSection } from "./AiModelManagerSection";

interface AiSetupModalProps {
  open: boolean;
  status: AiRuntimeStatus | null;
  downloadProgress: AiDownloadProgress | null;
  downloading: boolean;
  continueLabel?: string;
  onClose: () => void;
  onSelectTier: (tier: AiModelTier) => Promise<void>;
  onSelectLanguage: (language: AiOutputLanguage) => Promise<void>;
  onDownloadTier: (tier: AiModelTier) => Promise<void>;
  onStopEngine: () => Promise<void>;
  onContinueReady?: () => void;
}

export function AiSetupModal({
  open,
  status,
  downloadProgress,
  downloading,
  continueLabel,
  onClose,
  onSelectTier,
  onSelectLanguage,
  onDownloadTier,
  onStopEngine,
  onContinueReady,
}: AiSetupModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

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

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="w-full max-w-2xl overflow-hidden"
    >
      <div className="flex max-h-[88vh] flex-col bg-surface-1">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border-subtle bg-surface-2 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] text-[var(--accent-emerald-fg)]">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <h1 id={titleId} className="text-sm font-semibold text-tx-primary">
                Configurar Asistente de IA Local (On-Demand)
              </h1>
              <p className="text-[11px] text-tx-muted">
                Instalación interna en 1 clic · Tu código nunca sale de tu computadora
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={downloading}
            onClick={() => dialogRef.current?.close()}
            aria-label="Cerrar asistente de IA Local"
            className="rounded-lg p-1.5 text-tx-muted hover:bg-surface-hover hover:text-tx-primary disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="overflow-y-auto p-5">
          <AiModelManagerSection
            status={status}
            downloadProgress={downloadProgress}
            downloading={downloading}
            onSelectTier={onSelectTier}
            onSelectLanguage={onSelectLanguage}
            onDownloadTier={onDownloadTier}
            onStopEngine={onStopEngine}
            continueLabel={continueLabel}
            onContinueReady={onContinueReady}
          />
        </div>

        <footer className="flex items-center justify-between gap-2 border-t border-border-subtle bg-surface-2 px-5 py-3 text-[11px] text-tx-muted">
          <span>
            Puedes cambiar entre <strong className="text-tx-secondary">1.5B</strong> y{" "}
            <strong className="text-tx-secondary">0.5B</strong> en cualquier momento desde{" "}
            <code className="font-mono-code">Configuración (⌘,) → IA Local</code>.
          </span>
          <button
            type="button"
            disabled={downloading}
            onClick={() => dialogRef.current?.close()}
            className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover disabled:opacity-40"
          >
            Cerrar
          </button>
        </footer>
      </div>
    </dialog>
  );
}
