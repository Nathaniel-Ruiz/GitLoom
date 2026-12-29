use std::path::Path;
use std::sync::Arc;

use domain::{CommandOutput, DomainError, DomainResult, GitPreferences};

use crate::ports::{ConfigStorePort, GitCommandPort};

pub struct RemotesSlice {
    commands: Arc<dyn GitCommandPort>,
    config: Option<Arc<dyn ConfigStorePort>>,
}

impl RemotesSlice {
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

    fn validate_remote_name(name: &str) -> DomainResult<&str> {
        let trimmed = name.trim();
        if trimmed.is_empty() || trimmed.contains(char::is_whitespace) || trimmed.starts_with('-') {
            return Err(DomainError::InvalidInput(
                "Remote name cannot be empty, start with '-', or contain spaces".into(),
            ));
        }
        Ok(trimmed)
    }

    fn validate_remote_url(url: &str) -> DomainResult<&str> {
        let trimmed = url.trim();
        if trimmed.is_empty() || trimmed.contains(char::is_whitespace) || trimmed.starts_with('-') {
            return Err(DomainError::InvalidInput(
                "Remote URL cannot be empty, start with '-', or contain spaces".into(),
            ));
        }
        Ok(trimmed)
    }

    pub fn add_remote(
        &self,
        repo_path: &Path,
        name: &str,
        url: &str,
    ) -> DomainResult<CommandOutput> {
        let clean_name = Self::validate_remote_name(name)?;
        let clean_url = Self::validate_remote_url(url)?;
        self.commands.add_remote(repo_path, clean_name, clean_url)
    }

    pub fn set_remote_url(
        &self,
        repo_path: &Path,
        name: &str,
        url: &str,
    ) -> DomainResult<CommandOutput> {
        let clean_name = Self::validate_remote_name(name)?;
        let clean_url = Self::validate_remote_url(url)?;
        self.commands
            .set_remote_url(repo_path, clean_name, clean_url)
    }

    pub fn remove_remote(&self, repo_path: &Path, name: &str) -> DomainResult<CommandOutput> {
        let clean_name = Self::validate_remote_name(name)?;
        self.commands.remove_remote(repo_path, clean_name)
    }

    pub fn fetch(&self, repo_path: &Path) -> DomainResult<CommandOutput> {
        let prefs = self.current_preferences();
        self.commands.fetch(repo_path, prefs.auto_prune_on_fetch)
    }

    pub fn pull(&self, repo_path: &Path) -> DomainResult<CommandOutput> {
        let prefs = self.current_preferences();
        self.commands
            .pull(repo_path, prefs.pull_strategy, prefs.auto_stash)
    }

    pub fn push(&self, repo_path: &Path) -> DomainResult<CommandOutput> {
        let prefs = self.current_preferences();
        self.commands
            .push(repo_path, prefs.auto_set_upstream_on_push)
    }
}
