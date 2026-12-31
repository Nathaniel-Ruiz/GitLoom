use std::path::PathBuf;
use std::sync::Arc;

use application::slices::{
    activity_log::ActivityLogSlice, ai::AiSlice, branches::BranchesSlice, commits::CommitsSlice,
    conflicts::ConflictsSlice, diff::DiffSlice, graph::GraphSlice, preferences::PreferencesSlice,
    profiles::ProfilesSlice, pull_request::PullRequestSlice, remotes::RemotesSlice,
    repository::RepositorySlice, staging::StagingSlice, stash::StashSlice,
};
use application::{
    AiAssistantPort, ConfigStorePort, GitCommandPort, GitQueryPort, ProcessLogPort,
    RemoteHostingPort, RepoFilePort, SecretStorePort,
};
use infra_ai::LlamaSidecarManager;
use infra_git::{
    Git2QueryAdapter, GitCliCommandAdapter, HttpRemoteHostingAdapter, InMemoryProcessLogger,
    LocalRepoFileAdapter,
};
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
    pub pull_requests: Arc<PullRequestSlice>,
    pub activity_log: ActivityLogSlice,
    pub ai: Arc<AiSlice>,
    pub conflicts: Arc<ConflictsSlice>,
    pub ai_manager: Arc<LlamaSidecarManager>,
    pub process_logger: Arc<InMemoryProcessLogger>,
    pub raw_commands: Arc<dyn GitCommandPort>,
    pub watcher: RepoWatcherManager,
}

impl AppState {
    pub fn new(config_file: PathBuf, ai_root_dir: PathBuf) -> Self {
        let process_logger = Arc::new(InMemoryProcessLogger::new());
        let logger_port: Arc<dyn ProcessLogPort> = process_logger.clone();

        let queries: Arc<dyn GitQueryPort> = Arc::new(Git2QueryAdapter::new());
        let config: Arc<dyn ConfigStorePort> = Arc::new(JsonConfigStore::new(config_file));
        let secrets: Arc<dyn SecretStorePort> = Arc::new(KeyringSecretStore::default());
        let profiles = Arc::new(ProfilesSlice::new(config.clone(), secrets.clone()));
        let commands: Arc<dyn GitCommandPort> = Arc::new(
            GitCliCommandAdapter::with_auth_resolver(profiles.clone())
                .with_process_logger(logger_port.clone()),
        );
        let hosting: Arc<dyn RemoteHostingPort> =
            Arc::new(HttpRemoteHostingAdapter::with_process_logger(logger_port.clone()));
        let repo_files: Arc<dyn RepoFilePort> = Arc::new(LocalRepoFileAdapter::new());

        let initial_ai_tier = config.load_preferred_ai_tier().unwrap_or_default();
        let initial_ai_lang = config.load_preferred_ai_language().unwrap_or_default();
        let ai_manager = Arc::new(LlamaSidecarManager::new(
            ai_root_dir,
            initial_ai_tier,
            Some(logger_port.clone()),
        ));
        let _ = ai_manager.set_preferred_language(initial_ai_lang);
        let ai_port: Arc<dyn AiAssistantPort> = ai_manager.clone();

        let ai = Arc::new(AiSlice::with_config(
            ai_port.clone(),
            queries.clone(),
            config.clone(),
        ));
        let conflicts = Arc::new(ConflictsSlice::with_ai(
            repo_files,
            commands.clone(),
            ai_port,
        ));
        let pull_requests = Arc::new(PullRequestSlice::new(queries.clone(), config.clone()));

        Self {
            repository: RepositorySlice::new(queries.clone(), config.clone()),
            graph: GraphSlice::new(queries.clone()),
            diff: DiffSlice::new(queries.clone()),
            staging: StagingSlice::new(commands.clone()),
            branches: BranchesSlice::full(commands.clone(), queries.clone(), config.clone()),
            commits: CommitsSlice::with_queries(commands.clone(), queries.clone()),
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
            pull_requests,
            activity_log: ActivityLogSlice::new(logger_port),
            ai,
            conflicts,
            ai_manager,
            process_logger,
            raw_commands: commands,
            watcher: RepoWatcherManager::new(),
        }
    }
}
