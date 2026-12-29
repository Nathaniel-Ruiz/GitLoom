use std::path::Path;
use std::sync::Arc;

use domain::{
    DomainError, DomainResult, GitExecutionAuth, GitProfile, ProfileAuthMode,
};

use crate::ports::{AuthResolverPort, ConfigStorePort, GitCommandPort, SecretStorePort};

pub struct ProfilesSlice {
    config: Arc<dyn ConfigStorePort>,
    secrets: Arc<dyn SecretStorePort>,
}

impl ProfilesSlice {
    pub fn new(config: Arc<dyn ConfigStorePort>, secrets: Arc<dyn SecretStorePort>) -> Self {
        Self { config, secrets }
    }

    pub fn list_profiles(&self) -> DomainResult<Vec<GitProfile>> {
        self.config.list_profiles()
    }

    pub fn save_profile(
        &self,
        mut profile: GitProfile,
        raw_token: Option<&str>,
    ) -> DomainResult<Vec<GitProfile>> {
        profile.id = profile.id.trim().to_string();
        profile.name = profile.name.trim().to_string();
        profile.git_name = profile.git_name.trim().to_string();
        profile.git_email = profile.git_email.trim().to_string();
        profile.provider_host = profile
            .provider_host
            .map(|h| h.trim().to_string())
            .filter(|h| !h.is_empty());

        if profile.id.is_empty() {
            return Err(DomainError::InvalidInput("Profile ID cannot be empty".into()));
        }
        if profile.name.is_empty() {
            return Err(DomainError::InvalidInput("Profile name cannot be empty".into()));
        }
        if profile.git_name.is_empty() {
            return Err(DomainError::InvalidInput(
                "Git author name (user.name) cannot be empty".into(),
            ));
        }
        if profile.git_email.is_empty() || !profile.git_email.contains('@') {
            return Err(DomainError::InvalidInput(
                "Git author email (user.email) must be a valid email".into(),
            ));
        }

        match &mut profile.auth_mode {
            ProfileAuthMode::System => {
                let _ = self.secrets.delete_token(&profile.id);
            }
            ProfileAuthMode::SshKey { key_path } => {
                *key_path = key_path.trim().to_string();
                if key_path.is_empty() {
                    return Err(DomainError::InvalidInput(
                        "SSH key path cannot be empty for SSH authentication".into(),
                    ));
                }
                if let Some(tok) = raw_token.map(str::trim).filter(|t| !t.is_empty()) {
                    self.secrets.set_token(&profile.id, tok)?;
                }
            }
            ProfileAuthMode::HttpsToken { username } => {
                *username = username.trim().to_string();
                if username.is_empty() {
                    return Err(DomainError::InvalidInput(
                        "Username cannot be empty for HTTPS token authentication".into(),
                    ));
                }
                if let Some(tok) = raw_token.map(str::trim).filter(|t| !t.is_empty()) {
                    self.secrets.set_token(&profile.id, tok)?;
                } else if self.secrets.get_token(&profile.id)?.is_none() {
                    return Err(DomainError::InvalidInput(
                        "An App Token / PAT is required when creating an HTTPS Token profile"
                            .into(),
                    ));
                }
            }
        }

        self.config.save_profile(profile)
    }

    pub fn delete_profile(&self, profile_id: &str) -> DomainResult<Vec<GitProfile>> {
        let trimmed = profile_id.trim();
        if trimmed.is_empty() {
            return Err(DomainError::InvalidInput("Profile ID cannot be empty".into()));
        }
        let _ = self.secrets.delete_token(trimmed);
        self.config.delete_profile(trimmed)
    }

    pub fn has_stored_token(&self, profile_id: &str) -> DomainResult<bool> {
        Ok(self.secrets.get_token(profile_id.trim())?.is_some())
    }

    pub fn active_profile_for_repo(&self, repo_path: &Path) -> DomainResult<Option<GitProfile>> {
        let Some(profile_id) = self.config.get_repo_profile(repo_path)? else {
            return Ok(None);
        };
        let profiles = self.config.list_profiles()?;
        Ok(profiles.into_iter().find(|p| p.id == profile_id))
    }

    pub fn assign_repo_profile(
        &self,
        repo_path: &Path,
        profile_id: Option<&str>,
    ) -> DomainResult<Option<GitProfile>> {
        let cleaned = profile_id.map(str::trim).filter(|id| !id.is_empty());
        if let Some(target_id) = cleaned {
            let profiles = self.config.list_profiles()?;
            let Some(found) = profiles.into_iter().find(|p| p.id == target_id) else {
                return Err(DomainError::InvalidInput(format!(
                    "Profile '{target_id}' does not exist"
                )));
            };
            self.config.set_repo_profile(repo_path, Some(target_id))?;
            Ok(Some(found))
        } else {
            self.config.set_repo_profile(repo_path, None)?;
            Ok(None)
        }
    }

    pub fn resolve_execution_auth(
        &self,
        repo_path: &Path,
    ) -> DomainResult<Option<GitExecutionAuth>> {
        let Some(profile) = self.active_profile_for_repo(repo_path)? else {
            return Ok(None);
        };

        let (ssh_key_path, https_credentials) = match profile.auth_mode {
            ProfileAuthMode::System => (None, None),
            ProfileAuthMode::SshKey { key_path } => (Some(key_path), None),
            ProfileAuthMode::HttpsToken { username } => {
                let creds = self
                    .secrets
                    .get_token(&profile.id)?
                    .map(|tok| (username, tok));
                (None, creds)
            }
        };

        Ok(Some(GitExecutionAuth {
            git_name: profile.git_name,
            git_email: profile.git_email,
            ssh_key_path,
            https_credentials,
        }))
    }

    pub fn assign_repo_profile_and_sync(
        &self,
        repo_path: &Path,
        profile_id: Option<&str>,
        commands: &dyn GitCommandPort,
    ) -> DomainResult<Option<GitProfile>> {
        let assigned = self.assign_repo_profile(repo_path, profile_id)?;
        if let Some(ref profile) = assigned {
            commands.apply_local_identity(repo_path, &profile.git_name, &profile.git_email)?;
        }
        Ok(assigned)
    }
}

impl AuthResolverPort for ProfilesSlice {
    fn resolve_auth(&self, repo_path: &Path) -> DomainResult<Option<GitExecutionAuth>> {
        self.resolve_execution_auth(repo_path)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use domain::{GitProvider, RecentRepository};
    use std::collections::HashMap;
    use std::sync::Mutex;

    #[derive(Default)]
    struct MockConfigStore {
        profiles: Mutex<Vec<GitProfile>>,
        repo_map: Mutex<HashMap<String, String>>,
    }

    impl ConfigStorePort for MockConfigStore {
        fn load_recent(&self) -> DomainResult<Vec<RecentRepository>> {
            Ok(vec![])
        }
        fn record_recent(&self, _path: &Path, _name: &str) -> DomainResult<Vec<RecentRepository>> {
            Ok(vec![])
        }
        fn list_profiles(&self) -> DomainResult<Vec<GitProfile>> {
            Ok(self.profiles.lock().unwrap().clone())
        }
        fn save_profile(&self, profile: GitProfile) -> DomainResult<Vec<GitProfile>> {
            let mut guard = self.profiles.lock().unwrap();
            if let Some(existing) = guard.iter_mut().find(|p| p.id == profile.id) {
                *existing = profile;
            } else {
                guard.push(profile);
            }
            Ok(guard.clone())
        }
        fn delete_profile(&self, profile_id: &str) -> DomainResult<Vec<GitProfile>> {
            let mut guard = self.profiles.lock().unwrap();
            guard.retain(|p| p.id != profile_id);
            self.repo_map
                .lock()
                .unwrap()
                .retain(|_, v| v != profile_id);
            Ok(guard.clone())
        }
        fn get_repo_profile(&self, repo_path: &Path) -> DomainResult<Option<String>> {
            Ok(self
                .repo_map
                .lock()
                .unwrap()
                .get(&repo_path.to_string_lossy().to_string())
                .cloned())
        }
        fn set_repo_profile(&self, repo_path: &Path, profile_id: Option<&str>) -> DomainResult<()> {
            let mut map = self.repo_map.lock().unwrap();
            let key = repo_path.to_string_lossy().to_string();
            if let Some(id) = profile_id {
                map.insert(key, id.to_string());
            } else {
                map.remove(&key);
            }
            Ok(())
        }
    }

    #[derive(Default)]
    struct MockSecretStore {
        tokens: Mutex<HashMap<String, String>>,
    }

    impl SecretStorePort for MockSecretStore {
        fn set_token(&self, profile_id: &str, token: &str) -> DomainResult<()> {
            self.tokens
                .lock()
                .unwrap()
                .insert(profile_id.to_string(), token.to_string());
            Ok(())
        }
        fn get_token(&self, profile_id: &str) -> DomainResult<Option<String>> {
            Ok(self.tokens.lock().unwrap().get(profile_id).cloned())
        }
        fn delete_token(&self, profile_id: &str) -> DomainResult<()> {
            self.tokens.lock().unwrap().remove(profile_id);
            Ok(())
        }
    }

    #[test]
    fn saves_https_profile_token_in_secret_store_and_resolves_auth() {
        let config = Arc::new(MockConfigStore::default());
        let secrets = Arc::new(MockSecretStore::default());
        let slice = ProfilesSlice::new(config, secrets.clone());

        let profile = GitProfile {
            id: "work".into(),
            name: "Work GitLab".into(),
            color: "#38bdf8".into(),
            provider: GitProvider::GitLab,
            provider_host: Some("gitlab.company.internal".into()),
            git_name: "Nathaniel Work".into(),
            git_email: "nathaniel@company.com".into(),
            auth_mode: ProfileAuthMode::HttpsToken {
                username: "oauth2".into(),
            },
        };

        slice.save_profile(profile, Some("glpat-secret-123")).unwrap();
        assert!(slice.has_stored_token("work").unwrap());

        let repo = Path::new("/tmp/company-repo");
        slice.assign_repo_profile(repo, Some("work")).unwrap();

        let auth = slice.resolve_execution_auth(repo).unwrap().unwrap();
        assert_eq!(auth.git_name, "Nathaniel Work");
        assert_eq!(auth.git_email, "nathaniel@company.com");
        assert_eq!(
            auth.https_credentials,
            Some(("oauth2".into(), "glpat-secret-123".into()))
        );

        // Deleting profile wipes token from SecretStore and unbinds repo.
        slice.delete_profile("work").unwrap();
        assert!(!slice.has_stored_token("work").unwrap());
        assert!(slice.resolve_execution_auth(repo).unwrap().is_none());
    }

    #[test]
    fn rejects_invalid_email_or_missing_initial_https_token() {
        let slice = ProfilesSlice::new(
            Arc::new(MockConfigStore::default()),
            Arc::new(MockSecretStore::default()),
        );

        let bad_email = GitProfile {
            id: "p1".into(),
            name: "Personal".into(),
            color: "#22c55e".into(),
            provider: GitProvider::GitHub,
            provider_host: None,
            git_name: "Dev".into(),
            git_email: "not-an-email".into(),
            auth_mode: ProfileAuthMode::System,
        };
        assert!(slice.save_profile(bad_email, None).is_err());

        let missing_token = GitProfile {
            id: "p2".into(),
            name: "Token Missing".into(),
            color: "#22c55e".into(),
            provider: GitProvider::GitHub,
            provider_host: None,
            git_name: "Dev".into(),
            git_email: "dev@example.com".into(),
            auth_mode: ProfileAuthMode::HttpsToken {
                username: "git".into(),
            },
        };
        assert!(slice.save_profile(missing_token, None).is_err());
    }
}
