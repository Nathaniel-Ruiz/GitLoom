import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Archive,
  ArrowDownToLine,
  ArrowUpFromLine,
  BarChart3,
  Check,
  ChevronDown,
  CloudDownload,
  CloudUpload,
  Command,
  Copy,
  EyeOff,
  FolderGit2,
  FolderOpen,
  FolderPlus,
  GitBranch,
  GitBranchPlus,
  GitCompareArrows,
  GitMerge,
  GitPullRequestArrow,
  Link2Off,
  Minus,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  Terminal,
  Trash2,
  Undo2,
  UserCog,
  X,
} from "lucide-react";
import logoUrl from "./assets/logo.png";
import { AI_TIER_STORAGE_KEY } from "./features/ai/AiModelManagerSection";
import { AiSetupModal } from "./features/ai/AiSetupModal";
import {
  ProtectedBranchRescueModal,
  suggestBranchNameFromMessage,
} from "./features/branches/ProtectedBranchRescueModal";
import { ConflictResolverView } from "./features/conflicts/ConflictResolverView";
import { DiffViewer } from "./features/diff/DiffViewer";
import { CommitGraphView } from "./features/graph/CommitGraphView";
import { RepoInsightsModal } from "./features/insights/RepoInsightsModal";
import { ActivityLogDrawer } from "./features/logs/ActivityLogDrawer";
import {
  CommandPalette,
  type CommandPaletteItem,
} from "./features/palette/CommandPalette";
import {
  PullRequestModal,
  type PullRequestDraftTrigger,
} from "./features/pr/PullRequestModal";
import { formatProviderLabel } from "./features/profiles/ProfilesManagerSection";
import {
  PublishRepoModal,
  type PublishModalTab,
} from "./features/remotes/PublishRepoModal";
import { PurgeHistoryModal } from "./features/remotes/PurgeHistoryModal";
import {
  SettingsModal,
  type SettingsTabId,
} from "./features/settings/SettingsModal";
import { Sidebar } from "./features/sidebar/Sidebar";
import { StagingPanel } from "./features/staging/StagingPanel";
import { ReflogUndoModal } from "./features/undo/ReflogUndoModal";
import { ContextMenu, type ContextMenuEntry } from "./shared/ContextMenu";
import { PaneResizer } from "./shared/PaneResizer";
import { gitApi } from "./shared/ipc";
import { IS_MAC, formatShortcut } from "./shared/platform";
import { THEME_OPTIONS, useTheme } from "./shared/theme";
import {
  isProtectedBranchPushError,
  type AiDownloadProgress,
  type AiModelTier,
  type AiOutputLanguage,
  type AiRuntimeStatus,
  type BranchInfo,
  type CommitSummary,
  type ConflictResolutionChoice,
  type ConflictResolutionSuggestion,
  type DiffFile,
  type FileChange,
  type FileConflictsReport,
  type GitPreferences,
  type GitProfile,
  type PrTemplate,
  type ProcessLogEntry,
  type RecentRepository,
  type ReflogEntry,
  type RepoSnapshot,
  type ResetMode,
  type StashEntry,
} from "./shared/types";

const DEFAULT_GIT_PREFERENCES: GitPreferences = {
  defaultBranchName: "main",
  pullStrategy: "merge",
  mergeStrategy: "default",
  autoPruneOnFetch: true,
  autoSetUpstreamOnPush: true,
  autoStash: true,
  protectMainBranch: false,
};

function extractExtensionPattern(filePath: string): string | null {
  const base = filePath.split("/").pop() ?? filePath;
  const dotIdx = base.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx === base.length - 1) {
    return null;
  }
  return `*${base.slice(dotIdx)}`;
}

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
  const { theme, setTheme } = useTheme();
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
  const initRepoDialogRef = useRef<HTMLDialogElement>(null);
  const branchTitleId = useId();
  const discardTitleId = useId();
  const stashTitleId = useId();
  const dropStashTitleId = useId();
  const hardResetTitleId = useId();
  const stashSwitchTitleId = useId();
  const initRepoTitleId = useId();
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
  const [gitPreferences, setGitPreferences] = useState<GitPreferences>(
    DEFAULT_GIT_PREFERENCES
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>("appearance");
  const [initFolderPath, setInitFolderPath] = useState("");
  const [initBranchName, setInitBranchName] = useState("main");
  const [initProfileId, setInitProfileId] = useState("");
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [publishModalTab, setPublishModalTab] =
    useState<PublishModalTab>("connect");
  const [purgeModalOpen, setPurgeModalOpen] = useState(false);
  const [purgeInitialPath, setPurgeInitialPath] = useState("");
  const [processLogs, setProcessLogs] = useState<ProcessLogEntry[]>([]);
  const [logDrawerOpen, setLogDrawerOpen] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem("gitloom.logDrawerOpen") === "true";
    } catch {
      return false;
    }
  });
  const [unseenLogErrors, setUnseenLogErrors] = useState(0);
  const logDrawerOpenRef = useRef(logDrawerOpen);
  logDrawerOpenRef.current = logDrawerOpen;

  const [rescueTarget, setRescueTarget] = useState<{
    protectedBranch: string;
    errorDetail: string;
    suggestedBranchName: string;
  } | null>(null);

  const protectMainCommitDialogRef = useRef<HTMLDialogElement>(null);
  const protectMainCommitTitleId = useId();
  const [pendingMainCommit, setPendingMainCommit] = useState<{
    branchName: string;
    message: string;
    suggestedBranch: string;
  } | null>(null);
  const pendingMainCommitResolverRef = useRef<((committed: boolean) => void) | null>(
    null
  );

  // Local AI On-Demand Sidecar state (SPEC-006)
  const [aiStatus, setAiStatus] = useState<AiRuntimeStatus | null>(null);
  const [aiDownloadProgress, setAiDownloadProgress] =
    useState<AiDownloadProgress | null>(null);
  const [aiDownloading, setAiDownloading] = useState(false);
  const [aiGeneratingCommit, setAiGeneratingCommit] = useState(false);
  const [aiSetupModalOpen, setAiSetupModalOpen] = useState(false);
  const [pendingAiCommitAfterSetup, setPendingAiCommitAfterSetup] =
    useState(false);
  const [aiDraftMessage, setAiDraftMessage] = useState<{
    seq: number;
    text: string;
  } | null>(null);

  // Merge Conflict Resolver state (SPEC-006)
  const [conflictReport, setConflictReport] =
    useState<FileConflictsReport | null>(null);
  const [conflictLoading, setConflictLoading] = useState(false);
  const [conflictViewMode, setConflictViewMode] = useState<"resolver" | "diff">(
    "resolver"
  );
  const [suggestingConflictBlock, setSuggestingConflictBlock] = useState<
    number | null
  >(null);
  const [pendingAiConflictAfterSetup, setPendingAiConflictAfterSetup] =
    useState<{ filePath: string; blockIndex: number } | null>(null);
  const [aiConflictSuggestionEvent, setAiConflictSuggestionEvent] = useState<{
    seq: number;
    filePath: string;
    blockIndex: number;
    suggestion: ConflictResolutionSuggestion;
  } | null>(null);

  // Pull Request Composer & Local AI Template Assistant state (SPEC-008)
  const [prModalOpen, setPrModalOpen] = useState(false);
  const [prInitialHeadBranch, setPrInitialHeadBranch] = useState<string | null>(
    null
  );
  const [prTemplatesRefreshToken, setPrTemplatesRefreshToken] = useState(0);
  const [aiGeneratingPr, setAiGeneratingPr] = useState(false);
  const [aiPrDraftEvent, setAiPrDraftEvent] =
    useState<PullRequestDraftTrigger | null>(null);
  const [pendingAiPrAfterSetup, setPendingAiPrAfterSetup] = useState<{
    baseRef: string;
    headRef: string;
    template: PrTemplate;
  } | null>(null);

  // Safe Undo, Insights & Universal Command Palette state (SPEC-009)
  const [reflogModalOpen, setReflogModalOpen] = useState(false);
  const [insightsModalOpen, setInsightsModalOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const paletteOpenRef = useRef(paletteOpen);
  paletteOpenRef.current = paletteOpen;
  const [ctxMenu, setCtxMenu] = useState<
    | { kind: "commit"; commit: CommitSummary; x: number; y: number }
    | { kind: "branch"; branch: BranchInfo; x: number; y: number }
    | { kind: "file"; file: FileChange; x: number; y: number }
    | { kind: "profile"; x: number; y: number }
    | { kind: "theme"; x: number; y: number }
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

  const loadPreferences = useCallback(async () => {
    try {
      const prefs = await gitApi.getGitPreferences();
      setGitPreferences(prefs);
    } catch {
      // Ignore outside Tauri preview
    }
  }, []);

  const loadAiStatus = useCallback(async () => {
    try {
      const st = await gitApi.aiGetStatus();
      setAiStatus(st);
      try {
        window.localStorage.setItem(AI_TIER_STORAGE_KEY, st.preferredTier);
      } catch {
        // Ignore storage quota errors
      }
      return st;
    } catch {
      return null;
    }
  }, []);

  const openSettings = useCallback((tab: SettingsTabId = "appearance") => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  }, []);

  const openPublishModal = useCallback(
    (tab?: PublishModalTab) => {
      if (tab) {
        setPublishModalTab(tab);
      } else if (activeProfile && activeProfile.provider !== "custom") {
        setPublishModalTab("create");
      } else {
        setPublishModalTab("connect");
      }
      setPublishModalOpen(true);
    },
    [activeProfile]
  );

  const openPurgeModal = useCallback((filePath = "") => {
    setPurgeInitialPath(filePath);
    setPurgeModalOpen(true);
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

  const toggleLogDrawer = useCallback(() => {
    setLogDrawerOpen((prev) => {
      const next = !prev;
      if (next) {
        setUnseenLogErrors(0);
      }
      try {
        window.localStorage.setItem("gitloom.logDrawerOpen", String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const openLogDrawer = useCallback(() => {
    setLogDrawerOpen(true);
    setUnseenLogErrors(0);
    try {
      window.localStorage.setItem("gitloom.logDrawerOpen", "true");
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    void loadRecent();
    void loadProfiles();
    void loadPreferences();
    void loadAiStatus();
  }, [loadRecent, loadProfiles, loadPreferences, loadAiStatus]);

  // Subscribe to real-time `ai:download-progress` events
  useEffect(() => {
    let disposed = false;
    let unlistenFn: (() => void) | null = null;

    void gitApi
      .onAiDownloadProgress((progress) => {
        if (!disposed) {
          setAiDownloadProgress(progress);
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
  }, []);

  const activeRepoPath = snapshot?.summary.path ?? null;

  // Load process log history for active repo and subscribe to live `process:log` events
  useEffect(() => {
    let disposed = false;
    let unlistenFn: (() => void) | null = null;

    void gitApi
      .listProcessLogs(activeRepoPath)
      .then((entries) => {
        if (!disposed) {
          setProcessLogs(entries);
        }
      })
      .catch(() => {
        // Ignore outside Tauri preview
      });

    void gitApi
      .onProcessLog((incoming) => {
        if (disposed) return;
        if (
          activeRepoPath &&
          incoming.repoPath &&
          incoming.repoPath !== activeRepoPath
        ) {
          return;
        }

        setProcessLogs((prev) => {
          const existingIdx = prev.findIndex((e) => e.id === incoming.id);
          if (existingIdx >= 0) {
            const copy = [...prev];
            copy[existingIdx] = incoming;
            return copy;
          }
          return [incoming, ...prev].slice(0, 300);
        });

        if (incoming.status === "error" && !logDrawerOpenRef.current) {
          setUnseenLogErrors((c) => c + 1);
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
            const matched = pool.find((f) => f.path === currentFile.path);
            if (matched) {
              const updatedDiff = await gitApi.getWorkingFileDiff(
                activeRepoPath,
                currentFile.path,
                currentFile.staged
              );
              if (!disposed) setDiffFiles([updatedDiff]);
              if (matched.status === "conflicted" && !currentFile.staged) {
                const updatedConflicts = await gitApi.getFileConflicts(
                  activeRepoPath,
                  currentFile.path
                );
                if (!disposed) setConflictReport(updatedConflicts);
              } else if (!disposed) {
                setConflictReport(null);
              }
            } else {
              setSelectedFile(null);
              setDiffFiles([]);
              setConflictReport(null);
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
        setConflictReport(null);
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

  const openInitRepoModal = () => {
    setInitFolderPath("");
    setInitBranchName(gitPreferences.defaultBranchName || "main");
    setInitProfileId("");
    initRepoDialogRef.current?.showModal();
  };

  const handlePickInitFolder = async () => {
    try {
      const picked = await gitApi.pickInitFolder();
      if (picked) {
        setInitFolderPath(picked);
      }
    } catch (err) {
      showError(err);
    }
  };

  const handleInitRepository = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetPath = initFolderPath.trim();
    const branch = initBranchName.trim() || gitPreferences.defaultBranchName || "main";
    if (!targetPath) return;

    setBusy(true);
    setNotice(null);
    try {
      const snap = await gitApi.initRepository(targetPath, branch);
      let assignedProfile: GitProfile | null = null;
      if (initProfileId) {
        assignedProfile = await gitApi.assignRepoProfile(
          snap.summary.path,
          initProfileId
        );
      }
      initRepoDialogRef.current?.close();
      setSnapshot(snap);
      setActiveProfile(assignedProfile);
      setWorkingTreeSelected(true);
      setSelectedOid(null);
      setSelectedFile(null);
      setDiffFiles([]);
      await Promise.all([loadRecent(), loadProfiles()]);
      showOk(`Initialized repository "${snap.summary.name}" on branch "${branch}"`);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleSelectCommit = async (oid: string) => {
    if (!snapshot) return;
    setWorkingTreeSelected(false);
    setSelectedOid(oid);
    setSelectedFile(null);
    setConflictReport(null);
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
    const isConflicted = file.status === "conflicted" && !file.staged;

    if (isConflicted) {
      setConflictViewMode("resolver");
      setConflictLoading(true);
    } else {
      setConflictReport(null);
    }

    setDiffLoading(true);
    try {
      const [diff, conflicts] = await Promise.all([
        gitApi.getWorkingFileDiff(
          snapshot.summary.path,
          file.path,
          file.staged
        ),
        isConflicted
          ? gitApi.getFileConflicts(snapshot.summary.path, file.path)
          : Promise.resolve(null),
      ]);
      setDiffFiles([diff]);
      if (isConflicted) {
        setConflictReport(conflicts);
      }
    } catch (err) {
      showError(err);
    } finally {
      setDiffLoading(false);
      setConflictLoading(false);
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

  // Global desktop keyboard shortcuts: ⌘/Ctrl+K (command palette), ⌘/Ctrl+, (settings), ⌘/Ctrl+J (process logs), ⌘/Ctrl+R (refresh), ⌘/Ctrl+F (filter), ⌘/Ctrl+B (new branch)
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;

      const key = e.key.toLowerCase();
      if (key === "k") {
        if (paletteOpenRef.current) {
          e.preventDefault();
          setPaletteOpen(false);
          return;
        }
        if (!document.querySelector("dialog[open]")) {
          e.preventDefault();
          setPaletteOpen(true);
        }
        return;
      }

      if (document.querySelector("dialog[open]")) return;

      if (e.key === ",") {
        e.preventDefault();
        openSettings("appearance");
        return;
      }

      if (key === "j") {
        e.preventDefault();
        toggleLogDrawer();
        return;
      }

      if (!snapshot) return;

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
  }, [snapshot, refreshRepo, openBranchModal, openSettings, toggleLogDrawer]);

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

  const handleRestoreReflogEntry = async (
    entry: ReflogEntry,
    mode: ResetMode
  ): Promise<boolean> => {
    if (!snapshot) return false;
    return runMutation(
      () => gitApi.resetToCommit(snapshot.summary.path, entry.newOid, mode),
      `Restaurado HEAD a HEAD@{${entry.index}} (${entry.shortNewOid} · ${mode})`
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

  const handleClearProcessLogs = async () => {
    try {
      await gitApi.clearProcessLogs();
    } catch {
      // Ignore outside Tauri runtime
    }
    setProcessLogs([]);
    setUnseenLogErrors(0);
  };

  const handlePushWithRescue = async () => {
    if (!snapshot) return;
    setBusy(true);
    setNotice(null);
    try {
      await gitApi.push(snapshot.summary.path);
      showOk("Pushed commits");
      await refreshRepo();
    } catch (err) {
      const msg = String(err);
      const currentBranch = snapshot.summary.currentBranch;
      if (currentBranch && isProtectedBranchPushError(msg)) {
        const latestSummary =
          snapshot.graph.rows.find(
            (r) => r.commit.oid === snapshot.summary.headOid
          )?.commit.messageSummary ??
          snapshot.graph.rows[0]?.commit.messageSummary ??
          "";
        setRescueTarget({
          protectedBranch: currentBranch,
          errorDetail: msg,
          suggestedBranchName: suggestBranchNameFromMessage(latestSummary),
        });
      } else {
        showError(err);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmProtectedRescue = async (
    newBranchName: string,
    pushImmediately: boolean
  ) => {
    if (!snapshot || !rescueTarget) return;
    const protectedBranch = rescueTarget.protectedBranch;
    setBusy(true);
    setNotice(null);
    try {
      const res = await gitApi.rescueProtectedBranchPush(
        snapshot.summary.path,
        protectedBranch,
        newBranchName,
        pushImmediately
      );
      setRescueTarget(null);
      await refreshRepo();
      showOk(
        res.pushed
          ? `Commits movidos a "${res.newBranch}", "${res.protectedBranch}" restaurada${
              res.resetToRef ? ` a ${res.resetToRef}` : ""
            } y rama subida al remoto`
          : `Commits movidos a "${res.newBranch}" y "${res.protectedBranch}" restaurada`
      );
    } catch (err) {
      showError(err);
      await refreshRepo();
    } finally {
      setBusy(false);
    }
  };

  const isMainBranchName = (branchName: string | null): boolean => {
    if (!branchName) return false;
    const normalized = branchName.trim().toLowerCase();
    const configured = gitPreferences.defaultBranchName.trim().toLowerCase();
    return (
      normalized === "main" ||
      normalized === "master" ||
      (Boolean(configured) && normalized === configured)
    );
  };

  const handleCommitRequest = async (
    msg: string,
    amend: boolean
  ): Promise<boolean> => {
    if (!snapshot) return false;

    if (
      !amend &&
      gitPreferences.protectMainBranch &&
      isMainBranchName(snapshot.summary.currentBranch)
    ) {
      return new Promise<boolean>((resolve) => {
        pendingMainCommitResolverRef.current = resolve;
        setPendingMainCommit({
          branchName: snapshot.summary.currentBranch ?? "main",
          message: msg,
          suggestedBranch: suggestBranchNameFromMessage(msg),
        });
        protectMainCommitDialogRef.current?.showModal();
      });
    }

    return runMutation(
      () =>
        amend
          ? gitApi.createCommitAmend(snapshot.summary.path, msg)
          : gitApi.createCommit(snapshot.summary.path, msg),
      amend ? "Amended last commit" : "Commit created"
    );
  };

  const finishPendingMainCommit = (committed: boolean) => {
    protectMainCommitDialogRef.current?.close();
    const resolver = pendingMainCommitResolverRef.current;
    pendingMainCommitResolverRef.current = null;
    setPendingMainCommit(null);
    resolver?.(committed);
  };

  const handleBranchAndCommitFromProtectedMain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!snapshot || !pendingMainCommit) return;
    const targetBranch = pendingMainCommit.suggestedBranch.trim();
    if (!targetBranch) return;
    const msg = pendingMainCommit.message;

    setBusy(true);
    setNotice(null);
    try {
      await gitApi.createBranch(snapshot.summary.path, targetBranch, true, null);
      await gitApi.createCommit(snapshot.summary.path, msg);
      await refreshRepo();
      showOk(`Created branch "${targetBranch}" and committed changes`);
      finishPendingMainCommit(true);
    } catch (err) {
      showError(err);
      await refreshRepo();
      finishPendingMainCommit(false);
    } finally {
      setBusy(false);
    }
  };

  const handleForceCommitOnProtectedMain = async () => {
    if (!snapshot || !pendingMainCommit) return;
    const msg = pendingMainCommit.message;
    const branch = pendingMainCommit.branchName;
    const ok = await runMutation(
      () => gitApi.createCommit(snapshot.summary.path, msg),
      `Commit created directly on ${branch}`
    );
    finishPendingMainCommit(ok);
  };

  const runningProcessCount = processLogs.filter(
    (e) => e.status === "running"
  ).length;

  const isAiPreferredReady = Boolean(
    aiStatus &&
      aiStatus.sidecarInstalled &&
      aiStatus.installedTiers.includes(aiStatus.preferredTier)
  );

  const handleSelectAiTier = async (tier: AiModelTier) => {
    try {
      const next = await gitApi.aiSetTier(tier);
      setAiStatus(next);
      try {
        window.localStorage.setItem(AI_TIER_STORAGE_KEY, tier);
      } catch {
        // Ignore storage errors
      }
    } catch (err) {
      showError(err);
    }
  };

  const handleSelectAiLanguage = async (language: AiOutputLanguage) => {
    try {
      const next = await gitApi.aiSetLanguage(language);
      setAiStatus(next);
      showOk(
        language === "spanish"
          ? "Idioma de IA Local cambiado a Español (ES)"
          : "Local AI output language set to English (EN)"
      );
    } catch (err) {
      showError(err);
    }
  };

  const handleDownloadAiTier = async (tier: AiModelTier) => {
    setAiDownloading(true);
    setAiDownloadProgress(null);
    setNotice(null);
    try {
      const next = await gitApi.aiDownloadSetup(tier);
      setAiStatus(next);
      try {
        window.localStorage.setItem(AI_TIER_STORAGE_KEY, next.preferredTier);
      } catch {
        // Ignore storage errors
      }
      showOk(
        tier === "light"
          ? "IA Local 1.5B (Recomendado) instalada y lista bajo demanda"
          : "IA Local 0.5B Ultraligera instalada y lista bajo demanda"
      );
    } catch (err) {
      showError(err);
    } finally {
      setAiDownloading(false);
    }
  };

  const handleStopAiEngine = async () => {
    try {
      const next = await gitApi.aiStopEngine();
      setAiStatus(next);
      showOk("Motor de IA Local puesto en reposo (RAM liberada)");
    } catch (err) {
      showError(err);
    }
  };

  const runAiCommitGeneration = async () => {
    if (!snapshot) return;
    if (snapshot.status.staged.length === 0) {
      showError("Stage at least one file before generating an AI commit message.");
      return;
    }

    setAiGeneratingCommit(true);
    setNotice(null);
    try {
      const generated = await gitApi.aiGenerateCommitMessage(
        snapshot.summary.path
      );
      setAiDraftMessage((prev) => ({
        seq: (prev?.seq ?? 0) + 1,
        text: generated,
      }));
      await loadAiStatus();
      showOk("Mensaje Conventional Commit generado con IA Local");
    } catch (err) {
      showError(err);
    } finally {
      setAiGeneratingCommit(false);
    }
  };

  const handleRequestAiCommit = async () => {
    const freshStatus = (await loadAiStatus()) ?? aiStatus;
    const ready = Boolean(
      freshStatus &&
        freshStatus.sidecarInstalled &&
        freshStatus.installedTiers.includes(freshStatus.preferredTier)
    );

    if (!ready) {
      setPendingAiCommitAfterSetup(
        Boolean(snapshot && snapshot.status.staged.length > 0)
      );
      setPendingAiConflictAfterSetup(null);
      setPendingAiPrAfterSetup(null);
      setAiSetupModalOpen(true);
      return;
    }

    await runAiCommitGeneration();
  };

  const runAiPrDraftGeneration = async (
    baseRef: string,
    headRef: string,
    template: PrTemplate
  ) => {
    if (!snapshot) return;
    setAiGeneratingPr(true);
    setNotice(null);
    try {
      const draft = await gitApi.aiGeneratePrDraft(
        snapshot.summary.path,
        baseRef,
        headRef,
        template
      );
      setAiPrDraftEvent((prev) => ({
        seq: (prev?.seq ?? 0) + 1,
        draft,
      }));
      await loadAiStatus();
      showOk("Borrador de Pull Request generado con IA Local");
    } catch (err) {
      showError(err);
    } finally {
      setAiGeneratingPr(false);
    }
  };

  const handleRequestAiPrDraft = async (
    baseRef: string,
    headRef: string,
    template: PrTemplate
  ) => {
    const freshStatus = (await loadAiStatus()) ?? aiStatus;
    const ready = Boolean(
      freshStatus &&
        freshStatus.sidecarInstalled &&
        freshStatus.installedTiers.includes(freshStatus.preferredTier)
    );

    if (!ready) {
      setPendingAiCommitAfterSetup(false);
      setPendingAiConflictAfterSetup(null);
      setPendingAiPrAfterSetup({ baseRef, headRef, template });
      setAiSetupModalOpen(true);
      return;
    }

    await runAiPrDraftGeneration(baseRef, headRef, template);
  };

  const handleResolveConflictBlock = async (
    blockIndex: number,
    choice: ConflictResolutionChoice
  ) => {
    if (!snapshot || !conflictReport) return;
    const filePath = conflictReport.filePath;
    setBusy(true);
    setNotice(null);
    try {
      const res = await gitApi.resolveConflictBlock(
        snapshot.summary.path,
        filePath,
        blockIndex,
        choice,
        false
      );
      const [updatedReport, updatedDiff, nextSnap] = await Promise.all([
        gitApi.getFileConflicts(snapshot.summary.path, filePath),
        gitApi
          .getWorkingFileDiff(snapshot.summary.path, filePath, false)
          .catch(() => null),
        gitApi.getSnapshot(snapshot.summary.path),
      ]);
      setConflictReport(updatedReport);
      if (updatedDiff) setDiffFiles([updatedDiff]);
      setSnapshot(nextSnap);
      showOk(
        res.remainingConflicts === 0
          ? `Todos los bloques en "${filePath}" fueron resueltos — pulsa Mark Resolved & Stage`
          : `Bloque resuelto (${res.remainingConflicts} ${
              res.remainingConflicts === 1 ? "pendiente" : "pendientes"
            })`
      );
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const runAiConflictSuggestion = async (
    filePath: string,
    blockIndex: number
  ) => {
    if (!snapshot) return;
    setSuggestingConflictBlock(blockIndex);
    setNotice(null);
    try {
      const suggestion = await gitApi.aiSuggestConflictResolution(
        snapshot.summary.path,
        filePath,
        blockIndex
      );
      setAiConflictSuggestionEvent((prev) => ({
        seq: (prev?.seq ?? 0) + 1,
        filePath,
        blockIndex,
        suggestion,
      }));
      await loadAiStatus();
      showOk(`Sugerencia de fusión generada para el bloque #${blockIndex + 1}`);
    } catch (err) {
      showError(err);
    } finally {
      setSuggestingConflictBlock(null);
    }
  };

  const handleRequestAiConflictSuggestion = async (blockIndex: number) => {
    if (!conflictReport) return;
    const targetPath = conflictReport.filePath;
    const freshStatus = (await loadAiStatus()) ?? aiStatus;
    const ready = Boolean(
      freshStatus &&
        freshStatus.sidecarInstalled &&
        freshStatus.installedTiers.includes(freshStatus.preferredTier)
    );

    if (!ready) {
      setPendingAiCommitAfterSetup(false);
      setPendingAiPrAfterSetup(null);
      setPendingAiConflictAfterSetup({ filePath: targetPath, blockIndex });
      setAiSetupModalOpen(true);
      return;
    }

    await runAiConflictSuggestion(targetPath, blockIndex);
  };

  const handleMarkConflictResolvedAndStage = async () => {
    if (!snapshot || !conflictReport) return;
    const targetPath = conflictReport.filePath;
    const ok = await runMutation(
      () => gitApi.stageFile(snapshot.summary.path, targetPath),
      `Marked "${targetPath}" as resolved and staged`
    );
    if (ok) {
      setConflictReport(null);
      setSelectedFile(null);
      setDiffFiles([]);
    }
  };

  const selectedWorkingFileEntry =
    snapshot && selectedFile
      ? (selectedFile.staged
          ? snapshot.status.staged
          : snapshot.status.unstaged
        ).find((f) => f.path === selectedFile.path) ?? null
      : null;
  const isSelectedFileConflicted =
    Boolean(
      selectedWorkingFileEntry &&
        selectedWorkingFileEntry.status === "conflicted" &&
        !selectedFile?.staged
    ) || conflictReport !== null;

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

  const commandPaletteItems = useMemo<CommandPaletteItem[]>(() => {
    const items: CommandPaletteItem[] = [];

    if (snapshot) {
      const hasRemotes = snapshot.remotes.length > 0;
      items.push(
        {
          id: "act-pr",
          category: "Acciones",
          title: "Preparar Pull Request (Plantillas + ✨ IA Local)",
          subtitle: `Comparar ${snapshot.summary.currentBranch ?? "HEAD"} → ${gitPreferences.defaultBranchName}`,
          keywords: "pr pull request merge request template plantilla ai ia",
          icon: <GitPullRequestArrow className="h-3.5 w-3.5" />,
          disabled: busy,
          onSelect: () => {
            setPrInitialHeadBranch(null);
            setPrModalOpen(true);
          },
        },
        {
          id: "act-undo",
          category: "Acciones",
          title: "Undo Seguro / Historial Git Reflog",
          subtitle: "Revertir último commit, amend, merge o reset sin perder código",
          keywords: "undo deshacer reflog reset revert head",
          icon: <Undo2 className="h-3.5 w-3.5" />,
          disabled: busy,
          onSelect: () => setReflogModalOpen(true),
        },
        {
          id: "act-insights",
          category: "Acciones",
          title: "Estadísticas del Repositorio & Limpieza de Ramas",
          subtitle: "Ver Heatmap SVG de actividad, autores y limpiar ramas ya mergeadas",
          keywords:
            "insights stats estadisticas heatmap cleanup clean branches limpiar ramas",
          icon: <BarChart3 className="h-3.5 w-3.5" />,
          disabled: busy,
          onSelect: () => setInsightsModalOpen(true),
        },
        {
          id: "act-refresh",
          category: "Acciones",
          title: "Refresh Repository",
          subtitle: `Recargar estado de ${snapshot.summary.name}`,
          keywords: "refresh reload actualizar",
          shortcut: formatShortcut("R"),
          icon: <RefreshCw className="h-3.5 w-3.5" />,
          disabled: busy,
          onSelect: () => void refreshRepo(),
        },
        {
          id: "act-fetch",
          category: "Acciones",
          title: "Fetch All Remotes",
          subtitle: "Descargar referencias remotas actualizadas",
          keywords: "fetch remote origin",
          icon: <CloudDownload className="h-3.5 w-3.5" />,
          disabled: busy || !hasRemotes,
          onSelect: () =>
            void runMutation(
              () => gitApi.fetch(snapshot.summary.path),
              "Fetched remotes"
            ),
        },
        {
          id: "act-pull",
          category: "Acciones",
          title: "Pull Latest Changes",
          subtitle: `Estrategia configurada: ${gitPreferences.pullStrategy}`,
          keywords: "pull update rebase merge",
          icon: <ArrowDownToLine className="h-3.5 w-3.5" />,
          disabled: busy || !hasRemotes,
          onSelect: () =>
            void runMutation(
              () => gitApi.pull(snapshot.summary.path),
              "Pulled latest changes"
            ),
        },
        {
          id: "act-push",
          category: "Acciones",
          title: "Push Commits to Remote",
          subtitle: "Subir commits locales al servidor remoto",
          keywords: "push upload subir origin",
          icon: <ArrowUpFromLine className="h-3.5 w-3.5" />,
          disabled: busy || !hasRemotes,
          onSelect: () => void handlePushWithRescue(),
        },
        {
          id: "act-new-branch",
          category: "Acciones",
          title: "Create New Branch...",
          subtitle: `Desde ${snapshot.summary.currentBranch ?? "HEAD"}`,
          keywords: "branch create nueva rama",
          shortcut: formatShortcut("B"),
          icon: <GitBranchPlus className="h-3.5 w-3.5" />,
          disabled: busy,
          onSelect: () => openBranchModal(null),
        },
        {
          id: "act-stash",
          category: "Acciones",
          title: "Stash Uncommitted Changes...",
          subtitle: `${pendingCount} archivo(s) con cambios locales`,
          keywords: "stash save guardar temporal",
          icon: <Archive className="h-3.5 w-3.5" />,
          disabled: busy || pendingCount === 0,
          onSelect: () => openStashModal(),
        },
        {
          id: "act-ai-commit",
          category: "Acciones",
          title: "Generar Mensaje de Commit con ✨ IA Local",
          subtitle: `${snapshot.status.staged.length} archivo(s) en Staged`,
          keywords: "ai ia commit message conventional",
          icon: <Sparkles className="h-3.5 w-3.5" />,
          disabled:
            busy ||
            aiGeneratingCommit ||
            snapshot.status.staged.length === 0,
          onSelect: () => {
            setWorkingTreeSelected(true);
            void handleRequestAiCommit();
          },
        },
        {
          id: "act-publish",
          category: "Acciones",
          title: "Publish / Manage Remote Repositories...",
          subtitle: "Conectar URL de cliente o crear repositorio vía API",
          keywords: "publish remote origin github gitlab bitbucket",
          icon: <CloudUpload className="h-3.5 w-3.5" />,
          disabled: busy,
          onSelect: () => openPublishModal(),
        },
        {
          id: "act-purge-history",
          category: "Acciones",
          title: "Purge File from Git History...",
          subtitle:
            "Eliminar un archivo o secreto (.env) de todos los commits locales",
          keywords: "purge history secret env filter-branch limpiar historial",
          icon: <ShieldAlert className="h-3.5 w-3.5" />,
          disabled: busy,
          onSelect: () => openPurgeModal(""),
        },
        {
          id: "act-logs",
          category: "Acciones",
          title: logDrawerOpen
            ? "Ocultar Consola de Procesos en Vivo"
            : "Abrir Consola de Procesos en Vivo",
          subtitle: "Ver comandos Git, API e IA Local en tiempo real",
          keywords: "logs console terminal procesos stdout stderr",
          shortcut: formatShortcut("J"),
          icon: <Terminal className="h-3.5 w-3.5" />,
          onSelect: () => toggleLogDrawer(),
        }
      );
    }

    items.push(
      {
        id: "act-open-repo",
        category: "Acciones",
        title: "Open Local Repository Folder...",
        subtitle: "Seleccionar una carpeta Git del equipo",
        keywords: "open folder repo abrir carpeta",
        icon: <FolderOpen className="h-3.5 w-3.5" />,
        disabled: busy,
        onSelect: () => void handlePickFolder(),
      },
      {
        id: "act-init-repo",
        category: "Acciones",
        title: "Initialize New Git Repository...",
        subtitle: `git init -b ${gitPreferences.defaultBranchName}`,
        keywords: "init create nuevo repositorio",
        icon: <FolderPlus className="h-3.5 w-3.5" />,
        disabled: busy,
        onSelect: () => openInitRepoModal(),
      },
      {
        id: "act-settings-appearance",
        category: "Acciones",
        title: "Configuración: Apariencia & Temas",
        subtitle: "Alternar entre tema Oscuro, Gris y Claro",
        keywords: "settings preferences configuracion apariencia",
        shortcut: formatShortcut(","),
        icon: <Settings className="h-3.5 w-3.5" />,
        onSelect: () => openSettings("appearance"),
      },
      {
        id: "act-settings-git",
        category: "Acciones",
        title: "Configuración: Git & Flujo de Trabajo",
        subtitle:
          "Rama inicial, estrategia Pull/Merge, auto-stash y protección local",
        keywords: "settings git rebase merge branch flujo preferencias",
        icon: <Settings className="h-3.5 w-3.5" />,
        onSelect: () => openSettings("git"),
      },
      {
        id: "act-settings-providers",
        category: "Acciones",
        title: "Configuración: Proveedores & Perfiles Multi-Cuenta",
        subtitle: "Identidad Git, llaves SSH y App Tokens en Keychain",
        keywords: "settings profiles providers ssh token keychain perfiles",
        icon: <UserCog className="h-3.5 w-3.5" />,
        onSelect: () => openSettings("providers"),
      },
      {
        id: "act-settings-pr-templates",
        category: "Acciones",
        title: "Configuración: Plantillas de Pull Request",
        subtitle: "Crear o editar plantillas Feature, Fix, Hotfix y Custom",
        keywords: "settings pr templates plantillas pull request",
        icon: <GitPullRequestArrow className="h-3.5 w-3.5" />,
        onSelect: () => openSettings("prTemplates"),
      },
      {
        id: "act-settings-ai",
        category: "Acciones",
        title: "Configuración: IA Local (Sidecar 1.5B / 0.5B)",
        subtitle: "Gestionar modelos cuantizados, idioma ES/EN y uso de RAM",
        keywords: "settings ai ia local model qwen llama sidecar",
        icon: <Sparkles className="h-3.5 w-3.5" />,
        onSelect: () => openSettings("ai"),
      }
    );

    if (snapshot) {
      for (const branch of snapshot.branches) {
        items.push({
          id: `branch-${branch.isRemote ? "remote" : "local"}-${branch.name}`,
          category: "Ramas",
          title: `Checkout "${branch.name}"`,
          subtitle: branch.isRemote
            ? "Rama remota — creará o activará rama local con tracking"
            : branch.upstream
              ? `Rama local · upstream ${branch.upstream}`
              : "Rama local",
          keywords: `branch checkout switch rama ${branch.name}`,
          badge: branch.isHead
            ? "actual"
            : branch.isRemote
              ? "remota"
              : "local",
          icon: <GitBranch className="h-3.5 w-3.5" />,
          disabled: busy || branch.isHead,
          onSelect: () => void requestCheckoutBranch(branch.name),
        });
      }
    }

    for (const opt of THEME_OPTIONS) {
      items.push({
        id: `theme-${opt.id}`,
        category: "Temas",
        title: `Tema: ${opt.label}`,
        subtitle: opt.description,
        keywords: `theme tema appearance ${opt.id} ${opt.label} dark gray light oscuro gris claro`,
        badge: theme === opt.id ? "Activo" : undefined,
        icon: <Palette className="h-3.5 w-3.5" />,
        onSelect: () => setTheme(opt.id),
      });
    }

    if (snapshot && profiles.length > 0) {
      for (const prof of profiles) {
        const isCurrent = activeProfile?.id === prof.id;
        items.push({
          id: `profile-${prof.id}`,
          category: "Perfiles",
          title: `Asignar perfil: ${prof.name}`,
          subtitle: `${prof.gitName} <${prof.gitEmail}>`,
          keywords: `profile identity perfil ${prof.name} ${prof.gitEmail}`,
          badge: isCurrent ? "Activo" : undefined,
          icon: <UserCog className="h-3.5 w-3.5" />,
          disabled: busy || isCurrent,
          onSelect: () => void handleAssignRepoProfile(prof.id),
        });
      }
    }

    for (const repo of recent) {
      const isCurrent = snapshot?.summary.path === repo.path;
      items.push({
        id: `recent-${repo.path}`,
        category: "Repositorios Recientes",
        title: repo.name,
        subtitle: repo.path,
        keywords: `repo repository open reciente ${repo.name} ${repo.path}`,
        badge: isCurrent ? "Abierto" : undefined,
        icon: <FolderGit2 className="h-3.5 w-3.5" />,
        disabled: busy || isCurrent,
        onSelect: () => void openRepo(repo.path),
      });
    }

    return items;
  }, [
    snapshot,
    gitPreferences.defaultBranchName,
    gitPreferences.pullStrategy,
    busy,
    pendingCount,
    aiGeneratingCommit,
    logDrawerOpen,
    theme,
    profiles,
    activeProfile,
    recent,
    refreshRepo,
    openBranchModal,
    openPublishModal,
    openPurgeModal,
    toggleLogDrawer,
    openSettings,
    setTheme,
    handleAssignRepoProfile,
    openRepo,
  ]);

  // Empty / Welcome State
  if (!snapshot) {
    return (
      <main className="flex h-full flex-col items-center justify-center bg-surface-0 px-6 text-tx-primary">
        <div className="w-full max-w-lg rounded-2xl border border-border-subtle bg-surface-1 p-8 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <img
                src={logoUrl}
                alt="GitLoom logo"
                className="h-12 w-12 rounded-xl border border-border-subtle shadow-md"
              />
              <div>
                <h1 className="text-lg font-semibold tracking-tight text-tx-primary">
                  GitLoom
                </h1>
                <p className="text-xs text-tx-muted">
                  Fast personal Git client · Tauri + Rust Hexagonal Core
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <div
                role="group"
                aria-label="Visual theme"
                className="inline-flex overflow-hidden rounded-lg border border-border-subtle bg-surface-0 p-0.5 text-[11px]"
              >
                {THEME_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={theme === opt.id}
                    onClick={() => setTheme(opt.id)}
                    className={`rounded-md px-2 py-1 font-medium transition-colors ${
                      theme === opt.id
                        ? "bg-surface-3 text-tx-primary shadow-xs"
                        : "text-tx-muted hover:text-tx-primary"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                aria-label="Open Command Palette"
                title={`Command Palette (${formatShortcut("K")})`}
                className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-surface-0 px-2 py-1 text-[11px] font-medium text-tx-muted transition-colors hover:bg-surface-hover hover:text-tx-primary"
              >
                {IS_MAC ? (
                  <>
                    <Command className="h-3 w-3" />K
                  </>
                ) : (
                  <span>Ctrl+K</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => openSettings("appearance")}
                aria-label="Open Settings"
                title={`Settings (${formatShortcut(",")})`}
                className="rounded-lg border border-border-subtle bg-surface-0 p-1.5 text-tx-muted transition-colors hover:bg-surface-hover hover:text-tx-primary"
              >
                <Settings className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              disabled={busy}
              onClick={handlePickFolder}
              className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
            >
              <FolderOpen className="h-4 w-4" />
              Open Local Repository
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={openInitRepoModal}
              className="flex items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface-3 px-4 py-3 text-xs font-semibold text-tx-primary transition-colors hover:bg-surface-hover disabled:opacity-50"
            >
              <FolderPlus className="h-4 w-4 text-[var(--accent-emerald-fg)]" />
              Init New Repository
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void openRepo(manualPath);
            }}
            className="mt-3 flex gap-2"
          >
            <input
              type="text"
              name="repositoryPath"
              value={manualPath}
              onChange={(e) => setManualPath(e.target.value)}
              placeholder="/path/to/your/git/repo"
              aria-label="Repository path"
              className="min-w-0 flex-1 rounded-lg border border-border-subtle bg-surface-0 px-3 py-2 font-mono-code text-xs text-tx-primary placeholder:text-tx-dim focus:border-emerald-500/60 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !manualPath.trim()}
              className="rounded-lg border border-border-subtle bg-surface-3 px-3.5 py-2 text-xs font-medium text-tx-primary hover:bg-surface-hover disabled:opacity-40"
            >
              Open
            </button>
          </form>

          <button
            type="button"
            disabled={busy}
            onClick={() => openSettings("providers")}
            className="mt-3 flex w-full items-center justify-between rounded-xl border border-border-subtle bg-surface-2 px-3.5 py-2.5 text-xs font-medium text-tx-primary transition-colors hover:bg-surface-hover disabled:opacity-50"
          >
            <span className="flex items-center gap-2">
              <UserCog className="h-4 w-4 text-[var(--accent-sky-fg)]" />
              Git Providers, Profiles &amp; Workflow Settings
            </span>
            <span className="rounded-full bg-surface-0 px-2 py-0.5 text-[10px] text-tx-muted">
              {profiles.length} profiles · {gitPreferences.defaultBranchName}
            </span>
          </button>

          {notice?.kind === "error" && (
            <p className="mt-4 rounded-lg border border-[var(--accent-rose-border)] bg-[var(--accent-rose-bg)] px-3 py-2 text-xs text-[var(--accent-rose-fg)]">
              {notice.text}
            </p>
          )}

          {recent.length > 0 && (
            <section className="mt-6">
              <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-tx-muted">
                Recent Repositories
              </h2>
              <ul className="space-y-1">
                {recent.map((repo) => (
                  <li key={repo.path}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void openRepo(repo.path)}
                      className="flex w-full items-center justify-between rounded-lg border border-transparent px-3 py-2 text-left hover:border-border-subtle hover:bg-surface-hover"
                    >
                      <span className="truncate text-xs font-medium text-tx-primary">
                        {repo.name}
                      </span>
                      <span className="ml-3 truncate font-mono-code text-[11px] text-tx-dim">
                        {repo.path}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* Native <dialog>: Init New Repository */}
        <dialog
          ref={initRepoDialogRef}
          aria-labelledby={initRepoTitleId}
          className="w-full max-w-md"
        >
          <form onSubmit={(e) => void handleInitRepository(e)} className="space-y-4 p-5">
            <h1 id={initRepoTitleId} className="text-sm font-semibold text-tx-primary">
              Initialize New Git Repository
            </h1>
            <div className="space-y-1.5">
              <label
                htmlFor="init-repo-folder"
                className="block text-xs font-medium text-tx-secondary"
              >
                Target folder
              </label>
              <div className="flex gap-2">
                <input
                  id="init-repo-folder"
                  name="initFolderPath"
                  type="text"
                  required
                  autoFocus
                  value={initFolderPath}
                  onChange={(e) => setInitFolderPath(e.target.value)}
                  placeholder="/Users/you/Projects/new-project"
                  className="min-w-0 flex-1 rounded-lg border border-border-subtle bg-surface-0 px-3 py-1.5 font-mono-code text-xs text-tx-primary placeholder:text-tx-dim focus:border-emerald-500/60 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handlePickInitFolder()}
                  className="shrink-0 rounded-lg border border-border-strong bg-surface-3 px-3 py-1.5 text-xs font-medium text-tx-primary hover:bg-surface-hover"
                >
                  Browse...
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="init-repo-branch"
                  className="block text-xs font-medium text-tx-secondary"
                >
                  Initial branch (<code className="font-mono-code">git init -b</code>)
                </label>
                <input
                  id="init-repo-branch"
                  name="initBranchName"
                  type="text"
                  required
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={initBranchName}
                  onChange={(e) => setInitBranchName(e.target.value)}
                  placeholder={gitPreferences.defaultBranchName}
                  className="w-full rounded-lg border border-border-subtle bg-surface-0 px-3 py-1.5 font-mono-code text-xs text-tx-primary placeholder:text-tx-dim focus:border-emerald-500/60 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="init-repo-profile"
                  className="block text-xs font-medium text-tx-secondary"
                >
                  Bind Git profile (optional)
                </label>
                <select
                  id="init-repo-profile"
                  name="initProfileId"
                  value={initProfileId}
                  onChange={(e) => setInitProfileId(e.target.value)}
                  className="w-full rounded-lg border border-border-subtle bg-surface-0 px-2.5 py-1.5 text-xs text-tx-primary focus:border-emerald-500/60 focus:outline-none"
                >
                  <option value="">Default Git Config</option>
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.gitEmail})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => initRepoDialogRef.current?.close()}
                className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || !initFolderPath.trim()}
                className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
              >
                Initialize Repository
              </button>
            </div>
          </form>
        </dialog>

        <SettingsModal
          open={settingsOpen}
          initialTab={settingsTab}
          theme={theme}
          onChangeTheme={setTheme}
          preferences={gitPreferences}
          onPreferencesSaved={setGitPreferences}
          profiles={profiles}
          activeRepoPath={null}
          activeRepoName={null}
          activeRepoProfile={null}
          aiStatus={aiStatus}
          aiDownloadProgress={aiDownloadProgress}
          aiDownloading={aiDownloading}
          onSelectAiTier={handleSelectAiTier}
          onSelectAiLanguage={handleSelectAiLanguage}
          onDownloadAiTier={handleDownloadAiTier}
          onStopAiEngine={handleStopAiEngine}
          busy={busy}
          onClose={() => setSettingsOpen(false)}
          onProfilesChanged={(nextProfiles) => setProfiles(nextProfiles)}
          onAssignRepoProfile={async () => {}}
          onPrTemplatesChanged={() =>
            setPrTemplatesRefreshToken((n) => n + 1)
          }
          onNotify={(kind, text) => setNotice({ kind, text })}
        />

        <CommandPalette
          open={paletteOpen}
          items={commandPaletteItems}
          onClose={() => setPaletteOpen(false)}
        />
      </main>
    );
  }

  return (
    <div className="flex h-full flex-col bg-surface-0 text-tx-primary">
      {/* Top Toolbar */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border-subtle bg-surface-1 px-3">
        <div className="flex min-w-0 items-center gap-2">
          <img
            src={logoUrl}
            alt="GitLoom"
            className="h-6 w-6 shrink-0 rounded-md border border-border-subtle"
          />
          <button
            type="button"
            onClick={handlePickFolder}
            disabled={busy}
            title={snapshot.summary.path}
            className="flex items-center gap-2 rounded-lg border border-border-subtle bg-surface-3 px-2.5 py-1.5 text-xs font-semibold text-tx-primary hover:bg-surface-hover"
          >
            <FolderGit2 className="h-3.5 w-3.5 text-[var(--accent-emerald-fg)]" />
            <span className="max-w-44 truncate">{snapshot.summary.name}</span>
          </button>
          <span className="rounded-md bg-[var(--accent-emerald-bg)] px-2 py-1 text-[11px] font-medium text-[var(--accent-emerald-fg)]">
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
                ? "border-border-strong bg-surface-3 text-tx-primary hover:bg-surface-hover"
                : "border-border-subtle bg-surface-2 text-tx-muted hover:bg-surface-hover hover:text-tx-primary"
            }`}
          >
            {activeProfile ? (
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: activeProfile.color }}
              />
            ) : (
              <UserCog className="h-3 w-3 shrink-0 text-tx-muted" />
            )}
            <span className="max-w-32 truncate">
              {activeProfile ? activeProfile.name : "Default Identity"}
            </span>
            <ChevronDown className="h-3 w-3 shrink-0 opacity-70" />
          </button>
        </div>

        {/* Center Actions */}
        <div className="flex items-center gap-1">
          {!snapshot.remotes.some((r) => r.name === "origin") && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => openPublishModal()}
                title="Connect a client remote URL or auto-create a remote repository via API"
                className="flex items-center gap-1.5 rounded-lg border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent-emerald-fg)] transition-colors hover:opacity-90 disabled:opacity-40"
              >
                <CloudUpload className="h-3.5 w-3.5" />
                Publish
              </button>
              <div className="mx-1 h-4 w-px bg-border-subtle" />
            </>
          )}
          <button
            type="button"
            disabled={busy || snapshot.remotes.length === 0}
            title={
              snapshot.remotes.length === 0
                ? "No remote configured — click Publish first"
                : "Fetch all remotes"
            }
            onClick={() =>
              void runMutation(
                () => gitApi.fetch(snapshot.summary.path),
                "Fetched remotes"
              )
            }
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover disabled:opacity-40"
          >
            <CloudDownload className="h-3.5 w-3.5" />
            Fetch
          </button>
          <button
            type="button"
            disabled={busy || snapshot.remotes.length === 0}
            title={
              snapshot.remotes.length === 0
                ? "No remote configured — click Publish first"
                : "Pull latest changes"
            }
            onClick={() =>
              void runMutation(
                () => gitApi.pull(snapshot.summary.path),
                "Pulled latest changes"
              )
            }
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover disabled:opacity-40"
          >
            <ArrowDownToLine className="h-3.5 w-3.5" />
            Pull
            {snapshot.summary.behind > 0 && (
              <span className="rounded bg-[var(--accent-amber-bg)] px-1 text-[10px] font-semibold text-[var(--accent-amber-fg)]">
                {snapshot.summary.behind}
              </span>
            )}
          </button>
          <button
            type="button"
            disabled={busy || snapshot.remotes.length === 0}
            title={
              snapshot.remotes.length === 0
                ? "No remote configured — click Publish first"
                : "Push commits to remote"
            }
            onClick={() => void handlePushWithRescue()}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover disabled:opacity-40"
          >
            <ArrowUpFromLine className="h-3.5 w-3.5" />
            Push
            {snapshot.summary.ahead > 0 && (
              <span className="rounded bg-[var(--accent-emerald-bg)] px-1 text-[10px] font-semibold text-[var(--accent-emerald-fg)]">
                {snapshot.summary.ahead}
              </span>
            )}
          </button>
          <div className="mx-1 h-4 w-px bg-border-subtle" />
          <button
            type="button"
            disabled={busy}
            onClick={() => openBranchModal(null)}
            title={`Create new branch (${formatShortcut("B")})`}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover disabled:opacity-40"
          >
            <GitBranchPlus className="h-3.5 w-3.5 text-[var(--accent-emerald-fg)]" />
            Branch
          </button>
          <button
            type="button"
            disabled={busy || pendingCount === 0}
            onClick={openStashModal}
            title="Stash uncommitted changes"
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover disabled:opacity-40"
          >
            <Archive className="h-3.5 w-3.5 text-[var(--accent-amber-fg)]" />
            Stash
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setPrInitialHeadBranch(null);
              setPrModalOpen(true);
            }}
            title="Preparar Pull Request con plantillas e IA Local"
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover disabled:opacity-40"
          >
            <GitPullRequestArrow className="h-3.5 w-3.5 text-[var(--accent-sky-fg)]" />
            PR
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setReflogModalOpen(true)}
            title="Undo seguro e historial reciente de HEAD (Git Reflog)"
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5 text-[var(--accent-sky-fg)]" />
            Undo
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setInsightsModalOpen(true)}
            title="Estadísticas de actividad (Heatmap) y limpieza de ramas ya fusionadas"
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover disabled:opacity-40"
          >
            <BarChart3 className="h-3.5 w-3.5 text-[var(--accent-emerald-fg)]" />
            Insights
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void refreshRepo()}
            aria-label="Refresh repository"
            title={`Refresh (${formatShortcut("R")})`}
            className="rounded-lg p-1.5 text-tx-muted hover:bg-surface-hover hover:text-tx-primary disabled:opacity-40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
          </button>
        </div>

        {/* Right: Filter + Quick Theme Switcher */}
        <div className="flex shrink-0 items-center gap-1.5">
          <search className="relative w-48 shrink-0">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-tx-dim" />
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
              placeholder={`Filter commits... (${formatShortcut("F")})`}
              aria-label="Filter commits"
              className="w-full rounded-lg border border-border-subtle bg-surface-0 py-1.5 pr-2.5 pl-8 text-xs text-tx-primary placeholder:text-tx-dim focus:border-sky-500/60 focus:outline-none"
            />
          </search>

          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Open Command Palette"
            title={`Command Palette universal (${formatShortcut("K")})`}
            className="flex items-center gap-1 rounded-lg border border-border-subtle bg-surface-2 px-2 py-1.5 font-mono-code text-[11px] font-medium text-tx-secondary transition-colors hover:bg-surface-hover hover:text-tx-primary"
          >
            {IS_MAC ? (
              <>
                <Command className="h-3 w-3 text-[var(--accent-emerald-fg)]" />
                <span>K</span>
              </>
            ) : (
              <span>Ctrl+K</span>
            )}
          </button>

          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={ctxMenu?.kind === "theme"}
            aria-label="Select visual theme"
            title={`Theme: ${THEME_OPTIONS.find((o) => o.id === theme)?.label ?? "Oscuro"}`}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              setCtxMenu((prev) =>
                prev?.kind === "theme"
                  ? null
                  : { kind: "theme", x: rect.right - 220, y: rect.bottom + 4 }
              );
            }}
            className="flex items-center gap-1 rounded-lg border border-border-subtle bg-surface-2 px-2 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover hover:text-tx-primary"
          >
            <Palette className="h-3.5 w-3.5 text-[var(--accent-sky-fg)]" />
            <span className="hidden text-[11px] font-medium xl:inline">
              {THEME_OPTIONS.find((o) => o.id === theme)?.label}
            </span>
          </button>

          <button
            type="button"
            aria-pressed={logDrawerOpen}
            onClick={toggleLogDrawer}
            aria-label="Toggle Process Logs"
            title={`Consola de Procesos en Vivo (${formatShortcut("J")})`}
            className={`relative flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs transition-colors ${
              logDrawerOpen
                ? "border-[var(--accent-sky-border)] bg-[var(--accent-sky-bg)] text-[var(--accent-sky-fg)]"
                : "border-border-subtle bg-surface-2 text-tx-secondary hover:bg-surface-hover hover:text-tx-primary"
            }`}
          >
            <Terminal
              className={`h-3.5 w-3.5 ${
                runningProcessCount > 0 ? "animate-pulse text-[var(--accent-sky-fg)]" : ""
              }`}
            />
            <span className="hidden text-[11px] font-medium xl:inline">Logs</span>
            {unseenLogErrors > 0 && !logDrawerOpen && (
              <span className="h-2 w-2 rounded-full bg-rose-500" />
            )}
          </button>

          <button
            type="button"
            onClick={() => openSettings("appearance")}
            aria-label="Open Settings"
            title={`Settings (${formatShortcut(",")})`}
            className="rounded-lg border border-border-subtle bg-surface-2 p-1.5 text-tx-secondary transition-colors hover:bg-surface-hover hover:text-tx-primary"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Main 3-Pane Workspace */}
      <div className="flex min-h-0 flex-1">
        <Sidebar
          width={sidebarWidth}
          repoPath={snapshot.summary.path}
          branches={snapshot.branches}
          remotes={snapshot.remotes}
          stashes={snapshot.stashes}
          recent={recent}
          busy={busy}
          onCheckout={(name) => void requestCheckoutBranch(name)}
          onNewBranch={() => openBranchModal(null)}
          onManageRemotes={(tab) => openPublishModal(tab)}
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
          className="flex h-full shrink-0 flex-col bg-surface-2"
        >
          {workingTreeSelected ? (
            <div className="flex h-full min-h-0 flex-col">
              <div className="h-1/2 min-h-[240px] border-b border-border-subtle">
                <StagingPanel
                  status={snapshot.status}
                  selectedFile={selectedFile}
                  lastCommitMessage={headCommitFullMessage}
                  busy={busy}
                  aiGenerating={aiGeneratingCommit}
                  aiReady={isAiPreferredReady}
                  aiLanguage={aiStatus?.preferredLanguage ?? "spanish"}
                  aiDraftMessage={aiDraftMessage}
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
                  onFileContextMenu={(file, x, y) =>
                    setCtxMenu({ kind: "file", file, x, y })
                  }
                  onOpenPurgeHistory={() => openPurgeModal("")}
                  onRequestAiCommit={() => void handleRequestAiCommit()}
                  onToggleAiLanguage={() =>
                    void handleSelectAiLanguage(
                      (aiStatus?.preferredLanguage ?? "spanish") === "spanish"
                        ? "english"
                        : "spanish"
                    )
                  }
                  onCommit={(msg, amend) => handleCommitRequest(msg, amend)}
                />
              </div>
              <div className="min-h-0 flex-1">
                {isSelectedFileConflicted && conflictViewMode === "resolver" ? (
                  <ConflictResolverView
                    report={conflictReport}
                    loading={conflictLoading}
                    busy={busy}
                    suggestingBlockIndex={suggestingConflictBlock}
                    aiSuggestionEvent={aiConflictSuggestionEvent}
                    onResolveBlock={handleResolveConflictBlock}
                    onRequestAiSuggestion={(idx) =>
                      void handleRequestAiConflictSuggestion(idx)
                    }
                    onMarkResolvedAndStage={handleMarkConflictResolvedAndStage}
                    onViewRawDiff={() => setConflictViewMode("diff")}
                  />
                ) : (
                  <div className="flex h-full min-h-0 flex-col">
                    {isSelectedFileConflicted && (
                      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] px-3 py-1.5 text-[11px] text-[var(--accent-amber-fg)]">
                        <span className="truncate font-medium">
                          Archivo con conflictos de merge detectado
                        </span>
                        <button
                          type="button"
                          onClick={() => setConflictViewMode("resolver")}
                          className="shrink-0 rounded-md border border-[var(--accent-amber-border)] bg-surface-0 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-amber-fg)] hover:opacity-90"
                        >
                          Abrir Asistente de Conflictos
                        </button>
                      </div>
                    )}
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
                          selectedFile && !isSelectedFileConflicted
                            ? {
                                mode: selectedFile.staged ? "unstage" : "stage",
                                busy,
                                onTrigger: (patch) =>
                                  void handleHunkMutation(
                                    patch,
                                    selectedFile.staged
                                  ),
                              }
                            : undefined
                        }
                      />
                    </div>
                  </div>
                )}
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

      {/* Bottom Collapsible Live Process / Activity Log Console (⌘J) */}
      <ActivityLogDrawer
        open={logDrawerOpen}
        entries={processLogs}
        unseenErrorCount={unseenLogErrors}
        onToggleOpen={toggleLogDrawer}
        onClear={() => void handleClearProcessLogs()}
        onCopyText={(val, label) => void copyToClipboard(val, label)}
      />

      {/* Status Notice */}
      {notice && (
        <div
          role="status"
          className={`fixed right-4 bottom-10 z-20 flex max-w-md items-center gap-2 rounded-lg border px-3 py-2 text-xs shadow-xl ${
            notice.kind === "error"
              ? "border-[var(--accent-rose-border)] bg-[var(--notice-err-bg)] text-[var(--notice-err-fg)]"
              : "border-[var(--accent-emerald-border)] bg-[var(--notice-ok-bg)] text-[var(--notice-ok-fg)]"
          }`}
        >
          <span className="truncate">{notice.text}</span>
          {notice.kind === "error" && !logDrawerOpen && (
            <button
              type="button"
              onClick={() => {
                openLogDrawer();
                setNotice(null);
              }}
              className="shrink-0 rounded border border-[var(--accent-rose-border)] px-1.5 py-0.5 text-[10px] font-semibold hover:opacity-90"
            >
              Ver Logs
            </button>
          )}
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
          <h1 id={branchTitleId} className="text-sm font-semibold text-tx-primary">
            Create New Branch
          </h1>
          {branchStartPoint && (
            <p className="rounded-md border border-border-subtle bg-surface-0 px-2.5 py-1.5 text-[11px] text-tx-muted">
              From commit{" "}
              <span className="font-mono-code text-[var(--accent-emerald-fg)]">
                {branchStartPoint.shortOid}
              </span>{" "}
              — {branchStartPoint.messageSummary}
            </p>
          )}
          <div className="space-y-1.5">
            <label htmlFor="branch-name-input" className="block text-xs text-tx-muted">
              Branch name
            </label>
            <input
              id="branch-name-input"
              name="branchName"
              type="text"
              autoFocus
              required
              value={newBranchName}
              onChange={(e) => setNewBranchName(e.target.value)}
              placeholder="feature/my-change"
              className="w-full rounded-lg border border-border-subtle bg-surface-0 px-3 py-2 font-mono-code text-xs text-tx-primary placeholder:text-tx-dim focus:border-emerald-500/60 focus:outline-none"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-tx-secondary">
            <input
              type="checkbox"
              name="checkoutNewBranch"
              checked={checkoutNewBranch}
              onChange={(e) => setCheckoutNewBranch(e.target.checked)}
              className="rounded border-border-strong"
            />
            Switch to branch immediately
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => branchDialogRef.current?.close()}
              className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover"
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
          <h1 id={discardTitleId} className="text-sm font-semibold text-tx-primary">
            Discard Changes?
          </h1>
          <p className="text-xs leading-relaxed text-tx-secondary">
            This will permanently discard unstaged changes in{" "}
            <span className="font-mono-code text-[var(--accent-rose-fg)]">
              {discardTarget?.path}
            </span>
            .
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              autoFocus
              onClick={() => discardDialogRef.current?.close()}
              className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover"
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
          <h1 id={stashTitleId} className="text-sm font-semibold text-tx-primary">
            Stash Changes
          </h1>
          <div className="space-y-1.5">
            <label htmlFor="stash-message-input" className="block text-xs text-tx-muted">
              Message (optional)
            </label>
            <input
              id="stash-message-input"
              name="stashMessage"
              type="text"
              autoFocus
              value={stashMessage}
              onChange={(e) => setStashMessage(e.target.value)}
              placeholder="WIP: work in progress..."
              className="w-full rounded-lg border border-border-subtle bg-surface-0 px-3 py-2 text-xs text-tx-primary placeholder:text-tx-dim focus:border-amber-500/60 focus:outline-none"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-tx-secondary">
            <input
              type="checkbox"
              name="includeUntracked"
              checked={stashIncludeUntracked}
              onChange={(e) => setStashIncludeUntracked(e.target.checked)}
              className="rounded border-border-strong"
            />
            Include untracked files (-u)
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => stashDialogRef.current?.close()}
              className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover"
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
          <h1 id={dropStashTitleId} className="text-sm font-semibold text-tx-primary">
            Drop Stash?
          </h1>
          <p className="text-xs leading-relaxed text-tx-secondary">
            This will permanently delete{" "}
            <span className="font-mono-code text-[var(--accent-amber-fg)]">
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
              className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover"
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
          <h1 id={hardResetTitleId} className="text-sm font-semibold text-tx-primary">
            Hard Reset Current Branch?
          </h1>
          <p className="text-xs leading-relaxed text-tx-secondary">
            This will reset{" "}
            <span className="font-semibold text-[var(--accent-emerald-fg)]">
              {snapshot.summary.currentBranch ?? "HEAD"}
            </span>{" "}
            to{" "}
            <span className="font-mono-code text-[var(--accent-rose-fg)]">
              {hardResetTarget?.shortOid}
            </span>{" "}
            and permanently discard all uncommitted working-tree and staged changes.
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              autoFocus
              onClick={() => hardResetDialogRef.current?.close()}
              className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover"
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
          <h1 id={stashSwitchTitleId} className="text-sm font-semibold text-tx-primary">
            Stash Changes &amp; Switch Branch?
          </h1>
          <p className="text-xs leading-relaxed text-tx-secondary">
            Your uncommitted changes conflict with{" "}
            <span className="font-semibold text-[var(--accent-emerald-fg)]">
              {stashSwitchTarget?.branchName}
            </span>
            . GitLoom can automatically save your changes to the Stash list and
            switch branches for you.
          </p>
          {stashSwitchTarget?.detail && (
            <pre className="max-h-28 overflow-auto rounded-lg border border-border-subtle bg-surface-0 p-2.5 font-mono-code text-[10px] whitespace-pre-wrap text-[var(--accent-rose-fg)]">
              {stashSwitchTarget.detail}
            </pre>
          )}
          <label className="flex items-center gap-2 text-xs text-tx-secondary">
            <input
              type="checkbox"
              name="popAfterSwitch"
              checked={popAfterSwitch}
              onChange={(e) => setPopAfterSwitch(e.target.checked)}
              className="rounded border-border-strong"
            />
            Re-apply (pop) stashed changes on the target branch
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => stashSwitchDialogRef.current?.close()}
              className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover"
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
              : ctxMenu?.kind === "file"
                ? "File actions"
                : ctxMenu?.kind === "profile"
                  ? "Repository Git profile"
                  : "Visual theme"
        }
        header={
          ctxMenu?.kind === "commit"
            ? `${ctxMenu.commit.shortOid} · ${ctxMenu.commit.messageSummary}`
            : ctxMenu?.kind === "branch"
              ? ctxMenu.branch.name
              : ctxMenu?.kind === "file"
                ? ctxMenu.file.path
                : ctxMenu?.kind === "profile"
                  ? `Identity · ${snapshot.summary.name}`
                  : ctxMenu?.kind === "theme"
                    ? "Visual Theme"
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
                  {
                    id: "rebase",
                    label: `Rebase ${
                      snapshot.summary.currentBranch ?? "HEAD"
                    } onto "${ctxMenu.branch.name}"`,
                    icon: <GitCompareArrows className="h-3.5 w-3.5 text-[var(--accent-sky-fg)]" />,
                    disabled:
                      busy ||
                      ctxMenu.branch.isHead ||
                      !snapshot.summary.currentBranch,
                    onSelect: () =>
                      void runMutation(
                        () =>
                          gitApi.rebaseBranch(
                            snapshot.summary.path,
                            ctxMenu.branch.name
                          ),
                        `Rebased ${snapshot.summary.currentBranch} onto "${ctxMenu.branch.name}"`
                      ),
                  },
                  {
                    id: "prepare-pr",
                    label: `Prepare Pull Request from "${ctxMenu.branch.name}"...`,
                    icon: (
                      <GitPullRequestArrow className="h-3.5 w-3.5 text-[var(--accent-emerald-fg)]" />
                    ),
                    disabled: busy,
                    onSelect: () => {
                      setPrInitialHeadBranch(ctxMenu.branch.name);
                      setPrModalOpen(true);
                    },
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
                  ...(!ctxMenu.branch.isRemote
                    ? [
                        { kind: "separator" as const, id: "sep-branch-delete" },
                        {
                          id: "delete-local-branch",
                          label: `Delete local branch "${ctxMenu.branch.name}" (-d)`,
                          icon: (
                            <Trash2 className="h-3.5 w-3.5 text-[var(--accent-rose-fg)]" />
                          ),
                          danger: true,
                          disabled:
                            busy ||
                            ctxMenu.branch.isHead ||
                            isMainBranchName(ctxMenu.branch.name),
                          onSelect: () =>
                            void runMutation(
                              () =>
                                gitApi.deleteLocalBranch(
                                  snapshot.summary.path,
                                  ctxMenu.branch.name,
                                  false
                                ),
                              `Deleted merged branch "${ctxMenu.branch.name}"`
                            ),
                        },
                      ]
                    : []),
                ] satisfies ContextMenuEntry[])
              : ctxMenu?.kind === "file"
                ? (() => {
                    const extPattern = extractExtensionPattern(ctxMenu.file.path);
                    return [
                      {
                        id: "file-stage-toggle",
                        label: ctxMenu.file.staged
                          ? `Unstage "${ctxMenu.file.path}"`
                          : `Stage "${ctxMenu.file.path}"`,
                        icon: ctxMenu.file.staged ? (
                          <Minus className="h-3.5 w-3.5 text-[var(--accent-amber-fg)]" />
                        ) : (
                          <Plus className="h-3.5 w-3.5 text-[var(--accent-emerald-fg)]" />
                        ),
                        disabled: busy,
                        onSelect: () =>
                          void runMutation(() =>
                            ctxMenu.file.staged
                              ? gitApi.unstageFile(
                                  snapshot.summary.path,
                                  ctxMenu.file.path
                                )
                              : gitApi.stageFile(
                                  snapshot.summary.path,
                                  ctxMenu.file.path
                                )
                          ),
                      },
                      { kind: "separator" as const, id: "sep-file-ignore" },
                      {
                        id: "file-ignore-exact",
                        label: "Ignore file (.gitignore) & Stop Tracking",
                        icon: <EyeOff className="h-3.5 w-3.5 text-[var(--accent-sky-fg)]" />,
                        disabled: busy,
                        onSelect: () =>
                          void runMutation(
                            () =>
                              gitApi.ignoreAndUntrack(
                                snapshot.summary.path,
                                ctxMenu.file.path,
                                ctxMenu.file.path
                              ),
                            `Added "${ctxMenu.file.path}" to .gitignore and stopped tracking`
                          ),
                      },
                      ...(extPattern
                        ? [
                            {
                              id: "file-ignore-ext",
                              label: `Ignore extension (${extPattern}) & Stop Tracking`,
                              icon: (
                                <EyeOff className="h-3.5 w-3.5 text-tx-muted" />
                              ),
                              disabled: busy,
                              onSelect: () =>
                                void runMutation(
                                  () =>
                                    gitApi.ignoreAndUntrack(
                                      snapshot.summary.path,
                                      extPattern,
                                      ctxMenu.file.path
                                    ),
                                  `Added "${extPattern}" to .gitignore and untracked ${ctxMenu.file.path}`
                                ),
                            },
                          ]
                        : []),
                      {
                        id: "file-purge-history",
                        label: "Purge file from Git history...",
                        icon: (
                          <ShieldAlert className="h-3.5 w-3.5 text-[var(--accent-amber-fg)]" />
                        ),
                        disabled: busy,
                        danger: true,
                        onSelect: () => openPurgeModal(ctxMenu.file.path),
                      },
                      ...(!ctxMenu.file.staged
                        ? [
                            { kind: "separator" as const, id: "sep-file-discard" },
                            {
                              id: "file-discard",
                              label: "Discard local changes...",
                              icon: (
                                <RotateCcw className="h-3.5 w-3.5 text-[var(--accent-rose-fg)]" />
                              ),
                              disabled: busy,
                              danger: true,
                              onSelect: () => handleRequestDiscard(ctxMenu.file),
                            },
                          ]
                        : []),
                    ] satisfies ContextMenuEntry[];
                  })()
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
                      label: "Manage Git Profiles & Providers...",
                      icon: <UserCog className="h-3.5 w-3.5 text-[var(--accent-sky-fg)]" />,
                      onSelect: () => openSettings("providers"),
                    },
                  ] satisfies ContextMenuEntry[])
                : ctxMenu?.kind === "theme"
                  ? ([
                      ...THEME_OPTIONS.map((opt) => ({
                        id: `theme-${opt.id}`,
                        label: `${opt.label} — ${opt.description}`,
                        icon:
                          theme === opt.id ? (
                            <Check className="h-3.5 w-3.5 text-[var(--accent-emerald-fg)]" />
                          ) : (
                            <span
                              className="inline-block h-3 w-3 rounded-full border"
                              style={{
                                backgroundColor: opt.previewBg,
                                borderColor: opt.previewBorder,
                              }}
                            />
                          ),
                        onSelect: () => setTheme(opt.id),
                      })),
                      { kind: "separator" as const, id: "sep-theme-settings" },
                      {
                        id: "open-settings",
                        label: `Open Settings (${formatShortcut(",")})...`,
                        icon: <Settings className="h-3.5 w-3.5 text-tx-muted" />,
                        onSelect: () => openSettings("appearance"),
                      },
                    ] satisfies ContextMenuEntry[])
                  : []
        }
      />

      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        theme={theme}
        onChangeTheme={setTheme}
        preferences={gitPreferences}
        onPreferencesSaved={setGitPreferences}
        profiles={profiles}
        activeRepoPath={snapshot.summary.path}
        activeRepoName={snapshot.summary.name}
        activeRepoProfile={activeProfile}
        aiStatus={aiStatus}
        aiDownloadProgress={aiDownloadProgress}
        aiDownloading={aiDownloading}
        onSelectAiTier={handleSelectAiTier}
        onSelectAiLanguage={handleSelectAiLanguage}
        onDownloadAiTier={handleDownloadAiTier}
        onStopAiEngine={handleStopAiEngine}
        busy={busy}
        onClose={() => setSettingsOpen(false)}
        onProfilesChanged={(nextProfiles, nextActiveProfile) => {
          setProfiles(nextProfiles);
          setActiveProfile(nextActiveProfile);
        }}
        onAssignRepoProfile={handleAssignRepoProfile}
        onPrTemplatesChanged={() => setPrTemplatesRefreshToken((n) => n + 1)}
        onNotify={(kind, text) => setNotice({ kind, text })}
      />

      <PullRequestModal
        open={prModalOpen}
        repoPath={snapshot.summary.path}
        repoName={snapshot.summary.name}
        currentBranch={snapshot.summary.currentBranch}
        initialHeadBranch={prInitialHeadBranch}
        defaultBranchName={gitPreferences.defaultBranchName}
        branches={snapshot.branches}
        templatesRefreshToken={prTemplatesRefreshToken}
        aiReady={isAiPreferredReady}
        aiGenerating={aiGeneratingPr}
        aiLanguage={aiStatus?.preferredLanguage ?? "spanish"}
        aiGeneratedEvent={aiPrDraftEvent}
        onClose={() => setPrModalOpen(false)}
        onRequestAiDraft={handleRequestAiPrDraft}
        onToggleAiLanguage={() =>
          void handleSelectAiLanguage(
            (aiStatus?.preferredLanguage ?? "spanish") === "spanish"
              ? "english"
              : "spanish"
          )
        }
        onOpenTemplatesSettings={() => openSettings("prTemplates")}
        onCopyText={(val, label) => void copyToClipboard(val, label)}
        onNotify={(kind, text) => setNotice({ kind, text })}
      />

      <AiSetupModal
        open={aiSetupModalOpen}
        status={aiStatus}
        downloadProgress={aiDownloadProgress}
        downloading={aiDownloading}
        continueLabel={
          pendingAiCommitAfterSetup && snapshot.status.staged.length > 0
            ? "Generar mensaje de commit ahora"
            : pendingAiConflictAfterSetup
              ? "Sugerir fusión con IA ahora"
              : pendingAiPrAfterSetup
                ? "Redactar Pull Request con IA ahora"
                : undefined
        }
        onClose={() => {
          setAiSetupModalOpen(false);
          setPendingAiCommitAfterSetup(false);
          setPendingAiConflictAfterSetup(null);
          setPendingAiPrAfterSetup(null);
        }}
        onSelectTier={handleSelectAiTier}
        onSelectLanguage={handleSelectAiLanguage}
        onDownloadTier={handleDownloadAiTier}
        onStopEngine={handleStopAiEngine}
        onContinueReady={() => {
          const pendingConflict = pendingAiConflictAfterSetup;
          const pendingPr = pendingAiPrAfterSetup;
          const shouldCommit = pendingAiCommitAfterSetup;
          setAiSetupModalOpen(false);
          setPendingAiCommitAfterSetup(false);
          setPendingAiConflictAfterSetup(null);
          setPendingAiPrAfterSetup(null);
          if (pendingPr) {
            void runAiPrDraftGeneration(
              pendingPr.baseRef,
              pendingPr.headRef,
              pendingPr.template
            );
          } else if (pendingConflict) {
            void runAiConflictSuggestion(
              pendingConflict.filePath,
              pendingConflict.blockIndex
            );
          } else if (shouldCommit) {
            void runAiCommitGeneration();
          }
        }}
      />

      <PublishRepoModal
        open={publishModalOpen}
        initialTab={publishModalTab}
        repoPath={snapshot.summary.path}
        repoName={snapshot.summary.name}
        currentBranch={snapshot.summary.currentBranch}
        remotes={snapshot.remotes}
        profiles={profiles}
        activeRepoProfile={activeProfile}
        busy={busy}
        onClose={() => setPublishModalOpen(false)}
        onPublished={async (result, updatedProfile) => {
          setActiveProfile(updatedProfile);
          await refreshRepo();
          showOk(
            result.pushed
              ? `Published branch to "${result.remoteName}" (${result.selectedRemoteUrl})`
              : `Connected remote "${result.remoteName}" (${result.selectedRemoteUrl}) — create your first commit to push`
          );
        }}
        onRemotesChanged={refreshRepo}
        onOpenProfilesSettings={() => openSettings("providers")}
        onNotify={(kind, text) => setNotice({ kind, text })}
      />

      <PurgeHistoryModal
        open={purgeModalOpen}
        initialFilePath={purgeInitialPath}
        repoName={snapshot.summary.name}
        busy={busy}
        onClose={() => setPurgeModalOpen(false)}
        onConfirmPurge={(filePath, addToGitignore) =>
          runMutation(
            () =>
              gitApi.purgeFileFromHistory(
                snapshot.summary.path,
                filePath,
                addToGitignore
              ),
            `Purged "${filePath}" from all local commits (local file preserved)`
          )
        }
      />

      <ProtectedBranchRescueModal
        open={Boolean(rescueTarget)}
        protectedBranch={rescueTarget?.protectedBranch ?? "master"}
        errorDetail={rescueTarget?.errorDetail ?? ""}
        suggestedBranchName={
          rescueTarget?.suggestedBranchName ?? "feat/rescued-changes"
        }
        busy={busy}
        onClose={() => setRescueTarget(null)}
        onConfirmRescue={handleConfirmProtectedRescue}
      />

      <ReflogUndoModal
        open={reflogModalOpen}
        repoPath={snapshot.summary.path}
        repoName={snapshot.summary.name}
        currentBranch={snapshot.summary.currentBranch}
        pendingCount={pendingCount}
        busy={busy}
        onClose={() => setReflogModalOpen(false)}
        onRestoreEntry={handleRestoreReflogEntry}
        onCopyText={(val, label) => void copyToClipboard(val, label)}
        onNotify={(kind, text) => setNotice({ kind, text })}
      />

      <RepoInsightsModal
        open={insightsModalOpen}
        repoPath={snapshot.summary.path}
        repoName={snapshot.summary.name}
        defaultBranchName={gitPreferences.defaultBranchName}
        branches={snapshot.branches}
        busy={busy}
        onClose={() => setInsightsModalOpen(false)}
        onBranchesDeleted={refreshRepo}
        onNotify={(kind, text) => setNotice({ kind, text })}
      />

      <CommandPalette
        open={paletteOpen}
        items={commandPaletteItems}
        onClose={() => setPaletteOpen(false)}
      />

      {/* Native <dialog>: Preventive Main Branch Commit Guard */}
      <dialog
        ref={protectMainCommitDialogRef}
        aria-labelledby={protectMainCommitTitleId}
        onClose={() => {
          if (pendingMainCommitResolverRef.current) {
            const resolver = pendingMainCommitResolverRef.current;
            pendingMainCommitResolverRef.current = null;
            setPendingMainCommit(null);
            resolver(false);
          }
        }}
        className="w-full max-w-md overflow-hidden"
      >
        <form
          onSubmit={handleBranchAndCommitFromProtectedMain}
          className="flex flex-col bg-surface-1"
        >
          <header className="flex items-start justify-between gap-3 border-b border-border-subtle bg-surface-2 px-5 py-3.5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] text-[var(--accent-amber-fg)]">
                <ShieldAlert className="h-4 w-4" />
              </span>
              <div>
                <h1
                  id={protectMainCommitTitleId}
                  className="text-sm font-semibold text-tx-primary"
                >
                  Protección local de rama principal ({pendingMainCommit?.branchName})
                </h1>
                <p className="text-[11px] text-tx-muted">
                  Crea una rama nueva para trabajar por Pull Request o confirma el commit directo
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => finishPendingMainCommit(false)}
              aria-label="Cerrar aviso de protección de rama"
              className="rounded-lg p-1.5 text-tx-muted hover:bg-surface-hover hover:text-tx-primary"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          <div className="space-y-3.5 p-5 text-xs">
            <p className="text-tx-secondary">
              Estás en{" "}
              <code className="font-mono-code font-semibold text-[var(--accent-amber-fg)]">
                {pendingMainCommit?.branchName}
              </code>
              . Si tu repositorio exige Pull Request, puedes crear una rama y commitear tus cambios staged ahí en un solo paso:
            </p>

            <div className="space-y-1.5">
              <label
                htmlFor="protect-main-new-branch"
                className="block text-xs font-medium text-tx-secondary"
              >
                Nueva rama de trabajo
              </label>
              <input
                id="protect-main-new-branch"
                type="text"
                autoFocus
                required
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={pendingMainCommit?.suggestedBranch ?? ""}
                onChange={(e) =>
                  setPendingMainCommit((prev) =>
                    prev ? { ...prev, suggestedBranch: e.target.value } : null
                  )
                }
                placeholder="feat/my-change"
                className="w-full rounded-lg border border-border-subtle bg-surface-0 px-3 py-1.5 font-mono-code text-xs text-tx-primary placeholder:text-tx-dim focus:border-emerald-500/60 focus:outline-none"
              />
            </div>
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle bg-surface-2 px-5 py-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleForceCommitOnProtectedMain()}
              className="rounded-lg border border-border-subtle px-2.5 py-1.5 text-[11px] text-tx-muted hover:bg-surface-hover hover:text-tx-primary disabled:opacity-40"
            >
              Commit directo en {pendingMainCommit?.branchName}
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => finishPendingMainCommit(false)}
                className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs text-tx-secondary hover:bg-surface-hover disabled:opacity-40"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy || !pendingMainCommit?.suggestedBranch.trim()}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
              >
                <GitBranchPlus className="h-3.5 w-3.5" />
                Crear rama y Commit
              </button>
            </div>
          </footer>
        </form>
      </dialog>
    </div>
  );
}
