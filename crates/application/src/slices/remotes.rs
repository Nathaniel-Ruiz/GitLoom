use std::path::Path;
use std::sync::Arc;

use domain::{
    CommandOutput, CreateRemoteRepoRequest, CreatedRemoteRepo, DomainError, DomainResult,
    GitPreferences,
};

use crate::ports::{
    ConfigStorePort, GitCommandPort, GitQueryPort, RemoteHostingPort, SecretStorePort,
};
use crate::slices::profiles::ProfilesSlice;

pub struct RemotesSlice {
    commands: Arc<dyn GitCommandPort>,
    config: Option<Arc<dyn ConfigStorePort>>,
    queries: Option<Arc<dyn GitQueryPort>>,
    profiles: Option<Arc<ProfilesSlice>>,
    secrets: Option<Arc<dyn SecretStorePort>>,
    hosting: Option<Arc<dyn RemoteHostingPort>>,
}

impl RemotesSlice {
    pub fn new(commands: Arc<dyn GitCommandPort>) -> Self {
        Self {
            commands,
            config: None,
            queries: None,
            profiles: None,
            secrets: None,
            hosting: None,
        }
    }

    pub fn with_config(
        commands: Arc<dyn GitCommandPort>,
        config: Arc<dyn ConfigStorePort>,
    ) -> Self {
        Self {
            commands,
            config: Some(config),
            queries: None,
            profiles: None,
            secrets: None,
            hosting: None,
        }
    }

    pub fn full(
        queries: Arc<dyn GitQueryPort>,
        commands: Arc<dyn GitCommandPort>,
        config: Arc<dyn ConfigStorePort>,
        profiles: Arc<ProfilesSlice>,
        secrets: Arc<dyn SecretStorePort>,
        hosting: Arc<dyn RemoteHostingPort>,
    ) -> Self {
        Self {
            commands,
            config: Some(config),
            queries: Some(queries),
            profiles: Some(profiles),
            secrets: Some(secrets),
            hosting: Some(hosting),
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

    fn upsert_remote(&self, repo_path: &Path, name: &str, url: &str) -> DomainResult<()> {
        let exists = self
            .queries
            .as_ref()
            .and_then(|q| q.list_remotes(repo_path).ok())
            .map(|list| list.iter().any(|r| r.name == name))
            .unwrap_or(false);

        if exists {
            self.commands.set_remote_url(repo_path, name, url)?;
        } else if self.commands.add_remote(repo_path, name, url).is_err() {
            self.commands.set_remote_url(repo_path, name, url)?;
        }
        Ok(())
    }

    fn repo_has_commits(&self, repo_path: &Path) -> bool {
        self.queries
            .as_ref()
            .and_then(|q| q.open_summary(repo_path).ok())
            .map(|s| s.head_oid.is_some())
            .unwrap_or(true)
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

    /// Client / manual flow: connects an existing remote URL (e.g. `origin`), optionally binds a profile,
    /// and pushes `HEAD` with `-u` if the repository already has at least one commit.
    pub fn publish_to_existing_url(
        &self,
        repo_path: &Path,
        remote_name: &str,
        remote_url: &str,
        profile_id: Option<&str>,
    ) -> DomainResult<CreatedRemoteRepo> {
        let clean_name = Self::validate_remote_name(remote_name)?;
        let clean_url = Self::validate_remote_url(remote_url)?;

        if let (Some(profiles), Some(pid)) = (
            self.profiles.as_ref(),
            profile_id.map(str::trim).filter(|s| !s.is_empty()),
        ) {
            profiles.assign_repo_profile_and_sync(repo_path, Some(pid), &*self.commands)?;
        }

        self.upsert_remote(repo_path, clean_name, clean_url)?;

        let pushed = if self.repo_has_commits(repo_path) {
            self.commands.push_to_remote(repo_path, clean_name)?;
            true
        } else {
            false
        };

        Ok(CreatedRemoteRepo {
            remote_name: clean_name.to_string(),
            web_url: String::new(),
            ssh_url: if clean_url.starts_with("git@") || clean_url.starts_with("ssh://") {
                clean_url.to_string()
            } else {
                String::new()
            },
            https_url: if clean_url.starts_with("http://") || clean_url.starts_with("https://") {
                clean_url.to_string()
            } else {
                String::new()
            },
            selected_remote_url: clean_url.to_string(),
            pushed,
        })
    }

    /// Personal / 1-click API flow: creates a new repository on GitHub, GitLab (cloud or self-hosted),
    /// or Bitbucket using the profile's OS Keychain token, configures `origin`, and pushes `HEAD`.
    pub fn create_and_publish_repo(
        &self,
        repo_path: &Path,
        mut request: CreateRemoteRepoRequest,
        token_override: Option<&str>,
    ) -> DomainResult<CreatedRemoteRepo> {
        request.profile_id = request.profile_id.trim().to_string();
        request.name = request.name.trim().to_string();
        request.description = request
            .description
            .map(|d| d.trim().to_string())
            .filter(|d| !d.is_empty());

        if request.profile_id.is_empty() {
            return Err(DomainError::InvalidInput(
                "Select a Git Profile to create the remote repository".into(),
            ));
        }
        if request.name.is_empty() || request.name.contains(char::is_whitespace) {
            return Err(DomainError::InvalidInput(
                "Repository name cannot be empty or contain spaces".into(),
            ));
        }

        let profiles = self.profiles.as_ref().ok_or_else(|| {
            DomainError::InvalidInput("ProfilesSlice is not wired in RemotesSlice".into())
        })?;
        let secrets = self.secrets.as_ref().ok_or_else(|| {
            DomainError::InvalidInput("SecretStorePort is not wired in RemotesSlice".into())
        })?;
        let hosting = self.hosting.as_ref().ok_or_else(|| {
            DomainError::InvalidInput("RemoteHostingPort is not wired in RemotesSlice".into())
        })?;

        let profile = profiles
            .list_profiles()?
            .into_iter()
            .find(|p| p.id == request.profile_id)
            .ok_or_else(|| {
                DomainError::InvalidInput(format!("Profile '{}' not found", request.profile_id))
            })?;

        let token = if let Some(override_tok) = token_override.map(str::trim).filter(|t| !t.is_empty()) {
            secrets.set_token(&profile.id, override_tok)?;
            override_tok.to_string()
        } else {
            secrets.get_token(&profile.id)?.ok_or_else(|| {
                DomainError::InvalidInput(format!(
                    "No API App Token is stored in OS Keychain for profile '{}'. Provide an App Token / PAT with repo scope.",
                    profile.name
                ))
            })?
        };

        profiles.assign_repo_profile_and_sync(repo_path, Some(&profile.id), &*self.commands)?;

        let mut created = hosting.create_repository(&profile, &token, &request)?;
        self.upsert_remote(repo_path, &created.remote_name, &created.selected_remote_url)?;

        created.pushed = if self.repo_has_commits(repo_path) {
            self.commands
                .push_to_remote(repo_path, &created.remote_name)?;
            true
        } else {
            false
        };

        Ok(created)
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
