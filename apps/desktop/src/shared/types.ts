export interface RecentRepository {
  path: string;
  name: string;
  lastOpenedEpoch: number;
}

export interface RepoSummary {
  path: string;
  name: string;
  currentBranch: string | null;
  headOid: string | null;
  isDetached: boolean;
  ahead: number;
  behind: number;
}

export interface BranchInfo {
  name: string;
  isHead: boolean;
  isRemote: boolean;
  targetOid: string;
  upstream: string | null;
  ahead: number;
  behind: number;
}

export interface RemoteInfo {
  name: string;
  fetchUrl: string;
  pushUrl: string;
}

export type RemoteTransport = "ssh" | "https";

export interface CreateRemoteRepoRequest {
  profileId: string;
  name: string;
  description: string | null;
  private: boolean;
  transport: RemoteTransport;
}

export interface CreatedRemoteRepo {
  remoteName: string;
  webUrl: string;
  sshUrl: string;
  httpsUrl: string;
  selectedRemoteUrl: string;
  pushed: boolean;
}

export type RefKind = "localBranch" | "remoteBranch" | "tag";

export interface CommitRef {
  name: string;
  kind: RefKind;
  isHead: boolean;
}

export interface CommitSummary {
  oid: string;
  shortOid: string;
  messageSummary: string;
  messageBody: string | null;
  authorName: string;
  authorEmail: string;
  timestamp: number;
  parents: string[];
  refs: CommitRef[];
}

export type GraphEdgeKind = "passThrough" | "toParent" | "mergeIn";

export interface GraphEdge {
  fromLane: number;
  toLane: number;
  colorIndex: number;
  kind: GraphEdgeKind;
}

export interface GraphRow {
  commit: CommitSummary;
  lane: number;
  colorIndex: number;
  hasIncoming: boolean;
  edges: GraphEdge[];
}

export interface CommitGraph {
  rows: GraphRow[];
  maxLanes: number;
}

export type FileChangeStatus =
  | "added"
  | "modified"
  | "deleted"
  | "renamed"
  | "untracked"
  | "conflicted";

export interface FileChange {
  path: string;
  oldPath: string | null;
  status: FileChangeStatus;
  staged: boolean;
}

export interface WorkingTreeStatus {
  staged: FileChange[];
  unstaged: FileChange[];
}

export interface StashEntry {
  index: number;
  message: string;
  oid: string;
}

export interface ReflogEntry {
  index: number;
  oldOid: string;
  newOid: string;
  shortNewOid: string;
  action: string;
  message: string;
  committerName: string;
  timestamp: number;
}

export interface DailyCommitCount {
  date: string;
  count: number;
}

export interface AuthorCount {
  name: string;
  email: string;
  commits: number;
}

export interface FileTouchCount {
  path: string;
  touches: number;
}

export interface RepoInsights {
  baseBranch: string;
  totalCommits: number;
  dailyActivity: DailyCommitCount[];
  topAuthors: AuthorCount[];
  hotFiles: FileTouchCount[];
  mergedBranches: string[];
}

export interface BatchDeleteBranchesResult {
  deleted: string[];
  failed: string[];
}

export interface RepoSnapshot {
  summary: RepoSummary;
  branches: BranchInfo[];
  remotes: RemoteInfo[];
  stashes: StashEntry[];
  graph: CommitGraph;
  status: WorkingTreeStatus;
}

export type DiffLineKind = "context" | "addition" | "deletion" | "header";

export interface DiffLine {
  kind: DiffLineKind;
  oldLineno: number | null;
  newLineno: number | null;
  content: string;
}

export interface DiffHunk {
  header: string;
  rawPatch: string;
  lines: DiffLine[];
}

export interface DiffFile {
  path: string;
  oldPath: string | null;
  status: FileChangeStatus;
  additions: number;
  deletions: number;
  isBinary: boolean;
  hunks: DiffHunk[];
}

export type ResetMode = "soft" | "mixed" | "hard";

export interface CommandOutput {
  stdout: string;
  stderr: string;
}

export type GitProvider = "gitHub" | "gitLab" | "bitbucket" | "custom";

export type ProfileAuthMode =
  | { kind: "system" }
  | { kind: "sshKey"; keyPath: string }
  | { kind: "httpsToken"; username: string };

export interface GitProfile {
  id: string;
  name: string;
  color: string;
  provider: GitProvider;
  providerHost: string | null;
  gitName: string;
  gitEmail: string;
  authMode: ProfileAuthMode;
}

export type PullStrategy = "merge" | "rebase" | "fastForwardOnly";

export type MergeStrategy = "default" | "noFastForward" | "squash";

export interface GitPreferences {
  defaultBranchName: string;
  pullStrategy: PullStrategy;
  mergeStrategy: MergeStrategy;
  autoPruneOnFetch: boolean;
  autoSetUpstreamOnPush: boolean;
  autoStash: boolean;
  protectMainBranch: boolean;
}

export type ProcessLogSource = "git" | "hostingApi" | "localAi";

export type ProcessLogStatus = "running" | "success" | "error";

export interface ProcessLogEntry {
  id: number;
  timestampMs: number;
  source: ProcessLogSource;
  title: string;
  command: string;
  repoPath: string | null;
  status: ProcessLogStatus;
  durationMs: number | null;
  exitCode: number | null;
  stdout: string;
  stderr: string;
}

export interface ProtectedBranchRescueResult {
  newBranch: string;
  protectedBranch: string;
  resetToRef: string | null;
  pushed: boolean;
}

export function isProtectedBranchPushError(raw: string): boolean {
  const lower = raw.toLowerCase();
  if (
    lower.includes("push cannot contain secrets") ||
    lower.includes("secret-scanning/unblock-secret")
  ) {
    return false;
  }
  return (
    lower.includes("changes must be made through a pull request") ||
    lower.includes("protected branch hook declined") ||
    lower.includes("not allowed to push code to protected branches") ||
    lower.includes("pushing to a protected branch") ||
    (lower.includes("gh013") && lower.includes("repository rule violations"))
  );
}

// ── Local AI On-Demand Sidecar & Merge Conflicts (SPEC-006) ─────────────────

export type AiModelTier = "light" | "ultralight";

export type AiOutputLanguage = "spanish" | "english";

export interface AiModelSpec {
  tier: AiModelTier;
  label: string;
  modelFilename: string;
  downloadUrl: string;
  approxDiskMb: number;
  approxRamMb: number;
  recommended: boolean;
  description: string;
}

export type AiRuntimeState =
  | "notInstalled"
  | "downloading"
  | "sleeping"
  | "running";

export interface AiRuntimeStatus {
  preferredTier: AiModelTier;
  preferredLanguage: AiOutputLanguage;
  state: AiRuntimeState;
  sidecarInstalled: boolean;
  installedTiers: AiModelTier[];
  activeTier: AiModelTier | null;
  endpoint: string | null;
  idleTimeoutSecs: number;
  catalog: AiModelSpec[];
}

export type AiDownloadStage = "sidecar" | "model" | "complete";

export interface AiDownloadProgress {
  tier: AiModelTier;
  stage: AiDownloadStage;
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number;
  message: string;
}

export interface ConflictBlock {
  index: number;
  id: string;
  startLine: number;
  endLine: number;
  oursLabel: string;
  theirsLabel: string;
  baseContent: string | null;
  oursContent: string;
  theirsContent: string;
  contextBefore: string;
  contextAfter: string;
}

export interface FileConflictsReport {
  filePath: string;
  blocks: ConflictBlock[];
  totalLines: number;
}

export type ConflictResolutionChoice =
  | { kind: "ours" }
  | { kind: "theirs" }
  | { kind: "both" }
  | { kind: "custom"; value: string };

export interface ConflictResolutionResult {
  filePath: string;
  remainingConflicts: number;
  staged: boolean;
}

export interface ConflictResolutionSuggestion {
  resolvedContent: string;
  explanation: string;
}

// ── Pull Request Templates & Local AI Composer (SPEC-008) ───────────────────

export type PrChangeKind = "feature" | "fix" | "hotfix" | "update" | "custom";

export type PrTemplateSource = "builtin" | "repository" | "user";

export interface PrTemplate {
  id: string;
  name: string;
  kind: PrChangeKind;
  source: PrTemplateSource;
  bodyMarkdown: string;
  isBuiltin: boolean;
}

export interface PrChangedFile {
  path: string;
  oldPath: string | null;
  status: FileChangeStatus;
  additions: number;
  deletions: number;
}

export interface BranchComparison {
  baseRef: string;
  headRef: string;
  mergeBaseOid: string | null;
  commits: CommitSummary[];
  files: PrChangedFile[];
  totalAdditions: number;
  totalDeletions: number;
  diffExcerpt: string;
  compareWebUrl: string | null;
}

export interface GeneratedPrDraft {
  title: string;
  bodyMarkdown: string;
}
