use thiserror::Error;

pub type DomainResult<T> = Result<T, DomainError>;

#[derive(Debug, Error)]
pub enum DomainError {
    #[error("Repository not found at path: {0}")]
    RepositoryNotFound(String),

    #[error("Invalid input: {0}")]
    InvalidInput(String),

    #[error("Git read error: {0}")]
    GitRead(String),

    #[error("Git command failed: {0}")]
    GitCommand(String),

    #[error("Storage error: {0}")]
    Storage(String),

    #[error("AI engine error: {0}")]
    AiError(String),
}
