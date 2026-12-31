use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use application::ConfigStorePort;
use domain::{
    AiModelTier, AiOutputLanguage, DomainError, DomainResult, GitPreferences, GitProfile,
    PrTemplate, RecentRepository,
};
use serde::{Deserialize, Serialize};

const MAX_RECENT: usize = 12;

#[derive(Debug, Default, Serialize, Deserialize)]
struct StoredConfig {
    #[serde(default)]
    recent_repositories: Vec<RecentRepository>,
    #[serde(default)]
    profiles: Vec<GitProfile>,
    #[serde(default)]
    repo_profiles: HashMap<String, String>,
    #[serde(default)]
    preferences: GitPreferences,
    #[serde(default)]
    preferred_ai_tier: AiModelTier,
    #[serde(default)]
    preferred_ai_language: AiOutputLanguage,
    #[serde(default)]
    custom_pr_templates: Vec<PrTemplate>,
}

pub struct JsonConfigStore {
    file_path: PathBuf,
    lock: Mutex<()>,
}

impl JsonConfigStore {
    pub fn new(file_path: PathBuf) -> Self {
        Self {
            file_path,
            lock: Mutex::new(()),
        }
    }

    fn normalize_repo_key(repo_path: &Path) -> String {
        repo_path
            .canonicalize()
            .unwrap_or_else(|_| repo_path.to_path_buf())
            .to_string_lossy()
            .to_string()
    }

    fn read_unlocked(&self) -> DomainResult<StoredConfig> {
        if !self.file_path.exists() {
            return Ok(StoredConfig::default());
        }
        let raw = fs::read_to_string(&self.file_path)
            .map_err(|e| DomainError::Storage(e.to_string()))?;
        serde_json::from_str(&raw).map_err(|e| DomainError::Storage(e.to_string()))
    }

    fn write_unlocked(&self, config: &StoredConfig) -> DomainResult<()> {
        if let Some(parent) = self.file_path.parent() {
            fs::create_dir_all(parent).map_err(|e| DomainError::Storage(e.to_string()))?;
        }
        let raw =
            serde_json::to_string_pretty(config).map_err(|e| DomainError::Storage(e.to_string()))?;
        fs::write(&self.file_path, raw).map_err(|e| DomainError::Storage(e.to_string()))
    }
}

impl ConfigStorePort for JsonConfigStore {
    fn load_recent(&self) -> DomainResult<Vec<RecentRepository>> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let mut config = self.read_unlocked()?;
        config
            .recent_repositories
            .sort_by_key(|r| -r.last_opened_epoch);
        Ok(config.recent_repositories)
    }

    fn record_recent(&self, path: &Path, name: &str) -> DomainResult<Vec<RecentRepository>> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let mut config = self.read_unlocked().unwrap_or_default();
        let path_str = Self::normalize_repo_key(path);
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);

        config.recent_repositories.retain(|r| r.path != path_str);
        config.recent_repositories.insert(
            0,
            RecentRepository {
                path: path_str,
                name: name.to_string(),
                last_opened_epoch: now,
            },
        );
        config.recent_repositories.truncate(MAX_RECENT);
        self.write_unlocked(&config)?;
        Ok(config.recent_repositories)
    }

    fn list_profiles(&self) -> DomainResult<Vec<GitProfile>> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let config = self.read_unlocked()?;
        Ok(config.profiles)
    }

    fn save_profile(&self, profile: GitProfile) -> DomainResult<Vec<GitProfile>> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let mut config = self.read_unlocked().unwrap_or_default();
        if let Some(existing) = config.profiles.iter_mut().find(|p| p.id == profile.id) {
            *existing = profile;
        } else {
            config.profiles.push(profile);
        }
        self.write_unlocked(&config)?;
        Ok(config.profiles)
    }

    fn delete_profile(&self, profile_id: &str) -> DomainResult<Vec<GitProfile>> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let mut config = self.read_unlocked().unwrap_or_default();
        config.profiles.retain(|p| p.id != profile_id);
        config
            .repo_profiles
            .retain(|_, mapped_id| mapped_id != profile_id);
        self.write_unlocked(&config)?;
        Ok(config.profiles)
    }

    fn get_repo_profile(&self, repo_path: &Path) -> DomainResult<Option<String>> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let config = self.read_unlocked()?;
        let key = Self::normalize_repo_key(repo_path);
        Ok(config.repo_profiles.get(&key).cloned())
    }

    fn set_repo_profile(&self, repo_path: &Path, profile_id: Option<&str>) -> DomainResult<()> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let mut config = self.read_unlocked().unwrap_or_default();
        let key = Self::normalize_repo_key(repo_path);
        if let Some(id) = profile_id {
            config.repo_profiles.insert(key, id.to_string());
        } else {
            config.repo_profiles.remove(&key);
        }
        self.write_unlocked(&config)
    }

    fn load_preferences(&self) -> DomainResult<GitPreferences> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let config = self.read_unlocked()?;
        Ok(config.preferences)
    }

    fn save_preferences(&self, preferences: GitPreferences) -> DomainResult<GitPreferences> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let mut config = self.read_unlocked().unwrap_or_default();
        config.preferences = preferences.clone();
        self.write_unlocked(&config)?;
        Ok(preferences)
    }

    fn load_preferred_ai_tier(&self) -> DomainResult<AiModelTier> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let config = self.read_unlocked()?;
        Ok(config.preferred_ai_tier)
    }

    fn save_preferred_ai_tier(&self, tier: AiModelTier) -> DomainResult<AiModelTier> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let mut config = self.read_unlocked().unwrap_or_default();
        config.preferred_ai_tier = tier;
        self.write_unlocked(&config)?;
        Ok(tier)
    }

    fn load_preferred_ai_language(&self) -> DomainResult<AiOutputLanguage> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let config = self.read_unlocked()?;
        Ok(config.preferred_ai_language)
    }

    fn save_preferred_ai_language(
        &self,
        language: AiOutputLanguage,
    ) -> DomainResult<AiOutputLanguage> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let mut config = self.read_unlocked().unwrap_or_default();
        config.preferred_ai_language = language;
        self.write_unlocked(&config)?;
        Ok(language)
    }

    fn list_custom_pr_templates(&self) -> DomainResult<Vec<PrTemplate>> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let config = self.read_unlocked()?;
        Ok(config.custom_pr_templates)
    }

    fn save_custom_pr_template(&self, template: PrTemplate) -> DomainResult<Vec<PrTemplate>> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let mut config = self.read_unlocked().unwrap_or_default();
        if let Some(existing) = config
            .custom_pr_templates
            .iter_mut()
            .find(|t| t.id == template.id)
        {
            *existing = template;
        } else {
            config.custom_pr_templates.push(template);
        }
        self.write_unlocked(&config)?;
        Ok(config.custom_pr_templates)
    }

    fn delete_custom_pr_template(&self, template_id: &str) -> DomainResult<Vec<PrTemplate>> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let mut config = self.read_unlocked().unwrap_or_default();
        config.custom_pr_templates.retain(|t| t.id != template_id);
        self.write_unlocked(&config)?;
        Ok(config.custom_pr_templates)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use domain::{GitProvider, PrChangeKind, PrTemplateSource, ProfileAuthMode};

    #[test]
    fn persists_profiles_and_repo_bindings_without_plain_text_secrets() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let config_path = std::env::temp_dir().join(format!("gitloom-cfg-{nanos}.json"));

        // Seed legacy format without `profiles` or `repo_profiles` fields.
        fs::write(&config_path, r#"{"recent_repositories":[]}"#).unwrap();

        let store = JsonConfigStore::new(config_path.clone());
        assert!(store.list_profiles().unwrap().is_empty());
        assert_eq!(
            store.load_preferences().unwrap().default_branch_name,
            "main"
        );
        assert_eq!(store.load_preferred_ai_tier().unwrap(), AiModelTier::Light);
        store
            .save_preferred_ai_tier(AiModelTier::Ultralight)
            .unwrap();
        assert_eq!(
            store.load_preferred_ai_tier().unwrap(),
            AiModelTier::Ultralight
        );

        store
            .save_custom_pr_template(PrTemplate {
                id: "custom-qa".into(),
                name: "QA Checklist".into(),
                kind: PrChangeKind::Custom,
                source: PrTemplateSource::User,
                body_markdown: "## QA\n- [ ] Tested".into(),
                is_builtin: false,
            })
            .unwrap();
        assert_eq!(store.list_custom_pr_templates().unwrap().len(), 1);
        store.delete_custom_pr_template("custom-qa").unwrap();
        assert!(store.list_custom_pr_templates().unwrap().is_empty());

        let profile = GitProfile {
            id: "personal".into(),
            name: "Personal GitHub".into(),
            color: "#22c55e".into(),
            provider: GitProvider::GitHub,
            provider_host: None,
            git_name: "Nathaniel".into(),
            git_email: "nathaniel@personal.dev".into(),
            auth_mode: ProfileAuthMode::HttpsToken {
                username: "nathaniel".into(),
            },
        };
        store.save_profile(profile).unwrap();

        let repo_path = Path::new("/tmp/my-repo");
        store.set_repo_profile(repo_path, Some("personal")).unwrap();
        assert_eq!(
            store.get_repo_profile(repo_path).unwrap().as_deref(),
            Some("personal")
        );

        let on_disk = fs::read_to_string(&config_path).unwrap();
        assert!(on_disk.contains("Personal GitHub"));
        assert!(!on_disk.contains("password"));

        store.delete_profile("personal").unwrap();
        assert!(store.get_repo_profile(repo_path).unwrap().is_none());

        let _ = fs::remove_file(&config_path);
    }
}
