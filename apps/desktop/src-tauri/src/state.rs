use std::path::PathBuf;
use std::sync::Arc;

use application::slices::{
    branches::BranchesSlice, commits::CommitsSlice, diff::DiffSlice, graph::GraphSlice,
    remotes::RemotesSlice, repository::RepositorySlice, staging::StagingSlice, stash::StashSlice,
};
use application::{ConfigStorePort, GitCommandPort, GitQueryPort};
use infra_git::{Git2QueryAdapter, GitCliCommandAdapter};
use infra_storage::JsonConfigStore;

use crate::watcher::RepoWatcherManager;

/// Composition Root: wires concrete Hexagonal adapters into application vertical slices.
pub struct AppState {
    pub repository: RepositorySlice,
    pub graph: GraphSlice,
    pub diff: DiffSlice,
    pub staging: StagingSlice,
    pub branches: BranchesSlice,
    pub commits: CommitsSlice,
    pub stash: StashSlice,
    pub remotes: RemotesSlice,
    pub watcher: RepoWatcherManager,
}

impl AppState {
    pub fn new(config_file: PathBuf) -> Self {
        let queries: Arc<dyn GitQueryPort> = Arc::new(Git2QueryAdapter::new());
        let commands: Arc<dyn GitCommandPort> = Arc::new(GitCliCommandAdapter::new());
        let config: Arc<dyn ConfigStorePort> = Arc::new(JsonConfigStore::new(config_file));

        Self {
            repository: RepositorySlice::new(queries.clone(), config),
            graph: GraphSlice::new(queries.clone()),
            diff: DiffSlice::new(queries),
            staging: StagingSlice::new(commands.clone()),
            branches: BranchesSlice::new(commands.clone()),
            commits: CommitsSlice::new(commands.clone()),
            stash: StashSlice::new(commands.clone()),
            remotes: RemotesSlice::new(commands),
            watcher: RepoWatcherManager::new(),
        }
    }
}
