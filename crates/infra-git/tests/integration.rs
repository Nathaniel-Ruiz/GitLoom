use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

use application::slices::{
    activity_log::ActivityLogSlice, branches::BranchesSlice, commits::CommitsSlice,
    preferences::PreferencesSlice, profiles::ProfilesSlice, pull_request::PullRequestSlice,
    remotes::RemotesSlice, repository::RepositorySlice, staging::StagingSlice, stash::StashSlice,
};
use application::{
    ConfigStorePort, GitCommandPort, GitQueryPort, ProcessLogPort, RemoteHostingPort,
    SecretStorePort,
};
use domain::{
    CreateRemoteRepoRequest, CreatedRemoteRepo, DomainResult, GitPreferences, GitProfile,
    GitProvider, MergeStrategy, PrChangeKind, PrTemplate, PrTemplateSource, ProcessLogSource,
    ProcessLogStatus, ProfileAuthMode, PullStrategy, RecentRepository, RemoteTransport, ResetMode,
    is_protected_branch_push_error,
};
use infra_storage::JsonConfigStore;
use std::collections::HashMap;
use std::sync::Mutex;
use infra_git::{Git2QueryAdapter, GitCliCommandAdapter, InMemoryProcessLogger};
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

#[test]
fn git_preferences_drive_init_no_ff_merge_rebase_and_auto_upstream_push() {
    let base = temp_repo_dir("git-preferences");
    let work_dir = base.join("client-repo");
    let bare_dir = base.join("remote.git");
    let cfg_file = base.join("prefs-config.json");

    fs::create_dir_all(&bare_dir).unwrap();
    assert!(
        Command::new("git")
            .current_dir(&bare_dir)
            .args(["init", "--bare"])
            .status()
            .unwrap()
            .success()
    );

    let queries: Arc<dyn GitQueryPort> = Arc::new(Git2QueryAdapter::new());
    let config: Arc<dyn ConfigStorePort> = Arc::new(JsonConfigStore::new(cfg_file));
    let commands: Arc<dyn GitCommandPort> = Arc::new(GitCliCommandAdapter::new());

    let prefs_slice = PreferencesSlice::new(config.clone());
    let repo_slice = RepositorySlice::new(queries, config.clone());
    let staging_slice = StagingSlice::new(commands.clone());
    let branches_slice = BranchesSlice::with_config(commands.clone(), config.clone());
    let remotes_slice = RemotesSlice::with_config(commands.clone(), config);

    prefs_slice
        .save_preferences(GitPreferences {
            default_branch_name: "trunk".into(),
            pull_strategy: PullStrategy::Rebase,
            merge_strategy: MergeStrategy::NoFastForward,
            auto_prune_on_fetch: true,
            auto_set_upstream_on_push: true,
            auto_stash: true,
            protect_main_branch: false,
        })
        .unwrap();

    // 1. init_and_open creates the repo folder and initializes HEAD on `trunk`.
    let init_snap = repo_slice
        .init_and_open(&work_dir, None, &*commands, 50)
        .unwrap();
    assert_eq!(init_snap.summary.current_branch.as_deref(), Some("trunk"));

    assert!(
        Command::new("git")
            .current_dir(&work_dir)
            .args(["config", "user.name", "Prefs Tester"])
            .status()
            .unwrap()
            .success()
    );
    assert!(
        Command::new("git")
            .current_dir(&work_dir)
            .args(["config", "user.email", "prefs@test.dev"])
            .status()
            .unwrap()
            .success()
    );
    assert!(
        Command::new("git")
            .current_dir(&work_dir)
            .args(["config", "commit.gpgsign", "false"])
            .status()
            .unwrap()
            .success()
    );

    fs::write(work_dir.join("readme.md"), "# Trunk\n").unwrap();
    staging_slice.stage_all(&work_dir).unwrap();
    staging_slice.commit(&work_dir, "chore: initial trunk").unwrap();

    // 2. Add bare origin remote and push without upstream -> auto_set_upstream_on_push configures origin/trunk.
    assert!(
        Command::new("git")
            .current_dir(&work_dir)
            .args(["remote", "add", "origin", &bare_dir.to_string_lossy()])
            .status()
            .unwrap()
            .success()
    );
    remotes_slice.push(&work_dir).unwrap();
    let after_push = repo_slice.snapshot(&work_dir, 20).unwrap();
    let trunk_info = after_push
        .branches
        .iter()
        .find(|b| !b.is_remote && b.name == "trunk")
        .unwrap();
    assert_eq!(trunk_info.upstream.as_deref(), Some("origin/trunk"));

    // 3. MergeStrategy::NoFastForward produces a 2-parent merge commit even when fast-forward is possible.
    branches_slice
        .create_branch(&work_dir, "feat/no-ff", true, None)
        .unwrap();
    fs::write(work_dir.join("feature.txt"), "feature\n").unwrap();
    staging_slice.stage_all(&work_dir).unwrap();
    staging_slice.commit(&work_dir, "feat: add feature").unwrap();

    branches_slice.checkout_branch(&work_dir, "trunk").unwrap();
    branches_slice.merge_branch(&work_dir, "feat/no-ff").unwrap();

    let after_merge = repo_slice.snapshot(&work_dir, 20).unwrap();
    assert_eq!(after_merge.graph.rows[0].commit.parents.len(), 2);

    // 4. Rebase onto trunk while working tree has dirty tracked changes succeeds via --autostash.
    branches_slice
        .create_branch(&work_dir, "feat/rebase-me", true, Some("HEAD~1"))
        .unwrap();
    fs::write(work_dir.join("rebased.txt"), "rebased\n").unwrap();
    staging_slice.stage_all(&work_dir).unwrap();
    staging_slice
        .commit(&work_dir, "feat: commit to rebase")
        .unwrap();

    // Dirty tracked file before rebasing onto trunk
    fs::write(work_dir.join("readme.md"), "# Trunk (dirty local edit)\n").unwrap();
    branches_slice.rebase_branch(&work_dir, "trunk").unwrap();

    let dirty_content = fs::read_to_string(work_dir.join("readme.md")).unwrap();
    assert!(dirty_content.contains("dirty local edit"));
    assert!(work_dir.join("feature.txt").exists());
    assert!(work_dir.join("rebased.txt").exists());

    let _ = fs::remove_dir_all(&base);
}

#[test]
fn remotes_crud_gitignore_untrack_and_history_purge_roundtrip() {
    let dir = temp_repo_dir("remotes-purge");

    assert!(
        Command::new("git")
            .current_dir(&dir)
            .args(["init", "-b", "main"])
            .status()
            .unwrap()
            .success()
    );
    assert!(
        Command::new("git")
            .current_dir(&dir)
            .args(["config", "user.name", "Security Tester"])
            .status()
            .unwrap()
            .success()
    );
    assert!(
        Command::new("git")
            .current_dir(&dir)
            .args(["config", "user.email", "sec@test.dev"])
            .status()
            .unwrap()
            .success()
    );
    assert!(
        Command::new("git")
            .current_dir(&dir)
            .args(["config", "commit.gpgsign", "false"])
            .status()
            .unwrap()
            .success()
    );

    let queries: Arc<dyn GitQueryPort> = Arc::new(Git2QueryAdapter::new());
    let commands: Arc<dyn GitCommandPort> = Arc::new(GitCliCommandAdapter::new());
    let config: Arc<dyn ConfigStorePort> = Arc::new(NoopConfig);

    let repo_slice = RepositorySlice::new(queries, config);
    let staging_slice = StagingSlice::new(commands.clone());
    let remotes_slice = RemotesSlice::new(commands);

    // 1. Remotes CRUD & ordering (`origin` always first)
    remotes_slice
        .add_remote(&dir, "upstream", "https://github.com/org/upstream.git")
        .unwrap();
    remotes_slice
        .add_remote(&dir, "origin", "git@github.com:client/project.git")
        .unwrap();

    let snap_remotes = repo_slice.snapshot(&dir, 10).unwrap().remotes;
    assert_eq!(snap_remotes.len(), 2);
    assert_eq!(snap_remotes[0].name, "origin");
    assert_eq!(
        snap_remotes[0].fetch_url,
        "git@github.com:client/project.git"
    );
    assert_eq!(snap_remotes[1].name, "upstream");

    remotes_slice
        .set_remote_url(&dir, "origin", "git@github.com:client/project-v2.git")
        .unwrap();
    remotes_slice.remove_remote(&dir, "upstream").unwrap();
    let updated_remotes = repo_slice.snapshot(&dir, 10).unwrap().remotes;
    assert_eq!(updated_remotes.len(), 1);
    assert_eq!(
        updated_remotes[0].push_url,
        "git@github.com:client/project-v2.git"
    );

    // 2. Accidental secret committed in Commit 1, followed by normal code in Commit 2
    fs::write(dir.join(".env"), "API_TOKEN=top-secret-v1\n").unwrap();
    staging_slice.stage_all(&dir).unwrap();
    staging_slice
        .commit(&dir, "feat: add initial config")
        .unwrap();

    fs::write(dir.join("app.rs"), "fn main() {}\n").unwrap();
    fs::write(dir.join("debug.log"), "trace line\n").unwrap();
    staging_slice.stage_all(&dir).unwrap();
    staging_slice.commit(&dir, "feat: add app and log").unwrap();

    // 3. ignore_and_untrack appends pattern to .gitignore, untracks debug.log, and preserves local file
    staging_slice
        .ignore_and_untrack(&dir, "*.log", Some("debug.log"))
        .unwrap();
    assert!(dir.join("debug.log").exists());
    let gitignore_mid = fs::read_to_string(dir.join(".gitignore")).unwrap();
    assert!(gitignore_mid.lines().any(|l| l.trim() == "*.log"));
    staging_slice
        .commit(&dir, "chore: stop tracking log files")
        .unwrap();

    // 4. Local .env has newer unsaved edits when user triggers purge_file_from_history(".env", true)
    fs::write(dir.join(".env"), "API_TOKEN=local-preserved-v2\n").unwrap();
    staging_slice
        .purge_file_from_history(&dir, ".env", true)
        .unwrap();

    // Verify .env is 100% gone from every commit & ref in git history
    let log_out = Command::new("git")
        .current_dir(&dir)
        .args(["--no-pager", "log", "--all", "--full-history", "--oneline", "--", ".env"])
        .output()
        .unwrap();
    assert!(
        String::from_utf8_lossy(&log_out.stdout).trim().is_empty(),
        "Expected 0 commits referencing .env after history purge"
    );

    // Verify local .env file on disk was preserved intact with its latest local value
    let preserved_env = fs::read_to_string(dir.join(".env")).unwrap();
    assert_eq!(preserved_env, "API_TOKEN=local-preserved-v2\n");

    // Verify .gitignore now lists .env and app.rs commit remains intact
    let gitignore_final = fs::read_to_string(dir.join(".gitignore")).unwrap();
    assert!(gitignore_final.lines().any(|l| l.trim() == ".env"));
    assert!(dir.join("app.rs").exists());

    let _ = fs::remove_dir_all(&dir);
}

struct LocalBareHostingMock {
    bare_root: PathBuf,
}

impl RemoteHostingPort for LocalBareHostingMock {
    fn create_repository(
        &self,
        _profile: &GitProfile,
        token: &str,
        request: &CreateRemoteRepoRequest,
    ) -> DomainResult<CreatedRemoteRepo> {
        assert_eq!(token, "ghp_keychain_secret");
        let bare_repo = self.bare_root.join(format!("{}.git", request.name));
        fs::create_dir_all(&bare_repo).unwrap();
        assert!(
            Command::new("git")
                .current_dir(&bare_repo)
                .args(["init", "--bare"])
                .status()
                .unwrap()
                .success()
        );
        let url = bare_repo.to_string_lossy().to_string();
        Ok(CreatedRemoteRepo {
            remote_name: "origin".into(),
            web_url: format!("https://github.com/personal/{}", request.name),
            ssh_url: url.clone(),
            https_url: url.clone(),
            selected_remote_url: url,
            pushed: false,
        })
    }
}

#[test]
fn publish_repository_supports_both_client_manual_url_and_personal_api_provisioning() {
    let base = temp_repo_dir("dual-publish");
    let client_local = base.join("client-local");
    let client_bare = base.join("client-remote.git");
    let personal_local = base.join("personal-local");
    let hosting_bares = base.join("hosted");
    let cfg_file = base.join("publish-config.json");

    fs::create_dir_all(&client_bare).unwrap();
    assert!(
        Command::new("git")
            .current_dir(&client_bare)
            .args(["init", "--bare"])
            .status()
            .unwrap()
            .success()
    );

    let queries: Arc<dyn GitQueryPort> = Arc::new(Git2QueryAdapter::new());
    let config: Arc<dyn ConfigStorePort> = Arc::new(JsonConfigStore::new(cfg_file));
    let secrets: Arc<dyn SecretStorePort> = Arc::new(InMemorySecrets::default());
    let profiles = Arc::new(ProfilesSlice::new(config.clone(), secrets.clone()));
    let commands: Arc<dyn GitCommandPort> =
        Arc::new(GitCliCommandAdapter::with_auth_resolver(profiles.clone()));
    let hosting: Arc<dyn RemoteHostingPort> = Arc::new(LocalBareHostingMock {
        bare_root: hosting_bares,
    });

    let repo_slice = RepositorySlice::new(queries.clone(), config.clone());
    let staging_slice = StagingSlice::new(commands.clone());
    let remotes_slice = RemotesSlice::full(
        queries,
        commands.clone(),
        config,
        profiles.clone(),
        secrets,
        hosting,
    );

    // Save two profiles: one Client profile and one Personal GitHub profile with Keychain token
    profiles
        .save_profile(
            GitProfile {
                id: "client-acme".into(),
                name: "Client Acme".into(),
                color: "#f59e0b".into(),
                provider: GitProvider::Custom,
                provider_host: Some("git.acme.client".into()),
                git_name: "Consultant Dev".into(),
                git_email: "consultant@acme.client".into(),
                auth_mode: ProfileAuthMode::System,
            },
            None,
        )
        .unwrap();

    profiles
        .save_profile(
            GitProfile {
                id: "personal-gh".into(),
                name: "Personal GitHub".into(),
                color: "#22c55e".into(),
                provider: GitProvider::GitHub,
                provider_host: None,
                git_name: "Nathaniel Personal".into(),
                git_email: "nathaniel@personal.dev".into(),
                auth_mode: ProfileAuthMode::HttpsToken {
                    username: "x-access-token".into(),
                },
            },
            Some("ghp_keychain_secret"),
        )
        .unwrap();

    // Case A (Client): Work locally first with no remote, then connect client URL & push in 1 step
    repo_slice
        .init_and_open(&client_local, Some("main"), &*commands, 20)
        .unwrap();
    assert!(
        Command::new("git")
            .current_dir(&client_local)
            .args(["config", "user.name", "Local Draft"])
            .status()
            .unwrap()
            .success()
    );
    assert!(
        Command::new("git")
            .current_dir(&client_local)
            .args(["config", "user.email", "draft@local"])
            .status()
            .unwrap()
            .success()
    );
    assert!(
        Command::new("git")
            .current_dir(&client_local)
            .args(["config", "commit.gpgsign", "false"])
            .status()
            .unwrap()
            .success()
    );
    fs::write(client_local.join("deliverable.txt"), "v1\n").unwrap();
    staging_slice.stage_all(&client_local).unwrap();
    staging_slice
        .commit(&client_local, "feat: initial client work")
        .unwrap();

    let client_published = remotes_slice
        .publish_to_existing_url(
            &client_local,
            "origin",
            &client_bare.to_string_lossy(),
            Some("client-acme"),
        )
        .unwrap();
    assert!(client_published.pushed);
    assert_eq!(
        profiles
            .active_profile_for_repo(&client_local)
            .unwrap()
            .unwrap()
            .id,
        "client-acme"
    );
    let client_snap = repo_slice.snapshot(&client_local, 20).unwrap();
    assert_eq!(client_snap.remotes[0].name, "origin");
    assert_eq!(
        client_snap.branches[0].upstream.as_deref(),
        Some("origin/main")
    );

    // Case B (Personal): Init local repo, commit, then 1-click API create + origin bind + push
    repo_slice
        .init_and_open(&personal_local, Some("main"), &*commands, 20)
        .unwrap();
    assert!(
        Command::new("git")
            .current_dir(&personal_local)
            .args(["config", "commit.gpgsign", "false"])
            .status()
            .unwrap()
            .success()
    );
    profiles
        .assign_repo_profile_and_sync(&personal_local, Some("personal-gh"), &*commands)
        .unwrap();
    fs::write(personal_local.join("lib.rs"), "pub fn hello() {}\n").unwrap();
    staging_slice.stage_all(&personal_local).unwrap();
    staging_slice
        .commit(&personal_local, "feat: start personal crate")
        .unwrap();

    let personal_published = remotes_slice
        .create_and_publish_repo(
            &personal_local,
            CreateRemoteRepoRequest {
                profile_id: "personal-gh".into(),
                name: "awesome-rust-tool".into(),
                description: Some("Built with GitLoom".into()),
                private: true,
                transport: RemoteTransport::Ssh,
            },
            None,
        )
        .unwrap();
    assert!(personal_published.pushed);
    assert_eq!(
        personal_published.web_url,
        "https://github.com/personal/awesome-rust-tool"
    );
    let personal_snap = repo_slice.snapshot(&personal_local, 20).unwrap();
    assert_eq!(personal_snap.remotes[0].name, "origin");
    assert_eq!(
        personal_snap.branches[0].upstream.as_deref(),
        Some("origin/main")
    );

    let _ = fs::remove_dir_all(&base);
}

#[test]
fn process_logger_streams_real_git_events_and_rescues_protected_branch_push() {
    let base = temp_repo_dir("protected-branch-rescue");
    let bare_dir = base.join("remote-origin.git");
    let work_dir = base.join("workspace");
    fs::create_dir_all(&bare_dir).unwrap();
    fs::create_dir_all(&work_dir).unwrap();

    assert!(
        Command::new("git")
            .current_dir(&bare_dir)
            .args(["init", "--bare"])
            .status()
            .unwrap()
            .success()
    );

    let logger = Arc::new(InMemoryProcessLogger::new());
    let live_statuses = Arc::new(Mutex::new(Vec::new()));
    let live_clone = live_statuses.clone();
    logger.set_listener(move |entry| {
        live_clone
            .lock()
            .unwrap()
            .push((entry.title.clone(), entry.status));
    });

    let logger_port: Arc<dyn ProcessLogPort> = logger.clone();
    let queries: Arc<dyn GitQueryPort> = Arc::new(Git2QueryAdapter::new());
    let config: Arc<dyn ConfigStorePort> = Arc::new(NoopConfig);
    let commands: Arc<dyn GitCommandPort> =
        Arc::new(GitCliCommandAdapter::new().with_process_logger(logger_port.clone()));

    let repo_slice = RepositorySlice::new(queries.clone(), config.clone());
    let staging_slice = StagingSlice::new(commands.clone());
    let branches_slice = BranchesSlice::full(commands.clone(), queries, config.clone());
    let remotes_slice = RemotesSlice::with_config(commands.clone(), config);
    let log_slice = ActivityLogSlice::new(logger_port);

    // Initialize workspace on `master` and push initial baseline commit before enabling protection hook.
    repo_slice
        .init_and_open(&work_dir, Some("master"), &*commands, 20)
        .unwrap();
    assert!(
        Command::new("git")
            .current_dir(&work_dir)
            .args(["config", "user.name", "Nathaniel"])
            .status()
            .unwrap()
            .success()
    );
    assert!(
        Command::new("git")
            .current_dir(&work_dir)
            .args(["config", "user.email", "nathaniel@gitloom.dev"])
            .status()
            .unwrap()
            .success()
    );
    assert!(
        Command::new("git")
            .current_dir(&work_dir)
            .args(["config", "commit.gpgsign", "false"])
            .status()
            .unwrap()
            .success()
    );

    fs::write(work_dir.join("README.md"), "# GitLoom\n").unwrap();
    staging_slice.stage_all(&work_dir).unwrap();
    staging_slice.commit(&work_dir, "chore: initial baseline").unwrap();
    remotes_slice
        .add_remote(&work_dir, "origin", &bare_dir.to_string_lossy())
        .unwrap();
    remotes_slice.push(&work_dir).unwrap();

    // Install a pre-receive hook on bare remote simulating GitHub's GH013 PR-required rule on `master`.
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let hook_path = bare_dir.join("hooks").join("pre-receive");
        let hook_script = "#!/bin/sh\nwhile read oldrev newrev refname; do\n  if [ \"$refname\" = \"refs/heads/master\" ]; then\n    echo \"remote: error: GH013: Repository rule violations found for refs/heads/master.\" >&2\n    echo \"remote: - Changes must be made through a pull request.\" >&2\n    exit 1\n  fi\ndone\nexit 0\n";
        fs::write(&hook_path, hook_script).unwrap();
        fs::set_permissions(&hook_path, fs::Permissions::from_mode(0o755)).unwrap();
    }

    // Author a commit directly on `master` and try to push -> rejected by GH013!
    fs::write(work_dir.join("ai.rs"), "pub struct AiCatalog;\n").unwrap();
    staging_slice.stage_all(&work_dir).unwrap();
    staging_slice
        .commit(&work_dir, "feat(ai): define local catalog")
        .unwrap();

    #[cfg(unix)]
    {
        let push_err = remotes_slice.push(&work_dir).unwrap_err().to_string();
        assert!(is_protected_branch_push_error(&push_err));

        // Verify the failed `git push` is captured in ActivityLogSlice with full stderr & duration.
        let logs = log_slice.list_logs(Some(&work_dir));
        let failed_push = logs
            .iter()
            .find(|e| e.title == "git push" && e.status == ProcessLogStatus::Error)
            .expect("Expected failed git push entry in process logs");
        assert_eq!(failed_push.source, ProcessLogSource::Git);
        assert!(failed_push.duration_ms.is_some());
        assert!(failed_push.stderr.contains("GH013"));

        // 1-Click Protected Branch Rescue: moves commit to `feat/local-ai`, resets local `master` to `origin/master`, and pushes!
        let rescue = branches_slice
            .rescue_protected_branch_push(&work_dir, "master", "feat/local-ai", true)
            .unwrap();
        assert_eq!(rescue.new_branch, "feat/local-ai");
        assert_eq!(rescue.protected_branch, "master");
        assert_eq!(rescue.reset_to_ref.as_deref(), Some("origin/master"));
        assert!(rescue.pushed);

        let snap = repo_slice.snapshot(&work_dir, 20).unwrap();
        assert_eq!(snap.summary.current_branch.as_deref(), Some("feat/local-ai"));
        assert!(work_dir.join("ai.rs").exists());

        let master_info = snap
            .branches
            .iter()
            .find(|b| !b.is_remote && b.name == "master")
            .unwrap();
        assert_eq!(
            master_info.ahead, 0,
            "Local master should no longer be ahead of origin/master"
        );
        assert_eq!(master_info.behind, 0);

        let feat_info = snap
            .branches
            .iter()
            .find(|b| !b.is_remote && b.name == "feat/local-ai")
            .unwrap();
        assert_eq!(
            feat_info.upstream.as_deref(),
            Some("origin/feat/local-ai")
        );
        assert_eq!(feat_info.ahead, 0);
    }

    // Live listener received Running + terminal transitions, and clear_logs empties buffer cleanly.
    assert!(!live_statuses.lock().unwrap().is_empty());
    log_slice.clear_logs();
    assert!(log_slice.list_logs(None).is_empty());

    let _ = fs::remove_dir_all(&base);
}

#[test]
fn pull_request_templates_and_branch_comparison_roundtrip() {
    let base = temp_repo_dir("pr-templates-compare");
    let cfg_file = base.join("config.json");
    let work_dir = base.join("repo");
    fs::create_dir_all(&work_dir).unwrap();

    let queries: Arc<dyn GitQueryPort> = Arc::new(Git2QueryAdapter::new());
    let config: Arc<dyn ConfigStorePort> = Arc::new(JsonConfigStore::new(cfg_file));
    let commands: Arc<dyn GitCommandPort> = Arc::new(GitCliCommandAdapter::new());

    let repo_slice = RepositorySlice::new(queries.clone(), config.clone());
    let staging_slice = StagingSlice::new(commands.clone());
    let branches_slice = BranchesSlice::with_config(commands.clone(), config.clone());
    let remotes_slice = RemotesSlice::new(commands.clone());
    let pr_slice = PullRequestSlice::new(queries, config);

    repo_slice
        .init_and_open(&work_dir, Some("main"), &*commands, 20)
        .unwrap();
    assert!(
        Command::new("git")
            .current_dir(&work_dir)
            .args(["config", "user.name", "PR Tester"])
            .status()
            .unwrap()
            .success()
    );
    assert!(
        Command::new("git")
            .current_dir(&work_dir)
            .args(["config", "user.email", "pr@gitloom.dev"])
            .status()
            .unwrap()
            .success()
    );
    assert!(
        Command::new("git")
            .current_dir(&work_dir)
            .args(["config", "commit.gpgsign", "false"])
            .status()
            .unwrap()
            .success()
    );

    remotes_slice
        .add_remote(&work_dir, "origin", "git@github.com:Nathaniel-Ruiz/GitLoom.git")
        .unwrap();

    // Baseline commit on `main` including `.github/pull_request_template.md` and `.gitlab/merge_request_templates/Hotfix.md`
    fs::create_dir_all(work_dir.join(".github")).unwrap();
    fs::write(
        work_dir.join(".github/pull_request_template.md"),
        "## Repo Summary\n\n## Test Plan\n",
    )
    .unwrap();
    fs::create_dir_all(work_dir.join(".gitlab/merge_request_templates")).unwrap();
    fs::write(
        work_dir.join(".gitlab/merge_request_templates/Hotfix.md"),
        "## Incident\n\n## Rollback\n",
    )
    .unwrap();
    fs::write(work_dir.join("src_main.rs"), "fn main() {\n    println!(\"v1\");\n}\n").unwrap();
    staging_slice.stage_all(&work_dir).unwrap();
    staging_slice.commit(&work_dir, "chore: initial main").unwrap();

    // Create feature branch with 2 exclusive commits + noisy lockfile
    branches_slice
        .create_branch(&work_dir, "feat/pr-composer", true, None)
        .unwrap();
    fs::write(
        work_dir.join("src_main.rs"),
        "fn main() {\n    println!(\"v2\");\n    println!(\"pr ready\");\n}\n",
    )
    .unwrap();
    fs::write(work_dir.join("pnpm-lock.yaml"), "lockfileVersion: '9.0'\n").unwrap();
    staging_slice.stage_all(&work_dir).unwrap();
    staging_slice
        .commit(&work_dir, "feat(pr): add branch comparison")
        .unwrap();

    fs::write(work_dir.join("pr_helper.rs"), "pub fn helper() -> bool { true }\n").unwrap();
    staging_slice.stage_all(&work_dir).unwrap();
    staging_slice
        .commit(&work_dir, "test(pr): add pr helper test")
        .unwrap();

    // Save a custom user PR template
    pr_slice
        .save_custom_template(PrTemplate {
            id: "user-security".into(),
            name: "Security Review".into(),
            kind: PrChangeKind::Custom,
            source: PrTemplateSource::User,
            body_markdown: "## Threat Model\n- [ ] Audited".into(),
            is_builtin: false,
        })
        .unwrap();

    // 2 repo templates + 4 builtin templates + 1 custom user template = 7 templates
    let templates = pr_slice.list_templates(Some(&work_dir)).unwrap();
    assert_eq!(templates.len(), 7);
    assert_eq!(
        templates
            .iter()
            .filter(|t| t.source == PrTemplateSource::Repository)
            .count(),
        2
    );
    assert!(
        templates
            .iter()
            .any(|t| t.source == PrTemplateSource::Repository && t.kind == PrChangeKind::Hotfix)
    );

    // Compare `main..feat/pr-composer`
    let cmp = pr_slice
        .compare_branches(&work_dir, "main", "feat/pr-composer")
        .unwrap();
    assert_eq!(cmp.commits.len(), 2);
    assert_eq!(cmp.commits[0].message_summary, "test(pr): add pr helper test");
    assert_eq!(cmp.commits[1].message_summary, "feat(pr): add branch comparison");
    assert_eq!(cmp.files.len(), 3);
    assert_eq!(cmp.total_additions, 4);
    assert_eq!(cmp.total_deletions, 1);
    assert!(cmp.diff_excerpt.contains("src_main.rs"));
    assert!(cmp.diff_excerpt.contains("pnpm-lock.yaml (lockfile"));
    assert_eq!(
        cmp.compare_web_url.as_deref(),
        Some("https://github.com/Nathaniel-Ruiz/GitLoom/compare/main...feat/pr-composer?expand=1")
    );

    let _ = fs::remove_dir_all(&base);
}

#[test]
fn reflog_list_and_safe_undo_roundtrip() {
    let dir = temp_repo_dir("reflog-safe-undo");
    fs::create_dir_all(&dir).unwrap();

    let queries: Arc<dyn GitQueryPort> = Arc::new(Git2QueryAdapter::new());
    let config: Arc<dyn ConfigStorePort> = Arc::new(NoopConfig);
    let commands: Arc<dyn GitCommandPort> = Arc::new(GitCliCommandAdapter::new());

    let repo_slice = RepositorySlice::new(queries.clone(), config);
    let staging_slice = StagingSlice::new(commands.clone());
    let commits_slice = CommitsSlice::with_queries(commands.clone(), queries);

    repo_slice
        .init_and_open(&dir, Some("main"), &*commands, 20)
        .unwrap();
    assert!(
        Command::new("git")
            .current_dir(&dir)
            .args(["config", "user.name", "Reflog Tester"])
            .status()
            .unwrap()
            .success()
    );
    assert!(
        Command::new("git")
            .current_dir(&dir)
            .args(["config", "user.email", "reflog@gitloom.dev"])
            .status()
            .unwrap()
            .success()
    );
    assert!(
        Command::new("git")
            .current_dir(&dir)
            .args(["config", "commit.gpgsign", "false"])
            .status()
            .unwrap()
            .success()
    );

    // Commit 1 (baseline)
    fs::write(dir.join("notes.txt"), "line 1\n").unwrap();
    staging_slice.stage_all(&dir).unwrap();
    staging_slice.commit(&dir, "feat: add first note").unwrap();
    let first_oid = repo_slice
        .snapshot(&dir, 10)
        .unwrap()
        .summary
        .head_oid
        .unwrap();

    // Commit 2 (accidental commit we want to undo safely)
    fs::write(dir.join("notes.txt"), "line 1\nline 2 (draft)\n").unwrap();
    staging_slice.stage_all(&dir).unwrap();
    staging_slice
        .commit(&dir, "wip: accidental premature commit")
        .unwrap();

    // Inspect HEAD reflog: HEAD@{0} is the accidental commit, HEAD@{1} is `first_oid`
    let reflog = commits_slice.list_reflog(&dir, 20).unwrap();
    assert!(reflog.len() >= 2, "Expected at least 2 reflog entries");
    assert_eq!(reflog[0].index, 0);
    assert!(reflog[0].action.starts_with("commit"));
    assert_eq!(reflog[0].message, "wip: accidental premature commit");
    assert_eq!(reflog[1].index, 1);
    assert_eq!(reflog[1].new_oid, first_oid);
    assert_eq!(reflog[1].short_new_oid.len(), 7);

    // Safe Undo to HEAD@{1} using Soft reset: restores HEAD to `first_oid` while keeping `notes.txt` staged!
    commits_slice
        .reset_to_commit(&dir, &reflog[1].new_oid, ResetMode::Soft)
        .unwrap();

    let after_undo = repo_slice.snapshot(&dir, 10).unwrap();
    assert_eq!(
        after_undo.summary.head_oid.as_deref(),
        Some(first_oid.as_str())
    );
    assert_eq!(after_undo.status.staged.len(), 1);
    assert_eq!(after_undo.status.staged[0].path, "notes.txt");
    assert_eq!(
        fs::read_to_string(dir.join("notes.txt")).unwrap(),
        "line 1\nline 2 (draft)\n"
    );

    // And the reset itself was recorded as the newest reflog entry!
    let updated_reflog = commits_slice.list_reflog(&dir, 20).unwrap();
    assert_eq!(updated_reflog[0].action, "reset");
    assert_eq!(updated_reflog[0].new_oid, first_oid);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn repo_insights_and_merged_branch_cleanup_roundtrip() {
    let dir = temp_repo_dir("insights-merged-cleanup");
    fs::create_dir_all(&dir).unwrap();

    let queries: Arc<dyn GitQueryPort> = Arc::new(Git2QueryAdapter::new());
    let config: Arc<dyn ConfigStorePort> = Arc::new(NoopConfig);
    let commands: Arc<dyn GitCommandPort> = Arc::new(GitCliCommandAdapter::new());

    let repo_slice = RepositorySlice::new(queries.clone(), config.clone());
    let staging_slice = StagingSlice::new(commands.clone());
    let branches_slice = BranchesSlice::full(commands.clone(), queries, config);

    repo_slice
        .init_and_open(&dir, Some("main"), &*commands, 20)
        .unwrap();
    assert!(
        Command::new("git")
            .current_dir(&dir)
            .args(["config", "user.name", "Alice Dev"])
            .status()
            .unwrap()
            .success()
    );
    assert!(
        Command::new("git")
            .current_dir(&dir)
            .args(["config", "user.email", "alice@gitloom.dev"])
            .status()
            .unwrap()
            .success()
    );
    assert!(
        Command::new("git")
            .current_dir(&dir)
            .args(["config", "commit.gpgsign", "false"])
            .status()
            .unwrap()
            .success()
    );

    // 1. Baseline commit on `main`
    fs::write(dir.join("core.rs"), "pub fn v1() {}\n").unwrap();
    staging_slice.stage_all(&dir).unwrap();
    staging_slice.commit(&dir, "feat: baseline core").unwrap();

    // 2. Branch `feat/already-merged` -> commit -> merge into `main`
    branches_slice
        .create_branch(&dir, "feat/already-merged", true, None)
        .unwrap();
    fs::write(dir.join("core.rs"), "pub fn v1() {}\npub fn v2() {}\n").unwrap();
    fs::write(dir.join("merged_feature.rs"), "pub struct Done;\n").unwrap();
    staging_slice.stage_all(&dir).unwrap();
    staging_slice
        .commit(&dir, "feat: completed feature")
        .unwrap();

    branches_slice.checkout_branch(&dir, "main").unwrap();
    branches_slice
        .merge_branch(&dir, "feat/already-merged")
        .unwrap();

    // 3. Branch `feat/still-wip` -> unmerged commit, then switch back to `main`
    branches_slice
        .create_branch(&dir, "feat/still-wip", true, None)
        .unwrap();
    fs::write(dir.join("wip.rs"), "pub struct Wip;\n").unwrap();
    staging_slice.stage_all(&dir).unwrap();
    staging_slice.commit(&dir, "wip: unmerged work").unwrap();
    branches_slice.checkout_branch(&dir, "main").unwrap();

    // Compute repository insights against `main`
    let insights = branches_slice
        .compute_insights(&dir, Some("main"), 500)
        .unwrap();
    assert_eq!(insights.base_branch, "main");
    assert!(insights.total_commits >= 2);
    assert!(!insights.daily_activity.is_empty());
    assert_eq!(insights.top_authors[0].name, "Alice Dev");
    assert_eq!(insights.hot_files[0].path, "core.rs");
    assert_eq!(insights.hot_files[0].touches, 2);
    assert_eq!(insights.merged_branches, vec!["feat/already-merged"]);

    //Primary branch deletion without force is rejected
    assert!(
        branches_slice
            .delete_local_branch(&dir, "main", false)
            .is_err()
    );

    // Batch-delete merged branches safely (`git branch -d`)
    let cleanup = branches_slice
        .delete_merged_branches(&dir, &insights.merged_branches)
        .unwrap();
    assert_eq!(cleanup.deleted, vec!["feat/already-merged"]);
    assert!(cleanup.failed.is_empty());

    let snap = repo_slice.snapshot(&dir, 20).unwrap();
    let local_names: Vec<&str> = snap
        .branches
        .iter()
        .filter(|b| !b.is_remote)
        .map(|b| b.name.as_str())
        .collect();
    assert!(local_names.contains(&"main"));
    assert!(local_names.contains(&"feat/still-wip"));
    assert!(!local_names.contains(&"feat/already-merged"));

    let _ = fs::remove_dir_all(&dir);
}
