import { useEffect, useId, useRef } from "react";
import { UserCog, X } from "lucide-react";
import type { GitProfile } from "../../shared/types";
import { ProfilesManagerSection } from "./ProfilesManagerSection";

interface ProfilesModalProps {
  open: boolean;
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

export function ProfilesModal({
  open,
  profiles,
  activeRepoPath,
  activeRepoName,
  activeRepoProfile,
  busy = false,
  onClose,
  onProfilesChanged,
  onAssignRepoProfile,
  onNotify,
}: ProfilesModalProps) {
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
      className="w-full max-w-3xl overflow-hidden"
    >
      <div className="flex max-h-[88vh] flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-border-subtle bg-surface-2 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-surface-3 text-[var(--accent-emerald-fg)]">
              <UserCog className="h-4 w-4" />
            </span>
            <div>
              <h1 id={titleId} className="text-sm font-semibold text-tx-primary">
                Git Profiles &amp; Multi-Account Auth
              </h1>
              <p className="text-[11px] text-tx-muted">
                Bind per-repository commit identity, SSH keys, and OS Keychain tokens
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close Git Profiles dialog"
            className="rounded-lg p-1.5 text-tx-muted hover:bg-surface-hover hover:text-tx-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="overflow-y-auto">
          {open && (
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
      </div>
    </dialog>
  );
}
