use std::path::Path;
use std::sync::Arc;

use domain::{DiffFile, DomainError, DomainResult};

use crate::ports::GitQueryPort;

pub struct DiffSlice {
    queries: Arc<dyn GitQueryPort>,
}

impl DiffSlice {
    pub fn new(queries: Arc<dyn GitQueryPort>) -> Self {
        Self { queries }
    }

    pub fn get_commit_diff(&self, repo_path: &Path, oid: &str) -> DomainResult<Vec<DiffFile>> {
        let trimmed = oid.trim();
        if trimmed.is_empty() {
            return Err(DomainError::InvalidInput("Commit OID cannot be empty".into()));
        }
        self.queries.commit_diff(repo_path, trimmed)
    }

    pub fn get_working_file_diff(
        &self,
        repo_path: &Path,
        file_path: &str,
        staged: bool,
    ) -> DomainResult<DiffFile> {
        if file_path.trim().is_empty() {
            return Err(DomainError::InvalidInput("File path cannot be empty".into()));
        }
        self.queries.working_file_diff(repo_path, file_path, staged)
    }
}
