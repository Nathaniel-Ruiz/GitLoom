use std::path::PathBuf;
use std::sync::Arc;

use application::slices::{
    branches::BranchesSlice, commits::CommitsSlice, diff::DiffSlice, graph::GraphSlice,
    preferences::PreferencesSlice, profiles::ProfilesSlice, remotes::RemotesSlice,
    repository::RepositorySlice, staging::StagingSlice, stash::StashSlice,
};
use application::{
    ConfigStorePort, GitCommandPort, GitQueryPort, RemoteHostingPort, SecretStorePort,
};
use infra_git::{Git2QueryAdapter, GitCliCommandAdapter, HttpRemoteHostingAdapter};
use infra_storage::{JsonConfigStore, KeyringSecretStore};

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
    pub profiles: Arc<ProfilesSlice>,
    pub preferences: PreferencesSlice,
    pub raw_commands: Arc<dyn GitCommandPort>,
    pub watcher: RepoWatcherManager,
}

impl AppState {
    pub fn new(config_file: PathBuf) -> Self {
        let queries: Arc<dyn GitQueryPort> = Arc::new(Git2QueryAdapter::new());
        let config: Arc<dyn ConfigStorePort> = Arc::new(JsonConfigStore::new(config_file));
        let secrets: Arc<dyn SecretStorePort> = Arc::new(KeyringSecretStore::default());
        let profiles = Arc::new(ProfilesSlice::new(config.clone(), secrets.clone()));
        let commands: Arc<dyn GitCommandPort> =
            Arc::new(GitCliCommandAdapter::with_auth_resolver(profiles.clone()));
        let hosting: Arc<dyn RemoteHostingPort> = Arc::new(HttpRemoteHostingAdapter::new());

        Self {
            repository: RepositorySlice::new(queries.clone(), config.clone()),
            graph: GraphSlice::new(queries.clone()),
            diff: DiffSlice::new(queries.clone()),
            staging: StagingSlice::new(commands.clone()),
            branches: BranchesSlice::with_config(commands.clone(), config.clone()),
            commits: CommitsSlice::new(commands.clone()),
            stash: StashSlice::new(commands.clone()),
            remotes: RemotesSlice::full(
                queries,
                commands.clone(),
                config.clone(),
                profiles.clone(),
                secrets,
                hosting,
            ),
            profiles,
            preferences: PreferencesSlice::new(config),
            raw_commands: commands,
            watcher: RepoWatcherManager::new(),
        }
    }
}
