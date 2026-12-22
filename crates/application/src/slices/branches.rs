use std::path::Path;
use std::sync::Arc;

use domain::{CommandOutput, DomainError, DomainResult};

use crate::ports::GitCommandPort;

pub struct BranchesSlice {
    commands: Arc<dyn GitCommandPort>,
}

impl BranchesSlice {
    pub fn new(commands: Arc<dyn GitCommandPort>) -> Self {
        Self { commands }
    }

    pub fn create_branch(
        &self,
        repo_path: &Path,
        branch_name: &str,
        checkout: bool,
    ) -> DomainResult<CommandOutput> {
        let trimmed = branch_name.trim();
        if trimmed.is_empty() || trimmed.contains(char::is_whitespace) {
            return Err(DomainError::InvalidInput(
                "Branch name cannot be empty or contain spaces".into(),
            ));
        }
        self.commands.create_branch(repo_path, trimmed, checkout)
    }

    pub fn checkout_branch(&self, repo_path: &Path, branch_name: &str) -> DomainResult<CommandOutput> {
        let trimmed = branch_name.trim();
        if trimmed.is_empty() {
            return Err(DomainError::InvalidInput("Branch name cannot be empty".into()));
        }
        self.commands.checkout_branch(repo_path, trimmed)
    }

    pub fn merge_branch(&self, repo_path: &Path, branch_name: &str) -> DomainResult<CommandOutput> {
        let trimmed = branch_name.trim();
        if trimmed.is_empty() {
            return Err(DomainError::InvalidInput("Branch name cannot be empty".into()));
        }
        self.commands.merge_branch(repo_path, trimmed)
    }
}
