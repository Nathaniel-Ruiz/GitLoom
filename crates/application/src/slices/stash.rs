use std::path::Path;
use std::sync::Arc;

use domain::{CommandOutput, DomainResult};

use crate::ports::GitCommandPort;

pub struct StashSlice {
    commands: Arc<dyn GitCommandPort>,
}

impl StashSlice {
    pub fn new(commands: Arc<dyn GitCommandPort>) -> Self {
        Self { commands }
    }

    pub fn save(
        &self,
        repo_path: &Path,
        message: Option<&str>,
        include_untracked: bool,
    ) -> DomainResult<CommandOutput> {
        let cleaned = message.map(str::trim).filter(|m| !m.is_empty());
        self.commands
            .stash_save(repo_path, cleaned, include_untracked)
    }

    pub fn apply(&self, repo_path: &Path, index: usize) -> DomainResult<CommandOutput> {
        self.commands.stash_apply(repo_path, index)
    }

    pub fn pop(&self, repo_path: &Path, index: usize) -> DomainResult<CommandOutput> {
        self.commands.stash_pop(repo_path, index)
    }

    pub fn drop(&self, repo_path: &Path, index: usize) -> DomainResult<CommandOutput> {
        self.commands.stash_drop(repo_path, index)
    }
}
