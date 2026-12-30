use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ProcessLogSource {
    Git,
    HostingApi,
    LocalAi,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ProcessLogStatus {
    Running,
    Success,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProcessLogEntry {
    pub id: u64,
    pub timestamp_ms: i64,
    pub source: ProcessLogSource,
    pub title: String,
    pub command: String,
    pub repo_path: Option<String>,
    pub status: ProcessLogStatus,
    pub duration_ms: Option<u64>,
    pub exit_code: Option<i32>,
    pub stdout: String,
    pub stderr: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProtectedBranchRescueResult {
    pub new_branch: String,
    pub protected_branch: String,
    pub reset_to_ref: Option<String>,
    pub pushed: bool,
}

/// Detects remote hook rejections caused by branch protection / PR-required rulesets
/// across GitHub (`GH013` / `Changes must be made through a pull request`), GitLab, and Bitbucket.
pub fn is_protected_branch_push_error(raw: &str) -> bool {
    let lower = raw.to_ascii_lowercase();
    let mentions_secret_block = lower.contains("push cannot contain secrets")
        || lower.contains("secret-scanning/unblock-secret");
    if mentions_secret_block {
        return false;
    }

    lower.contains("changes must be made through a pull request")
        || lower.contains("protected branch hook declined")
        || lower.contains("not allowed to push code to protected branches")
        || lower.contains("pushing to a protected branch")
        || (lower.contains("gh013") && lower.contains("repository rule violations"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_github_gitlab_and_bitbucket_protected_branch_errors_without_matching_secret_blocks() {
        let gh_pr_rule = "remote: error: GH013: Repository rule violations found for refs/heads/master.\nremote: - Changes must be made through a pull request.";
        assert!(is_protected_branch_push_error(gh_pr_rule));

        let gitlab_protected =
            "remote: GitLab: You are not allowed to push code to protected branches on this project.\n ! [remote rejected] main -> main (pre-receive hook declined)";
        assert!(is_protected_branch_push_error(gitlab_protected));

        let generic_hook = "! [remote rejected] main -> main (protected branch hook declined)";
        assert!(is_protected_branch_push_error(generic_hook));

        let gh_secret_push_protection = "remote: error: GH013: Repository rule violations found for refs/heads/master.\nremote: - Push cannot contain secrets";
        assert!(!is_protected_branch_push_error(gh_secret_push_protection));
    }
}
