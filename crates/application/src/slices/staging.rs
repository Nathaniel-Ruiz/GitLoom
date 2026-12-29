use std::path::{Component, Path};
use std::sync::Arc;

use domain::{CommandOutput, DomainError, DomainResult};

use crate::ports::GitCommandPort;

pub struct StagingSlice {
    commands: Arc<dyn GitCommandPort>,
}

impl StagingSlice {
    pub fn new(commands: Arc<dyn GitCommandPort>) -> Self {
        Self { commands }
    }

    fn normalize_relative_repo_path(raw: &str) -> DomainResult<String> {
        let trimmed = raw
            .trim()
            .trim_start_matches("./")
            .trim_start_matches('/');
        if trimmed.is_empty()
            || trimmed.contains('\0')
            || trimmed.contains('\n')
            || trimmed.contains('\r')
        {
            return Err(DomainError::InvalidInput(
                "Target file path cannot be empty or contain control characters".into(),
            ));
        }

        let candidate = Path::new(trimmed);
        for comp in candidate.components() {
            match comp {
                Component::Normal(_) => {}
                _ => {
                    return Err(DomainError::InvalidInput(
                        "Target file path must be a relative path inside the repository".into(),
                    ));
                }
            }
        }

        Ok(trimmed.to_string())
    }

    pub fn stage_file(&self, repo_path: &Path, file_path: &str) -> DomainResult<()> {
        self.commands.stage_file(repo_path, file_path)
    }

    pub fn unstage_file(&self, repo_path: &Path, file_path: &str) -> DomainResult<()> {
        self.commands.unstage_file(repo_path, file_path)
    }

    pub fn stage_all(&self, repo_path: &Path) -> DomainResult<()> {
        self.commands.stage_all(repo_path)
    }

    pub fn unstage_all(&self, repo_path: &Path) -> DomainResult<()> {
        self.commands.unstage_all(repo_path)
    }

    pub fn discard_file(
        &self,
        repo_path: &Path,
        file_path: &str,
        untracked: bool,
    ) -> DomainResult<()> {
        self.commands.discard_file(repo_path, file_path, untracked)
    }

    pub fn ignore_and_untrack(
        &self,
        repo_path: &Path,
        pattern: &str,
        target_path: Option<&str>,
    ) -> DomainResult<CommandOutput> {
        let clean_pattern = pattern.trim();
        if clean_pattern.is_empty()
            || clean_pattern.contains('\n')
            || clean_pattern.contains('\r')
            || clean_pattern.contains('\0')
        {
            return Err(DomainError::InvalidInput(
                "Gitignore pattern must be a non-empty single line".into(),
            ));
        }

        let clean_target = match target_path.map(str::trim).filter(|s| !s.is_empty()) {
            Some(p) => Some(Self::normalize_relative_repo_path(p)?),
            None => None,
        };

        self.commands
            .ignore_and_untrack(repo_path, clean_pattern, clean_target.as_deref())
    }

    pub fn purge_file_from_history(
        &self,
        repo_path: &Path,
        file_path: &str,
        add_to_gitignore: bool,
    ) -> DomainResult<CommandOutput> {
        let clean_path = Self::normalize_relative_repo_path(file_path)?;
        if clean_path == ".git" || clean_path.starts_with(".git/") {
            return Err(DomainError::InvalidInput(
                "Cannot purge internal .git directory paths".into(),
            ));
        }
        self.commands
            .purge_file_from_history(repo_path, &clean_path, add_to_gitignore)
    }

    pub fn stage_hunk(&self, repo_path: &Path, patch: &str) -> DomainResult<()> {
        if patch.trim().is_empty() {
            return Err(DomainError::InvalidInput("Hunk patch cannot be empty".into()));
        }
        self.commands.apply_hunk_patch(repo_path, patch, false)
    }

    pub fn unstage_hunk(&self, repo_path: &Path, patch: &str) -> DomainResult<()> {
        if patch.trim().is_empty() {
            return Err(DomainError::InvalidInput("Hunk patch cannot be empty".into()));
        }
        self.commands.apply_hunk_patch(repo_path, patch, true)
    }

    pub fn commit(&self, repo_path: &Path, message: &str) -> DomainResult<CommandOutput> {
        let trimmed = message.trim();
        if trimmed.is_empty() {
            return Err(DomainError::InvalidInput(
                "Commit message cannot be empty".into(),
            ));
        }
        self.commands.commit(repo_path, trimmed)
    }

    pub fn commit_amend(&self, repo_path: &Path, message: &str) -> DomainResult<CommandOutput> {
        let trimmed = message.trim();
        if trimmed.is_empty() {
            return Err(DomainError::InvalidInput(
                "Commit message cannot be empty".into(),
            ));
        }
        self.commands.commit_amend(repo_path, trimmed)
    }
}
