import { useEffect, useId, useRef, useState } from "react";
import {
  Check,
  Eye,
  EyeOff,
  FolderKey,
  Globe,
  KeyRound,
  Link2,
  Link2Off,
  Plus,
  ShieldCheck,
  Terminal,
  Trash2,
  UserCheck,
} from "lucide-react";
import { gitApi } from "../../shared/ipc";
import type { GitProfile, GitProvider, ProfileAuthMode } from "../../shared/types";

export const PROFILE_COLORS = [
  { hex: "#22c55e", label: "Emerald" },
  { hex: "#38bdf8", label: "Sky" },
  { hex: "#a855f7", label: "Purple" },
  { hex: "#f59e0b", label: "Amber" },
  { hex: "#f43f5e", label: "Rose" },
  { hex: "#14b8a6", label: "Teal" },
] as const;

export const PROVIDER_OPTIONS: ReadonlyArray<{
  value: GitProvider;
  label: string;
  defaultHost: string;
  defaultUsername: string;
}> = [
  {
    value: "gitHub",
    label: "GitHub",
    defaultHost: "github.com",
    defaultUsername: "x-access-token",
  },
  {
    value: "gitLab",
    label: "GitLab",
    defaultHost: "gitlab.com",
    defaultUsername: "oauth2",
  },
  {
    value: "bitbucket",
    label: "Bitbucket",
    defaultHost: "bitbucket.org",
    defaultUsername: "x-token-auth",
  },
  {
    value: "custom",
    label: "Custom / Self-Hosted",
    defaultHost: "git.company.internal",
    defaultUsername: "git",
  },
];

export function formatProviderLabel(provider: GitProvider, host?: string | null): string {
  const base =
    PROVIDER_OPTIONS.find((opt) => opt.value === provider)?.label ?? "Custom";
  return host ? `${base} (${host})` : base;
}

export function formatAuthBadge(authMode: ProfileAuthMode): string {
  switch (authMode.kind) {
    case "system":
      return "System Auth";
    case "sshKey":
      return "SSH Key";
    case "httpsToken":
      return "Keychain Token";
  }
}

function generateProfileId(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  const suffix = Math.random().toString(36).slice(2, 6);
  return slug ? `${slug}-${suffix}` : `profile-${suffix}`;
}

interface ProfileFormDraft {
  id: string | null;
  name: string;
  color: string;
  provider: GitProvider;
  providerHost: string;
  gitName: string;
  gitEmail: string;
  authKind: ProfileAuthMode["kind"];
  sshKeyPath: string;
  httpsUsername: string;
  httpsToken: string;
}

function createEmptyDraft(): ProfileFormDraft {
  return {
    id: null,
    name: "",
    color: PROFILE_COLORS[0].hex,
    provider: "gitHub",
    providerHost: "",
    gitName: "",
    gitEmail: "",
    authKind: "system",
    sshKeyPath: "",
    httpsUsername: "x-access-token",
    httpsToken: "",
  };
}

function draftFromProfile(profile: GitProfile): ProfileFormDraft {
  return {
    id: profile.id,
    name: profile.name,
    color: profile.color || PROFILE_COLORS[0].hex,
    provider: profile.provider,
    providerHost: profile.providerHost ?? "",
    gitName: profile.gitName,
    gitEmail: profile.gitEmail,
    authKind: profile.authMode.kind,
    sshKeyPath: profile.authMode.kind === "sshKey" ? profile.authMode.keyPath : "",
    httpsUsername:
      profile.authMode.kind === "httpsToken"
        ? profile.authMode.username
        : PROVIDER_OPTIONS.find((p) => p.value === profile.provider)?.defaultUsername ??
          "git",
    httpsToken: "",
  };
}

export interface ProfilesManagerSectionProps {
  profiles: GitProfile[];
  activeRepoPath: string | null;
  activeRepoName: string | null;
  activeRepoProfile: GitProfile | null;
  busy?: boolean;
  onProfilesChanged: (
    nextProfiles: GitProfile[],
    nextActiveProfile: GitProfile | null
  ) => void;
  onAssignRepoProfile: (profileId: string | null) => Promise<void>;
  onNotify?: (kind: "ok" | "error", text: string) => void;
}

export function ProfilesManagerSection({
  profiles,
  activeRepoPath,
  activeRepoName,
  activeRepoProfile,
  busy = false,
  onProfilesChanged,
  onAssignRepoProfile,
  onNotify,
}: ProfilesManagerSectionProps) {
  const formHeadingId = useId();
  const baseId = useId();

  const [draft, setDraft] = useState<ProfileFormDraft>(() =>
    activeRepoProfile
      ? draftFromProfile(activeRepoProfile)
      : profiles[0]
        ? draftFromProfile(profiles[0])
        : createEmptyDraft()
  );
  const [hasStoredToken, setHasStoredToken] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [bindOnSave, setBindOnSave] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [formBannerError, setFormBannerError] = useState<string | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const gitNameInputRef = useRef<HTMLInputElement>(null);
  const gitEmailInputRef = useRef<HTMLInputElement>(null);
  const sshKeyInputRef = useRef<HTMLInputElement>(null);
  const usernameInputRef = useRef<HTMLInputElement>(null);
  const tokenInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    if (!draft.id) {
      setHasStoredToken(false);
      return;
    }
    void gitApi
      .hasProfileToken(draft.id)
      .then((stored) => {
        if (!cancelled) setHasStoredToken(stored);
      })
      .catch(() => {
        if (!cancelled) setHasStoredToken(false);
      });
    return () => {
      cancelled = true;
    };
  }, [draft.id]);

  const selectProfileForEdit = (profile: GitProfile) => {
    setDraft(draftFromProfile(profile));
    setShowToken(false);
    setBindOnSave(false);
    setConfirmDeleteId(null);
    setErrors({});
    setFormBannerError(null);
  };

  const startNewProfile = () => {
    setDraft(createEmptyDraft());
    setHasStoredToken(false);
    setShowToken(false);
    setBindOnSave(Boolean(activeRepoPath && !activeRepoProfile));
    setConfirmDeleteId(null);
    setErrors({});
    setFormBannerError(null);
    window.requestAnimationFrame(() => {
      nameInputRef.current?.focus();
    });
  };

  const clearFieldError = (field: string) => {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    setFormBannerError(null);
  };

  const validateField = (field: string, current: ProfileFormDraft): string | undefined => {
    switch (field) {
      case "name":
        return current.name.trim()
          ? undefined
          : "Enter a descriptive profile name (e.g., Work GitLab).";
      case "gitName":
        return current.gitName.trim()
          ? undefined
          : "Enter the Git author name (user.name) used to sign commits.";
      case "gitEmail": {
        const email = current.gitEmail.trim();
        if (!email || !email.includes("@")) {
          return "Enter a valid Git author email (user.email).";
        }
        return undefined;
      }
      case "sshKeyPath":
        if (current.authKind === "sshKey" && !current.sshKeyPath.trim()) {
          return "Select or enter the path to your private SSH key.";
        }
        return undefined;
      case "httpsUsername":
        if (current.authKind === "httpsToken" && !current.httpsUsername.trim()) {
          return "Enter the HTTPS username (e.g., x-access-token or oauth2).";
        }
        return undefined;
      case "httpsToken":
        if (
          current.authKind === "httpsToken" &&
          !current.httpsToken.trim() &&
          !hasStoredToken
        ) {
          return "Enter a Personal Access Token / App Token to store in your OS Keychain.";
        }
        return undefined;
      default:
        return undefined;
    }
  };

  const handleFieldBlur = (field: string, valueSnapshot = draft) => {
    const msg = validateField(field, valueSnapshot);
    if (msg) {
      setErrors((prev) => ({ ...prev, [field]: msg }));
    }
  };

  const handleProviderChange = (nextProvider: GitProvider) => {
    const prevDefaultUser =
      PROVIDER_OPTIONS.find((p) => p.value === draft.provider)?.defaultUsername ?? "git";
    const nextDefaultUser =
      PROVIDER_OPTIONS.find((p) => p.value === nextProvider)?.defaultUsername ?? "git";

    setDraft((prev) => ({
      ...prev,
      provider: nextProvider,
      httpsUsername:
        !prev.httpsUsername.trim() || prev.httpsUsername === prevDefaultUser
          ? nextDefaultUser
          : prev.httpsUsername,
    }));
  };

  const handlePickSshKey = async () => {
    try {
      const picked = await gitApi.pickSshKeyFile();
      if (picked) {
        setDraft((prev) => ({ ...prev, sshKeyPath: picked }));
        clearFieldError("sshKeyPath");
      }
    } catch (err) {
      onNotify?.("error", String(err));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || busy) return;

    const fieldsToCheck = [
      "name",
      "gitName",
      "gitEmail",
      "sshKeyPath",
      "httpsUsername",
      "httpsToken",
    ] as const;
    const nextErrors: Partial<Record<string, string>> = {};
    for (const field of fieldsToCheck) {
      const err = validateField(field, draft);
      if (err) nextErrors[field] = err;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      if (nextErrors.name) nameInputRef.current?.focus();
      else if (nextErrors.gitName) gitNameInputRef.current?.focus();
      else if (nextErrors.gitEmail) gitEmailInputRef.current?.focus();
      else if (nextErrors.sshKeyPath) sshKeyInputRef.current?.focus();
      else if (nextErrors.httpsUsername) usernameInputRef.current?.focus();
      else if (nextErrors.httpsToken) tokenInputRef.current?.focus();
      return;
    }

    const profileId = draft.id ?? generateProfileId(draft.name);
    const authMode: ProfileAuthMode =
      draft.authKind === "sshKey"
        ? { kind: "sshKey", keyPath: draft.sshKeyPath.trim() }
        : draft.authKind === "httpsToken"
          ? { kind: "httpsToken", username: draft.httpsUsername.trim() }
          : { kind: "system" };

    const payload: GitProfile = {
      id: profileId,
      name: draft.name.trim(),
      color: draft.color,
      provider: draft.provider,
      providerHost: draft.providerHost.trim() ? draft.providerHost.trim() : null,
      gitName: draft.gitName.trim(),
      gitEmail: draft.gitEmail.trim(),
      authMode,
    };

    const rawToken =
      draft.authKind === "httpsToken" && draft.httpsToken.trim()
        ? draft.httpsToken.trim()
        : null;

    setSaving(true);
    setFormBannerError(null);
    try {
      const updatedList = await gitApi.saveProfile(payload, rawToken);
      const saved = updatedList.find((p) => p.id === profileId) ?? payload;

      let updatedActive =
        activeRepoProfile?.id === saved.id ? saved : activeRepoProfile;

      if (activeRepoPath && (bindOnSave || activeRepoProfile?.id === saved.id)) {
        updatedActive = await gitApi.assignRepoProfile(activeRepoPath, saved.id);
      }

      onProfilesChanged(updatedList, updatedActive);
      setDraft(draftFromProfile(saved));
      setShowToken(false);
      setBindOnSave(false);
      if (saved.authMode.kind === "httpsToken") {
        setHasStoredToken(true);
      } else {
        setHasStoredToken(false);
      }
      onNotify?.(
        "ok",
        draft.id
          ? `Updated profile "${saved.name}"`
          : `Created profile "${saved.name}"`
      );
    } catch (err) {
      const text = String(err);
      setFormBannerError(text);
      onNotify?.("error", text);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async (profile: GitProfile) => {
    if (saving || busy) return;
    setSaving(true);
    setFormBannerError(null);
    try {
      const updatedList = await gitApi.deleteProfile(profile.id);
      const nextActive =
        activeRepoProfile?.id === profile.id ? null : activeRepoProfile;
      onProfilesChanged(updatedList, nextActive);
      setConfirmDeleteId(null);

      if (draft.id === profile.id) {
        if (updatedList[0]) {
          setDraft(draftFromProfile(updatedList[0]));
        } else {
          setDraft(createEmptyDraft());
        }
      }
      onNotify?.("ok", `Deleted profile "${profile.name}"`);
    } catch (err) {
      const text = String(err);
      setFormBannerError(text);
      onNotify?.("error", text);
    } finally {
      setSaving(false);
    }
  };

  const providerMeta =
    PROVIDER_OPTIONS.find((p) => p.value === draft.provider) ?? PROVIDER_OPTIONS[0];
  const isEditingExisting = draft.id !== null;
  const isSelectedBoundToRepo =
    Boolean(activeRepoPath) &&
    Boolean(draft.id) &&
    activeRepoProfile?.id === draft.id;

  return (
    <div className="grid min-h-[470px] grid-cols-1 bg-surface-1 md:grid-cols-[250px_1fr]">
      {/* Left Rail: Saved Profiles + Active Repo Quick Bind */}
      <div className="flex flex-col border-b border-border-subtle bg-surface-2 p-3.5 md:border-r md:border-b-0">
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-tx-muted">
            Profiles ({profiles.length})
          </span>
          <button
            type="button"
            onClick={startNewProfile}
            className="flex items-center gap-1 rounded-lg bg-[var(--accent-emerald-bg)] px-2 py-1 text-[11px] font-semibold text-[var(--accent-emerald-fg)] transition-colors hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" />
            New
          </button>
        </div>

        {activeRepoPath && (
          <div className="mb-3 rounded-xl border border-border-subtle bg-surface-1 p-2.5">
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[10px] font-medium uppercase tracking-wider text-tx-muted">
                Repo: {activeRepoName ?? "Current"}
              </span>
              {activeRepoProfile && (
                <button
                  type="button"
                  disabled={busy || saving}
                  onClick={() => void onAssignRepoProfile(null)}
                  title="Revert repository to default Git config"
                  className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-tx-muted hover:bg-surface-hover hover:text-tx-primary disabled:opacity-40"
                >
                  <Link2Off className="h-3 w-3" />
                  Unbind
                </button>
              )}
            </div>
            {activeRepoProfile ? (
              <div className="mt-1.5 flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: activeRepoProfile.color }}
                />
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-tx-primary">
                    {activeRepoProfile.name}
                  </p>
                  <p className="truncate font-mono-code text-[10px] text-tx-muted">
                    {activeRepoProfile.gitEmail}
                  </p>
                </div>
              </div>
            ) : (
              <p className="mt-1 text-[11px] text-tx-muted">
                Using default global/local Git config
              </p>
            )}
          </div>
        )}

        {profiles.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border-subtle px-3 py-6 text-center">
            <UserCheck className="mb-2 h-6 w-6 text-tx-dim" />
            <p className="text-xs font-medium text-tx-secondary">No profiles saved yet</p>
            <p className="mt-1 text-[11px] leading-relaxed text-tx-dim">
              Create separate Work, Personal, or Client identities with dedicated SSH keys or Keychain tokens.
            </p>
          </div>
        ) : (
          <ul className="flex-1 space-y-1.5 overflow-y-auto pr-0.5">
            {profiles.map((profile) => {
              const isSelected = draft.id === profile.id;
              const isBound = activeRepoProfile?.id === profile.id;
              return (
                <li key={profile.id}>
                  <button
                    type="button"
                    onClick={() => selectProfileForEdit(profile)}
                    className={`w-full rounded-xl border p-2.5 text-left transition-colors ${
                      isSelected
                        ? "border-[var(--accent-emerald-border)] bg-surface-3"
                        : "border-border-subtle bg-surface-1 hover:border-border-strong hover:bg-surface-hover"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: profile.color }}
                        />
                        <span className="truncate text-xs font-semibold text-tx-primary">
                          {profile.name}
                        </span>
                      </span>
                      {isBound && (
                        <span className="shrink-0 rounded-full bg-[var(--accent-emerald-bg)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--accent-emerald-fg)]">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate font-mono-code text-[10px] text-tx-muted">
                      {profile.gitName} &lt;{profile.gitEmail}&gt;
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-tx-muted">
                      <span className="rounded bg-surface-0 px-1.5 py-0.5">
                        {formatProviderLabel(profile.provider, profile.providerHost)}
                      </span>
                      <span className="rounded bg-surface-0 px-1.5 py-0.5 text-[var(--accent-sky-fg)]">
                        {formatAuthBadge(profile.authMode)}
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Right Pane: Accessible Create / Edit Profile Form */}
      <form
        aria-labelledby={formHeadingId}
        noValidate
        onSubmit={(e) => void handleSubmit(e)}
        className="flex flex-col justify-between space-y-4 p-5"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3">
            <div>
              <h2 id={formHeadingId} className="text-sm font-semibold text-tx-primary">
                {isEditingExisting ? `Edit "${draft.name || "Profile"}"` : "Create New Profile"}
              </h2>
              <p className="text-[11px] text-tx-muted">
                Commits and remote operations on bound repos automatically use this identity.
              </p>
            </div>

            {isEditingExisting && activeRepoPath && draft.id && (
              <button
                type="button"
                disabled={busy || saving}
                onClick={() =>
                  void onAssignRepoProfile(isSelectedBoundToRepo ? null : draft.id)
                }
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 ${
                  isSelectedBoundToRepo
                    ? "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] text-[var(--accent-emerald-fg)] hover:opacity-90"
                    : "border-border-strong bg-surface-3 text-tx-primary hover:bg-surface-hover"
                }`}
              >
                {isSelectedBoundToRepo ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[var(--accent-emerald-fg)]" />
                    Bound to {activeRepoName}
                  </>
                ) : (
                  <>
                    <Link2 className="h-3.5 w-3.5 text-[var(--accent-sky-fg)]" />
                    Use in {activeRepoName}
                  </>
                )}
              </button>
            )}
          </div>

          {formBannerError && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--accent-rose-border)] bg-[var(--accent-rose-bg)] px-3 py-2 text-xs text-[var(--accent-rose-fg)]"
            >
              {formBannerError}
            </div>
          )}

          {/* Profile Name & Color Swatches */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
            <div className="space-y-1">
              <label
                htmlFor={`${baseId}-profile-name`}
                className="block text-xs font-medium text-tx-secondary"
              >
                Profile label{" "}
                <span aria-hidden="true" className="text-[var(--accent-rose-fg)]">
                  *
                </span>
              </label>
              <input
                ref={nameInputRef}
                id={`${baseId}-profile-name`}
                name="profileName"
                type="text"
                required
                value={draft.name}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? `${baseId}-name-err` : undefined}
                onChange={(e) => {
                  setDraft((prev) => ({ ...prev, name: e.target.value }));
                  clearFieldError("name");
                }}
                onBlur={() => handleFieldBlur("name")}
                placeholder="Work GitLab / Personal GitHub"
                className="w-full rounded-lg border border-border-subtle bg-surface-0 px-3 py-2 text-xs text-tx-primary placeholder:text-tx-dim focus:border-emerald-500/60 focus:outline-none"
              />
              {errors.name && (
                <p id={`${baseId}-name-err`} className="text-[11px] text-[var(--accent-rose-fg)]">
                  {errors.name}
                </p>
              )}
            </div>

            <fieldset className="space-y-1">
              <legend className="block text-xs font-medium text-tx-secondary">
                Badge color
              </legend>
              <div className="flex items-center gap-1.5 pt-1">
                {PROFILE_COLORS.map((swatch) => {
                  const swatchId = `${baseId}-color-${swatch.label}`;
                  const checked = draft.color === swatch.hex;
                  return (
                    <label
                      key={swatch.hex}
                      htmlFor={swatchId}
                      title={swatch.label}
                      className={`relative flex h-6 w-6 cursor-pointer items-center justify-center rounded-full transition-transform ${
                        checked
                          ? "scale-110 ring-2 ring-tx-primary ring-offset-2 ring-offset-surface-1"
                          : "opacity-80 hover:opacity-100"
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    >
                      <input
                        id={swatchId}
                        type="radio"
                        name="profileColor"
                        value={swatch.hex}
                        checked={checked}
                        onChange={() =>
                          setDraft((prev) => ({ ...prev, color: swatch.hex }))
                        }
                        className="sr-only"
                      />
                      <span className="sr-only">{swatch.label}</span>
                      {checked && <Check className="h-3 w-3 text-slate-950" />}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </div>

          {/* Git Provider (2-5 exclusive options -> radio buttons) + Optional Host */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.35fr_1fr]">
            <fieldset className="space-y-1.5">
              <legend className="block text-xs font-medium text-tx-secondary">
                Git provider
              </legend>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {PROVIDER_OPTIONS.map((opt) => {
                  const radioId = `${baseId}-provider-${opt.value}`;
                  const selected = draft.provider === opt.value;
                  return (
                    <div key={opt.value} className="flex">
                      <input
                        id={radioId}
                        type="radio"
                        name="gitProvider"
                        value={opt.value}
                        checked={selected}
                        onChange={() => handleProviderChange(opt.value)}
                        className="sr-only"
                      />
                      <label
                        htmlFor={radioId}
                        className={`flex w-full cursor-pointer items-center justify-center rounded-lg border px-2 py-1.5 text-center text-[11px] font-medium transition-colors ${
                          selected
                            ? "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] text-[var(--accent-emerald-fg)]"
                            : "border-border-subtle bg-surface-0 text-tx-secondary hover:bg-surface-hover"
                        }`}
                      >
                        {opt.value === "custom" ? "Custom" : opt.label}
                      </label>
                    </div>
                  );
                })}
              </div>
            </fieldset>

            <div className="space-y-1.5">
              <label
                htmlFor={`${baseId}-provider-host`}
                className="flex items-center gap-1 text-xs font-medium text-tx-secondary"
              >
                <Globe className="h-3 w-3 text-tx-muted" />
                Host (optional)
              </label>
              <input
                id={`${baseId}-provider-host`}
                name="providerHost"
                type="text"
                value={draft.providerHost}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, providerHost: e.target.value }))
                }
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder={providerMeta.defaultHost}
                className="w-full rounded-lg border border-border-subtle bg-surface-0 px-2.5 py-1.5 font-mono-code text-xs text-tx-primary placeholder:text-tx-dim focus:border-emerald-500/60 focus:outline-none"
              />
            </div>
          </div>

          {/* Local Git Commit Identity */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor={`${baseId}-git-name`}
                className="block text-xs font-medium text-tx-secondary"
              >
                Author name (<code className="font-mono-code text-[11px]">user.name</code>){" "}
                <span aria-hidden="true" className="text-[var(--accent-rose-fg)]">
                  *
                </span>
              </label>
              <input
                ref={gitNameInputRef}
                id={`${baseId}-git-name`}
                name="gitName"
                type="text"
                required
                autoComplete="name"
                value={draft.gitName}
                aria-invalid={Boolean(errors.gitName)}
                aria-describedby={errors.gitName ? `${baseId}-gitname-err` : undefined}
                onChange={(e) => {
                  setDraft((prev) => ({ ...prev, gitName: e.target.value }));
                  clearFieldError("gitName");
                }}
                onBlur={() => handleFieldBlur("gitName")}
                placeholder="Jane Doe"
                className="w-full rounded-lg border border-border-subtle bg-surface-0 px-3 py-2 text-xs text-tx-primary placeholder:text-tx-dim focus:border-emerald-500/60 focus:outline-none"
              />
              {errors.gitName && (
                <p
                  id={`${baseId}-gitname-err`}
                  className="text-[11px] text-[var(--accent-rose-fg)]"
                >
                  {errors.gitName}
                </p>
              )}
            </div>

            <div className="space-y-1">
              <label
                htmlFor={`${baseId}-git-email`}
                className="block text-xs font-medium text-tx-secondary"
              >
                Author email (<code className="font-mono-code text-[11px]">user.email</code>){" "}
                <span aria-hidden="true" className="text-[var(--accent-rose-fg)]">
                  *
                </span>
              </label>
              <input
                ref={gitEmailInputRef}
                id={`${baseId}-git-email`}
                name="gitEmail"
                type="email"
                required
                autoComplete="email"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={draft.gitEmail}
                aria-invalid={Boolean(errors.gitEmail)}
                aria-describedby={errors.gitEmail ? `${baseId}-gitemail-err` : undefined}
                onChange={(e) => {
                  setDraft((prev) => ({ ...prev, gitEmail: e.target.value }));
                  clearFieldError("gitEmail");
                }}
                onBlur={() => handleFieldBlur("gitEmail")}
                placeholder="jane@company.com"
                className="w-full rounded-lg border border-border-subtle bg-surface-0 px-3 py-2 font-mono-code text-xs text-tx-primary placeholder:text-tx-dim focus:border-emerald-500/60 focus:outline-none"
              />
              {errors.gitEmail && (
                <p
                  id={`${baseId}-gitemail-err`}
                  className="text-[11px] text-[var(--accent-rose-fg)]"
                >
                  {errors.gitEmail}
                </p>
              )}
            </div>
          </div>

          {/* Authentication Mode (3 radio options) */}
          <fieldset className="space-y-2 rounded-xl border border-border-subtle bg-surface-2 p-3">
            <legend className="px-1 text-xs font-medium text-tx-secondary">
              Remote authentication
            </legend>

            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
              {(
                [
                  {
                    kind: "system",
                    label: "System / Agent",
                    hint: "Existing git / ssh-agent",
                    icon: Terminal,
                  },
                  {
                    kind: "sshKey",
                    label: "SSH Private Key",
                    hint: "Per-profile IdentitiesOnly",
                    icon: FolderKey,
                  },
                  {
                    kind: "httpsToken",
                    label: "HTTPS App Token",
                    hint: "Stored in OS Keychain",
                    icon: KeyRound,
                  },
                ] as const
              ).map((mode) => {
                const modeId = `${baseId}-auth-${mode.kind}`;
                const selected = draft.authKind === mode.kind;
                const Icon = mode.icon;
                return (
                  <div key={mode.kind} className="flex">
                    <input
                      id={modeId}
                      type="radio"
                      name="authKind"
                      value={mode.kind}
                      checked={selected}
                      onChange={() => {
                        setDraft((prev) => ({ ...prev, authKind: mode.kind }));
                        clearFieldError("sshKeyPath");
                        clearFieldError("httpsUsername");
                        clearFieldError("httpsToken");
                      }}
                      className="sr-only"
                    />
                    <label
                      htmlFor={modeId}
                      className={`flex w-full cursor-pointer items-start gap-2 rounded-lg border p-2 text-left transition-colors ${
                        selected
                          ? "border-[var(--accent-sky-border)] bg-[var(--accent-sky-bg)] text-tx-primary"
                          : "border-border-subtle bg-surface-1 text-tx-secondary hover:bg-surface-hover"
                      }`}
                    >
                      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-sky-fg)]" />
                      <span className="min-w-0">
                        <span className="block text-[11px] font-semibold">
                          {mode.label}
                        </span>
                        <span className="block truncate text-[10px] text-tx-muted">
                          {mode.hint}
                        </span>
                      </span>
                    </label>
                  </div>
                );
              })}
            </div>

            {draft.authKind === "system" && (
              <p className="pt-1 text-[11px] text-tx-muted">
                GitLoom will inject <code className="font-mono-code">user.name</code> and{" "}
                <code className="font-mono-code">user.email</code> on commits while relying on your system SSH agent or credential helper for fetch/pull/push.
              </p>
            )}

            {draft.authKind === "sshKey" && (
              <div className="space-y-1 pt-1">
                <label
                  htmlFor={`${baseId}-ssh-path`}
                  className="block text-xs font-medium text-tx-secondary"
                >
                  Private SSH key path{" "}
                  <span aria-hidden="true" className="text-[var(--accent-rose-fg)]">
                    *
                  </span>
                </label>
                <div className="flex gap-2">
                  <input
                    ref={sshKeyInputRef}
                    id={`${baseId}-ssh-path`}
                    name="sshKeyPath"
                    type="text"
                    value={draft.sshKeyPath}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-invalid={Boolean(errors.sshKeyPath)}
                    aria-describedby={
                      errors.sshKeyPath ? `${baseId}-ssh-err` : `${baseId}-ssh-help`
                    }
                    onChange={(e) => {
                      setDraft((prev) => ({ ...prev, sshKeyPath: e.target.value }));
                      clearFieldError("sshKeyPath");
                    }}
                    onBlur={() => handleFieldBlur("sshKeyPath")}
                    placeholder="/Users/you/.ssh/id_ed25519_work"
                    className="min-w-0 flex-1 rounded-lg border border-border-subtle bg-surface-0 px-3 py-1.5 font-mono-code text-xs text-tx-primary placeholder:text-tx-dim focus:border-sky-500/60 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handlePickSshKey()}
                    className="shrink-0 rounded-lg border border-border-strong bg-surface-3 px-3 py-1.5 text-xs font-medium text-tx-primary hover:bg-surface-hover"
                  >
                    Browse...
                  </button>
                </div>
                {errors.sshKeyPath ? (
                  <p
                    id={`${baseId}-ssh-err`}
                    className="text-[11px] text-[var(--accent-rose-fg)]"
                  >
                    {errors.sshKeyPath}
                  </p>
                ) : (
                  <p id={`${baseId}-ssh-help`} className="text-[10px] text-tx-muted">
                    Runs fetch/pull/push with{" "}
                    <code className="font-mono-code">
                      GIT_SSH_COMMAND=&quot;ssh -i ... -o IdentitiesOnly=yes&quot;
                    </code>
                    .
                  </p>
                )}
              </div>
            )}

            {draft.authKind === "httpsToken" && (
              <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-[170px_1fr]">
                <div className="space-y-1">
                  <label
                    htmlFor={`${baseId}-https-user`}
                    className="block text-xs font-medium text-tx-secondary"
                  >
                    HTTPS username{" "}
                    <span aria-hidden="true" className="text-[var(--accent-rose-fg)]">
                      *
                    </span>
                  </label>
                  <input
                    ref={usernameInputRef}
                    id={`${baseId}-https-user`}
                    name="httpsUsername"
                    type="text"
                    value={draft.httpsUsername}
                    autoComplete="username"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-invalid={Boolean(errors.httpsUsername)}
                    aria-describedby={
                      errors.httpsUsername ? `${baseId}-httpsuser-err` : undefined
                    }
                    onChange={(e) => {
                      setDraft((prev) => ({
                        ...prev,
                        httpsUsername: e.target.value,
                      }));
                      clearFieldError("httpsUsername");
                    }}
                    onBlur={() => handleFieldBlur("httpsUsername")}
                    placeholder={providerMeta.defaultUsername}
                    className="w-full rounded-lg border border-border-subtle bg-surface-0 px-2.5 py-1.5 font-mono-code text-xs text-tx-primary placeholder:text-tx-dim focus:border-sky-500/60 focus:outline-none"
                  />
                  {errors.httpsUsername && (
                    <p
                      id={`${baseId}-httpsuser-err`}
                      className="text-[11px] text-[var(--accent-rose-fg)]"
                    >
                      {errors.httpsUsername}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`${baseId}-https-token`}
                      className="block text-xs font-medium text-tx-secondary"
                    >
                      App Token / PAT{" "}
                      {!hasStoredToken && (
                        <span
                          aria-hidden="true"
                          className="text-[var(--accent-rose-fg)]"
                        >
                          *
                        </span>
                      )}
                    </label>
                    {hasStoredToken && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-emerald-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--accent-emerald-fg)]">
                        <ShieldCheck className="h-3 w-3" />
                        Saved in OS Keychain ✓
                      </span>
                    )}
                  </div>
                  <div className="relative flex items-center">
                    <input
                      ref={tokenInputRef}
                      id={`${baseId}-https-token`}
                      name="httpsToken"
                      type={showToken ? "text" : "password"}
                      value={draft.httpsToken}
                      autoComplete="new-password"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-invalid={Boolean(errors.httpsToken)}
                      aria-describedby={
                        errors.httpsToken
                          ? `${baseId}-token-err`
                          : `${baseId}-token-help`
                      }
                      onChange={(e) => {
                        setDraft((prev) => ({
                          ...prev,
                          httpsToken: e.target.value,
                        }));
                        clearFieldError("httpsToken");
                      }}
                      onBlur={() => handleFieldBlur("httpsToken")}
                      placeholder={
                        hasStoredToken
                          ? "Leave blank to keep existing Keychain token"
                          : "ghp_... / glpat-..."
                      }
                      className="w-full rounded-lg border border-border-subtle bg-surface-0 py-1.5 pr-9 pl-3 font-mono-code text-xs text-tx-primary placeholder:text-tx-dim focus:border-sky-500/60 focus:outline-none"
                    />
                    <button
                      type="button"
                      aria-pressed={showToken}
                      aria-label={showToken ? "Hide token" : "Show token"}
                      onClick={() => setShowToken((v) => !v)}
                      className="absolute right-2 rounded p-1 text-tx-muted hover:bg-surface-hover hover:text-tx-primary"
                    >
                      {showToken ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                  {errors.httpsToken ? (
                    <p
                      id={`${baseId}-token-err`}
                      className="text-[11px] text-[var(--accent-rose-fg)]"
                    >
                      {errors.httpsToken}
                    </p>
                  ) : (
                    <p id={`${baseId}-token-help`} className="text-[10px] text-tx-muted">
                      Never saved in plain text; stored natively in macOS Keychain / OS Credential Store.
                    </p>
                  )}
                </div>
              </div>
            )}
          </fieldset>

          {!isEditingExisting && activeRepoPath && (
            <div className="flex items-center gap-2">
              <input
                id={`${baseId}-bind-on-save`}
                name="bindOnSave"
                type="checkbox"
                checked={bindOnSave}
                onChange={(e) => setBindOnSave(e.target.checked)}
                className="rounded border-border-strong"
              />
              <label
                htmlFor={`${baseId}-bind-on-save`}
                className="text-xs text-tx-secondary"
              >
                Assign this profile to{" "}
                <span className="font-semibold text-[var(--accent-emerald-fg)]">
                  {activeRepoName}
                </span>{" "}
                immediately
              </label>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3">
          <div>
            {isEditingExisting && draft.id && (
              <>
                {confirmDeleteId === draft.id ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={saving || busy}
                      onClick={() => {
                        const target = profiles.find((p) => p.id === draft.id);
                        if (target) void handleConfirmDelete(target);
                      }}
                      className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-40"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded-lg border border-border-subtle px-2.5 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover"
                    >
                      Keep
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={saving || busy}
                    onClick={() => setConfirmDeleteId(draft.id)}
                    className="flex items-center gap-1.5 rounded-lg border border-[var(--accent-rose-border)] bg-[var(--accent-rose-bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--accent-rose-fg)] hover:opacity-90 disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Profile
                  </button>
                )}
              </>
            )}
          </div>

          <button
            type="submit"
            disabled={saving || busy}
            className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-40"
          >
            {saving
              ? "Saving..."
              : isEditingExisting
                ? "Save Profile Changes"
                : "Create Profile"}
          </button>
        </div>
      </form>
    </div>
  );
}
