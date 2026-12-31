use std::path::PathBuf;

use application::slices::repository::RepoSnapshot;
use domain::{
    AiModelTier, AiOutputLanguage, AiRuntimeStatus, BatchDeleteBranchesResult, BranchComparison,
    CommandOutput, CommitGraph, ConflictResolutionChoice, ConflictResolutionResult,
    ConflictResolutionSuggestion, CreateRemoteRepoRequest, CreatedRemoteRepo, DiffFile,
    FileConflictsReport, GeneratedPrDraft, GitPreferences, GitProfile, PrTemplate, ProcessLogEntry,
    ProtectedBranchRescueResult, RecentRepository, ReflogEntry, RepoInsights, ResetMode,
};
use tauri::{AppHandle, State};

use crate::state::AppState;

type CmdResult<T> = Result<T, String>;

fn map_err<E: std::fmt::Display>(err: E) -> String {
    err.to_string()
}

// ── Queries (CQRS Read) ─────────────────────────────────────────────────────

#[tauri::command]
pub fn list_recent_repositories(state: State<'_, AppState>) -> CmdResult<Vec<RecentRepository>> {
    state.repository.list_recent().map_err(map_err)
}

#[tauri::command]
pub fn open_repository(
    app: AppHandle,
    state: State<'_, AppState>,
    repo_path: String,
    limit: Option<usize>,
) -> CmdResult<RepoSnapshot> {
    let path = PathBuf::from(repo_path);
    let snapshot = state
        .repository
        .open_and_snapshot(&path, limit.unwrap_or(250))
        .map_err(map_err)?;
    state
        .watcher
        .watch_repository(PathBuf::from(&snapshot.summary.path), app);
    Ok(snapshot)
}

#[tauri::command]
pub fn init_repository(
    app: AppHandle,
    state: State<'_, AppState>,
    repo_path: String,
    default_branch: Option<String>,
    limit: Option<usize>,
) -> CmdResult<RepoSnapshot> {
    let path = PathBuf::from(repo_path);
    let snapshot = state
        .repository
        .init_and_open(
            &path,
            default_branch.as_deref(),
            &*state.raw_commands,
            limit.unwrap_or(250),
        )
        .map_err(map_err)?;
    state
        .watcher
        .watch_repository(PathBuf::from(&snapshot.summary.path), app);
    Ok(snapshot)
}

#[tauri::command]
pub fn get_repo_snapshot(
    state: State<'_, AppState>,
    repo_path: String,
    limit: Option<usize>,
) -> CmdResult<RepoSnapshot> {
    let path = PathBuf::from(repo_path);
    state
        .repository
        .snapshot(&path, limit.unwrap_or(250))
        .map_err(map_err)
}

#[tauri::command]
pub fn get_commit_graph(
    state: State<'_, AppState>,
    repo_path: String,
    limit: Option<usize>,
) -> CmdResult<CommitGraph> {
    let path = PathBuf::from(repo_path);
    state
        .graph
        .get_commit_graph(&path, limit.unwrap_or(250))
        .map_err(map_err)
}

#[tauri::command]
pub fn get_commit_diff(
    state: State<'_, AppState>,
    repo_path: String,
    oid: String,
) -> CmdResult<Vec<DiffFile>> {
    let path = PathBuf::from(repo_path);
    state.diff.get_commit_diff(&path, &oid).map_err(map_err)
}

#[tauri::command]
pub fn get_working_file_diff(
    state: State<'_, AppState>,
    repo_path: String,
    file_path: String,
    staged: bool,
) -> CmdResult<DiffFile> {
    let path = PathBuf::from(repo_path);
    state
        .diff
        .get_working_file_diff(&path, &file_path, staged)
        .map_err(map_err)
}

// ── Commands (CQRS Write) ───────────────────────────────────────────────────

#[tauri::command]
pub fn stage_file(state: State<'_, AppState>, repo_path: String, file_path: String) -> CmdResult<()> {
    let path = PathBuf::from(repo_path);
    state.staging.stage_file(&path, &file_path).map_err(map_err)
}

#[tauri::command]
pub fn unstage_file(
    state: State<'_, AppState>,
    repo_path: String,
    file_path: String,
) -> CmdResult<()> {
    let path = PathBuf::from(repo_path);
    state
        .staging
        .unstage_file(&path, &file_path)
        .map_err(map_err)
}

#[tauri::command]
pub fn stage_all(state: State<'_, AppState>, repo_path: String) -> CmdResult<()> {
    let path = PathBuf::from(repo_path);
    state.staging.stage_all(&path).map_err(map_err)
}

#[tauri::command]
pub fn unstage_all(state: State<'_, AppState>, repo_path: String) -> CmdResult<()> {
    let path = PathBuf::from(repo_path);
    state.staging.unstage_all(&path).map_err(map_err)
}

#[tauri::command]
pub fn discard_file(
    state: State<'_, AppState>,
    repo_path: String,
    file_path: String,
    untracked: bool,
) -> CmdResult<()> {
    let path = PathBuf::from(repo_path);
    state
        .staging
        .discard_file(&path, &file_path, untracked)
        .map_err(map_err)
}

#[tauri::command]
pub fn ignore_and_untrack(
    state: State<'_, AppState>,
    repo_path: String,
    pattern: String,
    target_path: Option<String>,
) -> CmdResult<CommandOutput> {
    let path = PathBuf::from(repo_path);
    state
        .staging
        .ignore_and_untrack(&path, &pattern, target_path.as_deref())
        .map_err(map_err)
}

#[tauri::command]
pub fn purge_file_from_history(
    state: State<'_, AppState>,
    repo_path: String,
    file_path: String,
    add_to_gitignore: bool,
) -> CmdResult<CommandOutput> {
    let path = PathBuf::from(repo_path);
    state
        .staging
        .purge_file_from_history(&path, &file_path, add_to_gitignore)
        .map_err(map_err)
}

#[tauri::command]
pub fn create_commit(
    state: State<'_, AppState>,
    repo_path: String,
    message: String,
) -> CmdResult<CommandOutput> {
    let path = PathBuf::from(repo_path);
    state.staging.commit(&path, &message).map_err(map_err)
}

#[tauri::command]
pub fn create_commit_amend(
    state: State<'_, AppState>,
    repo_path: String,
    message: String,
) -> CmdResult<CommandOutput> {
    let path = PathBuf::from(repo_path);
    state
        .staging
        .commit_amend(&path, &message)
        .map_err(map_err)
}

#[tauri::command]
pub fn stage_hunk(state: State<'_, AppState>, repo_path: String, patch: String) -> CmdResult<()> {
    let path = PathBuf::from(repo_path);
    state.staging.stage_hunk(&path, &patch).map_err(map_err)
}

#[tauri::command]
pub fn unstage_hunk(state: State<'_, AppState>, repo_path: String, patch: String) -> CmdResult<()> {
    let path = PathBuf::from(repo_path);
    state.staging.unstage_hunk(&path, &patch).map_err(map_err)
}

#[tauri::command]
pub fn create_branch(
    state: State<'_, AppState>,
    repo_path: String,
    branch_name: String,
    checkout: bool,
    start_point: Option<String>,
) -> CmdResult<CommandOutput> {
    let path = PathBuf::from(repo_path);
    state
        .branches
        .create_branch(&path, &branch_name, checkout, start_point.as_deref())
        .map_err(map_err)
}

#[tauri::command]
pub fn checkout_branch(
    state: State<'_, AppState>,
    repo_path: String,
    branch_name: String,
) -> CmdResult<CommandOutput> {
    let path = PathBuf::from(repo_path);
    state
        .branches
        .checkout_branch(&path, &branch_name)
        .map_err(map_err)
}

#[tauri::command]
pub fn merge_branch(
    state: State<'_, AppState>,
    repo_path: String,
    branch_name: String,
) -> CmdResult<CommandOutput> {
    let path = PathBuf::from(repo_path);
    state
        .branches
        .merge_branch(&path, &branch_name)
        .map_err(map_err)
}

#[tauri::command]
pub fn rebase_branch(
    state: State<'_, AppState>,
    repo_path: String,
    onto_branch: String,
) -> CmdResult<CommandOutput> {
    let path = PathBuf::from(repo_path);
    state
        .branches
        .rebase_branch(&path, &onto_branch)
        .map_err(map_err)
}

#[tauri::command]
pub fn get_repo_insights(
    state: State<'_, AppState>,
    repo_path: String,
    base_branch: Option<String>,
    max_commits: Option<usize>,
) -> CmdResult<RepoInsights> {
    let path = PathBuf::from(repo_path);
    state
        .branches
        .compute_insights(&path, base_branch.as_deref(), max_commits.unwrap_or(800))
        .map_err(map_err)
}

#[tauri::command]
pub fn delete_local_branch(
    state: State<'_, AppState>,
    repo_path: String,
    branch_name: String,
    force: Option<bool>,
) -> CmdResult<CommandOutput> {
    let path = PathBuf::from(repo_path);
    state
        .branches
        .delete_local_branch(&path, &branch_name, force.unwrap_or(false))
        .map_err(map_err)
}

#[tauri::command]
pub fn delete_merged_branches(
    state: State<'_, AppState>,
    repo_path: String,
    branch_names: Vec<String>,
) -> CmdResult<BatchDeleteBranchesResult> {
    let path = PathBuf::from(repo_path);
    state
        .branches
        .delete_merged_branches(&path, &branch_names)
        .map_err(map_err)
}

#[tauri::command]
pub fn cherry_pick(
    state: State<'_, AppState>,
    repo_path: String,
    oid: String,
) -> CmdResult<CommandOutput> {
    let path = PathBuf::from(repo_path);
    state.commits.cherry_pick(&path, &oid).map_err(map_err)
}

#[tauri::command]
pub fn reset_to_commit(
    state: State<'_, AppState>,
    repo_path: String,
    oid: String,
    mode: ResetMode,
) -> CmdResult<CommandOutput> {
    let path = PathBuf::from(repo_path);
    state
        .commits
        .reset_to_commit(&path, &oid, mode)
        .map_err(map_err)
}

#[tauri::command]
pub fn get_reflog(
    state: State<'_, AppState>,
    repo_path: String,
    limit: Option<usize>,
) -> CmdResult<Vec<ReflogEntry>> {
    let path = PathBuf::from(repo_path);
    state
        .commits
        .list_reflog(&path, limit.unwrap_or(40))
        .map_err(map_err)
}

#[tauri::command]
pub fn stash_save(
    state: State<'_, AppState>,
    repo_path: String,
    message: Option<String>,
    include_untracked: bool,
) -> CmdResult<CommandOutput> {
    let path = PathBuf::from(repo_path);
    state
        .stash
        .save(&path, message.as_deref(), include_untracked)
        .map_err(map_err)
}

#[tauri::command]
pub fn stash_apply(
    state: State<'_, AppState>,
    repo_path: String,
    index: usize,
) -> CmdResult<CommandOutput> {
    let path = PathBuf::from(repo_path);
    state.stash.apply(&path, index).map_err(map_err)
}

#[tauri::command]
pub fn stash_pop(
    state: State<'_, AppState>,
    repo_path: String,
    index: usize,
) -> CmdResult<CommandOutput> {
    let path = PathBuf::from(repo_path);
    state.stash.pop(&path, index).map_err(map_err)
}

#[tauri::command]
pub fn stash_drop(
    state: State<'_, AppState>,
    repo_path: String,
    index: usize,
) -> CmdResult<CommandOutput> {
    let path = PathBuf::from(repo_path);
    state.stash.drop(&path, index).map_err(map_err)
}

#[tauri::command]
pub fn add_remote(
    state: State<'_, AppState>,
    repo_path: String,
    name: String,
    url: String,
) -> CmdResult<CommandOutput> {
    let path = PathBuf::from(repo_path);
    state.remotes.add_remote(&path, &name, &url).map_err(map_err)
}

#[tauri::command]
pub fn set_remote_url(
    state: State<'_, AppState>,
    repo_path: String,
    name: String,
    url: String,
) -> CmdResult<CommandOutput> {
    let path = PathBuf::from(repo_path);
    state
        .remotes
        .set_remote_url(&path, &name, &url)
        .map_err(map_err)
}

#[tauri::command]
pub fn remove_remote(
    state: State<'_, AppState>,
    repo_path: String,
    name: String,
) -> CmdResult<CommandOutput> {
    let path = PathBuf::from(repo_path);
    state.remotes.remove_remote(&path, &name).map_err(map_err)
}

#[tauri::command]
pub fn publish_existing_remote(
    state: State<'_, AppState>,
    repo_path: String,
    remote_name: String,
    remote_url: String,
    profile_id: Option<String>,
) -> CmdResult<CreatedRemoteRepo> {
    let path = PathBuf::from(repo_path);
    state
        .remotes
        .publish_to_existing_url(&path, &remote_name, &remote_url, profile_id.as_deref())
        .map_err(map_err)
}

#[tauri::command]
pub fn create_and_publish_remote(
    state: State<'_, AppState>,
    repo_path: String,
    request: CreateRemoteRepoRequest,
    api_token: Option<String>,
) -> CmdResult<CreatedRemoteRepo> {
    let path = PathBuf::from(repo_path);
    state
        .remotes
        .create_and_publish_repo(&path, request, api_token.as_deref())
        .map_err(map_err)
}

#[tauri::command]
pub fn git_fetch(state: State<'_, AppState>, repo_path: String) -> CmdResult<CommandOutput> {
    let path = PathBuf::from(repo_path);
    state.remotes.fetch(&path).map_err(map_err)
}

#[tauri::command]
pub fn git_pull(state: State<'_, AppState>, repo_path: String) -> CmdResult<CommandOutput> {
    let path = PathBuf::from(repo_path);
    state.remotes.pull(&path).map_err(map_err)
}

#[tauri::command]
pub fn git_push(state: State<'_, AppState>, repo_path: String) -> CmdResult<CommandOutput> {
    let path = PathBuf::from(repo_path);
    state.remotes.push(&path).map_err(map_err)
}

// ── Profiles & Multi-Account Identity (SPEC-005) ────────────────────────────

#[tauri::command]
pub fn list_profiles(state: State<'_, AppState>) -> CmdResult<Vec<GitProfile>> {
    state.profiles.list_profiles().map_err(map_err)
}

#[tauri::command]
pub fn save_profile(
    state: State<'_, AppState>,
    profile: GitProfile,
    token: Option<String>,
) -> CmdResult<Vec<GitProfile>> {
    state
        .profiles
        .save_profile(profile, token.as_deref())
        .map_err(map_err)
}

#[tauri::command]
pub fn delete_profile(
    state: State<'_, AppState>,
    profile_id: String,
) -> CmdResult<Vec<GitProfile>> {
    state.profiles.delete_profile(&profile_id).map_err(map_err)
}

#[tauri::command]
pub fn has_profile_token(state: State<'_, AppState>, profile_id: String) -> CmdResult<bool> {
    state
        .profiles
        .has_stored_token(&profile_id)
        .map_err(map_err)
}

#[tauri::command]
pub fn get_repo_profile(
    state: State<'_, AppState>,
    repo_path: String,
) -> CmdResult<Option<GitProfile>> {
    let path = PathBuf::from(repo_path);
    state
        .profiles
        .active_profile_for_repo(&path)
        .map_err(map_err)
}

#[tauri::command]
pub fn assign_repo_profile(
    state: State<'_, AppState>,
    repo_path: String,
    profile_id: Option<String>,
) -> CmdResult<Option<GitProfile>> {
    let path = PathBuf::from(repo_path);
    state
        .profiles
        .assign_repo_profile_and_sync(&path, profile_id.as_deref(), &*state.raw_commands)
        .map_err(map_err)
}

// ── Git Preferences & Workflow Settings (SPEC-007) ──────────────────────────

#[tauri::command]
pub fn get_git_preferences(state: State<'_, AppState>) -> CmdResult<GitPreferences> {
    state.preferences.get_preferences().map_err(map_err)
}

#[tauri::command]
pub fn save_git_preferences(
    state: State<'_, AppState>,
    preferences: GitPreferences,
) -> CmdResult<GitPreferences> {
    state
        .preferences
        .save_preferences(preferences)
        .map_err(map_err)
}

// ── Activity / Process Log & Protected Branch Rescue (SPEC-011) ─────────────

#[tauri::command]
pub fn list_process_logs(
    state: State<'_, AppState>,
    repo_path: Option<String>,
) -> CmdResult<Vec<ProcessLogEntry>> {
    let filter_path = repo_path
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .map(PathBuf::from);
    Ok(state.activity_log.list_logs(filter_path.as_deref()))
}

#[tauri::command]
pub fn clear_process_logs(state: State<'_, AppState>) -> CmdResult<()> {
    state.activity_log.clear_logs();
    Ok(())
}

#[tauri::command]
pub fn rescue_protected_branch_push(
    state: State<'_, AppState>,
    repo_path: String,
    protected_branch: String,
    new_branch: String,
    push_new_branch: bool,
) -> CmdResult<ProtectedBranchRescueResult> {
    let path = PathBuf::from(repo_path);
    state
        .branches
        .rescue_protected_branch_push(&path, &protected_branch, &new_branch, push_new_branch)
        .map_err(map_err)
}

// ── Local AI On-Demand Sidecar & Merge Conflicts (SPEC-006) ─────────────────

#[tauri::command]
pub fn ai_get_status(state: State<'_, AppState>) -> CmdResult<AiRuntimeStatus> {
    state.ai.status().map_err(map_err)
}

#[tauri::command]
pub fn ai_set_tier(
    state: State<'_, AppState>,
    tier: AiModelTier,
) -> CmdResult<AiRuntimeStatus> {
    state.ai.set_preferred_tier(tier).map_err(map_err)
}

#[tauri::command]
pub fn ai_set_language(
    state: State<'_, AppState>,
    language: AiOutputLanguage,
) -> CmdResult<AiRuntimeStatus> {
    state.ai.set_preferred_language(language).map_err(map_err)
}

#[tauri::command]
pub async fn ai_download_setup(
    state: State<'_, AppState>,
    tier: AiModelTier,
) -> CmdResult<AiRuntimeStatus> {
    let ai = state.ai.clone();
    tauri::async_runtime::spawn_blocking(move || ai.download_model(tier))
        .await
        .map_err(map_err)?
        .map_err(map_err)
}

#[tauri::command]
pub fn ai_stop_engine(state: State<'_, AppState>) -> CmdResult<AiRuntimeStatus> {
    state.ai.stop_engine().map_err(map_err)
}

#[tauri::command]
pub async fn ai_generate_commit_message(
    state: State<'_, AppState>,
    repo_path: String,
) -> CmdResult<String> {
    let ai = state.ai.clone();
    let path = PathBuf::from(repo_path);
    tauri::async_runtime::spawn_blocking(move || ai.generate_commit_message(&path))
        .await
        .map_err(map_err)?
        .map_err(map_err)
}

#[tauri::command]
pub async fn ai_suggest_conflict_resolution(
    state: State<'_, AppState>,
    repo_path: String,
    file_path: String,
    block_index: usize,
) -> CmdResult<ConflictResolutionSuggestion> {
    let conflicts = state.conflicts.clone();
    let path = PathBuf::from(repo_path);
    tauri::async_runtime::spawn_blocking(move || {
        conflicts.suggest_block_resolution(&path, &file_path, block_index)
    })
    .await
    .map_err(map_err)?
    .map_err(map_err)
}

#[tauri::command]
pub fn get_file_conflicts(
    state: State<'_, AppState>,
    repo_path: String,
    file_path: String,
) -> CmdResult<FileConflictsReport> {
    let path = PathBuf::from(repo_path);
    state
        .conflicts
        .inspect_file_conflicts(&path, &file_path)
        .map_err(map_err)
}

#[tauri::command]
pub fn resolve_conflict_block(
    state: State<'_, AppState>,
    repo_path: String,
    file_path: String,
    block_index: usize,
    choice: ConflictResolutionChoice,
    auto_stage_when_clear: bool,
) -> CmdResult<ConflictResolutionResult> {
    let path = PathBuf::from(repo_path);
    state
        .conflicts
        .resolve_conflict_block(
            &path,
            &file_path,
            block_index,
            choice,
            auto_stage_when_clear,
        )
        .map_err(map_err)
}

// ── Pull Request Templates & Local AI Composer (SPEC-008) ───────────────────

#[tauri::command]
pub fn list_pr_templates(
    state: State<'_, AppState>,
    repo_path: Option<String>,
) -> CmdResult<Vec<PrTemplate>> {
    let path = repo_path
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .map(PathBuf::from);
    state
        .pull_requests
        .list_templates(path.as_deref())
        .map_err(map_err)
}

#[tauri::command]
pub fn save_custom_pr_template(
    state: State<'_, AppState>,
    template: PrTemplate,
    repo_path: Option<String>,
) -> CmdResult<Vec<PrTemplate>> {
    state
        .pull_requests
        .save_custom_template(template)
        .map_err(map_err)?;
    let path = repo_path
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .map(PathBuf::from);
    state
        .pull_requests
        .list_templates(path.as_deref())
        .map_err(map_err)
}

#[tauri::command]
pub fn delete_custom_pr_template(
    state: State<'_, AppState>,
    template_id: String,
    repo_path: Option<String>,
) -> CmdResult<Vec<PrTemplate>> {
    state
        .pull_requests
        .delete_custom_template(&template_id)
        .map_err(map_err)?;
    let path = repo_path
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .map(PathBuf::from);
    state
        .pull_requests
        .list_templates(path.as_deref())
        .map_err(map_err)
}

#[tauri::command]
pub fn compare_pr_branches(
    state: State<'_, AppState>,
    repo_path: String,
    base_ref: String,
    head_ref: String,
) -> CmdResult<BranchComparison> {
    let path = PathBuf::from(repo_path);
    state
        .pull_requests
        .compare_branches(&path, &base_ref, &head_ref)
        .map_err(map_err)
}

#[tauri::command]
pub async fn ai_generate_pr_draft(
    state: State<'_, AppState>,
    repo_path: String,
    base_ref: String,
    head_ref: String,
    template: PrTemplate,
) -> CmdResult<GeneratedPrDraft> {
    let pull_requests = state.pull_requests.clone();
    let ai = state.ai.clone();
    let path = PathBuf::from(repo_path);
    tauri::async_runtime::spawn_blocking(move || {
        let comparison = pull_requests.compare_branches(&path, &base_ref, &head_ref)?;
        ai.generate_pr_draft(&template, &comparison)
    })
    .await
    .map_err(map_err)?
    .map_err(map_err)
}

#[tauri::command]
pub fn open_external_url(url: String) -> CmdResult<()> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
        return Err("Only http:// and https:// URLs can be opened externally".to_string());
    }
    if trimmed.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err("URL contains invalid control or whitespace characters".to_string());
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(trimmed)
            .spawn()
            .map_err(map_err)?;
    }

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", trimmed])
            .creation_flags(0x0800_0000)
            .spawn()
            .map_err(map_err)?;
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(trimmed)
            .spawn()
            .map_err(map_err)?;
    }

    Ok(())
}
