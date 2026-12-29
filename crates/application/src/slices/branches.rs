use std::path::Path;
use std::sync::Arc;

use domain::{CommandOutput, DomainError, DomainResult, GitPreferences, MergeStrategy};

use crate::ports::{ConfigStorePort, GitCommandPort};

pub struct BranchesSlice {
    commands: Arc<dyn GitCommandPort>,
    config: Option<Arc<dyn ConfigStorePort>>,
}

impl BranchesSlice {
    pub fn new(commands: Arc<dyn GitCommandPort>) -> Self {
        Self {
            commands,
            config: None,
        }
    }

    pub fn with_config(
        commands: Arc<dyn GitCommandPort>,
        config: Arc<dyn ConfigStorePort>,
    ) -> Self {
        Self {
            commands,
            config: Some(config),
        }
    }

    fn current_preferences(&self) -> GitPreferences {
        self.config
            .as_ref()
            .and_then(|cfg| cfg.load_preferences().ok())
            .unwrap_or_default()
    }

    pub fn create_branch(
        &self,
        repo_path: &Path,
        branch_name: &str,
        checkout: bool,
        start_point: Option<&str>,
    ) -> DomainResult<CommandOutput> {
        let trimmed = branch_name.trim();
        if trimmed.is_empty() || trimmed.contains(char::is_whitespace) {
            return Err(DomainError::InvalidInput(
                "Branch name cannot be empty or contain spaces".into(),
            ));
        }
        let cleaned_start = start_point.map(str::trim).filter(|s| !s.is_empty());
        self.commands
            .create_branch(repo_path, trimmed, checkout, cleaned_start)
    }

    pub fn checkout_branch(&self, repo_path: &Path, branch_name: &str) -> DomainResult<CommandOutput> {
        let trimmed = branch_name.trim();
        if trimmed.is_empty() {
            return Err(DomainError::InvalidInput("Branch name cannot be empty".into()));
        }
        self.commands.checkout_branch(repo_path, trimmed)
    }

    pub fn merge_branch(&self, repo_path: &Path, branch_name: &str) -> DomainResult<CommandOutput> {
        let strategy = self.current_preferences().merge_strategy;
        self.merge_branch_with_strategy(repo_path, branch_name, strategy)
    }

    pub fn merge_branch_with_strategy(
        &self,
        repo_path: &Path,
        branch_name: &str,
        strategy: MergeStrategy,
    ) -> DomainResult<CommandOutput> {
        let trimmed = branch_name.trim();
        if trimmed.is_empty() {
            return Err(DomainError::InvalidInput("Branch name cannot be empty".into()));
        }
        self.commands.merge_branch(repo_path, trimmed, strategy)
    }

    pub fn rebase_branch(&self, repo_path: &Path, onto_branch: &str) -> DomainResult<CommandOutput> {
        let trimmed = onto_branch.trim();
        if trimmed.is_empty() {
            return Err(DomainError::InvalidInput(
                "Target rebase branch cannot be empty".into(),
            ));
        }
        let auto_stash = self.current_preferences().auto_stash;
        self.commands.rebase_branch(repo_path, trimmed, auto_stash)
    }
}
