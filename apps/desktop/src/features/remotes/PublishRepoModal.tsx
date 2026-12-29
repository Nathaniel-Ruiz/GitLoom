import { useEffect, useId, useRef, useState } from "react";
import {
  Check,
  CloudUpload,
  Eye,
  EyeOff,
  Globe,
  Link2,
  Lock,
  Pencil,
  Plus,
  Rocket,
  ShieldCheck,
  Trash2,
  UserCog,
  X,
} from "lucide-react";
import { gitApi } from "../../shared/ipc";
import type {
  CreatedRemoteRepo,
  GitProfile,
  RemoteInfo,
  RemoteTransport,
} from "../../shared/types";
import { formatProviderLabel } from "../profiles/ProfilesManagerSection";

export type PublishModalTab = "connect" | "create" | "manage";

function defaultRepoSlug(repoName: string): string {
  return repoName
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^A-Za-z0-9._-]/g, "-")
    .replace(/^-+|-+$/g, "");
}

interface PublishRepoModalProps {
  open: boolean;
  initialTab?: PublishModalTab;
  repoPath: string;
  repoName: string;
  currentBranch: string | null;
  remotes: RemoteInfo[];
  profiles: GitProfile[];
  activeRepoProfile: GitProfile | null;
  busy?: boolean;
  onClose: () => void;
  onPublished: (result: CreatedRemoteRepo, updatedProfile: GitProfile | null) => Promise<void>;
  onRemotesChanged: () => Promise<void>;
  onOpenProfilesSettings: () => void;
  onNotify?: (kind: "ok" | "error", text: string) => void;
}

export function PublishRepoModal({
  open,
  initialTab = "connect",
  repoPath,
  repoName,
  currentBranch,
  remotes,
  profiles,
  activeRepoProfile,
  busy = false,
  onClose,
  onPublished,
  onRemotesChanged,
  onOpenProfilesSettings,
  onNotify,
}: PublishRepoModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const baseId = useId();

  const apiCapableProfiles = profiles.filter((p) => p.provider !== "custom");

  const [tab, setTab] = useState<PublishModalTab>(initialTab);
  const [submitting, setSubmitting] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Tab 1: Connect Existing URL (Client / Manual SSH or HTTPS)
  const [manualRemoteName, setManualRemoteName] = useState("origin");
  const [manualRemoteUrl, setManualRemoteUrl] = useState("");
  const [manualProfileId, setManualProfileId] = useState("");

  // Tab 2: Create Remote Repo via API (Personal / 1-Click)
  const [apiProfileId, setApiProfileId] = useState("");
  const [apiRepoName, setApiRepoName] = useState("");
  const [apiDescription, setApiDescription] = useState("");
  const [apiPrivate, setApiPrivate] = useState(true);
  const [apiTransport, setApiTransport] = useState<RemoteTransport>("ssh");
  const [hasKeychainToken, setHasKeychainToken] = useState(false);
  const [apiTokenInput, setApiTokenInput] = useState("");
  const [showApiToken, setShowApiToken] = useState(false);

  // Tab 3: Manage Remotes CRUD
  const [editingRemoteName, setEditingRemoteName] = useState<string | null>(null);
  const [editingRemoteUrl, setEditingRemoteUrl] = useState("");
  const [extraRemoteName, setExtraRemoteName] = useState("");
  const [extraRemoteUrl, setExtraRemoteUrl] = useState("");

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setErrorBanner(null);

    const existingOrigin = remotes.find((r) => r.name === "origin");
    setManualRemoteName("origin");
    setManualRemoteUrl(existingOrigin?.pushUrl ?? "");
    setManualProfileId(activeRepoProfile?.id ?? "");

    const preferredApiProfile =
      (activeRepoProfile && activeRepoProfile.provider !== "custom"
        ? activeRepoProfile
        : apiCapableProfiles[0]) ?? null;
    setApiProfileId(preferredApiProfile?.id ?? "");
    setApiRepoName(defaultRepoSlug(repoName) || "new-repository");
    setApiDescription("");
    setApiPrivate(true);
    setApiTransport(
      preferredApiProfile?.authMode.kind === "httpsToken" ? "https" : "ssh"
    );
    setApiTokenInput("");
    setShowApiToken(false);

    setEditingRemoteName(null);
    setEditingRemoteUrl("");
    setExtraRemoteName("");
    setExtraRemoteUrl("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTab, repoPath]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) dialog.showModal();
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

  useEffect(() => {
    let cancelled = false;
    if (!apiProfileId) {
      setHasKeychainToken(false);
      return;
    }
    void gitApi
      .hasProfileToken(apiProfileId)
      .then((stored) => {
        if (!cancelled) setHasKeychainToken(stored);
      })
      .catch(() => {
        if (!cancelled) setHasKeychainToken(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiProfileId]);

  const handleProfileChangeForApi = (nextId: string) => {
    setApiProfileId(nextId);
    setErrorBanner(null);
    const found = profiles.find((p) => p.id === nextId);
    if (found) {
      setApiTransport(found.authMode.kind === "httpsToken" ? "https" : "ssh");
    }
  };

  const handleConnectExistingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || busy) return;

    const cleanName = manualRemoteName.trim();
    const cleanUrl = manualRemoteUrl.trim();
    if (!cleanName || !cleanUrl) {
      setErrorBanner("Enter both the remote name (e.g. origin) and the remote Git URL.");
      return;
    }

    setSubmitting(true);
    setErrorBanner(null);
    try {
      const result = await gitApi.publishExistingRemote(
        repoPath,
        cleanName,
        cleanUrl,
        manualProfileId || null
      );
      const nextProfile = manualProfileId
        ? profiles.find((p) => p.id === manualProfileId) ?? activeRepoProfile
        : activeRepoProfile;
      await onPublished(result, nextProfile);
      dialogRef.current?.close();
    } catch (err) {
      const msg = String(err);
      setErrorBanner(msg);
      onNotify?.("error", msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateViaApiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || busy) return;

    if (!apiProfileId) {
      setErrorBanner("Select a GitHub, GitLab, or Bitbucket profile first.");
      return;
    }
    if (!apiRepoName.trim() || /\s/.test(apiRepoName.trim())) {
      setErrorBanner("Repository name cannot be empty or contain spaces.");
      return;
    }
    if (!hasKeychainToken && !apiTokenInput.trim()) {
      setErrorBanner(
        "Enter an App Token / Personal Access Token with repository creation permission."
      );
      return;
    }

    setSubmitting(true);
    setErrorBanner(null);
    try {
      const result = await gitApi.createAndPublishRemote(
        repoPath,
        {
          profileId: apiProfileId,
          name: apiRepoName.trim(),
          description: apiDescription.trim() || null,
          private: apiPrivate,
          transport: apiTransport,
        },
        apiTokenInput.trim() || null
      );
      const boundProfile =
        profiles.find((p) => p.id === apiProfileId) ?? activeRepoProfile;
      await onPublished(result, boundProfile);
      dialogRef.current?.close();
    } catch (err) {
      const msg = String(err);
      setErrorBanner(msg);
      onNotify?.("error", msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEditedRemoteUrl = async (name: string) => {
    if (!editingRemoteUrl.trim() || submitting || busy) return;
    setSubmitting(true);
    setErrorBanner(null);
    try {
      await gitApi.setRemoteUrl(repoPath, name, editingRemoteUrl.trim());
      setEditingRemoteName(null);
      setEditingRemoteUrl("");
      await onRemotesChanged();
      onNotify?.("ok", `Updated URL for remote "${name}"`);
    } catch (err) {
      setErrorBanner(String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveRemote = async (name: string) => {
    if (submitting || busy) return;
    setSubmitting(true);
    setErrorBanner(null);
    try {
      await gitApi.removeRemote(repoPath, name);
      await onRemotesChanged();
      onNotify?.("ok", `Removed remote "${name}"`);
    } catch (err) {
      setErrorBanner(String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddExtraRemote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extraRemoteName.trim() || !extraRemoteUrl.trim() || submitting || busy) return;
    setSubmitting(true);
    setErrorBanner(null);
    try {
      await gitApi.addRemote(
        repoPath,
        extraRemoteName.trim(),
        extraRemoteUrl.trim()
      );
      const added = extraRemoteName.trim();
      setExtraRemoteName("");
      setExtraRemoteUrl("");
      await onRemotesChanged();
      onNotify?.("ok", `Added remote "${added}"`);
    } catch (err) {
      setErrorBanner(String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const selectedApiProfile = profiles.find((p) => p.id === apiProfileId) ?? null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="w-full max-w-2xl overflow-hidden"
    >
      <div className="flex max-h-[88vh] flex-col bg-surface-1">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border-subtle bg-surface-2 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-surface-3 text-[var(--accent-emerald-fg)]">
              <CloudUpload className="h-4 w-4" />
            </span>
            <div>
              <h1 id={titleId} className="text-sm font-semibold text-tx-primary">
                Publish &amp; Remote Repositories · {repoName}
              </h1>
              <p className="text-[11px] text-tx-muted">
                Connect a client remote URL or auto-create a repository via GitHub / GitLab / Bitbucket API
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close Publish Repository dialog"
            className="rounded-lg p-1.5 text-tx-muted hover:bg-surface-hover hover:text-tx-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Horizontal Tablist */}
        <div
          role="tablist"
          aria-label="Remote publishing modes"
          className="flex shrink-0 gap-1 border-b border-border-subtle bg-surface-2 px-5 pt-2"
        >
          {(
            [
              {
                id: "connect" as const,
                label: "Conectar URL (Cliente / Manual)",
                icon: Link2,
              },
              {
                id: "create" as const,
                label: "Crear Repo Nuevo (API 1-Clic)",
                icon: Rocket,
              },
              {
                id: "manage" as const,
                label: `Remotes (${remotes.length})`,
                icon: Globe,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const selected = tab === item.id;
            return (
              <button
                key={item.id}
                id={`${baseId}-tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => {
                  setTab(item.id);
                  setErrorBanner(null);
                }}
                className={`relative flex items-center gap-1.5 rounded-t-lg border-b-2 px-3 py-2 text-xs font-medium transition-colors focus:outline-none ${
                  selected
                    ? "border-b-[var(--accent)] bg-surface-1 text-tx-primary"
                    : "border-b-transparent text-tx-muted hover:text-tx-primary"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="overflow-y-auto">
          {errorBanner && (
            <div
              role="alert"
              className="mx-5 mt-4 rounded-lg border border-[var(--accent-rose-border)] bg-[var(--accent-rose-bg)] px-3 py-2 text-xs text-[var(--accent-rose-fg)]"
            >
              {errorBanner}
            </div>
          )}

          {/* TAB 1: Connect Existing URL (Client Case) */}
          <div
            role="tabpanel"
            aria-labelledby={`${baseId}-tab-connect`}
            hidden={tab !== "connect"}
          >
            <form
              onSubmit={(e) => void handleConnectExistingSubmit(e)}
              className="space-y-4 p-5"
            >
              <p className="text-xs leading-relaxed text-tx-muted">
                Ideal cuando avanzaste el proyecto localmente y el cliente te comparte la URL del repositorio remoto vacío para vincular{" "}
                <code className="font-mono-code">origin</code> y subir la rama{" "}
                <strong className="text-tx-primary">
                  {currentBranch ?? "HEAD"}
                </strong>
                .
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[140px_1fr]">
                <div className="space-y-1">
                  <label
                    htmlFor={`${baseId}-remote-name`}
                    className="block text-xs font-medium text-tx-secondary"
                  >
                    Remote name
                  </label>
                  <input
                    id={`${baseId}-remote-name`}
                    name="remoteName"
                    type="text"
                    required
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={manualRemoteName}
                    onChange={(e) => setManualRemoteName(e.target.value)}
                    placeholder="origin"
                    className="w-full rounded-lg border border-border-subtle bg-surface-0 px-3 py-2 font-mono-code text-xs text-tx-primary focus:border-emerald-500/60 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor={`${baseId}-remote-url`}
                    className="block text-xs font-medium text-tx-secondary"
                  >
                    Remote Git URL (SSH or HTTPS)
                  </label>
                  <input
                    id={`${baseId}-remote-url`}
                    name="remoteUrl"
                    type="text"
                    required
                    autoFocus
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={manualRemoteUrl}
                    onChange={(e) => setManualRemoteUrl(e.target.value)}
                    placeholder="git@github.com:client-org/project.git"
                    className="w-full rounded-lg border border-border-subtle bg-surface-0 px-3 py-2 font-mono-code text-xs text-tx-primary placeholder:text-tx-dim focus:border-emerald-500/60 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${baseId}-manual-profile`}
                  className="block text-xs font-medium text-tx-secondary"
                >
                  Git Profile &amp; credentials for this repository
                </label>
                <select
                  id={`${baseId}-manual-profile`}
                  name="manualProfileId"
                  value={manualProfileId}
                  onChange={(e) => setManualProfileId(e.target.value)}
                  className="w-full rounded-lg border border-border-subtle bg-surface-0 px-3 py-2 text-xs text-tx-primary focus:border-emerald-500/60 focus:outline-none"
                >
                  <option value="">Default System Git Config</option>
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {p.gitName} &lt;{p.gitEmail}&gt; (
                      {formatProviderLabel(p.provider, p.providerHost)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 border-t border-border-subtle pt-3">
                <button
                  type="button"
                  onClick={() => dialogRef.current?.close()}
                  className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || busy}
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                >
                  <CloudUpload className="h-3.5 w-3.5" />
                  {submitting ? "Connecting & Pushing..." : "Connect & Push Branch"}
                </button>
              </div>
            </form>
          </div>

          {/* TAB 2: Create Remote Repo via API (Personal Case) */}
          <div
            role="tabpanel"
            aria-labelledby={`${baseId}-tab-create`}
            hidden={tab !== "create"}
          >
            {apiCapableProfiles.length === 0 ? (
              <div className="space-y-3 p-6 text-center">
                <UserCog className="mx-auto h-7 w-7 text-[var(--accent-sky-fg)]" />
                <p className="text-xs font-semibold text-tx-primary">
                  Configura primero un perfil de GitHub, GitLab o Bitbucket
                </p>
                <p className="mx-auto max-w-md text-xs text-tx-muted">
                  Para crear el repositorio remoto automáticamente en tu cuenta, agrega un perfil con tu identidad y un Personal Access Token / App Token en el Keychain.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    dialogRef.current?.close();
                    onOpenProfilesSettings();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  <UserCog className="h-3.5 w-3.5" />
                  Abrir Proveedores &amp; Perfiles
                </button>
              </div>
            ) : (
              <form
                onSubmit={(e) => void handleCreateViaApiSubmit(e)}
                className="space-y-4 p-5"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label
                      htmlFor={`${baseId}-api-profile`}
                      className="block text-xs font-medium text-tx-secondary"
                    >
                      Target account / profile
                    </label>
                    <select
                      id={`${baseId}-api-profile`}
                      name="apiProfileId"
                      value={apiProfileId}
                      onChange={(e) => handleProfileChangeForApi(e.target.value)}
                      className="w-full rounded-lg border border-border-subtle bg-surface-0 px-3 py-2 text-xs text-tx-primary focus:border-emerald-500/60 focus:outline-none"
                    >
                      {apiCapableProfiles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({formatProviderLabel(p.provider, p.providerHost)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor={`${baseId}-api-name`}
                      className="block text-xs font-medium text-tx-secondary"
                    >
                      Remote repository name
                    </label>
                    <input
                      id={`${baseId}-api-name`}
                      name="apiRepoName"
                      type="text"
                      required
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={apiRepoName}
                      onChange={(e) => setApiRepoName(e.target.value)}
                      placeholder="my-project"
                      className="w-full rounded-lg border border-border-subtle bg-surface-0 px-3 py-2 font-mono-code text-xs text-tx-primary focus:border-emerald-500/60 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor={`${baseId}-api-desc`}
                    className="block text-xs font-medium text-tx-secondary"
                  >
                    Description (optional)
                  </label>
                  <input
                    id={`${baseId}-api-desc`}
                    name="apiDescription"
                    type="text"
                    value={apiDescription}
                    onChange={(e) => setApiDescription(e.target.value)}
                    placeholder="Short repository description..."
                    className="w-full rounded-lg border border-border-subtle bg-surface-0 px-3 py-2 text-xs text-tx-primary placeholder:text-tx-dim focus:border-emerald-500/60 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <fieldset className="space-y-1.5">
                    <legend className="text-xs font-medium text-tx-secondary">
                      Visibility
                    </legend>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { value: true, label: "Private", icon: Lock },
                          { value: false, label: "Public", icon: Globe },
                        ] as const
                      ).map((vis) => {
                        const radioId = `${baseId}-vis-${String(vis.value)}`;
                        const selected = apiPrivate === vis.value;
                        const Icon = vis.icon;
                        return (
                          <div key={String(vis.value)} className="flex">
                            <input
                              id={radioId}
                              type="radio"
                              name="repoVisibility"
                              checked={selected}
                              onChange={() => setApiPrivate(vis.value)}
                              className="sr-only"
                            />
                            <label
                              htmlFor={radioId}
                              className={`flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                                selected
                                  ? "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] text-[var(--accent-emerald-fg)]"
                                  : "border-border-subtle bg-surface-0 text-tx-secondary hover:bg-surface-hover"
                              }`}
                            >
                              <Icon className="h-3.5 w-3.5" />
                              {vis.label}
                            </label>
                          </div>
                        );
                      })}
                    </div>
                  </fieldset>

                  <fieldset className="space-y-1.5">
                    <legend className="text-xs font-medium text-tx-secondary">
                      Configure <code className="font-mono-code">origin</code> URL via
                    </legend>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { value: "ssh" as const, label: "SSH (git@...)" },
                          { value: "https" as const, label: "HTTPS" },
                        ] as const
                      ).map((tr) => {
                        const radioId = `${baseId}-tr-${tr.value}`;
                        const selected = apiTransport === tr.value;
                        return (
                          <div key={tr.value} className="flex">
                            <input
                              id={radioId}
                              type="radio"
                              name="remoteTransport"
                              checked={selected}
                              onChange={() => setApiTransport(tr.value)}
                              className="sr-only"
                            />
                            <label
                              htmlFor={radioId}
                              className={`flex w-full cursor-pointer items-center justify-center rounded-lg border px-2.5 py-1.5 font-mono-code text-xs font-medium transition-colors ${
                                selected
                                  ? "border-[var(--accent-sky-border)] bg-[var(--accent-sky-bg)] text-[var(--accent-sky-fg)]"
                                  : "border-border-subtle bg-surface-0 text-tx-secondary hover:bg-surface-hover"
                              }`}
                            >
                              {tr.label}
                            </label>
                          </div>
                        );
                      })}
                    </div>
                  </fieldset>
                </div>

                {/* Keychain Token Status or One-Time Token Save */}
                <div className="rounded-xl border border-border-subtle bg-surface-2 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`${baseId}-api-token`}
                      className="text-xs font-medium text-tx-secondary"
                    >
                      Provider API Token ({selectedApiProfile?.name})
                    </label>
                    {hasKeychainToken && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-emerald-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-emerald-fg)]">
                        <ShieldCheck className="h-3 w-3" />
                        Ready in OS Keychain ✓
                      </span>
                    )}
                  </div>
                  <div className="relative mt-1.5 flex items-center">
                    <input
                      id={`${baseId}-api-token`}
                      name="apiToken"
                      type={showApiToken ? "text" : "password"}
                      autoComplete="new-password"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={apiTokenInput}
                      onChange={(e) => setApiTokenInput(e.target.value)}
                      placeholder={
                        hasKeychainToken
                          ? "Using stored OS Keychain token (paste here only to replace)"
                          : "Paste PAT / App Token (saved securely to OS Keychain)"
                      }
                      className="w-full rounded-lg border border-border-subtle bg-surface-0 py-1.5 pr-9 pl-3 font-mono-code text-xs text-tx-primary placeholder:text-tx-dim focus:border-sky-500/60 focus:outline-none"
                    />
                    <button
                      type="button"
                      aria-pressed={showApiToken}
                      aria-label={showApiToken ? "Hide API token" : "Show API token"}
                      onClick={() => setShowApiToken((v) => !v)}
                      className="absolute right-2 rounded p-1 text-tx-muted hover:bg-surface-hover hover:text-tx-primary"
                    >
                      {showApiToken ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex justify-end gap-2 border-t border-border-subtle pt-3">
                  <button
                    type="button"
                    onClick={() => dialogRef.current?.close()}
                    className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || busy}
                    className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                  >
                    <Rocket className="h-3.5 w-3.5" />
                    {submitting
                      ? "Creating & Publishing..."
                      : "Create Remote & Publish"}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* TAB 3: Manage Configured Remotes */}
          <div
            role="tabpanel"
            aria-labelledby={`${baseId}-tab-manage`}
            hidden={tab !== "manage"}
          >
            <div className="space-y-4 p-5">
              {remotes.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border-subtle p-5 text-center text-xs text-tx-muted">
                  No remotes configured yet on this repository.
                </p>
              ) : (
                <ul className="space-y-2">
                  {remotes.map((remote) => {
                    const isEditing = editingRemoteName === remote.name;
                    return (
                      <li
                        key={remote.name}
                        className="rounded-xl border border-border-subtle bg-surface-2 p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-mono-code text-xs font-semibold text-tx-primary">
                            <Globe className="h-3.5 w-3.5 text-[var(--accent-sky-fg)]" />
                            {remote.name}
                          </span>
                          <div className="flex items-center gap-1">
                            {!isEditing && (
                              <button
                                type="button"
                                disabled={submitting || busy}
                                onClick={() => {
                                  setEditingRemoteName(remote.name);
                                  setEditingRemoteUrl(remote.pushUrl);
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-surface-1 px-2 py-1 text-[11px] text-tx-secondary hover:bg-surface-hover"
                              >
                                <Pencil className="h-3 w-3" />
                                Edit URL
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={submitting || busy}
                              onClick={() => void handleRemoveRemote(remote.name)}
                              aria-label={`Remove remote ${remote.name}`}
                              className="inline-flex items-center gap-1 rounded-md border border-[var(--accent-rose-border)] bg-[var(--accent-rose-bg)] px-2 py-1 text-[11px] text-[var(--accent-rose-fg)] hover:opacity-90"
                            >
                              <Trash2 className="h-3 w-3" />
                              Remove
                            </button>
                          </div>
                        </div>

                        {isEditing ? (
                          <div className="mt-2 flex gap-2">
                            <input
                              type="text"
                              name={`editUrl-${remote.name}`}
                              value={editingRemoteUrl}
                              onChange={(e) => setEditingRemoteUrl(e.target.value)}
                              autoCorrect="off"
                              autoCapitalize="none"
                              spellCheck={false}
                              className="min-w-0 flex-1 rounded-lg border border-border-subtle bg-surface-0 px-2.5 py-1.5 font-mono-code text-xs text-tx-primary focus:border-emerald-500/60 focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={submitting || !editingRemoteUrl.trim()}
                              onClick={() => void handleSaveEditedRemoteUrl(remote.name)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRemoteName(null)}
                              className="rounded-lg border border-border-subtle px-2.5 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <p className="mt-1 truncate font-mono-code text-[11px] text-tx-muted">
                            {remote.pushUrl}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              <form
                onSubmit={(e) => void handleAddExtraRemote(e)}
                className="space-y-2.5 rounded-xl border border-border-subtle bg-surface-2 p-3.5"
              >
                <p className="text-xs font-semibold text-tx-primary">
                  Add additional remote (e.g. <code className="font-mono-code">upstream</code>)
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[120px_1fr_auto]">
                  <input
                    type="text"
                    name="extraRemoteName"
                    required
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={extraRemoteName}
                    onChange={(e) => setExtraRemoteName(e.target.value)}
                    placeholder="upstream"
                    aria-label="Additional remote name"
                    className="rounded-lg border border-border-subtle bg-surface-0 px-2.5 py-1.5 font-mono-code text-xs text-tx-primary placeholder:text-tx-dim focus:border-emerald-500/60 focus:outline-none"
                  />
                  <input
                    type="text"
                    name="extraRemoteUrl"
                    required
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={extraRemoteUrl}
                    onChange={(e) => setExtraRemoteUrl(e.target.value)}
                    placeholder="https://github.com/org/repo.git"
                    aria-label="Additional remote URL"
                    className="rounded-lg border border-border-subtle bg-surface-0 px-2.5 py-1.5 font-mono-code text-xs text-tx-primary placeholder:text-tx-dim focus:border-emerald-500/60 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={
                      submitting ||
                      busy ||
                      !extraRemoteName.trim() ||
                      !extraRemoteUrl.trim()
                    }
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-border-strong bg-surface-3 px-3 py-1.5 text-xs font-semibold text-tx-primary hover:bg-surface-hover disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5 text-[var(--accent-emerald-fg)]" />
                    Add
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
