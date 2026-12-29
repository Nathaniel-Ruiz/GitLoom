use std::path::Path;
use std::sync::Arc;

use domain::{CommandOutput, DomainResult, GitPreferences};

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
