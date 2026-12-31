use std::path::Path;
use std::sync::Arc;

use domain::{
    BatchDeleteBranchesResult, CommandOutput, DomainError, DomainResult, GitPreferences,
    MergeStrategy, ProtectedBranchRescueResult, RepoInsights,
};

use crate::ports::{ConfigStorePort, GitCommandPort, GitQueryPort};

pub struct BranchesSlice {
    commands: Arc<dyn GitCommandPort>,
    queries: Option<Arc<dyn GitQueryPort>>,
    config: Option<Arc<dyn ConfigStorePort>>,
}

impl BranchesSlice {
    pub fn new(commands: Arc<dyn GitCommandPort>) -> Self {
        Self {
            commands,
            queries: None,
            config: None,
        }
    }

    pub fn with_config(
        commands: Arc<dyn GitCommandPort>,
        config: Arc<dyn ConfigStorePort>,
    ) -> Self {
        Self {
            commands,
            queries: None,
            config: Some(config),
        }
    }

    pub fn full(
        commands: Arc<dyn GitCommandPort>,
        queries: Arc<dyn GitQueryPort>,
        config: Arc<dyn ConfigStorePort>,
    ) -> Self {
        Self {
            commands,
            queries: Some(queries),
            config: Some(config),
        }
    }

    fn current_preferences(&self) -> GitPreferences {
        self.config
            .as_ref()
            .and_then(|cfg| cfg.load_preferences().ok())
            .unwrap_or_default()
    }

    fn validate_branch_name(raw: &str) -> DomainResult<&str> {
        let trimmed = raw.trim();
        if trimmed.is_empty() || trimmed.contains(char::is_whitespace) || trimmed.starts_with('-') {
            return Err(DomainError::InvalidInput(
                "Branch name cannot be empty, start with '-', or contain spaces".into(),
            ));
        }
        Ok(trimmed)
    }

    pub fn create_branch(
        &self,
        repo_path: &Path,
        branch_name: &str,
        checkout: bool,
        start_point: Option<&str>,
    ) -> DomainResult<CommandOutput> {
        let trimmed = Self::validate_branch_name(branch_name)?;
        let cleaned_start = start_point.map(str::trim).filter(|s| !s.is_empty());
        self.commands
            .create_branch(repo_path, trimmed, checkout, cleaned_start)
    }

    pub fn checkout_branch(&self, repo_path: &Path, branch_name: &str) -> DomainResult<CommandOutput> {
        let trimmed = branch_name.trim();
        if trimmed.is_empty() {
            return Err(DomainError::InvalidInput("Branch name cannot be empty".into()));
        }
        self.commands.checkout_branch(repo_path, trimmed)
    }

    pub fn merge_branch(&self, repo_path: &Path, branch_name: &str) -> DomainResult<CommandOutput> {
        let strategy = self.current_preferences().merge_strategy;
        self.merge_branch_with_strategy(repo_path, branch_name, strategy)
    }

    pub fn merge_branch_with_strategy(
        &self,
        repo_path: &Path,
        branch_name: &str,
        strategy: MergeStrategy,
    ) -> DomainResult<CommandOutput> {
        let trimmed = branch_name.trim();
        if trimmed.is_empty() {
            return Err(DomainError::InvalidInput("Branch name cannot be empty".into()));
        }
        self.commands.merge_branch(repo_path, trimmed, strategy)
    }

    pub fn rebase_branch(&self, repo_path: &Path, onto_branch: &str) -> DomainResult<CommandOutput> {
        let trimmed = onto_branch.trim();
        if trimmed.is_empty() {
            return Err(DomainError::InvalidInput(
                "Target rebase branch cannot be empty".into(),
            ));
        }
        let auto_stash = self.current_preferences().auto_stash;
        self.commands.rebase_branch(repo_path, trimmed, auto_stash)
    }

    /// 1-click surgical rescue when pushing directly to a protected branch (e.g. `master` / `main`)
    /// is rejected by remote PR rules:
    /// 1. Creates and checks out `new_branch` at current `HEAD` (keeping all local commits intact).
    /// 2. Force-moves the local `protected_branch` back to its remote upstream (e.g. `origin/master`)
    ///    so the local protected branch is no longer diverged (`⇡N`).
    /// 3. Optionally pushes `new_branch` with `-u` upstream tracking.
    pub fn rescue_protected_branch_push(
        &self,
        repo_path: &Path,
        protected_branch: &str,
        new_branch: &str,
        push_new_branch: bool,
    ) -> DomainResult<ProtectedBranchRescueResult> {
        let clean_protected = Self::validate_branch_name(protected_branch)?;
        let clean_new = Self::validate_branch_name(new_branch)?;
        if clean_protected == clean_new {
            return Err(DomainError::InvalidInput(
                "New rescue branch name must be different from the protected branch".into(),
            ));
        }

        // 1. Create and switch to `new_branch` at current HEAD so commits are safe on `new_branch`.
        self.commands
            .create_branch(repo_path, clean_new, true, None)?;

        // 2. Discover upstream ref for `protected_branch` (e.g. `origin/master`) and restore it.
        let candidate_upstream = self
            .queries
            .as_ref()
            .and_then(|q| q.list_branches(repo_path).ok())
            .and_then(|branches| {
                let explicit_upstream = branches
                    .iter()
                    .find(|b| !b.is_remote && b.name == clean_protected)
                    .and_then(|b| b.upstream.clone());
                if explicit_upstream.is_some() {
                    return explicit_upstream;
                }
                let fallback = format!("origin/{clean_protected}");
                branches
                    .iter()
                    .find(|b| b.is_remote && b.name == fallback)
                    .map(|b| b.name.clone())
            })
            .unwrap_or_else(|| format!("origin/{clean_protected}"));

        let reset_to_ref = if self
            .commands
            .force_move_branch(repo_path, clean_protected, &candidate_upstream)
            .is_ok()
        {
            Some(candidate_upstream)
        } else {
            None
        };

        // 3. Push the new feature branch with upstream tracking if requested.
        let pushed = if push_new_branch {
            self.commands.push(repo_path, true)?;
            true
        } else {
            false
        };

        Ok(ProtectedBranchRescueResult {
            new_branch: clean_new.to_string(),
            protected_branch: clean_protected.to_string(),
            reset_to_ref,
            pushed,
        })
    }

    pub fn compute_insights(
        &self,
        repo_path: &Path,
        base_branch: Option<&str>,
        max_commits: usize,
    ) -> DomainResult<RepoInsights> {
        let Some(queries) = self.queries.as_ref() else {
            return Err(DomainError::GitRead(
                "GitQueryPort is not configured on BranchesSlice".into(),
            ));
        };
        let pref_default = self.current_preferences().default_branch_name;
        let requested_base = base_branch
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| pref_default.trim());
        queries.compute_repo_insights(
            repo_path,
            Some(requested_base),
            max_commits.clamp(50, 2_500),
        )
    }

    pub fn delete_local_branch(
        &self,
        repo_path: &Path,
        branch_name: &str,
        force: bool,
    ) -> DomainResult<CommandOutput> {
        let clean = Self::validate_branch_name(branch_name)?;
        let pref_default = self.current_preferences().default_branch_name;
        if !force
            && (clean.eq_ignore_ascii_case("main")
                || clean.eq_ignore_ascii_case("master")
                || clean.eq_ignore_ascii_case(pref_default.trim()))
        {
            return Err(DomainError::InvalidInput(format!(
                "Refusing to delete primary branch '{clean}'"
            )));
        }
        self.commands.delete_local_branch(repo_path, clean, force)
    }

    pub fn delete_merged_branches(
        &self,
        repo_path: &Path,
        branch_names: &[String],
    ) -> DomainResult<BatchDeleteBranchesResult> {
        let pref_default = self.current_preferences().default_branch_name;
        let mut deleted = Vec::new();
        let mut failed = Vec::new();

        for raw in branch_names {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                continue;
            }
            if trimmed.eq_ignore_ascii_case("main")
                || trimmed.eq_ignore_ascii_case("master")
                || trimmed.eq_ignore_ascii_case(pref_default.trim())
            {
                failed.push(format!("{trimmed} (protected primary branch)"));
                continue;
            }
            match self.delete_local_branch(repo_path, trimmed, false) {
                Ok(_) => deleted.push(trimmed.to_string()),
                Err(err) => failed.push(format!("{trimmed}: {err}")),
            }
        }

        Ok(BatchDeleteBranchesResult { deleted, failed })
    }
}
