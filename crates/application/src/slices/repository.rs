use std::path::Path;
use std::sync::Arc;

use domain::{
    BranchInfo, CommitGraph, DomainResult, RecentRepository, RepoSummary, StashEntry,
    WorkingTreeStatus, build_commit_graph,
};
use serde::Serialize;

use crate::ports::{ConfigStorePort, GitQueryPort};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoSnapshot {
    pub summary: RepoSummary,
    pub branches: Vec<BranchInfo>,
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

    pub fn open_and_snapshot(&self, repo_path: &Path, limit: usize) -> DomainResult<RepoSnapshot> {
        let summary = self.queries.open_summary(repo_path)?;
        let _ = self.config.record_recent(Path::new(&summary.path), &summary.name);
        self.snapshot(Path::new(&summary.path), limit)
    }

    pub fn snapshot(&self, repo_path: &Path, limit: usize) -> DomainResult<RepoSnapshot> {
        let effective_limit = limit.clamp(1, 2000);
        let summary = self.queries.open_summary(repo_path)?;
        let branches = self.queries.list_branches(repo_path)?;
        let stashes = self.queries.list_stashes(repo_path)?;
        let commits = self.queries.list_commits(repo_path, effective_limit)?;
        let graph = build_commit_graph(commits);
        let status = self.queries.working_status(repo_path)?;

        Ok(RepoSnapshot {
            summary,
            branches,
            stashes,
            graph,
            status,
        })
    }

    pub fn list_recent(&self) -> DomainResult<Vec<RecentRepository>> {
        self.config.load_recent()
    }
}
