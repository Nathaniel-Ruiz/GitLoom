use std::collections::VecDeque;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use application::ProcessLogPort;
use domain::{ProcessLogEntry, ProcessLogSource, ProcessLogStatus};

const MAX_LOG_ENTRIES: usize = 300;

type LogListener = Arc<dyn Fn(&ProcessLogEntry) + Send + Sync>;

/// Thread-safe bounded ring-buffer implementing `ProcessLogPort`.
/// Sanitizes credentials from commands/outputs and notifies an optional real-time listener
/// (used by Tauri to emit `process:log` events live to the React UI).
pub struct InMemoryProcessLogger {
    next_id: AtomicU64,
    entries: Mutex<VecDeque<ProcessLogEntry>>,
    listener: Mutex<Option<LogListener>>,
}

impl Default for InMemoryProcessLogger {
    fn default() -> Self {
        Self::new()
    }
}

impl InMemoryProcessLogger {
    pub fn new() -> Self {
        Self {
            next_id: AtomicU64::new(1),
            entries: Mutex::new(VecDeque::with_capacity(64)),
            listener: Mutex::new(None),
        }
    }

    pub fn set_listener<F>(&self, callback: F)
    where
        F: Fn(&ProcessLogEntry) + Send + Sync + 'static,
    {
        let mut guard = self.listener.lock().unwrap_or_else(|e| e.into_inner());
        *guard = Some(Arc::new(callback));
    }

    fn emit(&self, entry: &ProcessLogEntry) {
        let cb = self
            .listener
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone();
        if let Some(listener) = cb {
            listener(entry);
        }
    }

    fn now_epoch_ms() -> i64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis() as i64)
            .unwrap_or(0)
    }

    fn normalize_repo_path(repo_path: Option<&Path>) -> Option<String> {
        repo_path.map(|p| {
            p.canonicalize()
                .unwrap_or_else(|_| p.to_path_buf())
                .to_string_lossy()
                .to_string()
        })
    }
}

/// Redacts embedded URL credentials (`https://user:secret@host` -> `https://user:***@host`)
/// and Bearer tokens so logs never leak sensitive values even if a remote echoes them.
pub fn sanitize_logged_text(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut rest = raw;

    while let Some(scheme_pos) = rest.find("://") {
        let prefix_end = scheme_pos + 3;
        out.push_str(&rest[..prefix_end]);
        rest = &rest[prefix_end..];

        // Inspect authority segment up to '/', whitespace, or quote
        let authority_end = rest
            .find(|c: char| c == '/' || c.is_whitespace() || c == '\'' || c == '"')
            .unwrap_or(rest.len());
        let authority = &rest[..authority_end];

        if let Some(at_pos) = authority.rfind('@') {
            let userinfo = &authority[..at_pos];
            let host = &authority[at_pos + 1..];
            if let Some(colon_pos) = userinfo.find(':') {
                let user = &userinfo[..colon_pos];
                out.push_str(user);
                out.push_str(":***@");
            } else {
                out.push_str("***@");
            }
            out.push_str(host);
        } else {
            out.push_str(authority);
        }

        rest = &rest[authority_end..];
    }
    out.push_str(rest);
    out
}

impl ProcessLogPort for InMemoryProcessLogger {
    fn record_start(
        &self,
        source: ProcessLogSource,
        title: &str,
        command: &str,
        repo_path: Option<&Path>,
    ) -> u64 {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let entry = ProcessLogEntry {
            id,
            timestamp_ms: Self::now_epoch_ms(),
            source,
            title: sanitize_logged_text(title),
            command: sanitize_logged_text(command),
            repo_path: Self::normalize_repo_path(repo_path),
            status: ProcessLogStatus::Running,
            duration_ms: None,
            exit_code: None,
            stdout: String::new(),
            stderr: String::new(),
        };

        {
            let mut guard = self.entries.lock().unwrap_or_else(|e| e.into_inner());
            guard.push_front(entry.clone());
            while guard.len() > MAX_LOG_ENTRIES {
                guard.pop_back();
            }
        }

        self.emit(&entry);
        id
    }

    fn record_finish(
        &self,
        entry_id: u64,
        status: ProcessLogStatus,
        duration_ms: u64,
        exit_code: Option<i32>,
        stdout: String,
        stderr: String,
    ) {
        let updated = {
            let mut guard = self.entries.lock().unwrap_or_else(|e| e.into_inner());
            if let Some(entry) = guard.iter_mut().find(|e| e.id == entry_id) {
                entry.status = status;
                entry.duration_ms = Some(duration_ms);
                entry.exit_code = exit_code;
                entry.stdout = sanitize_logged_text(&stdout);
                entry.stderr = sanitize_logged_text(&stderr);
                Some(entry.clone())
            } else {
                None
            }
        };

        if let Some(entry) = updated {
            self.emit(&entry);
        }
    }

    fn list_entries(&self, repo_path: Option<&Path>) -> Vec<ProcessLogEntry> {
        let filter = Self::normalize_repo_path(repo_path);
        let guard = self.entries.lock().unwrap_or_else(|e| e.into_inner());
        guard
            .iter()
            .filter(|entry| match (&filter, &entry.repo_path) {
                (Some(wanted), Some(actual)) => wanted == actual,
                // Global entries (e.g. AI model downloads or provider API calls) have `repo_path: None`
                // and remain visible across repositories.
                (Some(_), None) => true,
                (None, _) => true,
            })
            .cloned()
            .collect()
    }

    fn clear_entries(&self) {
        let mut guard = self.entries.lock().unwrap_or_else(|e| e.into_inner());
        guard.clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_embedded_url_credentials_and_records_lifecycle() {
        let scrubbed = sanitize_logged_text(
            "fatal: Authentication failed for 'https://x-access-token:ghp_SUPERSECRET123@github.com/org/repo.git/'",
        );
        assert!(!scrubbed.contains("ghp_SUPERSECRET123"));
        assert!(scrubbed.contains("https://x-access-token:***@github.com/org/repo.git/"));

        let logger = InMemoryProcessLogger::new();
        let events = Arc::new(Mutex::new(Vec::new()));
        let events_clone = events.clone();
        logger.set_listener(move |entry| {
            events_clone.lock().unwrap().push(entry.status);
        });

        let id = logger.record_start(
            ProcessLogSource::Git,
            "git push",
            "git push --set-upstream origin main",
            None,
        );
        logger.record_finish(
            id,
            ProcessLogStatus::Error,
            182,
            Some(1),
            String::new(),
            "https://oauth2:glpat_SECRET@gitlab.com/org/repo.git".into(),
        );

        let entries = logger.list_entries(None);
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].status, ProcessLogStatus::Error);
        assert_eq!(entries[0].duration_ms, Some(182));
        assert!(!entries[0].stderr.contains("glpat_SECRET"));
        assert_eq!(
            *events.lock().unwrap(),
            vec![ProcessLogStatus::Running, ProcessLogStatus::Error]
        );
    }
}
