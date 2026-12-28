use application::SecretStorePort;
use domain::{DomainError, DomainResult};
use keyring::Entry;

const DEFAULT_SERVICE_NAME: &str = "com.personal.gitloom";

/// OS-native secret vault backed by macOS Keychain, Windows Credential Manager,
/// and Linux Secret Service via the `keyring` crate.
pub struct KeyringSecretStore {
    service_name: String,
}

impl Default for KeyringSecretStore {
    fn default() -> Self {
        Self::new(DEFAULT_SERVICE_NAME)
    }
}

impl KeyringSecretStore {
    pub fn new(service_name: impl Into<String>) -> Self {
        Self {
            service_name: service_name.into(),
        }
    }

    fn entry(&self, profile_id: &str) -> DomainResult<Entry> {
        let account = format!("profile:{profile_id}");
        Entry::new(&self.service_name, &account)
            .map_err(|e| DomainError::Storage(format!("Keyring entry error: {e}")))
    }
}

impl SecretStorePort for KeyringSecretStore {
    fn set_token(&self, profile_id: &str, token: &str) -> DomainResult<()> {
        let entry = self.entry(profile_id)?;
        entry
            .set_password(token)
            .map_err(|e| DomainError::Storage(format!("Failed to save token in OS keychain: {e}")))
    }

    fn get_token(&self, profile_id: &str) -> DomainResult<Option<String>> {
        let entry = self.entry(profile_id)?;
        match entry.get_password() {
            Ok(secret) => Ok(Some(secret)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(DomainError::Storage(format!(
                "Failed to read token from OS keychain: {e}"
            ))),
        }
    }

    fn delete_token(&self, profile_id: &str) -> DomainResult<()> {
        let entry = self.entry(profile_id)?;
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(DomainError::Storage(format!(
                "Failed to delete token from OS keychain: {e}"
            ))),
        }
    }
}
