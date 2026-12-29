use std::path::{Component, Path};
use std::sync::Arc;

use domain::{
    ConflictResolutionChoice, ConflictResolutionResult, ConflictResolutionSuggestion, DomainError,
    DomainResult, FileConflictsReport, apply_conflict_resolution, parse_conflict_blocks,
};

use crate::ports::{AiAssistantPort, GitCommandPort, RepoFilePort};
use crate::slices::ai::strip_code_fences;

pub struct ConflictsSlice {
    files: Arc<dyn RepoFilePort>,
    commands: Arc<dyn GitCommandPort>,
    ai: Option<Arc<dyn AiAssistantPort>>,
}

impl ConflictsSlice {
    pub fn new(files: Arc<dyn RepoFilePort>, commands: Arc<dyn GitCommandPort>) -> Self {
        Self {
            files,
            commands,
            ai: None,
        }
    }

    pub fn with_ai(
        files: Arc<dyn RepoFilePort>,
        commands: Arc<dyn GitCommandPort>,
        ai: Arc<dyn AiAssistantPort>,
    ) -> Self {
        Self {
            files,
            commands,
            ai: Some(ai),
        }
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

        for comp in Path::new(trimmed).components() {
            if !matches!(comp, Component::Normal(_)) {
                return Err(DomainError::InvalidInput(
                    "Target file path must stay inside the repository".into(),
                ));
            }
        }

        if trimmed == ".git" || trimmed.starts_with(".git/") {
            return Err(DomainError::InvalidInput(
                "Cannot inspect or modify internal .git files".into(),
            ));
        }

        Ok(trimmed.to_string())
    }

    pub fn inspect_file_conflicts(
        &self,
        repo_path: &Path,
        file_path: &str,
    ) -> DomainResult<FileConflictsReport> {
        let clean_path = Self::normalize_relative_repo_path(file_path)?;
        let content = self.files.read_repo_file(repo_path, &clean_path)?;
        let total_lines = if content.is_empty() {
            0
        } else {
            content.lines().count()
        };
        let blocks = parse_conflict_blocks(&content);

        Ok(FileConflictsReport {
            file_path: clean_path,
            blocks,
            total_lines,
        })
    }

    pub fn resolve_conflict_block(
        &self,
        repo_path: &Path,
        file_path: &str,
        block_index: usize,
        choice: ConflictResolutionChoice,
        auto_stage_when_clear: bool,
    ) -> DomainResult<ConflictResolutionResult> {
        let clean_path = Self::normalize_relative_repo_path(file_path)?;
        let current = self.files.read_repo_file(repo_path, &clean_path)?;
        let updated = apply_conflict_resolution(&current, block_index, &choice)?;
        self.files.write_repo_file(repo_path, &clean_path, &updated)?;

        let remaining_conflicts = parse_conflict_blocks(&updated).len();
        let staged = if remaining_conflicts == 0 && auto_stage_when_clear {
            self.commands.stage_file(repo_path, &clean_path)?;
            true
        } else {
            false
        };

        Ok(ConflictResolutionResult {
            file_path: clean_path,
            remaining_conflicts,
            staged,
        })
    }

    pub fn suggest_block_resolution(
        &self,
        repo_path: &Path,
        file_path: &str,
        block_index: usize,
    ) -> DomainResult<ConflictResolutionSuggestion> {
        let ai = self.ai.as_ref().ok_or_else(|| {
            DomainError::AiError("Local AI assistant is not configured".into())
        })?;
        let report = self.inspect_file_conflicts(repo_path, file_path)?;
        let block = report.blocks.get(block_index).ok_or_else(|| {
            DomainError::InvalidInput(format!(
                "Conflict block index {block_index} out of range (found {} blocks)",
                report.blocks.len()
            ))
        })?;

        let mut suggestion = ai.suggest_conflict_resolution(&report.file_path, block)?;
        suggestion.resolved_content = strip_code_fences(&suggestion.resolved_content);
        suggestion.explanation = suggestion.explanation.trim().to_string();
        Ok(suggestion)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use domain::{
        AiModelTier, AiRuntimeStatus, CommandOutput, ConflictBlock, MergeStrategy, PullStrategy,
        ResetMode,
    };
    use std::collections::HashMap;
    use std::sync::Mutex;

    #[derive(Default)]
    struct MemRepoFiles {
        files: Mutex<HashMap<String, String>>,
    }

    impl RepoFilePort for MemRepoFiles {
        fn read_repo_file(&self, _repo_path: &Path, relative_path: &str) -> DomainResult<String> {
            self.files
                .lock()
                .unwrap()
                .get(relative_path)
                .cloned()
                .ok_or_else(|| DomainError::Storage(format!("Missing file {relative_path}")))
        }

        fn write_repo_file(
            &self,
            _repo_path: &Path,
            relative_path: &str,
            content: &str,
        ) -> DomainResult<()> {
            self.files
                .lock()
                .unwrap()
                .insert(relative_path.to_string(), content.to_string());
            Ok(())
        }
    }

    #[derive(Default)]
    struct RecordingCommands {
        staged_files: Mutex<Vec<String>>,
    }

    impl GitCommandPort for RecordingCommands {
        fn init_repository(&self, _: &Path, _: &str) -> DomainResult<CommandOutput> {
            unimplemented!()
        }
        fn stage_file(&self, _repo_path: &Path, file_path: &str) -> DomainResult<()> {
            self.staged_files.lock().unwrap().push(file_path.to_string());
            Ok(())
        }
        fn unstage_file(&self, _: &Path, _: &str) -> DomainResult<()> {
            unimplemented!()
        }
        fn stage_all(&self, _: &Path) -> DomainResult<()> {
            unimplemented!()
        }
        fn unstage_all(&self, _: &Path) -> DomainResult<()> {
            unimplemented!()
        }
        fn discard_file(&self, _: &Path, _: &str, _: bool) -> DomainResult<()> {
            unimplemented!()
        }
        fn ignore_and_untrack(&self, _: &Path, _: &str, _: Option<&str>) -> DomainResult<CommandOutput> {
            unimplemented!()
        }
        fn purge_file_from_history(&self, _: &Path, _: &str, _: bool) -> DomainResult<CommandOutput> {
            unimplemented!()
        }
        fn apply_hunk_patch(&self, _: &Path, _: &str, _: bool) -> DomainResult<()> {
            unimplemented!()
        }
        fn commit(&self, _: &Path, _: &str) -> DomainResult<CommandOutput> {
            unimplemented!()
        }
        fn commit_amend(&self, _: &Path, _: &str) -> DomainResult<CommandOutput> {
            unimplemented!()
        }
        fn create_branch(&self, _: &Path, _: &str, _: bool, _: Option<&str>) -> DomainResult<CommandOutput> {
            unimplemented!()
        }
        fn checkout_branch(&self, _: &Path, _: &str) -> DomainResult<CommandOutput> {
            unimplemented!()
        }
        fn merge_branch(&self, _: &Path, _: &str, _: MergeStrategy) -> DomainResult<CommandOutput> {
            unimplemented!()
        }
        fn rebase_branch(&self, _: &Path, _: &str, _: bool) -> DomainResult<CommandOutput> {
            unimplemented!()
        }
        fn cherry_pick(&self, _: &Path, _: &str) -> DomainResult<CommandOutput> {
            unimplemented!()
        }
        fn reset_to_commit(&self, _: &Path, _: &str, _: ResetMode) -> DomainResult<CommandOutput> {
            unimplemented!()
        }
        fn stash_save(&self, _: &Path, _: Option<&str>, _: bool) -> DomainResult<CommandOutput> {
            unimplemented!()
        }
        fn stash_apply(&self, _: &Path, _: usize) -> DomainResult<CommandOutput> {
            unimplemented!()
        }
        fn stash_pop(&self, _: &Path, _: usize) -> DomainResult<CommandOutput> {
            unimplemented!()
        }
        fn stash_drop(&self, _: &Path, _: usize) -> DomainResult<CommandOutput> {
            unimplemented!()
        }
        fn add_remote(&self, _: &Path, _: &str, _: &str) -> DomainResult<CommandOutput> {
            unimplemented!()
        }
        fn set_remote_url(&self, _: &Path, _: &str, _: &str) -> DomainResult<CommandOutput> {
            unimplemented!()
        }
        fn remove_remote(&self, _: &Path, _: &str) -> DomainResult<CommandOutput> {
            unimplemented!()
        }
        fn fetch(&self, _: &Path, _: bool) -> DomainResult<CommandOutput> {
            unimplemented!()
        }
        fn pull(&self, _: &Path, _: PullStrategy, _: bool) -> DomainResult<CommandOutput> {
            unimplemented!()
        }
        fn push(&self, _: &Path, _: bool) -> DomainResult<CommandOutput> {
            unimplemented!()
        }
        fn push_to_remote(&self, _: &Path, _: &str) -> DomainResult<CommandOutput> {
            unimplemented!()
        }
        fn apply_local_identity(&self, _: &Path, _: &str, _: &str) -> DomainResult<()> {
            unimplemented!()
        }
    }

    struct StubConflictAi;

    impl AiAssistantPort for StubConflictAi {
        fn status(&self) -> DomainResult<AiRuntimeStatus> {
            Ok(AiRuntimeStatus::unconfigured(AiModelTier::Light))
        }
        fn set_preferred_tier(&self, tier: AiModelTier) -> DomainResult<AiRuntimeStatus> {
            Ok(AiRuntimeStatus::unconfigured(tier))
        }
        fn download_model(&self, tier: AiModelTier) -> DomainResult<AiRuntimeStatus> {
            Ok(AiRuntimeStatus::unconfigured(tier))
        }
        fn stop_engine(&self) -> DomainResult<AiRuntimeStatus> {
            Ok(AiRuntimeStatus::unconfigured(AiModelTier::Light))
        }
        fn generate_commit_message(&self, _: &str, _: Option<&str>) -> DomainResult<String> {
            Ok("chore: update".into())
        }
        fn suggest_conflict_resolution(
            &self,
            _file_path: &str,
            block: &ConflictBlock,
        ) -> DomainResult<ConflictResolutionSuggestion> {
            Ok(ConflictResolutionSuggestion {
                resolved_content: format!("```rust\n{} // + {}\n```", block.ours_content, block.theirs_content),
                explanation: "Fusiona ambas ramas.".into(),
            })
        }
    }

    #[test]
    fn inspects_suggests_and_auto_stages_when_last_conflict_is_resolved() {
        let files = Arc::new(MemRepoFiles::default());
        files.files.lock().unwrap().insert(
            "src/config.rs".into(),
            "<<<<<<< HEAD\nlet port = 8080;\n=======\nlet port = 9090;\n>>>>>>> feat\n<<<<<<< HEAD\nlet tls = true;\n=======\nlet tls = false;\n>>>>>>> feat\n".into(),
        );
        let commands = Arc::new(RecordingCommands::default());
        let slice = ConflictsSlice::with_ai(files.clone(), commands.clone(), Arc::new(StubConflictAi));

        let repo = Path::new("/tmp/repo");
        assert!(slice.inspect_file_conflicts(repo, "../outside.rs").is_err());
        assert!(slice.inspect_file_conflicts(repo, ".git/config").is_err());

        let report = slice.inspect_file_conflicts(repo, "src/config.rs").unwrap();
        assert_eq!(report.blocks.len(), 2);

        let ai_suggestion = slice.suggest_block_resolution(repo, "src/config.rs", 0).unwrap();
        assert_eq!(
            ai_suggestion.resolved_content,
            "let port = 8080; // + let port = 9090;"
        );

        let res1 = slice
            .resolve_conflict_block(
                repo,
                "src/config.rs",
                0,
                ConflictResolutionChoice::Custom(ai_suggestion.resolved_content),
                true,
            )
            .unwrap();
        assert_eq!(res1.remaining_conflicts, 1);
        assert!(!res1.staged);
        assert!(commands.staged_files.lock().unwrap().is_empty());

        let res2 = slice
            .resolve_conflict_block(repo, "src/config.rs", 0, ConflictResolutionChoice::Ours, true)
            .unwrap();
        assert_eq!(res2.remaining_conflicts, 0);
        assert!(res2.staged);
        assert_eq!(*commands.staged_files.lock().unwrap(), vec!["src/config.rs"]);
    }
}
