import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  AiDownloadProgress,
  AiModelTier,
  AiOutputLanguage,
  AiRuntimeStatus,
  BatchDeleteBranchesResult,
  BranchComparison,
  CommandOutput,
  ConflictResolutionChoice,
  ConflictResolutionResult,
  ConflictResolutionSuggestion,
  CreateRemoteRepoRequest,
  CreatedRemoteRepo,
  DiffFile,
  FileConflictsReport,
  GeneratedPrDraft,
  GitPreferences,
  GitProfile,
  PrTemplate,
  ProcessLogEntry,
  ProtectedBranchRescueResult,
  RecentRepository,
  ReflogEntry,
  RepoInsights,
  RepoSnapshot,
  ResetMode,
} from "./types";

export const gitApi = {
  pickRepositoryFolder: async (): Promise<string | null> => {
    const selected = await open({
      directory: true,
      multiple: false,
      title: "Select a Git Repository",
    });
    return typeof selected === "string" ? selected : null;
  },
  pickInitFolder: async (): Promise<string | null> => {
    const selected = await open({
      directory: true,
      multiple: false,
      title: "Select Folder to Initialize Git Repository",
    });
    return typeof selected === "string" ? selected : null;
  },

  // Queries
  listRecent: () => invoke<RecentRepository[]>("list_recent_repositories"),
  openRepository: (repoPath: string, limit = 300) =>
    invoke<RepoSnapshot>("open_repository", { repoPath, limit }),
  initRepository: (
    repoPath: string,
    defaultBranch: string | null = null,
    limit = 300
  ) =>
    invoke<RepoSnapshot>("init_repository", {
      repoPath,
      defaultBranch,
      limit,
    }),
  getSnapshot: (repoPath: string, limit = 300) =>
    invoke<RepoSnapshot>("get_repo_snapshot", { repoPath, limit }),
  getCommitDiff: (repoPath: string, oid: string) =>
    invoke<DiffFile[]>("get_commit_diff", { repoPath, oid }),
  getWorkingFileDiff: (repoPath: string, filePath: string, staged: boolean) =>
    invoke<DiffFile>("get_working_file_diff", { repoPath, filePath, staged }),
  getReflog: (repoPath: string, limit = 40) =>
    invoke<ReflogEntry[]>("get_reflog", { repoPath, limit }),
  getRepoInsights: (
    repoPath: string,
    baseBranch: string | null = null,
    maxCommits = 800
  ) =>
    invoke<RepoInsights>("get_repo_insights", {
      repoPath,
      baseBranch,
      maxCommits,
    }),

  // Commands
  stageFile: (repoPath: string, filePath: string) =>
    invoke<void>("stage_file", { repoPath, filePath }),
  unstageFile: (repoPath: string, filePath: string) =>
    invoke<void>("unstage_file", { repoPath, filePath }),
  stageAll: (repoPath: string) => invoke<void>("stage_all", { repoPath }),
  unstageAll: (repoPath: string) => invoke<void>("unstage_all", { repoPath }),
  discardFile: (repoPath: string, filePath: string, untracked: boolean) =>
    invoke<void>("discard_file", { repoPath, filePath, untracked }),
  ignoreAndUntrack: (
    repoPath: string,
    pattern: string,
    targetPath: string | null = null
  ) =>
    invoke<CommandOutput>("ignore_and_untrack", {
      repoPath,
      pattern,
      targetPath,
    }),
  purgeFileFromHistory: (
    repoPath: string,
    filePath: string,
    addToGitignore = true
  ) =>
    invoke<CommandOutput>("purge_file_from_history", {
      repoPath,
      filePath,
      addToGitignore,
    }),
  createCommit: (repoPath: string, message: string) =>
    invoke<CommandOutput>("create_commit", { repoPath, message }),
  createCommitAmend: (repoPath: string, message: string) =>
    invoke<CommandOutput>("create_commit_amend", { repoPath, message }),
  stageHunk: (repoPath: string, patch: string) =>
    invoke<void>("stage_hunk", { repoPath, patch }),
  unstageHunk: (repoPath: string, patch: string) =>
    invoke<void>("unstage_hunk", { repoPath, patch }),
  createBranch: (
    repoPath: string,
    branchName: string,
    checkout: boolean,
    startPoint: string | null = null
  ) =>
    invoke<CommandOutput>("create_branch", {
      repoPath,
      branchName,
      checkout,
      startPoint,
    }),
  checkoutBranch: (repoPath: string, branchName: string) =>
    invoke<CommandOutput>("checkout_branch", { repoPath, branchName }),
  mergeBranch: (repoPath: string, branchName: string) =>
    invoke<CommandOutput>("merge_branch", { repoPath, branchName }),
  rebaseBranch: (repoPath: string, ontoBranch: string) =>
    invoke<CommandOutput>("rebase_branch", { repoPath, ontoBranch }),
  deleteLocalBranch: (repoPath: string, branchName: string, force = false) =>
    invoke<CommandOutput>("delete_local_branch", {
      repoPath,
      branchName,
      force,
    }),
  deleteMergedBranches: (repoPath: string, branchNames: string[]) =>
    invoke<BatchDeleteBranchesResult>("delete_merged_branches", {
      repoPath,
      branchNames,
    }),
  cherryPick: (repoPath: string, oid: string) =>
    invoke<CommandOutput>("cherry_pick", { repoPath, oid }),
  resetToCommit: (repoPath: string, oid: string, mode: ResetMode) =>
    invoke<CommandOutput>("reset_to_commit", { repoPath, oid, mode }),
  stashSave: (repoPath: string, message: string | null, includeUntracked: boolean) =>
    invoke<CommandOutput>("stash_save", { repoPath, message, includeUntracked }),
  stashApply: (repoPath: string, index: number) =>
    invoke<CommandOutput>("stash_apply", { repoPath, index }),
  stashPop: (repoPath: string, index: number) =>
    invoke<CommandOutput>("stash_pop", { repoPath, index }),
  stashDrop: (repoPath: string, index: number) =>
    invoke<CommandOutput>("stash_drop", { repoPath, index }),
  addRemote: (repoPath: string, name: string, url: string) =>
    invoke<CommandOutput>("add_remote", { repoPath, name, url }),
  setRemoteUrl: (repoPath: string, name: string, url: string) =>
    invoke<CommandOutput>("set_remote_url", { repoPath, name, url }),
  removeRemote: (repoPath: string, name: string) =>
    invoke<CommandOutput>("remove_remote", { repoPath, name }),
  publishExistingRemote: (
    repoPath: string,
    remoteName: string,
    remoteUrl: string,
    profileId: string | null = null
  ) =>
    invoke<CreatedRemoteRepo>("publish_existing_remote", {
      repoPath,
      remoteName,
      remoteUrl,
      profileId,
    }),
  createAndPublishRemote: (
    repoPath: string,
    request: CreateRemoteRepoRequest,
    apiToken: string | null = null
  ) =>
    invoke<CreatedRemoteRepo>("create_and_publish_remote", {
      repoPath,
      request,
      apiToken,
    }),
  fetch: (repoPath: string) => invoke<CommandOutput>("git_fetch", { repoPath }),
  pull: (repoPath: string) => invoke<CommandOutput>("git_pull", { repoPath }),
  push: (repoPath: string) => invoke<CommandOutput>("git_push", { repoPath }),

  // Profiles & Multi-Account Identity
  pickSshKeyFile: async (): Promise<string | null> => {
    const selected = await open({
      directory: false,
      multiple: false,
      title: "Select Private SSH Key",
    });
    return typeof selected === "string" ? selected : null;
  },
  listProfiles: () => invoke<GitProfile[]>("list_profiles"),
  saveProfile: (profile: GitProfile, token: string | null = null) =>
    invoke<GitProfile[]>("save_profile", { profile, token }),
  deleteProfile: (profileId: string) =>
    invoke<GitProfile[]>("delete_profile", { profileId }),
  hasProfileToken: (profileId: string) =>
    invoke<boolean>("has_profile_token", { profileId }),
  getRepoProfile: (repoPath: string) =>
    invoke<GitProfile | null>("get_repo_profile", { repoPath }),
  assignRepoProfile: (repoPath: string, profileId: string | null) =>
    invoke<GitProfile | null>("assign_repo_profile", { repoPath, profileId }),

  // Git Preferences (SPEC-007)
  getGitPreferences: () => invoke<GitPreferences>("get_git_preferences"),
  saveGitPreferences: (preferences: GitPreferences) =>
    invoke<GitPreferences>("save_git_preferences", { preferences }),

  // Activity / Process Log & Protected Branch Rescue (SPEC-011)
  listProcessLogs: (repoPath: string | null = null) =>
    invoke<ProcessLogEntry[]>("list_process_logs", { repoPath }),
  clearProcessLogs: () => invoke<void>("clear_process_logs"),
  rescueProtectedBranchPush: (
    repoPath: string,
    protectedBranch: string,
    newBranch: string,
    pushNewBranch = true
  ) =>
    invoke<ProtectedBranchRescueResult>("rescue_protected_branch_push", {
      repoPath,
      protectedBranch,
      newBranch,
      pushNewBranch,
    }),

  // Local AI Sidecar & Merge Conflicts (SPEC-006)
  aiGetStatus: () => invoke<AiRuntimeStatus>("ai_get_status"),
  aiSetTier: (tier: AiModelTier) =>
    invoke<AiRuntimeStatus>("ai_set_tier", { tier }),
  aiSetLanguage: (language: AiOutputLanguage) =>
    invoke<AiRuntimeStatus>("ai_set_language", { language }),
  aiDownloadSetup: (tier: AiModelTier) =>
    invoke<AiRuntimeStatus>("ai_download_setup", { tier }),
  aiStopEngine: () => invoke<AiRuntimeStatus>("ai_stop_engine"),
  aiGenerateCommitMessage: (repoPath: string) =>
    invoke<string>("ai_generate_commit_message", { repoPath }),
  aiSuggestConflictResolution: (
    repoPath: string,
    filePath: string,
    blockIndex: number
  ) =>
    invoke<ConflictResolutionSuggestion>("ai_suggest_conflict_resolution", {
      repoPath,
      filePath,
      blockIndex,
    }),
  getFileConflicts: (repoPath: string, filePath: string) =>
    invoke<FileConflictsReport>("get_file_conflicts", { repoPath, filePath }),
  resolveConflictBlock: (
    repoPath: string,
    filePath: string,
    blockIndex: number,
    choice: ConflictResolutionChoice,
    autoStageWhenClear = true
  ) =>
    invoke<ConflictResolutionResult>("resolve_conflict_block", {
      repoPath,
      filePath,
      blockIndex,
      choice,
      autoStageWhenClear,
    }),

  // Pull Request Templates & Local AI Composer (SPEC-008)
  listPrTemplates: (repoPath: string | null = null) =>
    invoke<PrTemplate[]>("list_pr_templates", { repoPath }),
  saveCustomPrTemplate: (
    template: PrTemplate,
    repoPath: string | null = null
  ) =>
    invoke<PrTemplate[]>("save_custom_pr_template", { template, repoPath }),
  deleteCustomPrTemplate: (
    templateId: string,
    repoPath: string | null = null
  ) =>
    invoke<PrTemplate[]>("delete_custom_pr_template", {
      templateId,
      repoPath,
    }),
  comparePrBranches: (repoPath: string, baseRef: string, headRef: string) =>
    invoke<BranchComparison>("compare_pr_branches", {
      repoPath,
      baseRef,
      headRef,
    }),
  aiGeneratePrDraft: (
    repoPath: string,
    baseRef: string,
    headRef: string,
    template: PrTemplate
  ) =>
    invoke<GeneratedPrDraft>("ai_generate_pr_draft", {
      repoPath,
      baseRef,
      headRef,
      template,
    }),
  openExternalUrl: async (url: string): Promise<void> => {
    try {
      await invoke<void>("open_external_url", { url });
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  },

  // Events
  onRepoChanged: (handler: (repoPath: string) => void): Promise<UnlistenFn> =>
    listen<{ repoPath: string }>("repo:changed", (event) => {
      handler(event.payload.repoPath);
    }),
  onProcessLog: (
    handler: (entry: ProcessLogEntry) => void
  ): Promise<UnlistenFn> =>
    listen<ProcessLogEntry>("process:log", (event) => {
      handler(event.payload);
    }),
  onAiDownloadProgress: (
    handler: (progress: AiDownloadProgress) => void
  ): Promise<UnlistenFn> =>
    listen<AiDownloadProgress>("ai:download-progress", (event) => {
      handler(event.payload);
    }),
};

export function formatRelativeTime(unixSeconds: number): string {
  const diff = Math.floor(Date.now() / 1000) - unixSeconds;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)}d ago`;
  return new Date(unixSeconds * 1000).toLocaleDateString();
}
