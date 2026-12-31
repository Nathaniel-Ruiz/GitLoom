use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RecentRepository {
    pub path: String,
    pub name: String,
    pub last_opened_epoch: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RepoSummary {
    pub path: String,
    pub name: String,
    pub current_branch: Option<String>,
    pub head_oid: Option<String>,
    pub is_detached: bool,
    pub ahead: usize,
    pub behind: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BranchInfo {
    pub name: String,
    pub is_head: bool,
    pub is_remote: bool,
    pub target_oid: String,
    pub upstream: Option<String>,
    pub ahead: usize,
    pub behind: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RemoteInfo {
    pub name: String,
    pub fetch_url: String,
    pub push_url: String,
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum RemoteTransport {
    #[default]
    Ssh,
    Https,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CreateRemoteRepoRequest {
    pub profile_id: String,
    pub name: String,
    pub description: Option<String>,
    pub private: bool,
    #[serde(default)]
    pub transport: RemoteTransport,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CreatedRemoteRepo {
    pub remote_name: String,
    pub web_url: String,
    pub ssh_url: String,
    pub https_url: String,
    pub selected_remote_url: String,
    pub pushed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CommitRef {
    pub name: String,
    pub kind: RefKind,
    pub is_head: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StashEntry {
    pub index: usize,
    pub message: String,
    pub oid: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ReflogEntry {
    pub index: usize,
    pub old_oid: String,
    pub new_oid: String,
    pub short_new_oid: String,
    pub action: String,
    pub message: String,
    pub committer_name: String,
    pub timestamp: i64,
}

/// Splits a raw Git reflog line (e.g. `"commit (amend): fix header"`) into `(action, message)`.
pub fn parse_reflog_action_and_message(raw: &str) -> (String, String) {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return ("HEAD".to_string(), "(no reflog message)".to_string());
    }
    if let Some((prefix, rest)) = trimmed.split_once(':') {
        let clean_action = prefix.trim();
        let clean_msg = rest.trim();
        if !clean_action.is_empty() && clean_action.len() <= 36 {
            return (
                clean_action.to_string(),
                if clean_msg.is_empty() {
                    trimmed.to_string()
                } else {
                    clean_msg.to_string()
                },
            );
        }
    }
    ("HEAD".to_string(), trimmed.to_string())
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DailyCommitCount {
    pub date: String,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AuthorCount {
    pub name: String,
    pub email: String,
    pub commits: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FileTouchCount {
    pub path: String,
    pub touches: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RepoInsights {
    pub base_branch: String,
    pub total_commits: usize,
    pub daily_activity: Vec<DailyCommitCount>,
    pub top_authors: Vec<AuthorCount>,
    pub hot_files: Vec<FileTouchCount>,
    pub merged_branches: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BatchDeleteBranchesResult {
    pub deleted: Vec<String>,
    pub failed: Vec<String>,
}

/// Converts Unix epoch seconds into an ISO calendar date `"YYYY-MM-DD"` using
/// Howard Hinnant's civil-from-days algorithm (pure, O(1), zero dependencies).
pub fn unix_epoch_to_ymd(unix_seconds: i64) -> String {
    let days = unix_seconds.div_euclid(86_400);
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64; // [0, 146096]
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365; // [0, 399]
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100); // [0, 365]
    let mp = (5 * doy + 2) / 153; // [0, 11]
    let d = doy - (153 * mp + 2) / 5 + 1; // [1, 31]
    let m = if mp < 10 { mp + 3 } else { mp - 9 }; // [1, 12]
    let year = if m <= 2 { y + 1 } else { y };
    format!("{year:04}-{m:02}-{d:02}")
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum RefKind {
    LocalBranch,
    RemoteBranch,
    Tag,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CommitSummary {
    pub oid: String,
    pub short_oid: String,
    pub message_summary: String,
    pub message_body: Option<String>,
    pub author_name: String,
    pub author_email: String,
    pub timestamp: i64,
    pub parents: Vec<String>,
    pub refs: Vec<CommitRef>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum FileChangeStatus {
    Added,
    Modified,
    Deleted,
    Renamed,
    Untracked,
    Conflicted,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FileChange {
    pub path: String,
    pub old_path: Option<String>,
    pub status: FileChangeStatus,
    pub staged: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WorkingTreeStatus {
    pub staged: Vec<FileChange>,
    pub unstaged: Vec<FileChange>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum DiffLineKind {
    Context,
    Addition,
    Deletion,
    Header,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DiffLine {
    pub kind: DiffLineKind,
    pub old_lineno: Option<u32>,
    pub new_lineno: Option<u32>,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DiffHunk {
    pub header: String,
    #[serde(default)]
    pub raw_patch: String,
    pub lines: Vec<DiffLine>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DiffFile {
    pub path: String,
    pub old_path: Option<String>,
    pub status: FileChangeStatus,
    pub additions: usize,
    pub deletions: usize,
    pub is_binary: bool,
    pub hunks: Vec<DiffHunk>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ResetMode {
    Soft,
    Mixed,
    Hard,
}

impl ResetMode {
    pub fn as_git_flag(self) -> &'static str {
        match self {
            ResetMode::Soft => "--soft",
            ResetMode::Mixed => "--mixed",
            ResetMode::Hard => "--hard",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CommandOutput {
    pub stdout: String,
    pub stderr: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum GitProvider {
    GitHub,
    GitLab,
    Bitbucket,
    Custom,
}

impl GitProvider {
    pub fn default_host(self) -> &'static str {
        match self {
            GitProvider::GitHub => "github.com",
            GitProvider::GitLab => "gitlab.com",
            GitProvider::Bitbucket => "bitbucket.org",
            GitProvider::Custom => "",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ProfileAuthMode {
    System,
    #[serde(rename_all = "camelCase")]
    SshKey {
        key_path: String,
    },
    #[serde(rename_all = "camelCase")]
    HttpsToken {
        username: String,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitProfile {
    pub id: String,
    pub name: String,
    pub color: String,
    pub provider: GitProvider,
    pub provider_host: Option<String>,
    pub git_name: String,
    pub git_email: String,
    pub auth_mode: ProfileAuthMode,
}

impl GitProfile {
    pub fn effective_host(&self) -> &str {
        self.provider_host
            .as_deref()
            .map(str::trim)
            .filter(|h| !h.is_empty())
            .unwrap_or_else(|| self.provider.default_host())
    }
}

/// Ephemeral runtime credentials resolved from `GitProfile` + `SecretStorePort`
/// for executing Git commands without persisting secrets in plain text.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GitExecutionAuth {
    pub git_name: String,
    pub git_email: String,
    pub ssh_key_path: Option<String>,
    pub https_credentials: Option<(String, String)>,
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum PullStrategy {
    #[default]
    Merge,
    Rebase,
    FastForwardOnly,
}

impl PullStrategy {
    pub fn as_git_flag(self) -> &'static str {
        match self {
            PullStrategy::Merge => "--no-rebase",
            PullStrategy::Rebase => "--rebase",
            PullStrategy::FastForwardOnly => "--ff-only",
        }
    }
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum MergeStrategy {
    #[default]
    Default,
    NoFastForward,
    Squash,
}

fn default_branch_name() -> String {
    "main".to_string()
}

const fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitPreferences {
    #[serde(default = "default_branch_name")]
    pub default_branch_name: String,
    #[serde(default)]
    pub pull_strategy: PullStrategy,
    #[serde(default)]
    pub merge_strategy: MergeStrategy,
    #[serde(default = "default_true")]
    pub auto_prune_on_fetch: bool,
    #[serde(default = "default_true")]
    pub auto_set_upstream_on_push: bool,
    #[serde(default = "default_true")]
    pub auto_stash: bool,
    #[serde(default)]
    pub protect_main_branch: bool,
}

impl Default for GitPreferences {
    fn default() -> Self {
        Self {
            default_branch_name: default_branch_name(),
            pull_strategy: PullStrategy::Merge,
            merge_strategy: MergeStrategy::Default,
            auto_prune_on_fetch: true,
            auto_set_upstream_on_push: true,
            auto_stash: true,
            protect_main_branch: false,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_standard_git_reflog_actions_and_messages() {
        assert_eq!(
            parse_reflog_action_and_message("commit: feat(ui): add undo button"),
            ("commit".to_string(), "feat(ui): add undo button".to_string())
        );
        assert_eq!(
            parse_reflog_action_and_message("commit (amend): fix typo in modal"),
            (
                "commit (amend)".to_string(),
                "fix typo in modal".to_string()
            )
        );
        assert_eq!(
            parse_reflog_action_and_message("reset: moving to HEAD@{1}"),
            ("reset".to_string(), "moving to HEAD@{1}".to_string())
        );
        assert_eq!(
            parse_reflog_action_and_message("checkout: moving from main to feat/reflog"),
            (
                "checkout".to_string(),
                "moving from main to feat/reflog".to_string()
            )
        );
    }

    #[test]
    fn converts_unix_epoch_seconds_to_iso_ymd_across_leap_years() {
        assert_eq!(unix_epoch_to_ymd(0), "1970-01-01");
        assert_eq!(unix_epoch_to_ymd(1_709_164_800), "2024-02-29");
        assert_eq!(unix_epoch_to_ymd(1_798_675_200), "2026-12-31");
    }
}
