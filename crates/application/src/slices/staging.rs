use std::path::Path;
use std::sync::Arc;

use domain::{CommandOutput, DomainError, DomainResult};

use crate::ports::GitCommandPort;

pub struct StagingSlice {
    commands: Arc<dyn GitCommandPort>,
}

impl StagingSlice {
    pub fn new(commands: Arc<dyn GitCommandPort>) -> Self {
        Self { commands }
    }

    pub fn stage_file(&self, repo_path: &Path, file_path: &str) -> DomainResult<()> {
        self.commands.stage_file(repo_path, file_path)
    }

    pub fn unstage_file(&self, repo_path: &Path, file_path: &str) -> DomainResult<()> {
        self.commands.unstage_file(repo_path, file_path)
    }

    pub fn stage_all(&self, repo_path: &Path) -> DomainResult<()> {
        self.commands.stage_all(repo_path)
    }

    pub fn unstage_all(&self, repo_path: &Path) -> DomainResult<()> {
        self.commands.unstage_all(repo_path)
    }

    pub fn discard_file(
        &self,
        repo_path: &Path,
        file_path: &str,
        untracked: bool,
    ) -> DomainResult<()> {
        self.commands.discard_file(repo_path, file_path, untracked)
    }

    pub fn commit(&self, repo_path: &Path, message: &str) -> DomainResult<CommandOutput> {
        let trimmed = message.trim();
        if trimmed.is_empty() {
            return Err(DomainError::InvalidInput(
                "Commit message cannot be empty".into(),
            ));
        }
        self.commands.commit(repo_path, trimmed)
    }
}
