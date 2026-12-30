use std::sync::Arc;

use domain::{DomainError, DomainResult, GitPreferences};

use crate::ports::ConfigStorePort;

pub struct PreferencesSlice {
    config: Arc<dyn ConfigStorePort>,
}

impl PreferencesSlice {
    pub fn new(config: Arc<dyn ConfigStorePort>) -> Self {
        Self { config }
    }

    pub fn get_preferences(&self) -> DomainResult<GitPreferences> {
        self.config.load_preferences()
    }

    pub fn save_preferences(&self, mut preferences: GitPreferences) -> DomainResult<GitPreferences> {
        let trimmed = preferences.default_branch_name.trim().to_string();
        if trimmed.is_empty() || trimmed.contains(char::is_whitespace) {
            return Err(DomainError::InvalidInput(
                "Default branch name cannot be empty or contain spaces".into(),
            ));
        }
        preferences.default_branch_name = trimmed;
        self.config.save_preferences(preferences)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use domain::{GitProfile, MergeStrategy, PullStrategy, RecentRepository};
    use std::path::Path;
    use std::sync::Mutex;

    #[derive(Default)]
    struct MemConfig {
        prefs: Mutex<GitPreferences>,
    }

    impl ConfigStorePort for MemConfig {
        fn load_recent(&self) -> DomainResult<Vec<RecentRepository>> {
            Ok(vec![])
        }
        fn record_recent(&self, _path: &Path, _name: &str) -> DomainResult<Vec<RecentRepository>> {
            Ok(vec![])
        }
        fn list_profiles(&self) -> DomainResult<Vec<GitProfile>> {
            Ok(vec![])
        }
        fn save_profile(&self, _profile: GitProfile) -> DomainResult<Vec<GitProfile>> {
            Ok(vec![])
        }
        fn delete_profile(&self, _profile_id: &str) -> DomainResult<Vec<GitProfile>> {
            Ok(vec![])
        }
        fn get_repo_profile(&self, _repo_path: &Path) -> DomainResult<Option<String>> {
            Ok(None)
        }
        fn set_repo_profile(&self, _repo_path: &Path, _profile_id: Option<&str>) -> DomainResult<()> {
            Ok(())
        }
        fn load_preferences(&self) -> DomainResult<GitPreferences> {
            Ok(self.prefs.lock().unwrap().clone())
        }
        fn save_preferences(&self, preferences: GitPreferences) -> DomainResult<GitPreferences> {
            *self.prefs.lock().unwrap() = preferences.clone();
            Ok(preferences)
        }
    }

    #[test]
    fn validates_and_persists_git_preferences() {
        let slice = PreferencesSlice::new(Arc::new(MemConfig::default()));
        assert_eq!(slice.get_preferences().unwrap().default_branch_name, "main");

        let invalid = GitPreferences {
            default_branch_name: "invalid branch".into(),
            ..GitPreferences::default()
        };
        assert!(slice.save_preferences(invalid).is_err());

        let updated = slice
            .save_preferences(GitPreferences {
                default_branch_name: "  develop  ".into(),
                pull_strategy: PullStrategy::Rebase,
                merge_strategy: MergeStrategy::NoFastForward,
                auto_prune_on_fetch: false,
                auto_set_upstream_on_push: true,
                auto_stash: true,
                protect_main_branch: true,
            })
            .unwrap();
        assert_eq!(updated.default_branch_name, "develop");
        assert_eq!(updated.pull_strategy, PullStrategy::Rebase);
        assert_eq!(updated.merge_strategy, MergeStrategy::NoFastForward);
        assert!(updated.protect_main_branch);
    }
}
