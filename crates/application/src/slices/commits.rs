use std::path::Path;
use std::sync::Arc;

use domain::{CommandOutput, DomainError, DomainResult, ResetMode};

use crate::ports::GitCommandPort;

pub struct CommitsSlice {
    commands: Arc<dyn GitCommandPort>,
}

impl CommitsSlice {
    pub fn new(commands: Arc<dyn GitCommandPort>) -> Self {
        Self { commands }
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
