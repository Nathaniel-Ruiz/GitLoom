use std::path::Path;

use domain::{
    AiModelTier, AiOutputLanguage, AiRuntimeStatus, BranchComparison, BranchInfo, CommandOutput,
    CommitSummary, ConflictBlock, ConflictResolutionSuggestion, CreateRemoteRepoRequest,
    CreatedRemoteRepo, DiffFile, DomainError, DomainResult, GeneratedPrDraft, GitExecutionAuth,
    GitPreferences, GitProfile, MergeStrategy, PrTemplate, ProcessLogEntry, ProcessLogSource,
    ProcessLogStatus, PullStrategy, RecentRepository, ReflogEntry, RemoteInfo, RepoInsights,
    RepoSummary, ResetMode, StashEntry, WorkingTreeStatus,
};

/// CQRS Read Port: fast, side-effect-free repository inspection (implemented via `git2`).
pub trait GitQueryPort: Send + Sync {
    fn open_summary(&self, repo_path: &Path) -> DomainResult<RepoSummary>;
    fn list_branches(&self, repo_path: &Path) -> DomainResult<Vec<BranchInfo>>;
    fn list_remotes(&self, repo_path: &Path) -> DomainResult<Vec<RemoteInfo>>;
    fn list_commits(&self, repo_path: &Path, limit: usize) -> DomainResult<Vec<CommitSummary>>;
    fn list_stashes(&self, repo_path: &Path) -> DomainResult<Vec<StashEntry>>;
    fn working_status(&self, repo_path: &Path) -> DomainResult<WorkingTreeStatus>;
    fn commit_diff(&self, repo_path: &Path, oid: &str) -> DomainResult<Vec<DiffFile>>;
    fn working_file_diff(
        &self,
        repo_path: &Path,
        file_path: &str,
        staged: bool,
    ) -> DomainResult<DiffFile>;
    fn compare_branches(
        &self,
        _repo_path: &Path,
        _base_ref: &str,
        _head_ref: &str,
    ) -> DomainResult<BranchComparison> {
        Err(DomainError::GitRead(
            "compare_branches is not implemented for this query adapter".into(),
        ))
    }
    fn discover_repo_pr_templates(&self, _repo_path: &Path) -> DomainResult<Vec<PrTemplate>> {
        Ok(vec![])
    }
    fn remote_web_url(&self, _repo_path: &Path) -> DomainResult<Option<String>> {
        Ok(None)
    }
    fn list_reflog(&self, _repo_path: &Path, _limit: usize) -> DomainResult<Vec<ReflogEntry>> {
        Ok(vec![])
    }
    fn compute_repo_insights(
        &self,
        _repo_path: &Path,
        _base_branch: Option<&str>,
        _max_commits: usize,
    ) -> DomainResult<RepoInsights> {
        Err(DomainError::GitRead(
            "compute_repo_insights is not implemented for this query adapter".into(),
        ))
    }
}

/// CQRS Write Port: repository mutations & remote commands (implemented via `git` CLI
/// so user SSH keys, credential helpers, GPG signing, and hooks work automatically).
pub trait GitCommandPort: Send + Sync {
    fn init_repository(&self, repo_path: &Path, default_branch: &str)
        -> DomainResult<CommandOutput>;
    fn stage_file(&self, repo_path: &Path, file_path: &str) -> DomainResult<()>;
    fn unstage_file(&self, repo_path: &Path, file_path: &str) -> DomainResult<()>;
    fn stage_all(&self, repo_path: &Path) -> DomainResult<()>;
    fn unstage_all(&self, repo_path: &Path) -> DomainResult<()>;
    fn discard_file(&self, repo_path: &Path, file_path: &str, untracked: bool) -> DomainResult<()>;
    fn ignore_and_untrack(
        &self,
        repo_path: &Path,
        pattern: &str,
        target_path: Option<&str>,
    ) -> DomainResult<CommandOutput>;
    fn purge_file_from_history(
        &self,
        repo_path: &Path,
        file_path: &str,
        add_to_gitignore: bool,
    ) -> DomainResult<CommandOutput>;
    fn apply_hunk_patch(&self, repo_path: &Path, patch: &str, reverse: bool) -> DomainResult<()>;
    fn commit(&self, repo_path: &Path, message: &str) -> DomainResult<CommandOutput>;
    fn commit_amend(&self, repo_path: &Path, message: &str) -> DomainResult<CommandOutput>;
    fn create_branch(
        &self,
        repo_path: &Path,
        branch_name: &str,
        checkout: bool,
        start_point: Option<&str>,
    ) -> DomainResult<CommandOutput>;
    fn checkout_branch(&self, repo_path: &Path, branch_name: &str) -> DomainResult<CommandOutput>;
    fn force_move_branch(
        &self,
        _repo_path: &Path,
        _branch_name: &str,
        _target_ref: &str,
    ) -> DomainResult<CommandOutput> {
        Err(DomainError::GitCommand(
            "force_move_branch is not implemented for this adapter".into(),
        ))
    }
    fn delete_local_branch(
        &self,
        _repo_path: &Path,
        _branch_name: &str,
        _force: bool,
    ) -> DomainResult<CommandOutput> {
        Err(DomainError::GitCommand(
            "delete_local_branch is not implemented for this adapter".into(),
        ))
    }
    fn merge_branch(
        &self,
        repo_path: &Path,
        branch_name: &str,
        strategy: MergeStrategy,
    ) -> DomainResult<CommandOutput>;
    fn rebase_branch(
        &self,
        repo_path: &Path,
        onto_branch: &str,
        auto_stash: bool,
    ) -> DomainResult<CommandOutput>;
    fn cherry_pick(&self, repo_path: &Path, oid: &str) -> DomainResult<CommandOutput>;
    fn reset_to_commit(
        &self,
        repo_path: &Path,
        oid: &str,
        mode: ResetMode,
    ) -> DomainResult<CommandOutput>;
    fn stash_save(
        &self,
        repo_path: &Path,
        message: Option<&str>,
        include_untracked: bool,
    ) -> DomainResult<CommandOutput>;
    fn stash_apply(&self, repo_path: &Path, index: usize) -> DomainResult<CommandOutput>;
    fn stash_pop(&self, repo_path: &Path, index: usize) -> DomainResult<CommandOutput>;
    fn stash_drop(&self, repo_path: &Path, index: usize) -> DomainResult<CommandOutput>;
    fn add_remote(&self, repo_path: &Path, name: &str, url: &str) -> DomainResult<CommandOutput>;
    fn set_remote_url(
        &self,
        repo_path: &Path,
        name: &str,
        url: &str,
    ) -> DomainResult<CommandOutput>;
    fn remove_remote(&self, repo_path: &Path, name: &str) -> DomainResult<CommandOutput>;
    fn fetch(&self, repo_path: &Path, prune: bool) -> DomainResult<CommandOutput>;
    fn pull(
        &self,
        repo_path: &Path,
        strategy: PullStrategy,
        auto_stash: bool,
    ) -> DomainResult<CommandOutput>;
    fn push(&self, repo_path: &Path, auto_set_upstream: bool) -> DomainResult<CommandOutput>;
    fn push_to_remote(&self, repo_path: &Path, remote_name: &str) -> DomainResult<CommandOutput>;
    fn apply_local_identity(
        &self,
        repo_path: &Path,
        git_name: &str,
        git_email: &str,
    ) -> DomainResult<()>;
}

/// Resolves the active profile execution context (identity + SSH/HTTPS auth) for a repository.
pub trait AuthResolverPort: Send + Sync {
    fn resolve_auth(&self, repo_path: &Path) -> DomainResult<Option<GitExecutionAuth>>;
}

/// Persistence port for user-level preferences, profiles (metadata only), and recently opened repositories.
pub trait ConfigStorePort: Send + Sync {
    fn load_recent(&self) -> DomainResult<Vec<RecentRepository>>;
    fn record_recent(&self, path: &Path, name: &str) -> DomainResult<Vec<RecentRepository>>;
    fn list_profiles(&self) -> DomainResult<Vec<GitProfile>>;
    fn save_profile(&self, profile: GitProfile) -> DomainResult<Vec<GitProfile>>;
    fn delete_profile(&self, profile_id: &str) -> DomainResult<Vec<GitProfile>>;
    fn get_repo_profile(&self, repo_path: &Path) -> DomainResult<Option<String>>;
    fn set_repo_profile(&self, repo_path: &Path, profile_id: Option<&str>) -> DomainResult<()>;
    fn load_preferences(&self) -> DomainResult<GitPreferences> {
        Ok(GitPreferences::default())
    }
    fn save_preferences(&self, preferences: GitPreferences) -> DomainResult<GitPreferences> {
        Ok(preferences)
    }
    fn load_preferred_ai_tier(&self) -> DomainResult<AiModelTier> {
        Ok(AiModelTier::default())
    }
    fn save_preferred_ai_tier(&self, tier: AiModelTier) -> DomainResult<AiModelTier> {
        Ok(tier)
    }
    fn load_preferred_ai_language(&self) -> DomainResult<AiOutputLanguage> {
        Ok(AiOutputLanguage::default())
    }
    fn save_preferred_ai_language(
        &self,
        language: AiOutputLanguage,
    ) -> DomainResult<AiOutputLanguage> {
        Ok(language)
    }
    fn list_custom_pr_templates(&self) -> DomainResult<Vec<PrTemplate>> {
        Ok(vec![])
    }
    fn save_custom_pr_template(&self, template: PrTemplate) -> DomainResult<Vec<PrTemplate>> {
        Ok(vec![template])
    }
    fn delete_custom_pr_template(&self, _template_id: &str) -> DomainResult<Vec<PrTemplate>> {
        Ok(vec![])
    }
}

/// Secure OS-native credential vault port (e.g. macOS Keychain, Windows Credential Manager, Linux Secret Service).
pub trait SecretStorePort: Send + Sync {
    fn set_token(&self, profile_id: &str, token: &str) -> DomainResult<()>;
    fn get_token(&self, profile_id: &str) -> DomainResult<Option<String>>;
    fn delete_token(&self, profile_id: &str) -> DomainResult<()>;
}

/// Outbound port for provisioning remote repositories via provider REST APIs (GitHub, GitLab, Bitbucket).
pub trait RemoteHostingPort: Send + Sync {
    fn create_repository(
        &self,
        profile: &GitProfile,
        token: &str,
        request: &CreateRemoteRepoRequest,
    ) -> DomainResult<CreatedRemoteRepo>;
}

/// Outbound port for reading and writing working-tree files inside a repository safely.
pub trait RepoFilePort: Send + Sync {
    fn read_repo_file(&self, repo_path: &Path, relative_path: &str) -> DomainResult<String>;
    fn write_repo_file(
        &self,
        repo_path: &Path,
        relative_path: &str,
        content: &str,
    ) -> DomainResult<()>;
}

/// Outbound port for the 100% local on-demand `llama-server` AI sidecar speaking OpenAI Chat Completions.
pub trait AiAssistantPort: Send + Sync {
    fn status(&self) -> DomainResult<AiRuntimeStatus>;
    fn set_preferred_tier(&self, tier: AiModelTier) -> DomainResult<AiRuntimeStatus>;
    fn set_preferred_language(&self, _language: AiOutputLanguage) -> DomainResult<AiRuntimeStatus> {
        self.status()
    }
    fn download_model(&self, tier: AiModelTier) -> DomainResult<AiRuntimeStatus>;
    fn stop_engine(&self) -> DomainResult<AiRuntimeStatus>;
    fn generate_commit_message(
        &self,
        staged_diff_excerpt: &str,
        branch_name: Option<&str>,
    ) -> DomainResult<String>;
    fn suggest_conflict_resolution(
        &self,
        file_path: &str,
        block: &ConflictBlock,
    ) -> DomainResult<ConflictResolutionSuggestion>;
    fn generate_pr_draft(
        &self,
        _template: &PrTemplate,
        _comparison: &BranchComparison,
    ) -> DomainResult<GeneratedPrDraft> {
        Err(DomainError::AiError(
            "generate_pr_draft is not implemented for this AI adapter".into(),
        ))
    }
}

/// Outbound observability port for streaming and querying live Git, API, and Local AI process logs.
pub trait ProcessLogPort: Send + Sync {
    fn record_start(
        &self,
        source: ProcessLogSource,
        title: &str,
        command: &str,
        repo_path: Option<&Path>,
    ) -> u64;
    fn record_finish(
        &self,
        entry_id: u64,
        status: ProcessLogStatus,
        duration_ms: u64,
        exit_code: Option<i32>,
        stdout: String,
        stderr: String,
    );
    fn list_entries(&self, repo_path: Option<&Path>) -> Vec<ProcessLogEntry>;
    fn clear_entries(&self);
}
