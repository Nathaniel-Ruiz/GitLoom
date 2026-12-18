use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

use application::slices::{branches::BranchesSlice, repository::RepositorySlice, staging::StagingSlice};
use application::{ConfigStorePort, GitCommandPort, GitQueryPort};
use domain::{DomainResult, RecentRepository};
use infra_git::{Git2QueryAdapter, GitCliCommandAdapter};
use std::sync::Arc;

struct NoopConfig;
impl ConfigStorePort for NoopConfig {
    fn load_recent(&self) -> DomainResult<Vec<RecentRepository>> {
        Ok(vec![])
    }
    fn record_recent(&self, _path: &std::path::Path, _name: &str) -> DomainResult<Vec<RecentRepository>> {
        Ok(vec![])
    }
}

fn temp_repo_dir(label: &str) -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let dir = std::env::temp_dir().join(format!("gitloom-{label}-{nanos}"));
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn full_cqrs_roundtrip_on_temp_repo() {
    let dir = temp_repo_dir("roundtrip");

    // Initialize repo with local identity so commits work in any environment.
    assert!(Command::new("git").current_dir(&dir).args(["init", "-b", "main"]).status().unwrap().success());
    assert!(Command::new("git").current_dir(&dir).args(["config", "user.name", "Test Dev"]).status().unwrap().success());
    assert!(Command::new("git").current_dir(&dir).args(["config", "user.email", "test@example.com"]).status().unwrap().success());
    assert!(Command::new("git").current_dir(&dir).args(["config", "commit.gpgsign", "false"]).status().unwrap().success());

    let queries: Arc<dyn GitQueryPort> = Arc::new(Git2QueryAdapter::new());
    let commands: Arc<dyn GitCommandPort> = Arc::new(GitCliCommandAdapter::new());
    let config: Arc<dyn ConfigStorePort> = Arc::new(NoopConfig);

    let repo_slice = RepositorySlice::new(queries.clone(), config);
    let staging_slice = StagingSlice::new(commands.clone());
    let branches_slice = BranchesSlice::new(commands);

    // Write file, verify untracked status.
    fs::write(dir.join("hello.txt"), "hello\n").unwrap();
    let snap = repo_slice.open_and_snapshot(&dir, 50).unwrap();
    assert_eq!(snap.status.unstaged.len(), 1);
    assert_eq!(snap.status.staged.len(), 0);

    // Stage and commit.
    staging_slice.stage_file(&dir, "hello.txt").unwrap();
    staging_slice.commit(&dir, "feat: initial commit").unwrap();

    // Create and switch to a feature branch, modify file, commit.
    branches_slice.create_branch(&dir, "feature/demo", true).unwrap();
    fs::write(dir.join("hello.txt"), "hello\nworld\n").unwrap();
    let diff = queries.working_file_diff(&dir, "hello.txt", false).unwrap();
    assert_eq!(diff.additions, 1);

    staging_slice.stage_all(&dir).unwrap();
    staging_slice.commit(&dir, "feat: add world").unwrap();

    let final_snap = repo_slice.snapshot(&dir, 50).unwrap();
    assert_eq!(final_snap.summary.current_branch.as_deref(), Some("feature/demo"));
    assert_eq!(final_snap.graph.rows.len(), 2);
    assert_eq!(final_snap.status.staged.len(), 0);
    assert_eq!(final_snap.status.unstaged.len(), 0);

    let _ = fs::remove_dir_all(&dir);
}
