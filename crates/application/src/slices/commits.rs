use std::path::Path;
use std::sync::Arc;

use domain::{CommandOutput, DomainError, DomainResult, ReflogEntry, ResetMode};

use crate::ports::{GitCommandPort, GitQueryPort};

pub struct CommitsSlice {
    commands: Arc<dyn GitCommandPort>,
    queries: Option<Arc<dyn GitQueryPort>>,
}

impl CommitsSlice {
    pub fn new(commands: Arc<dyn GitCommandPort>) -> Self {
        Self {
            commands,
            queries: None,
        }
    }

    pub fn with_queries(
        commands: Arc<dyn GitCommandPort>,
        queries: Arc<dyn GitQueryPort>,
    ) -> Self {
        Self {
            commands,
            queries: Some(queries),
        }
    }

    pub fn list_reflog(&self, repo_path: &Path, limit: usize) -> DomainResult<Vec<ReflogEntry>> {
        let Some(queries) = self.queries.as_ref() else {
            return Err(DomainError::GitRead(
                "GitQueryPort is not configured on CommitsSlice".into(),
            ));
        };
        let bounded_limit = limit.clamp(1, 200);
        queries.list_reflog(repo_path, bounded_limit)
    }

    pub fn cherry_pick(&self, repo_path: &Path, oid: &str) -> DomainResult<CommandOutput> {
        let trimmed = oid.trim();
        if trimmed.is_empty() {
            return Err(DomainError::InvalidInput("Commit OID cannot be empty".into()));
        }
        self.commands.cherry_pick(repo_path, trimmed)
    }

    pub fn reset_to_commit(
        &self,
        repo_path: &Path,
        oid: &str,
        mode: ResetMode,
    ) -> DomainResult<CommandOutput> {
        let trimmed = oid.trim();
        if trimmed.is_empty() {
            return Err(DomainError::InvalidInput("Commit OID cannot be empty".into()));
        }
        self.commands.reset_to_commit(repo_path, trimmed, mode)
    }
}
