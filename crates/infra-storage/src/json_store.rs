use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use application::ConfigStorePort;
use domain::{DomainError, DomainResult, RecentRepository};
use serde::{Deserialize, Serialize};

const MAX_RECENT: usize = 12;

#[derive(Debug, Default, Serialize, Deserialize)]
struct StoredConfig {
    recent_repositories: Vec<RecentRepository>,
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
        config.recent_repositories.sort_by_key(|r| -r.last_opened_epoch);
        Ok(config.recent_repositories)
    }

    fn record_recent(&self, path: &Path, name: &str) -> DomainResult<Vec<RecentRepository>> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let mut config = self.read_unlocked().unwrap_or_default();
        let path_str = path.to_string_lossy().to_string();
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
}
