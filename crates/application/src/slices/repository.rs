use std::path::Path;
use std::sync::Arc;

use domain::{
    BranchInfo, CommitGraph, DomainError, DomainResult, RecentRepository, RemoteInfo, RepoSummary,
    StashEntry, WorkingTreeStatus, build_commit_graph,
};
use serde::Serialize;

use crate::ports::{ConfigStorePort, GitCommandPort, GitQueryPort};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoSnapshot {
    pub summary: RepoSummary,
    pub branches: Vec<BranchInfo>,
    pub remotes: Vec<RemoteInfo>,
    pub stashes: Vec<StashEntry>,
    pub graph: CommitGraph,
    pub status: WorkingTreeStatus,
}

pub struct RepositorySlice {
    queries: Arc<dyn GitQueryPort>,
    config: Arc<dyn ConfigStorePort>,
}

impl RepositorySlice {
    pub fn new(queries: Arc<dyn GitQueryPort>, config: Arc<dyn ConfigStorePort>) -> Self {
        Self { queries, config }
    }

    pub fn init_and_open(
        &self,
        repo_path: &Path,
        branch_override: Option<&str>,
        commands: &dyn GitCommandPort,
        limit: usize,
    ) -> DomainResult<RepoSnapshot> {
        let prefs = self.config.load_preferences()?;
        let branch = branch_override
            .map(str::trim)
            .filter(|b| !b.is_empty())
            .map(ToOwned::to_owned)
            .unwrap_or(prefs.default_branch_name);

        if branch.is_empty() || branch.contains(char::is_whitespace) {
            return Err(DomainError::InvalidInput(
                "Initial branch name cannot be empty or contain spaces".into(),
            ));
        }

        commands.init_repository(repo_path, &branch)?;
        self.open_and_snapshot(repo_path, limit)
    }

    pub fn open_and_snapshot(&self, repo_path: &Path, limit: usize) -> DomainResult<RepoSnapshot> {
        let summary = self.queries.open_summary(repo_path)?;
        let _ = self.config.record_recent(Path::new(&summary.path), &summary.name);
        self.snapshot(Path::new(&summary.path), limit)
    }

    pub fn snapshot(&self, repo_path: &Path, limit: usize) -> DomainResult<RepoSnapshot> {
        let effective_limit = limit.clamp(1, 2000);
        let summary = self.queries.open_summary(repo_path)?;
        let branches = self.queries.list_branches(repo_path)?;
        let remotes = self.queries.list_remotes(repo_path)?;
        let stashes = self.queries.list_stashes(repo_path)?;
        let commits = self.queries.list_commits(repo_path, effective_limit)?;
        let graph = build_commit_graph(commits);
        let status = self.queries.working_status(repo_path)?;

        Ok(RepoSnapshot {
            summary,
            branches,
            remotes,
            stashes,
            graph,
            status,
        })
    }

    pub fn list_recent(&self) -> DomainResult<Vec<RecentRepository>> {
        self.config.load_recent()
    }
}
