use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

use application::slices::{
    branches::BranchesSlice, commits::CommitsSlice, profiles::ProfilesSlice,
    repository::RepositorySlice, staging::StagingSlice, stash::StashSlice,
};
use application::{ConfigStorePort, GitCommandPort, GitQueryPort, SecretStorePort};
use domain::{
    DomainResult, GitProfile, GitProvider, ProfileAuthMode, RecentRepository, ResetMode,
};
use infra_storage::JsonConfigStore;
use std::collections::HashMap;
use std::sync::Mutex;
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
    fn list_profiles(&self) -> DomainResult<Vec<GitProfile>> {
        Ok(vec![])
    }
    fn save_profile(&self, _profile: GitProfile) -> DomainResult<Vec<GitProfile>> {
        Ok(vec![])
    }
    fn delete_profile(&self, _profile_id: &str) -> DomainResult<Vec<GitProfile>> {
        Ok(vec![])
    }
    fn get_repo_profile(&self, _repo_path: &std::path::Path) -> DomainResult<Option<String>> {
        Ok(None)
    }
    fn set_repo_profile(
        &self,
        _repo_path: &std::path::Path,
        _profile_id: Option<&str>,
    ) -> DomainResult<()> {
        Ok(())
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
    branches_slice.create_branch(&dir, "feature/demo", true, None).unwrap();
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

#[test]
fn merge_cherry_pick_and_reset_roundtrip_on_temp_repo() {
    let dir = temp_repo_dir("merge-cp-reset");

    assert!(Command::new("git").current_dir(&dir).args(["init", "-b", "main"]).status().unwrap().success());
    assert!(Command::new("git").current_dir(&dir).args(["config", "user.name", "Test Dev"]).status().unwrap().success());
    assert!(Command::new("git").current_dir(&dir).args(["config", "user.email", "test@example.com"]).status().unwrap().success());
    assert!(Command::new("git").current_dir(&dir).args(["config", "commit.gpgsign", "false"]).status().unwrap().success());

    let queries: Arc<dyn GitQueryPort> = Arc::new(Git2QueryAdapter::new());
    let commands: Arc<dyn GitCommandPort> = Arc::new(GitCliCommandAdapter::new());
    let config: Arc<dyn ConfigStorePort> = Arc::new(NoopConfig);

    let repo_slice = RepositorySlice::new(queries.clone(), config);
    let staging_slice = StagingSlice::new(commands.clone());
    let branches_slice = BranchesSlice::new(commands.clone());
    let commits_slice = CommitsSlice::new(commands);

    // Base commit on main
    fs::write(dir.join("base.txt"), "base\n").unwrap();
    staging_slice.stage_all(&dir).unwrap();
    staging_slice.commit(&dir, "chore: base").unwrap();
    let base_oid = repo_slice.snapshot(&dir, 20).unwrap().summary.head_oid.unwrap();

    // Create feature branch with two commits
    branches_slice.create_branch(&dir, "feat/alpha", true, None).unwrap();
    fs::write(dir.join("alpha.txt"), "alpha\n").unwrap();
    staging_slice.stage_all(&dir).unwrap();
    staging_slice.commit(&dir, "feat: alpha").unwrap();
    let alpha_oid = repo_slice.snapshot(&dir, 20).unwrap().summary.head_oid.unwrap();

    // Switch back to main and cherry-pick alpha
    branches_slice.checkout_branch(&dir, "main").unwrap();
    commits_slice.cherry_pick(&dir, &alpha_oid).unwrap();
    assert!(dir.join("alpha.txt").exists());

    // Reset main --hard back to base commit
    commits_slice.reset_to_commit(&dir, &base_oid, ResetMode::Hard).unwrap();
    assert!(!dir.join("alpha.txt").exists());
    assert_eq!(
        repo_slice.snapshot(&dir, 20).unwrap().summary.head_oid.as_deref(),
        Some(base_oid.as_str())
    );

    // Merge feat/alpha into main
    branches_slice.merge_branch(&dir, "feat/alpha").unwrap();
    assert!(dir.join("alpha.txt").exists());
    assert_eq!(
        repo_slice.snapshot(&dir, 20).unwrap().summary.head_oid.as_deref(),
        Some(alpha_oid.as_str())
    );

    // Soft reset keeps changes staged
    commits_slice.reset_to_commit(&dir, &base_oid, ResetMode::Soft).unwrap();
    let after_soft = repo_slice.snapshot(&dir, 20).unwrap();
    assert_eq!(after_soft.status.staged.len(), 1);
    assert_eq!(after_soft.status.staged[0].path, "alpha.txt");

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn stash_save_list_apply_pop_and_drop_roundtrip() {
    let dir = temp_repo_dir("stash-roundtrip");

    assert!(Command::new("git").current_dir(&dir).args(["init", "-b", "main"]).status().unwrap().success());
    assert!(Command::new("git").current_dir(&dir).args(["config", "user.name", "Test Dev"]).status().unwrap().success());
    assert!(Command::new("git").current_dir(&dir).args(["config", "user.email", "test@example.com"]).status().unwrap().success());
    assert!(Command::new("git").current_dir(&dir).args(["config", "commit.gpgsign", "false"]).status().unwrap().success());

    let queries: Arc<dyn GitQueryPort> = Arc::new(Git2QueryAdapter::new());
    let commands: Arc<dyn GitCommandPort> = Arc::new(GitCliCommandAdapter::new());
    let config: Arc<dyn ConfigStorePort> = Arc::new(NoopConfig);

    let repo_slice = RepositorySlice::new(queries, config);
    let staging_slice = StagingSlice::new(commands.clone());
    let stash_slice = StashSlice::new(commands);

    fs::write(dir.join("app.txt"), "v1\n").unwrap();
    staging_slice.stage_all(&dir).unwrap();
    staging_slice.commit(&dir, "chore: init").unwrap();

    // Modify tracked file and stash it with a message.
    fs::write(dir.join("app.txt"), "v1\nwip-change\n").unwrap();
    stash_slice.save(&dir, Some("wip-feature"), true).unwrap();

    let snap = repo_slice.snapshot(&dir, 20).unwrap();
    assert_eq!(snap.stashes.len(), 1);
    assert!(snap.stashes[0].message.contains("wip-feature"));
    assert_eq!(snap.status.unstaged.len(), 0);

    // Apply keeps stash in list and restores changes.
    stash_slice.apply(&dir, 0).unwrap();
    let after_apply = repo_slice.snapshot(&dir, 20).unwrap();
    assert_eq!(after_apply.stashes.len(), 1);
    assert_eq!(after_apply.status.unstaged.len(), 1);

    // Drop removes the stash entry.
    stash_slice.drop(&dir, 0).unwrap();
    assert_eq!(repo_slice.snapshot(&dir, 20).unwrap().stashes.len(), 0);

    // Save again and pop restores + removes entry.
    stash_slice.save(&dir, Some("wip-pop"), true).unwrap();
    assert_eq!(repo_slice.snapshot(&dir, 20).unwrap().stashes.len(), 1);
    stash_slice.pop(&dir, 0).unwrap();
    let after_pop = repo_slice.snapshot(&dir, 20).unwrap();
    assert_eq!(after_pop.stashes.len(), 0);
    assert_eq!(after_pop.status.unstaged.len(), 1);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn amend_commit_and_hunk_stage_unstage_roundtrip() {
    let dir = temp_repo_dir("amend-hunk");

    assert!(Command::new("git").current_dir(&dir).args(["init", "-b", "main"]).status().unwrap().success());
    assert!(Command::new("git").current_dir(&dir).args(["config", "user.name", "Test Dev"]).status().unwrap().success());
    assert!(Command::new("git").current_dir(&dir).args(["config", "user.email", "test@example.com"]).status().unwrap().success());
    assert!(Command::new("git").current_dir(&dir).args(["config", "commit.gpgsign", "false"]).status().unwrap().success());

    let queries: Arc<dyn GitQueryPort> = Arc::new(Git2QueryAdapter::new());
    let commands: Arc<dyn GitCommandPort> = Arc::new(GitCliCommandAdapter::new());
    let config: Arc<dyn ConfigStorePort> = Arc::new(NoopConfig);

    let repo_slice = RepositorySlice::new(queries.clone(), config);
    let staging_slice = StagingSlice::new(commands);

    // Build a 14-line file so edits at top and bottom produce 2 distinct hunks.
    let initial: String = (1..=14).map(|i| format!("line {i}\n")).collect();
    fs::write(dir.join("notes.txt"), &initial).unwrap();
    staging_slice.stage_all(&dir).unwrap();
    staging_slice.commit(&dir, "feat: initial notes").unwrap();

    // Modify line 1 and line 14 -> 2 unstaged hunks.
    let modified: String = (1..=14)
        .map(|i| {
            if i == 1 {
                "line 1 edited\n".to_string()
            } else if i == 14 {
                "line 14 edited\n".to_string()
            } else {
                format!("line {i}\n")
            }
        })
        .collect();
    fs::write(dir.join("notes.txt"), &modified).unwrap();

    let unstaged_diff = queries.working_file_diff(&dir, "notes.txt", false).unwrap();
    assert_eq!(unstaged_diff.hunks.len(), 2);

    // Stage only hunk 0 -> file appears in BOTH staged (1 hunk) and unstaged (1 hunk).
    staging_slice
        .stage_hunk(&dir, &unstaged_diff.hunks[0].raw_patch)
        .unwrap();
    let status_mid = repo_slice.snapshot(&dir, 20).unwrap().status;
    assert_eq!(status_mid.staged.len(), 1);
    assert_eq!(status_mid.unstaged.len(), 1);

    let staged_diff = queries.working_file_diff(&dir, "notes.txt", true).unwrap();
    assert_eq!(staged_diff.hunks.len(), 1);

    // Unstage hunk 0 back -> staged becomes empty again!
    staging_slice
        .unstage_hunk(&dir, &staged_diff.hunks[0].raw_patch)
        .unwrap();
    let status_after_unstage = repo_slice.snapshot(&dir, 20).unwrap().status;
    assert_eq!(status_after_unstage.staged.len(), 0);
    assert_eq!(status_after_unstage.unstaged.len(), 1);

    // Re-stage hunk 0 and amend the initial commit with a new message.
    staging_slice
        .stage_hunk(&dir, &unstaged_diff.hunks[0].raw_patch)
        .unwrap();
    staging_slice
        .commit_amend(&dir, "feat: initial notes (amended)")
        .unwrap();

    let final_snap = repo_slice.snapshot(&dir, 20).unwrap();
    assert_eq!(final_snap.graph.rows.len(), 1);
    assert_eq!(
        final_snap.graph.rows[0].commit.message_summary,
        "feat: initial notes (amended)"
    );
    // Hunk 1 remains unstaged in working tree.
    assert_eq!(final_snap.status.unstaged.len(), 1);

    let _ = fs::remove_dir_all(&dir);
}

#[derive(Default)]
struct InMemorySecrets(Mutex<HashMap<String, String>>);
impl SecretStorePort for InMemorySecrets {
    fn set_token(&self, profile_id: &str, token: &str) -> DomainResult<()> {
        self.0
            .lock()
            .unwrap()
            .insert(profile_id.to_string(), token.to_string());
        Ok(())
    }
    fn get_token(&self, profile_id: &str) -> DomainResult<Option<String>> {
        Ok(self.0.lock().unwrap().get(profile_id).cloned())
    }
    fn delete_token(&self, profile_id: &str) -> DomainResult<()> {
        self.0.lock().unwrap().remove(profile_id);
        Ok(())
    }
}

#[test]
fn profile_identity_injection_signs_commits_with_assigned_profile() {
    let dir = temp_repo_dir("profile-identity");
    let cfg_file = dir.join("test-config.json");

    assert!(Command::new("git").current_dir(&dir).args(["init", "-b", "main"]).status().unwrap().success());
    assert!(Command::new("git").current_dir(&dir).args(["config", "user.name", "Fallback User"]).status().unwrap().success());
    assert!(Command::new("git").current_dir(&dir).args(["config", "user.email", "fallback@local"]).status().unwrap().success());
    assert!(Command::new("git").current_dir(&dir).args(["config", "commit.gpgsign", "false"]).status().unwrap().success());

    let queries: Arc<dyn GitQueryPort> = Arc::new(Git2QueryAdapter::new());
    let config: Arc<dyn ConfigStorePort> = Arc::new(JsonConfigStore::new(cfg_file));
    let secrets: Arc<dyn SecretStorePort> = Arc::new(InMemorySecrets::default());
    let profiles = Arc::new(ProfilesSlice::new(config.clone(), secrets));
    let commands: Arc<dyn GitCommandPort> =
        Arc::new(GitCliCommandAdapter::with_auth_resolver(profiles.clone()));

    let repo_slice = RepositorySlice::new(queries, config);
    let staging_slice = StagingSlice::new(commands.clone());

    profiles
        .save_profile(
            GitProfile {
                id: "work".into(),
                name: "Work".into(),
                color: "#38bdf8".into(),
                provider: GitProvider::GitLab,
                provider_host: Some("gitlab.corp.dev".into()),
                git_name: "Work Engineer".into(),
                git_email: "eng@corp.dev".into(),
                auth_mode: ProfileAuthMode::HttpsToken {
                    username: "oauth2".into(),
                },
            },
            Some("glpat-ephemeral-token"),
        )
        .unwrap();

    profiles
        .assign_repo_profile_and_sync(&dir, Some("work"), &*commands)
        .unwrap();

    fs::write(dir.join("service.rs"), "pub fn run() {}\n").unwrap();
    staging_slice.stage_file(&dir, "service.rs").unwrap();
    staging_slice.commit(&dir, "feat: add work service").unwrap();

    let snap = repo_slice.snapshot(&dir, 10).unwrap();
    assert_eq!(snap.graph.rows[0].commit.author_name, "Work Engineer");
    assert_eq!(snap.graph.rows[0].commit.author_email, "eng@corp.dev");

    let _ = fs::remove_dir_all(&dir);
}
