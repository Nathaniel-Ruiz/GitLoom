use std::path::{Component, Path, PathBuf};
use std::sync::{Mutex, mpsc};
use std::thread;
use std::time::{Duration, Instant};

use notify::{Config, Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use tauri::{AppHandle, Emitter};

const DEBOUNCE_WINDOW: Duration = Duration::from_millis(300);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoChangedEvent {
    pub repo_path: String,
}

struct ActiveWatcher {
    watched_path: PathBuf,
    _watcher: RecommendedWatcher,
}

/// Event-driven filesystem watcher for the currently opened Git repository.
/// Coalesces rapid editor/Git writes over a 300ms window and emits `repo:changed`.
#[derive(Default)]
pub struct RepoWatcherManager {
    active: Mutex<Option<ActiveWatcher>>,
}

impl RepoWatcherManager {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn watch_repository(&self, repo_path: PathBuf, app: AppHandle) {
        let mut guard = self.active.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(existing) = guard.as_ref() {
            if existing.watched_path == repo_path {
                return;
            }
        }

        // Drop previous watcher before starting the new one so old threads exit cleanly.
        *guard = None;

        let (tx, rx) = mpsc::channel::<()>();
        let root_for_filter = repo_path.clone();

        let watcher_res = RecommendedWatcher::new(
            move |res: notify::Result<Event>| {
                if let Ok(event) = res {
                    if is_relevant_event(&root_for_filter, &event) {
                        let _ = tx.send(());
                    }
                }
            },
            Config::default(),
        );

        let Ok(mut watcher) = watcher_res else {
            return;
        };

        if watcher.watch(&repo_path, RecursiveMode::Recursive).is_err() {
            return;
        }

        let repo_path_str = repo_path.to_string_lossy().to_string();
        thread::spawn(move || {
            while rx.recv().is_ok() {
                let mut deadline = Instant::now() + DEBOUNCE_WINDOW;
                loop {
                    let now = Instant::now();
                    if now >= deadline {
                        break;
                    }
                    match rx.recv_timeout(deadline - now) {
                        Ok(()) => {
                            // Coalesce burst writes, capped so continuous builds still emit periodically
                            let next = Instant::now() + DEBOUNCE_WINDOW;
                            if next.duration_since(deadline) < Duration::from_secs(1) {
                                deadline = next;
                            }
                        }
                        Err(mpsc::RecvTimeoutError::Timeout) => break,
                        Err(mpsc::RecvTimeoutError::Disconnected) => return,
                    }
                }

                let _ = app.emit(
                    "repo:changed",
                    RepoChangedEvent {
                        repo_path: repo_path_str.clone(),
                    },
                );
            }
        });

        *guard = Some(ActiveWatcher {
            watched_path: repo_path,
            _watcher: watcher,
        });
    }
}

fn is_relevant_event(repo_root: &Path, event: &Event) -> bool {
    // Ignore read/open access events so `git2` snapshot reads never trigger feedback loops.
    if !matches!(
        event.kind,
        EventKind::Create(_) | EventKind::Modify(_) | EventKind::Remove(_)
    ) {
        return false;
    }

    event
        .paths
        .iter()
        .any(|path| is_relevant_path(repo_root, path))
}

fn is_relevant_path(repo_root: &Path, path: &Path) -> bool {
    let rel = path.strip_prefix(repo_root).unwrap_or(path);
    let components: Vec<String> = rel
        .components()
        .filter_map(|c| match c {
            Component::Normal(os) => Some(os.to_string_lossy().to_string()),
            _ => None,
        })
        .collect();

    if components.is_empty() {
        return false;
    }

    // Ignore heavy dependency/build directories to keep CPU idle during compilations.
    if components
        .iter()
        .any(|seg| seg == "node_modules" || seg == "target")
    {
        return false;
    }

    if components[0] == ".git" {
        if components.len() == 1 {
            return false;
        }
        let sub = components[1].as_str();
        // Ignore noisy internal git directories and transient lock files.
        if matches!(sub, "objects" | "logs" | "hooks" | "info") {
            return false;
        }
        if components
            .last()
            .is_some_and(|name| name.ends_with(".lock"))
        {
            return false;
        }
        return true;
    }

    true
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn filters_noisy_git_and_build_paths_while_keeping_real_changes() {
        let root = Path::new("/tmp/repo");

        // Ignored noisy paths
        assert!(!is_relevant_path(root, Path::new("/tmp/repo/.git/objects/ab/1234")));
        assert!(!is_relevant_path(root, Path::new("/tmp/repo/.git/logs/HEAD")));
        assert!(!is_relevant_path(root, Path::new("/tmp/repo/.git/index.lock")));
        assert!(!is_relevant_path(root, Path::new("/tmp/repo/node_modules/pkg/index.js")));
        assert!(!is_relevant_path(root, Path::new("/tmp/repo/target/debug/app")));

        // Accepted meaningful paths
        assert!(is_relevant_path(root, Path::new("/tmp/repo/src/App.tsx")));
        assert!(is_relevant_path(root, Path::new("/tmp/repo/.git/HEAD")));
        assert!(is_relevant_path(root, Path::new("/tmp/repo/.git/index")));
        assert!(is_relevant_path(root, Path::new("/tmp/repo/.git/refs/heads/main")));
    }
}
