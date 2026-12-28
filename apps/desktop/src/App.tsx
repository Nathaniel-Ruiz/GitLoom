import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  Archive,
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  ChevronDown,
  Copy,
  FolderGit2,
  FolderOpen,
  GitBranchPlus,
  GitMerge,
  GitPullRequestArrow,
  Link2Off,
  RefreshCw,
  RotateCcw,
  Search,
  CloudDownload,
  UserCog,
  X,
} from "lucide-react";
import logoUrl from "./assets/logo.png";
import { DiffViewer } from "./features/diff/DiffViewer";
import { CommitGraphView } from "./features/graph/CommitGraphView";
import { formatProviderLabel } from "./features/profiles/ProfilesManagerSection";
import { ProfilesModal } from "./features/profiles/ProfilesModal";
import { Sidebar } from "./features/sidebar/Sidebar";
import { StagingPanel } from "./features/staging/StagingPanel";
import { ContextMenu, type ContextMenuEntry } from "./shared/ContextMenu";
import { PaneResizer } from "./shared/PaneResizer";
import { gitApi } from "./shared/ipc";
import type {
  BranchInfo,
  CommitSummary,
  DiffFile,
  FileChange,
  GitProfile,
  RecentRepository,
  RepoSnapshot,
  StashEntry,
} from "./shared/types";

const DEFAULT_SIDEBAR_WIDTH = 240;
const MIN_SIDEBAR_WIDTH = 180;
const MAX_SIDEBAR_WIDTH = 420;

const DEFAULT_INSPECTOR_WIDTH = 450;
const MIN_INSPECTOR_WIDTH = 320;
const MAX_INSPECTOR_WIDTH = 760;

function loadStoredWidth(key: string, fallback: number, min: number, max: number): number {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.max(min, Math.min(max, Math.round(parsed)));
  } catch {
    return fallback;
  }
}

export function App() {
  const [recent, setRecent] = useState<RecentRepository[]>([]);
  const [snapshot, setSnapshot] = useState<RepoSnapshot | null>(null);
  const [manualPath, setManualPath] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const [sidebarWidth, setSidebarWidth] = useState(() =>
    loadStoredWidth(
      "gitloom.sidebarWidth",
      DEFAULT_SIDEBAR_WIDTH,
      MIN_SIDEBAR_WIDTH,
      MAX_SIDEBAR_WIDTH
    )
  );
  const [inspectorWidth, setInspectorWidth] = useState(() =>
    loadStoredWidth(
      "gitloom.inspectorWidth",
      DEFAULT_INSPECTOR_WIDTH,
      MIN_INSPECTOR_WIDTH,
      MAX_INSPECTOR_WIDTH
    )
  );
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [workingTreeSelected, setWorkingTreeSelected] = useState(true);
  const [selectedOid, setSelectedOid] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<{ path: string; staged: boolean } | null>(
    null
  );
  const [diffFiles, setDiffFiles] = useState<DiffFile[]>([]);
  const [diffLoading, setDiffLoading] = useState(false);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "error" | "ok"; text: string } | null>(null);

  const busyRef = useRef(false);
  busyRef.current = busy;
  const workingTreeSelectedRef = useRef(workingTreeSelected);
  workingTreeSelectedRef.current = workingTreeSelected;
  const selectedFileRef = useRef(selectedFile);
  selectedFileRef.current = selectedFile;

  // Native <dialog> refs & state
  const branchDialogRef = useRef<HTMLDialogElement>(null);
  const discardDialogRef = useRef<HTMLDialogElement>(null);
  const stashDialogRef = useRef<HTMLDialogElement>(null);
  const dropStashDialogRef = useRef<HTMLDialogElement>(null);
  const hardResetDialogRef = useRef<HTMLDialogElement>(null);
  const stashSwitchDialogRef = useRef<HTMLDialogElement>(null);
  const branchTitleId = useId();
  const discardTitleId = useId();
  const stashTitleId = useId();
  const dropStashTitleId = useId();
  const hardResetTitleId = useId();
  const stashSwitchTitleId = useId();
  const [newBranchName, setNewBranchName] = useState("");
  const [checkoutNewBranch, setCheckoutNewBranch] = useState(true);
  const [branchStartPoint, setBranchStartPoint] = useState<CommitSummary | null>(null);
  const [discardTarget, setDiscardTarget] = useState<FileChange | null>(null);
  const [stashMessage, setStashMessage] = useState("");
  const [stashIncludeUntracked, setStashIncludeUntracked] = useState(true);
  const [dropStashTarget, setDropStashTarget] = useState<StashEntry | null>(null);
  const [hardResetTarget, setHardResetTarget] = useState<CommitSummary | null>(null);
  const [stashSwitchTarget, setStashSwitchTarget] = useState<{
    branchName: string;
    detail: string;
  } | null>(null);
  const [popAfterSwitch, setPopAfterSwitch] = useState(false);
  const [profiles, setProfiles] = useState<GitProfile[]>([]);
  const [activeProfile, setActiveProfile] = useState<GitProfile | null>(null);
  const [profilesModalOpen, setProfilesModalOpen] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<
    | { kind: "commit"; commit: CommitSummary; x: number; y: number }
    | { kind: "branch"; branch: BranchInfo; x: number; y: number }
    | { kind: "profile"; x: number; y: number }
    | null
  >(null);

  const showError = (err: unknown) => {
    setNotice({ kind: "error", text: String(err) });
  };

  const showOk = (text: string) => {
    setNotice({ kind: "ok", text });
  };

  const loadRecent = useCallback(async () => {
    try {
      const list = await gitApi.listRecent();
      setRecent(list);
    } catch {
      // Ignore outside Tauri preview
    }
  }, []);

  const loadProfiles = useCallback(async () => {
    try {
      const list = await gitApi.listProfiles();
      setProfiles(list);
    } catch {
      // Ignore outside Tauri preview
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem("gitloom.sidebarWidth", String(sidebarWidth));
    } catch {
      // Ignore storage quota errors
    }
  }, [sidebarWidth]);

  useEffect(() => {
    try {
      window.localStorage.setItem("gitloom.inspectorWidth", String(inspectorWidth));
    } catch {
      // Ignore storage quota errors
    }
  }, [inspectorWidth]);

  useEffect(() => {
    void loadRecent();
    void loadProfiles();
  }, [loadRecent, loadProfiles]);

  const activeRepoPath = snapshot?.summary.path ?? null;

  useEffect(() => {
    if (!activeRepoPath) return;
    let disposed = false;
    let unlistenFn: (() => void) | null = null;

    void gitApi
      .onRepoChanged(async (changedPath) => {
        if (disposed || changedPath !== activeRepoPath || busyRef.current) {
          return;
        }
        try {
          const nextSnap = await gitApi.getSnapshot(activeRepoPath);
          if (disposed) return;
          setSnapshot(nextSnap);

          const currentFile = selectedFileRef.current;
          if (workingTreeSelectedRef.current && currentFile) {
            const pool = currentFile.staged
              ? nextSnap.status.staged
              : nextSnap.status.unstaged;
            if (pool.some((f) => f.path === currentFile.path)) {
              const updatedDiff = await gitApi.getWorkingFileDiff(
                activeRepoPath,
                currentFile.path,
                currentFile.staged
              );
              if (!disposed) setDiffFiles([updatedDiff]);
            } else {
              setSelectedFile(null);
              setDiffFiles([]);
            }
          }
        } catch {
          // Ignore transient filesystem race while external git/editor finishes writing
        }
      })
      .then((unlisten) => {
        if (disposed) {
          unlisten();
        } else {
          unlistenFn = unlisten;
        }
      })
      .catch(() => {
        // Ignore outside Tauri runtime
      });

    return () => {
      disposed = true;
      unlistenFn?.();
    };
  }, [activeRepoPath]);

  const openRepo = useCallback(
    async (path: string) => {
      const trimmed = path.trim();
      if (!trimmed) return;
      setBusy(true);
      setNotice(null);
      try {
        const snap = await gitApi.openRepository(trimmed);
        setSnapshot(snap);
        setWorkingTreeSelected(
          snap.status.staged.length > 0 || snap.status.unstaged.length > 0
        );
        const firstOid = snap.graph.rows[0]?.commit.oid ?? null;
        setSelectedOid(firstOid);
        setSelectedFile(null);
        setDiffFiles([]);
        const [assignedProfile] = await Promise.all([
          gitApi.getRepoProfile(snap.summary.path).catch(() => null),
          loadRecent(),
          loadProfiles(),
        ]);
        setActiveProfile(assignedProfile);
      } catch (err) {
        showError(err);
      } finally {
        setBusy(false);
      }
    },
    [loadRecent, loadProfiles]
  );

  const handleAssignRepoProfile = useCallback(
    async (profileId: string | null) => {
      if (!snapshot) return;
      setBusy(true);
      setNotice(null);
      try {
        const assigned = await gitApi.assignRepoProfile(
          snapshot.summary.path,
          profileId
        );
        setActiveProfile(assigned);
        if (assigned) {
          showOk(
            `Assigned profile "${assigned.name}" (${assigned.gitEmail}) to ${snapshot.summary.name}`
          );
        } else {
          showOk(`Reverted ${snapshot.summary.name} to default Git config`);
        }
      } catch (err) {
        showError(err);
      } finally {
        setBusy(false);
      }
    },
    [snapshot]
  );

  const refreshRepo = useCallback(async () => {
    if (!snapshot) return;
    setBusy(true);
    try {
      const snap = await gitApi.getSnapshot(snapshot.summary.path);
      setSnapshot(snap);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  }, [snapshot]);

  const handlePickFolder = async () => {
    try {
      const picked = await gitApi.pickRepositoryFolder();
      if (picked) {
        await openRepo(picked);
      }
    } catch (err) {
      showError(err);
    }
  };

  const handleSelectCommit = async (oid: string) => {
    if (!snapshot) return;
    setWorkingTreeSelected(false);
    setSelectedOid(oid);
    setSelectedFile(null);
    setDiffLoading(true);
    try {
      const files = await gitApi.getCommitDiff(snapshot.summary.path, oid);
      setDiffFiles(files);
    } catch (err) {
      showError(err);
    } finally {
      setDiffLoading(false);
    }
  };

  const handleSelectWorkingFile = async (file: FileChange) => {
    if (!snapshot) return;
    setSelectedFile({ path: file.path, staged: file.staged });
    setDiffLoading(true);
    try {
      const diff = await gitApi.getWorkingFileDiff(
        snapshot.summary.path,
        file.path,
        file.staged
      );
      setDiffFiles([diff]);
    } catch (err) {
      showError(err);
    } finally {
      setDiffLoading(false);
    }
  };

  const runMutation = async (action: () => Promise<unknown>, successText?: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await action();
      if (successText) showOk(successText);
      await refreshRepo();
      return true;
    } catch (err) {
      showError(err);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const openBranchModal = useCallback((fromCommit: CommitSummary | null = null) => {
    setNewBranchName("");
    setCheckoutNewBranch(true);
    setBranchStartPoint(fromCommit);
    branchDialogRef.current?.showModal();
  }, []);

  // Global desktop keyboard shortcuts: ⌘/Ctrl+R (refresh), ⌘/Ctrl+F (filter), ⌘/Ctrl+B (new branch)
  useEffect(() => {
    if (!snapshot) return;

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      if (document.querySelector("dialog[open]")) return;

      const key = e.key.toLowerCase();
      if (key === "r") {
        e.preventDefault();
        if (!busyRef.current) {
          void refreshRepo();
        }
      } else if (key === "f") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (key === "b") {
        e.preventDefault();
        if (!busyRef.current) {
          openBranchModal(null);
        }
      }
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [snapshot, refreshRepo, openBranchModal]);

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!snapshot || !newBranchName.trim()) return;
    const startOid = branchStartPoint?.oid ?? null;
    const ok = await runMutation(
      () =>
        gitApi.createBranch(
          snapshot.summary.path,
          newBranchName,
          checkoutNewBranch,
          startOid
        ),
      branchStartPoint
        ? `Created branch "${newBranchName.trim()}" at ${branchStartPoint.shortOid}`
        : `Created branch "${newBranchName.trim()}"`
    );
    if (ok) {
      branchDialogRef.current?.close();
    }
  };

  const handleConfirmHardReset = async () => {
    if (!snapshot || !hardResetTarget) return;
    const target = hardResetTarget;
    hardResetDialogRef.current?.close();
    await runMutation(
      () => gitApi.resetToCommit(snapshot.summary.path, target.oid, "hard"),
      `Hard reset branch to ${target.shortOid}`
    );
  };

  const copyToClipboard = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      showOk(label);
    } catch (err) {
      showError(err);
    }
  };

  const requestCheckoutBranch = async (branchName: string) => {
    if (!snapshot) return;
    setBusy(true);
    setNotice(null);
    try {
      await gitApi.checkoutBranch(snapshot.summary.path, branchName);
      showOk(`Switched to "${branchName}"`);
      await refreshRepo();
    } catch (err) {
      const msg = String(err);
      if (
        msg.includes("would be overwritten") ||
        msg.includes("Please commit your changes or stash them")
      ) {
        setStashSwitchTarget({ branchName, detail: msg });
        setPopAfterSwitch(false);
        stashSwitchDialogRef.current?.showModal();
      } else {
        showError(err);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmStashAndSwitch = async () => {
    if (!snapshot || !stashSwitchTarget) return;
    const targetBranch = stashSwitchTarget.branchName;
    stashSwitchDialogRef.current?.close();
    setBusy(true);
    setNotice(null);
    try {
      await gitApi.stashSave(
        snapshot.summary.path,
        `Auto-stash before switching to ${targetBranch}`,
        true
      );
      await gitApi.checkoutBranch(snapshot.summary.path, targetBranch);
      if (popAfterSwitch) {
        await gitApi.stashPop(snapshot.summary.path, 0);
        showOk(`Stashed, switched to "${targetBranch}", and re-applied changes`);
      } else {
        showOk(`Stashed changes and switched to "${targetBranch}"`);
      }
      await refreshRepo();
    } catch (err) {
      showError(err);
      await refreshRepo();
    } finally {
      setBusy(false);
    }
  };

  const handleRequestDiscard = (file: FileChange) => {
    setDiscardTarget(file);
    discardDialogRef.current?.showModal();
  };

  const handleConfirmDiscard = async () => {
    if (!snapshot || !discardTarget) return;
    const target = discardTarget;
    discardDialogRef.current?.close();
    await runMutation(
      () =>
        gitApi.discardFile(
          snapshot.summary.path,
          target.path,
          target.status === "untracked"
        ),
      `Discarded changes in ${target.path}`
    );
    if (selectedFile?.path === target.path && !selectedFile.staged) {
      setSelectedFile(null);
      setDiffFiles([]);
    }
  };

  const openStashModal = () => {
    setStashMessage("");
    setStashIncludeUntracked(true);
    stashDialogRef.current?.showModal();
  };

  const handleSaveStash = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!snapshot) return;
    const msg = stashMessage.trim() || null;
    const ok = await runMutation(
      () => gitApi.stashSave(snapshot.summary.path, msg, stashIncludeUntracked),
      "Saved changes to stash"
    );
    if (ok) {
      stashDialogRef.current?.close();
    }
  };

  const handleRequestDropStash = (stash: StashEntry) => {
    setDropStashTarget(stash);
    dropStashDialogRef.current?.showModal();
  };

  const handleConfirmDropStash = async () => {
    if (!snapshot || !dropStashTarget) return;
    const target = dropStashTarget;
    dropStashDialogRef.current?.close();
    await runMutation(
      () => gitApi.stashDrop(snapshot.summary.path, target.index),
      `Dropped stash@{${target.index}}`
    );
  };

  const pendingCount = snapshot
    ? snapshot.status.staged.length + snapshot.status.unstaged.length
    : 0;
  const selectedCommit =
    snapshot?.graph.rows.find((r) => r.commit.oid === selectedOid)?.commit ?? null;
  const headCommit =
    snapshot?.graph.rows.find((r) => r.commit.oid === snapshot.summary.headOid)
      ?.commit ??
    snapshot?.graph.rows[0]?.commit ??
    null;
  const headCommitFullMessage = headCommit
    ? headCommit.messageBody
      ? `${headCommit.messageSummary}\n\n${headCommit.messageBody}`
      : headCommit.messageSummary
    : null;

  const handleHunkMutation = async (rawPatch: string, staged: boolean) => {
    if (!snapshot || !selectedFile) return;
    setBusy(true);
    setNotice(null);
    try {
      if (staged) {
        await gitApi.unstageHunk(snapshot.summary.path, rawPatch);
      } else {
        await gitApi.stageHunk(snapshot.summary.path, rawPatch);
      }
      const nextSnap = await gitApi.getSnapshot(snapshot.summary.path);
      setSnapshot(nextSnap);

      const list = staged ? nextSnap.status.staged : nextSnap.status.unstaged;
      const stillPresent = list.some((f) => f.path === selectedFile.path);
      if (stillPresent) {
        const updatedDiff = await gitApi.getWorkingFileDiff(
          nextSnap.summary.path,
          selectedFile.path,
          staged
        );
        setDiffFiles([updatedDiff]);
      } else {
        setSelectedFile(null);
        setDiffFiles([]);
      }
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  // Empty / Welcome State
  if (!snapshot) {
    return (
      <main className="flex h-full flex-col items-center justify-center bg-[#0d1117] px-6 text-slate-200">
        <div className="w-full max-w-lg rounded-2xl border border-[#253042] bg-[#131922] p-8 shadow-2xl">
          <div className="flex items-center gap-3">
            <img
              src={logoUrl}
              alt="GitLoom logo"
              className="h-12 w-12 rounded-xl border border-[#253042] shadow-md"
            />
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-white">
                GitLoom
              </h1>
              <p className="text-xs text-slate-400">
                Fast personal Git client · Tauri + Rust Hexagonal Core
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handlePickFolder}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
          >
            <FolderOpen className="h-4 w-4" />
            Open Local Repository
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void openRepo(manualPath);
            }}
            className="mt-3 flex gap-2"
          >
            <input
              type="text"
              value={manualPath}
              onChange={(e) => setManualPath(e.target.value)}
              placeholder="/path/to/your/git/repo"
              aria-label="Repository path"
              className="min-w-0 flex-1 rounded-lg border border-[#253042] bg-[#0d1117] px-3 py-2 font-mono-code text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !manualPath.trim()}
              className="rounded-lg border border-[#253042] bg-[#1a2230] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#243044] disabled:opacity-40"
            >
              Open
            </button>
          </form>

          <button
            type="button"
            disabled={busy}
            onClick={() => setProfilesModalOpen(true)}
            className="mt-3 flex w-full items-center justify-between rounded-xl border border-[#253042] bg-[#17202d] px-3.5 py-2.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1e2a3b] disabled:opacity-50"
          >
            <span className="flex items-center gap-2">
              <UserCog className="h-4 w-4 text-sky-400" />
              Manage Git Profiles &amp; Identities
            </span>
            <span className="rounded-full bg-[#0d1117] px-2 py-0.5 text-[10px] text-slate-400">
              {profiles.length} saved
            </span>
          </button>

          {notice?.kind === "error" && (
            <p className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {notice.text}
            </p>
          )}

          {recent.length > 0 && (
            <section className="mt-6">
              <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Recent Repositories
              </h2>
              <ul className="space-y-1">
                {recent.map((repo) => (
                  <li key={repo.path}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void openRepo(repo.path)}
                      className="flex w-full items-center justify-between rounded-lg border border-transparent px-3 py-2 text-left hover:border-[#253042] hover:bg-[#1a2230]"
                    >
                      <span className="truncate text-xs font-medium text-slate-200">
                        {repo.name}
                      </span>
                      <span className="ml-3 truncate font-mono-code text-[11px] text-slate-500">
                        {repo.path}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <ProfilesModal
          open={profilesModalOpen}
          profiles={profiles}
          activeRepoPath={null}
          activeRepoName={null}
          activeRepoProfile={null}
          busy={busy}
          onClose={() => setProfilesModalOpen(false)}
          onProfilesChanged={(nextProfiles) => setProfiles(nextProfiles)}
          onAssignRepoProfile={async () => {}}
          onNotify={(kind, text) => setNotice({ kind, text })}
        />
      </main>
    );
  }

  return (
    <div className="flex h-full flex-col bg-[#0d1117]">
      {/* Top Toolbar */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[#253042] bg-[#131922] px-3">
        <div className="flex min-w-0 items-center gap-2">
          <img
            src={logoUrl}
            alt="GitLoom"
            className="h-6 w-6 shrink-0 rounded-md border border-[#253042]"
          />
          <button
            type="button"
            onClick={handlePickFolder}
            disabled={busy}
            title={snapshot.summary.path}
            className="flex items-center gap-2 rounded-lg border border-[#253042] bg-[#1a2230] px-2.5 py-1.5 text-xs font-semibold text-slate-100 hover:bg-[#243044]"
          >
            <FolderGit2 className="h-3.5 w-3.5 text-emerald-400" />
            <span className="max-w-44 truncate">{snapshot.summary.name}</span>
          </button>
          <span className="rounded-md bg-emerald-500/15 px-2 py-1 text-[11px] font-medium text-emerald-300">
            {snapshot.summary.currentBranch ?? "detached HEAD"}
          </span>
          <button
            type="button"
            disabled={busy}
            aria-haspopup="menu"
            aria-expanded={ctxMenu?.kind === "profile"}
            title={
              activeProfile
                ? `Active profile: ${activeProfile.name} — ${activeProfile.gitName} <${activeProfile.gitEmail}> (${formatProviderLabel(
                    activeProfile.provider,
                    activeProfile.providerHost
                  )})`
                : "Using default Git config — click to bind a Git profile"
            }
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              setCtxMenu((prev) =>
                prev?.kind === "profile"
                  ? null
                  : { kind: "profile", x: rect.left, y: rect.bottom + 4 }
              );
            }}
            className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-40 ${
              activeProfile
                ? "border-[#2a384e] bg-[#182231] text-slate-100 hover:bg-[#212e42]"
                : "border-[#253042] bg-[#121822] text-slate-400 hover:bg-[#1a2230] hover:text-slate-200"
            }`}
          >
            {activeProfile ? (
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: activeProfile.color }}
              />
            ) : (
              <UserCog className="h-3 w-3 shrink-0 text-slate-400" />
            )}
            <span className="max-w-32 truncate">
              {activeProfile ? activeProfile.name : "Default Identity"}
            </span>
            <ChevronDown className="h-3 w-3 shrink-0 opacity-70" />
          </button>
        </div>

        {/* Center Actions */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => void runMutation(() => gitApi.fetch(snapshot.summary.path), "Fetched remotes")}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40"
          >
            <CloudDownload className="h-3.5 w-3.5" />
            Fetch
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runMutation(() => gitApi.pull(snapshot.summary.path), "Pulled latest changes")}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40"
          >
            <ArrowDownToLine className="h-3.5 w-3.5" />
            Pull
            {snapshot.summary.behind > 0 && (
              <span className="rounded bg-amber-500/20 px-1 text-[10px] text-amber-300">
                {snapshot.summary.behind}
              </span>
            )}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runMutation(() => gitApi.push(snapshot.summary.path), "Pushed commits")}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40"
          >
            <ArrowUpFromLine className="h-3.5 w-3.5" />
            Push
            {snapshot.summary.ahead > 0 && (
              <span className="rounded bg-emerald-500/20 px-1 text-[10px] text-emerald-300">
                {snapshot.summary.ahead}
              </span>
            )}
          </button>
          <div className="mx-1 h-4 w-px bg-[#253042]" />
          <button
            type="button"
            disabled={busy}
            onClick={() => openBranchModal(null)}
            title="Create new branch (⌘B)"
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40"
          >
            <GitBranchPlus className="h-3.5 w-3.5 text-emerald-400" />
            Branch
          </button>
          <button
            type="button"
            disabled={busy || pendingCount === 0}
            onClick={openStashModal}
            title="Stash uncommitted changes"
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40"
          >
            <Archive className="h-3.5 w-3.5 text-amber-400" />
            Stash
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void refreshRepo()}
            aria-label="Refresh repository"
            title="Refresh (⌘R)"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 disabled:opacity-40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
          </button>
        </div>

        {/* Filter */}
        <search className="relative w-52 shrink-0">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            ref={searchInputRef}
            type="search"
            name="commitFilter"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                if (searchQuery) {
                  setSearchQuery("");
                } else {
                  e.currentTarget.blur();
                }
              }
            }}
            placeholder="Filter commits... (⌘F)"
            aria-label="Filter commits"
            className="w-full rounded-lg border border-[#253042] bg-[#0d1117] py-1.5 pr-2.5 pl-8 text-xs text-slate-200 placeholder:text-slate-500 focus:border-sky-500/60 focus:outline-none"
          />
        </search>
      </header>

      {/* Main 3-Pane Workspace */}
      <div className="flex min-h-0 flex-1">
        <Sidebar
          width={sidebarWidth}
          repoPath={snapshot.summary.path}
          branches={snapshot.branches}
          stashes={snapshot.stashes}
          recent={recent}
          busy={busy}
          onCheckout={(name) => void requestCheckoutBranch(name)}
          onNewBranch={() => openBranchModal(null)}
          onBranchContextMenu={(branch, x, y) =>
            setCtxMenu({ kind: "branch", branch, x, y })
          }
          onStashApply={(index) =>
            void runMutation(
              () => gitApi.stashApply(snapshot.summary.path, index),
              `Applied stash@{${index}}`
            )
          }
          onStashPop={(index) =>
            void runMutation(
              () => gitApi.stashPop(snapshot.summary.path, index),
              `Popped stash@{${index}}`
            )
          }
          onStashDrop={handleRequestDropStash}
          onOpenRecent={(p) => void openRepo(p)}
        />

        <PaneResizer
          ariaLabel="Resize sidebar"
          value={sidebarWidth}
          min={MIN_SIDEBAR_WIDTH}
          max={MAX_SIDEBAR_WIDTH}
          direction={1}
          onChange={setSidebarWidth}
          onReset={() => setSidebarWidth(DEFAULT_SIDEBAR_WIDTH)}
        />

        <CommitGraphView
          graph={snapshot.graph}
          selectedOid={selectedOid}
          workingTreeSelected={workingTreeSelected}
          pendingCount={pendingCount}
          searchQuery={searchQuery}
          onSelectCommit={(oid) => void handleSelectCommit(oid)}
          onSelectWorkingTree={() => {
            setWorkingTreeSelected(true);
            setSelectedFile(null);
            setDiffFiles([]);
          }}
          onCommitContextMenu={(commit, x, y) =>
            setCtxMenu({ kind: "commit", commit, x, y })
          }
        />

        <PaneResizer
          ariaLabel="Resize inspector panel"
          value={inspectorWidth}
          min={MIN_INSPECTOR_WIDTH}
          max={MAX_INSPECTOR_WIDTH}
          direction={-1}
          onChange={setInspectorWidth}
          onReset={() => setInspectorWidth(DEFAULT_INSPECTOR_WIDTH)}
        />

        {/* Right Inspector: Staging or Commit Diff */}
        <aside
          style={{ width: inspectorWidth }}
          className="flex h-full shrink-0 flex-col bg-[#10161f]"
        >
          {workingTreeSelected ? (
            <div className="flex h-full min-h-0 flex-col">
              <div className="h-1/2 min-h-[240px] border-b border-[#253042]">
                <StagingPanel
                  status={snapshot.status}
                  selectedFile={selectedFile}
                  lastCommitMessage={headCommitFullMessage}
                  busy={busy}
                  onSelectFile={(f) => void handleSelectWorkingFile(f)}
                  onStage={(p) =>
                    void runMutation(() => gitApi.stageFile(snapshot.summary.path, p))
                  }
                  onUnstage={(p) =>
                    void runMutation(() => gitApi.unstageFile(snapshot.summary.path, p))
                  }
                  onStageAll={() =>
                    void runMutation(() => gitApi.stageAll(snapshot.summary.path))
                  }
                  onUnstageAll={() =>
                    void runMutation(() => gitApi.unstageAll(snapshot.summary.path))
                  }
                  onRequestDiscard={handleRequestDiscard}
                  onCommit={(msg, amend) =>
                    runMutation(
                      () =>
                        amend
                          ? gitApi.createCommitAmend(snapshot.summary.path, msg)
                          : gitApi.createCommit(snapshot.summary.path, msg),
                      amend ? "Amended last commit" : "Commit created"
                    )
                  }
                />
              </div>
              <div className="min-h-0 flex-1">
                <DiffViewer
                  title={
                    selectedFile
                      ? `${selectedFile.path} (${selectedFile.staged ? "staged" : "unstaged"})`
                      : "File Diff"
                  }
                  files={diffFiles}
                  loading={diffLoading}
                  hunkAction={
                    selectedFile
                      ? {
                          mode: selectedFile.staged ? "unstage" : "stage",
                          busy,
                          onTrigger: (patch) =>
                            void handleHunkMutation(patch, selectedFile.staged),
                        }
                      : undefined
                  }
                />
              </div>
            </div>
          ) : (
            <DiffViewer
              commit={selectedCommit}
              files={diffFiles}
              loading={diffLoading}
            />
          )}
        </aside>
      </div>

      {/* Status Notice */}
      {notice && (
        <div
          role="status"
          className={`fixed right-4 bottom-4 flex max-w-md items-center gap-2 rounded-lg border px-3 py-2 text-xs shadow-xl ${
            notice.kind === "error"
              ? "border-rose-500/50 bg-[#231217] text-rose-200"
              : "border-emerald-500/40 bg-[#10241b] text-emerald-200"
          }`}
        >
          <span className="truncate">{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notification"
            className="rounded p-0.5 opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Native <dialog>: Create Branch */}
      <dialog ref={branchDialogRef} aria-labelledby={branchTitleId} className="w-full max-w-sm">
        <form onSubmit={handleCreateBranch} className="p-5 space-y-4">
          <h1 id={branchTitleId} className="text-sm font-semibold text-white">
            Create New Branch
          </h1>
          {branchStartPoint && (
            <p className="rounded-md border border-[#253042] bg-[#0d1117] px-2.5 py-1.5 text-[11px] text-slate-400">
              From commit{" "}
              <span className="font-mono-code text-emerald-400">
                {branchStartPoint.shortOid}
              </span>{" "}
              — {branchStartPoint.messageSummary}
            </p>
          )}
          <div className="space-y-1.5">
            <label htmlFor="branch-name-input" className="block text-xs text-slate-400">
              Branch name
            </label>
            <input
              id="branch-name-input"
              type="text"
              autoFocus
              required
              value={newBranchName}
              onChange={(e) => setNewBranchName(e.target.value)}
              placeholder="feature/my-change"
              className="w-full rounded-lg border border-[#253042] bg-[#0d1117] px-3 py-2 font-mono-code text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={checkoutNewBranch}
              onChange={(e) => setCheckoutNewBranch(e.target.checked)}
              className="rounded border-slate-600"
            />
            Switch to branch immediately
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => branchDialogRef.current?.close()}
              className="rounded-lg border border-[#253042] px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !newBranchName.trim()}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
            >
              Create Branch
            </button>
          </div>
        </form>
      </dialog>

      {/* Native <dialog>: Confirm Discard */}
      <dialog ref={discardDialogRef} aria-labelledby={discardTitleId} className="w-full max-w-sm">
        <div className="p-5 space-y-4">
          <h1 id={discardTitleId} className="text-sm font-semibold text-white">
            Discard Changes?
          </h1>
          <p className="text-xs leading-relaxed text-slate-300">
            This will permanently discard unstaged changes in{" "}
            <span className="font-mono-code text-rose-300">{discardTarget?.path}</span>.
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              autoFocus
              onClick={() => discardDialogRef.current?.close()}
              className="rounded-lg border border-[#253042] px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmDiscard()}
              className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
            >
              Discard
            </button>
          </div>
        </div>
      </dialog>

      {/* Native <dialog>: Save Stash */}
      <dialog ref={stashDialogRef} aria-labelledby={stashTitleId} className="w-full max-w-sm">
        <form onSubmit={handleSaveStash} className="p-5 space-y-4">
          <h1 id={stashTitleId} className="text-sm font-semibold text-white">
            Stash Changes
          </h1>
          <div className="space-y-1.5">
            <label htmlFor="stash-message-input" className="block text-xs text-slate-400">
              Message (optional)
            </label>
            <input
              id="stash-message-input"
              type="text"
              autoFocus
              value={stashMessage}
              onChange={(e) => setStashMessage(e.target.value)}
              placeholder="WIP: work in progress..."
              className="w-full rounded-lg border border-[#253042] bg-[#0d1117] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500/60 focus:outline-none"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={stashIncludeUntracked}
              onChange={(e) => setStashIncludeUntracked(e.target.checked)}
              className="rounded border-slate-600"
            />
            Include untracked files (-u)
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => stashDialogRef.current?.close()}
              className="rounded-lg border border-[#253042] px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-40"
            >
              Save Stash
            </button>
          </div>
        </form>
      </dialog>

      {/* Native <dialog>: Confirm Drop Stash */}
      <dialog ref={dropStashDialogRef} aria-labelledby={dropStashTitleId} className="w-full max-w-sm">
        <div className="p-5 space-y-4">
          <h1 id={dropStashTitleId} className="text-sm font-semibold text-white">
            Drop Stash?
          </h1>
          <p className="text-xs leading-relaxed text-slate-300">
            This will permanently delete{" "}
            <span className="font-mono-code text-amber-300">
              stash@{"{"}
              {dropStashTarget?.index}
              {"}"}
            </span>{" "}
            ({dropStashTarget?.message}).
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              autoFocus
              onClick={() => dropStashDialogRef.current?.close()}
              className="rounded-lg border border-[#253042] px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmDropStash()}
              className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
            >
              Drop Stash
            </button>
          </div>
        </div>
      </dialog>

      {/* Native <dialog>: Confirm Hard Reset */}
      <dialog
        ref={hardResetDialogRef}
        aria-labelledby={hardResetTitleId}
        className="w-full max-w-sm"
      >
        <div className="p-5 space-y-4">
          <h1 id={hardResetTitleId} className="text-sm font-semibold text-white">
            Hard Reset Current Branch?
          </h1>
          <p className="text-xs leading-relaxed text-slate-300">
            This will reset{" "}
            <span className="font-semibold text-emerald-300">
              {snapshot.summary.currentBranch ?? "HEAD"}
            </span>{" "}
            to{" "}
            <span className="font-mono-code text-rose-300">
              {hardResetTarget?.shortOid}
            </span>{" "}
            and permanently discard all uncommitted working-tree and staged changes.
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              autoFocus
              onClick={() => hardResetDialogRef.current?.close()}
              className="rounded-lg border border-[#253042] px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmHardReset()}
              className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
            >
              Hard Reset
            </button>
          </div>
        </div>
      </dialog>

      {/* Native <dialog>: Smart Stash & Switch on Uncommitted Conflict */}
      <dialog
        ref={stashSwitchDialogRef}
        aria-labelledby={stashSwitchTitleId}
        className="w-full max-w-md"
      >
        <div className="p-5 space-y-4">
          <h1 id={stashSwitchTitleId} className="text-sm font-semibold text-white">
            Stash Changes &amp; Switch Branch?
          </h1>
          <p className="text-xs leading-relaxed text-slate-300">
            Your uncommitted changes conflict with{" "}
            <span className="font-semibold text-emerald-300">
              {stashSwitchTarget?.branchName}
            </span>
            . GitLoom can automatically save your changes to the Stash list and
            switch branches for you.
          </p>
          {stashSwitchTarget?.detail && (
            <pre className="max-h-28 overflow-auto rounded-lg border border-[#253042] bg-[#0d1117] p-2.5 font-mono-code text-[10px] whitespace-pre-wrap text-rose-300/90">
              {stashSwitchTarget.detail}
            </pre>
          )}
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={popAfterSwitch}
              onChange={(e) => setPopAfterSwitch(e.target.checked)}
              className="rounded border-slate-600"
            />
            Re-apply (pop) stashed changes on the target branch
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => stashSwitchDialogRef.current?.close()}
              className="rounded-lg border border-[#253042] px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              autoFocus
              disabled={busy}
              onClick={() => void handleConfirmStashAndSwitch()}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
            >
              <Archive className="h-3.5 w-3.5" />
              Stash &amp; Switch
            </button>
          </div>
        </div>
      </dialog>

      {/* Context Menu (Commits, Branches & Repo Profile Switcher) */}
      <ContextMenu
        open={ctxMenu !== null}
        x={ctxMenu?.x ?? 0}
        y={ctxMenu?.y ?? 0}
        ariaLabel={
          ctxMenu?.kind === "commit"
            ? "Commit actions"
            : ctxMenu?.kind === "branch"
              ? "Branch actions"
              : "Repository Git profile"
        }
        header={
          ctxMenu?.kind === "commit"
            ? `${ctxMenu.commit.shortOid} · ${ctxMenu.commit.messageSummary}`
            : ctxMenu?.kind === "branch"
              ? ctxMenu.branch.name
              : ctxMenu?.kind === "profile"
                ? `Identity · ${snapshot.summary.name}`
                : undefined
        }
        onClose={() => setCtxMenu(null)}
        items={
          ctxMenu?.kind === "commit"
            ? ([
                {
                  id: "branch-here",
                  label: "Create branch here...",
                  icon: <GitBranchPlus className="h-3.5 w-3.5 text-emerald-400" />,
                  disabled: busy,
                  onSelect: () => openBranchModal(ctxMenu.commit),
                },
                {
                  id: "cherry-pick",
                  label: "Cherry-pick commit",
                  icon: <GitPullRequestArrow className="h-3.5 w-3.5 text-sky-400" />,
                  disabled: busy,
                  onSelect: () =>
                    void runMutation(
                      () => gitApi.cherryPick(snapshot.summary.path, ctxMenu.commit.oid),
                      `Cherry-picked ${ctxMenu.commit.shortOid}`
                    ),
                },
                { kind: "separator", id: "sep-reset" },
                {
                  id: "reset-soft",
                  label: "Reset current branch here (Soft)",
                  icon: <RotateCcw className="h-3.5 w-3.5 text-slate-400" />,
                  disabled: busy,
                  onSelect: () =>
                    void runMutation(
                      () =>
                        gitApi.resetToCommit(
                          snapshot.summary.path,
                          ctxMenu.commit.oid,
                          "soft"
                        ),
                      `Soft reset to ${ctxMenu.commit.shortOid}`
                    ),
                },
                {
                  id: "reset-mixed",
                  label: "Reset current branch here (Mixed)",
                  icon: <RotateCcw className="h-3.5 w-3.5 text-amber-400" />,
                  disabled: busy,
                  onSelect: () =>
                    void runMutation(
                      () =>
                        gitApi.resetToCommit(
                          snapshot.summary.path,
                          ctxMenu.commit.oid,
                          "mixed"
                        ),
                      `Mixed reset to ${ctxMenu.commit.shortOid}`
                    ),
                },
                {
                  id: "reset-hard",
                  label: "Reset current branch here (Hard)...",
                  icon: <RotateCcw className="h-3.5 w-3.5 text-rose-400" />,
                  disabled: busy,
                  danger: true,
                  onSelect: () => {
                    setHardResetTarget(ctxMenu.commit);
                    hardResetDialogRef.current?.showModal();
                  },
                },
                { kind: "separator", id: "sep-copy" },
                {
                  id: "copy-sha",
                  label: `Copy SHA (${ctxMenu.commit.shortOid})`,
                  icon: <Copy className="h-3.5 w-3.5 text-slate-400" />,
                  onSelect: () =>
                    void copyToClipboard(
                      ctxMenu.commit.oid,
                      `Copied SHA ${ctxMenu.commit.shortOid}`
                    ),
                },
              ] satisfies ContextMenuEntry[])
            : ctxMenu?.kind === "branch"
              ? ([
                  {
                    id: "checkout",
                    label: `Checkout "${ctxMenu.branch.name}"`,
                    icon: <Check className="h-3.5 w-3.5 text-emerald-400" />,
                    disabled: busy || ctxMenu.branch.isHead,
                    onSelect: () => void requestCheckoutBranch(ctxMenu.branch.name),
                  },
                  {
                    id: "merge",
                    label: `Merge "${ctxMenu.branch.name}" into ${
                      snapshot.summary.currentBranch ?? "HEAD"
                    }`,
                    icon: <GitMerge className="h-3.5 w-3.5 text-purple-400" />,
                    disabled:
                      busy ||
                      ctxMenu.branch.isHead ||
                      !snapshot.summary.currentBranch,
                    onSelect: () =>
                      void runMutation(
                        () =>
                          gitApi.mergeBranch(
                            snapshot.summary.path,
                            ctxMenu.branch.name
                          ),
                        `Merged "${ctxMenu.branch.name}" into ${snapshot.summary.currentBranch}`
                      ),
                  },
                  { kind: "separator", id: "sep-branch-copy" },
                  {
                    id: "copy-branch",
                    label: "Copy branch name",
                    icon: <Copy className="h-3.5 w-3.5 text-slate-400" />,
                    onSelect: () =>
                      void copyToClipboard(
                        ctxMenu.branch.name,
                        `Copied "${ctxMenu.branch.name}"`
                      ),
                  },
                ] satisfies ContextMenuEntry[])
              : ctxMenu?.kind === "profile"
                ? ([
                    ...profiles.map((p) => {
                      const isCurrent = activeProfile?.id === p.id;
                      return {
                        id: `profile-${p.id}`,
                        label: `${p.name} (${p.gitEmail})`,
                        icon: isCurrent ? (
                          <Check
                            className="h-3.5 w-3.5"
                            style={{ color: p.color }}
                          />
                        ) : (
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: p.color }}
                          />
                        ),
                        disabled: busy || isCurrent,
                        onSelect: () => void handleAssignRepoProfile(p.id),
                      };
                    }),
                    ...(profiles.length > 0
                      ? [{ kind: "separator" as const, id: "sep-profile-list" }]
                      : []),
                    {
                      id: "profile-unbind",
                      label: "Use Default Git Config (Unbind)",
                      icon: <Link2Off className="h-3.5 w-3.5 text-slate-400" />,
                      disabled: busy || !activeProfile,
                      onSelect: () => void handleAssignRepoProfile(null),
                    },
                    { kind: "separator", id: "sep-profile-manage" },
                    {
                      id: "profile-manage",
                      label: "Manage Git Profiles...",
                      icon: <UserCog className="h-3.5 w-3.5 text-sky-400" />,
                      onSelect: () => setProfilesModalOpen(true),
                    },
                  ] satisfies ContextMenuEntry[])
                : []
        }
      />

      <ProfilesModal
        open={profilesModalOpen}
        profiles={profiles}
        activeRepoPath={snapshot.summary.path}
        activeRepoName={snapshot.summary.name}
        activeRepoProfile={activeProfile}
        busy={busy}
        onClose={() => setProfilesModalOpen(false)}
        onProfilesChanged={(nextProfiles, nextActiveProfile) => {
          setProfiles(nextProfiles);
          setActiveProfile(nextActiveProfile);
        }}
        onAssignRepoProfile={handleAssignRepoProfile}
        onNotify={(kind, text) => setNotice({ kind, text })}
      />
    </div>
  );
}
