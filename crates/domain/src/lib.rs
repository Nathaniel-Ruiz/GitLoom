pub mod ai;
pub mod conflict;
pub mod error;
pub mod graph;
pub mod model;
pub mod process_log;
pub mod pull_request;

pub use ai::{
    AiDownloadProgress, AiDownloadStage, AiModelSpec, AiModelTier, AiOutputLanguage,
    AiRuntimeState, AiRuntimeStatus, ConflictResolutionSuggestion, DEFAULT_AI_IDLE_TIMEOUT_SECS,
};
pub use conflict::{
    ConflictBlock, ConflictResolutionChoice, ConflictResolutionResult, FileConflictsReport,
    apply_conflict_resolution, parse_conflict_blocks,
};
pub use error::{DomainError, DomainResult};
pub use graph::{CommitGraph, GraphEdge, GraphEdgeKind, GraphRow, build_commit_graph};
pub use model::*;
pub use process_log::{
    ProcessLogEntry, ProcessLogSource, ProcessLogStatus, ProtectedBranchRescueResult,
    is_protected_branch_push_error,
};
pub use pull_request::{
    BranchComparison, GeneratedPrDraft, PrChangeKind, PrChangedFile, PrTemplate, PrTemplateSource,
    build_new_pr_web_url, builtin_pr_templates, infer_pr_kind_from_name, normalize_remote_web_url,
};
