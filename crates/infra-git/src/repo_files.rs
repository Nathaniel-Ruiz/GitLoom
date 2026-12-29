use std::fs;
use std::path::{Component, Path, PathBuf};

use application::RepoFilePort;
use domain::{DomainError, DomainResult};

#[derive(Debug, Default, Clone, Copy)]
pub struct LocalRepoFileAdapter;

impl LocalRepoFileAdapter {
    pub fn new() -> Self {
        Self
    }

    fn resolve_safe_path(repo_path: &Path, relative_path: &str) -> DomainResult<PathBuf> {
        let trimmed = relative_path
            .trim()
            .trim_start_matches("./")
            .trim_start_matches('/');
        if trimmed.is_empty()
            || trimmed.contains('\0')
            || trimmed.contains('\n')
            || trimmed.contains('\r')
        {
            return Err(DomainError::InvalidInput(
                "Relative file path cannot be empty or contain control characters".into(),
            ));
        }

        let rel = Path::new(trimmed);
        for comp in rel.components() {
            if !matches!(comp, Component::Normal(_)) {
                return Err(DomainError::InvalidInput(
                    "Relative file path cannot traverse outside repository".into(),
                ));
            }
        }

        if trimmed == ".git" || trimmed.starts_with(".git/") {
            return Err(DomainError::InvalidInput(
                "Refusing direct file access inside .git directory".into(),
            ));
        }

        Ok(repo_path.join(rel))
    }
}

impl RepoFilePort for LocalRepoFileAdapter {
    fn read_repo_file(&self, repo_path: &Path, relative_path: &str) -> DomainResult<String> {
        let target = Self::resolve_safe_path(repo_path, relative_path)?;
        fs::read_to_string(&target).map_err(|e| {
            DomainError::Storage(format!(
                "Failed to read repository file '{}': {e}",
                relative_path
            ))
        })
    }

    fn write_repo_file(
        &self,
        repo_path: &Path,
        relative_path: &str,
        content: &str,
    ) -> DomainResult<()> {
        let target = Self::resolve_safe_path(repo_path, relative_path)?;
        fs::write(&target, content).map_err(|e| {
            DomainError::Storage(format!(
                "Failed to write repository file '{}': {e}",
                relative_path
            ))
        })
    }
}
