use std::path::Path;
use std::sync::Arc;

use domain::{CommandOutput, DomainResult};

use crate::ports::GitCommandPort;

pub struct RemotesSlice {
    commands: Arc<dyn GitCommandPort>,
}

impl RemotesSlice {
    pub fn new(commands: Arc<dyn GitCommandPort>) -> Self {
        Self { commands }
    }

    pub fn fetch(&self, repo_path: &Path) -> DomainResult<CommandOutput> {
        self.commands.fetch(repo_path)
    }

    pub fn pull(&self, repo_path: &Path) -> DomainResult<CommandOutput> {
        self.commands.pull(repo_path)
    }

    pub fn push(&self, repo_path: &Path) -> DomainResult<CommandOutput> {
        self.commands.push(repo_path)
    }
}
