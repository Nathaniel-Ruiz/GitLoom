use std::path::Path;
use std::sync::Arc;

use domain::{CommitGraph, DomainResult, build_commit_graph};

use crate::ports::GitQueryPort;

pub struct GraphSlice {
    queries: Arc<dyn GitQueryPort>,
}

impl GraphSlice {
    pub fn new(queries: Arc<dyn GitQueryPort>) -> Self {
        Self { queries }
    }

    pub fn get_commit_graph(&self, repo_path: &Path, limit: usize) -> DomainResult<CommitGraph> {
        let effective_limit = limit.clamp(1, 2000);
        let commits = self.queries.list_commits(repo_path, effective_limit)?;
        Ok(build_commit_graph(commits))
    }
}
