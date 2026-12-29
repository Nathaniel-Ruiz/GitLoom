use std::path::Path;
use std::sync::Arc;

use domain::{
    AiModelTier, AiRuntimeStatus, ConflictBlock, ConflictResolutionSuggestion, DiffFile,
    DiffLineKind, DomainError, DomainResult, FileChange,
};

use crate::ports::{AiAssistantPort, ConfigStorePort, GitQueryPort};

const MAX_DIFF_EXCERPT_CHARS: usize = 6_000;
const MAX_LINES_PER_HUNK: usize = 60;

const NOISY_LOCKFILES: &[&str] = &[
    "pnpm-lock.yaml",
    "package-lock.json",
    "yarn.lock",
    "bun.lock",
    "bun.lockb",
    "Cargo.lock",
    "composer.lock",
    "Gemfile.lock",
    "poetry.lock",
    "uv.lock",
];

pub struct AiSlice {
    ai: Arc<dyn AiAssistantPort>,
    queries: Arc<dyn GitQueryPort>,
    config: Option<Arc<dyn ConfigStorePort>>,
}

impl AiSlice {
    pub fn new(ai: Arc<dyn AiAssistantPort>, queries: Arc<dyn GitQueryPort>) -> Self {
        Self {
            ai,
            queries,
            config: None,
        }
    }

    pub fn with_config(
        ai: Arc<dyn AiAssistantPort>,
        queries: Arc<dyn GitQueryPort>,
        config: Arc<dyn ConfigStorePort>,
    ) -> Self {
        Self {
            ai,
            queries,
            config: Some(config),
        }
    }

    pub fn status(&self) -> DomainResult<AiRuntimeStatus> {
        self.ai.status()
    }

    pub fn set_preferred_tier(&self, tier: AiModelTier) -> DomainResult<AiRuntimeStatus> {
        if let Some(cfg) = self.config.as_ref() {
            cfg.save_preferred_ai_tier(tier)?;
        }
        self.ai.set_preferred_tier(tier)
    }

    pub fn download_model(&self, tier: AiModelTier) -> DomainResult<AiRuntimeStatus> {
        if let Some(cfg) = self.config.as_ref() {
            cfg.save_preferred_ai_tier(tier)?;
        }
        self.ai.set_preferred_tier(tier)?;
        self.ai.download_model(tier)
    }

    pub fn stop_engine(&self) -> DomainResult<AiRuntimeStatus> {
        self.ai.stop_engine()
    }

    pub fn generate_commit_message(&self, repo_path: &Path) -> DomainResult<String> {
        let status = self.queries.working_status(repo_path)?;
        if status.staged.is_empty() {
            return Err(DomainError::InvalidInput(
                "Stage at least one file before generating an AI commit message".into(),
            ));
        }

        let branch_name = self
            .queries
            .open_summary(repo_path)
            .ok()
            .and_then(|summary| summary.current_branch);

        let excerpt = self.build_smart_staged_diff_excerpt(repo_path, &status.staged)?;
        let raw_message = self
            .ai
            .generate_commit_message(&excerpt, branch_name.as_deref())?;

        let cleaned = sanitize_commit_message(&raw_message);
        if cleaned.is_empty() {
            return Err(DomainError::AiError(
                "Local AI returned an empty commit message".into(),
            ));
        }
        Ok(cleaned)
    }

    pub fn suggest_conflict_resolution(
        &self,
        file_path: &str,
        block: &ConflictBlock,
    ) -> DomainResult<ConflictResolutionSuggestion> {
        let trimmed_path = file_path.trim();
        if trimmed_path.is_empty() {
            return Err(DomainError::InvalidInput(
                "Conflicted file path cannot be empty".into(),
            ));
        }
        let mut suggestion = self.ai.suggest_conflict_resolution(trimmed_path, block)?;
        suggestion.resolved_content = strip_code_fences(&suggestion.resolved_content);
        suggestion.explanation = suggestion.explanation.trim().to_string();
        Ok(suggestion)
    }

    fn build_smart_staged_diff_excerpt(
        &self,
        repo_path: &Path,
        staged_files: &[FileChange],
    ) -> DomainResult<String> {
        let mut out = String::with_capacity(MAX_DIFF_EXCERPT_CHARS.min(2048));
        out.push_str(&format!("Staged files ({}):\n", staged_files.len()));
        for file in staged_files {
            out.push_str(&format!("- {:?}: {}\n", file.status, file.path));
        }
        out.push('\n');

        let only_lockfiles = staged_files.iter().all(|f| is_noisy_lockfile(&f.path));

        for file in staged_files {
            if out.len() >= MAX_DIFF_EXCERPT_CHARS {
                out.push_str("\n[... remaining staged diffs omitted to fit local context window]\n");
                break;
            }

            if !only_lockfiles && is_noisy_lockfile(&file.path) {
                out.push_str(&format!(
                    "--- {} (lockfile diff summarized)\n",
                    file.path
                ));
                continue;
            }

            if let Ok(diff) = self.queries.working_file_diff(repo_path, &file.path, true) {
                append_diff_file_excerpt(&mut out, &diff, MAX_DIFF_EXCERPT_CHARS);
            }
        }

        Ok(out)
    }
}

fn is_noisy_lockfile(path: &str) -> bool {
    let basename = path.rsplit('/').next().unwrap_or(path);
    NOISY_LOCKFILES.contains(&basename)
}

fn append_diff_file_excerpt(out: &mut String, diff: &DiffFile, max_chars: usize) {
    let header = format!(
        "=== {} (+{} / -{}) ===\n",
        diff.path, diff.additions, diff.deletions
    );
    if out.len() + header.len() > max_chars {
        return;
    }
    out.push_str(&header);

    if diff.is_binary {
        out.push_str("[binary file changed]\n\n");
        return;
    }

    for hunk in &diff.hunks {
        if out.len() >= max_chars {
            break;
        }
        out.push_str(&hunk.header);
        if !hunk.header.ends_with('\n') {
            out.push('\n');
        }

        for (line_idx, line) in hunk.lines.iter().enumerate() {
            if line_idx >= MAX_LINES_PER_HUNK || out.len() >= max_chars {
                out.push_str("  ... [hunk truncated]\n");
                break;
            }
            let prefix = match line.kind {
                DiffLineKind::Addition => '+',
                DiffLineKind::Deletion => '-',
                DiffLineKind::Context => ' ',
                DiffLineKind::Header => '@',
            };
            let content = line.content.trim_end_matches(&['\r', '\n'][..]);
            let formatted = format!("{prefix}{content}\n");
            if out.len() + formatted.len() > max_chars {
                out.push_str("  ... [diff budget reached]\n");
                break;
            }
            out.push_str(&formatted);
        }
    }
    out.push('\n');
}

/// Strips accidental markdown code fences or outer quotes emitted by small instruct models.
pub fn sanitize_commit_message(raw: &str) -> String {
    let stripped = strip_code_fences(raw);
    let trimmed = stripped.trim();
    if (trimmed.starts_with('"') && trimmed.ends_with('"') && trimmed.len() >= 2)
        || (trimmed.starts_with('`') && trimmed.ends_with('`') && trimmed.len() >= 2)
    {
        trimmed[1..trimmed.len() - 1].trim().to_string()
    } else {
        trimmed.to_string()
    }
}

pub fn strip_code_fences(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some(after_open) = trimmed.strip_prefix("```") {
        // Drop optional language tag on the opening fence line.
        let body = if let Some(newline_pos) = after_open.find('\n') {
            &after_open[newline_pos + 1..]
        } else {
            after_open
        };
        if let Some(before_close) = body.strip_suffix("```") {
            return before_close.trim_end_matches(&['\r', '\n'][..]).to_string();
        }
    }
    trimmed.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use domain::{
        AiRuntimeState, BranchInfo, CommitSummary, DiffHunk, DiffLine, FileChangeStatus,
        GitProfile, RecentRepository, RemoteInfo, RepoSummary, StashEntry, WorkingTreeStatus,
    };
    use std::sync::Mutex;

    struct FakeAi {
        preferred: Mutex<AiModelTier>,
        last_excerpt: Mutex<String>,
        last_branch: Mutex<Option<String>>,
    }

    impl Default for FakeAi {
        fn default() -> Self {
            Self {
                preferred: Mutex::new(AiModelTier::Light),
                last_excerpt: Mutex::new(String::new()),
                last_branch: Mutex::new(None),
            }
        }
    }

    impl AiAssistantPort for FakeAi {
        fn status(&self) -> DomainResult<AiRuntimeStatus> {
            let tier = *self.preferred.lock().unwrap();
            Ok(AiRuntimeStatus {
                preferred_tier: tier,
                state: AiRuntimeState::Sleeping,
                sidecar_installed: true,
                installed_tiers: vec![tier],
                active_tier: None,
                endpoint: None,
                idle_timeout_secs: 150,
                catalog: AiModelTier::catalog(),
            })
        }

        fn set_preferred_tier(&self, tier: AiModelTier) -> DomainResult<AiRuntimeStatus> {
            *self.preferred.lock().unwrap() = tier;
            self.status()
        }

        fn download_model(&self, tier: AiModelTier) -> DomainResult<AiRuntimeStatus> {
            *self.preferred.lock().unwrap() = tier;
            self.status()
        }

        fn stop_engine(&self) -> DomainResult<AiRuntimeStatus> {
            self.status()
        }

        fn generate_commit_message(
            &self,
            staged_diff_excerpt: &str,
            branch_name: Option<&str>,
        ) -> DomainResult<String> {
            *self.last_excerpt.lock().unwrap() = staged_diff_excerpt.to_string();
            *self.last_branch.lock().unwrap() = branch_name.map(str::to_string);
            Ok("```\nfeat(auth): add token refresh handler\n```".to_string())
        }

        fn suggest_conflict_resolution(
            &self,
            _file_path: &str,
            block: &ConflictBlock,
        ) -> DomainResult<ConflictResolutionSuggestion> {
            Ok(ConflictResolutionSuggestion {
                resolved_content: format!(
                    "```ts\n{}\n{}\n```",
                    block.ours_content, block.theirs_content
                ),
                explanation: "  Combina ambos cambios sin pérdida funcional.  ".into(),
            })
        }
    }

    struct FakeQueries {
        staged: Vec<FileChange>,
    }

    impl GitQueryPort for FakeQueries {
        fn open_summary(&self, repo_path: &Path) -> DomainResult<RepoSummary> {
            Ok(RepoSummary {
                path: repo_path.to_string_lossy().to_string(),
                name: "demo".into(),
                current_branch: Some("feature/ai-commit".into()),
                head_oid: Some("abc1234".into()),
                is_detached: false,
                ahead: 0,
                behind: 0,
            })
        }
        fn list_branches(&self, _repo_path: &Path) -> DomainResult<Vec<BranchInfo>> {
            Ok(vec![])
        }
        fn list_remotes(&self, _repo_path: &Path) -> DomainResult<Vec<RemoteInfo>> {
            Ok(vec![])
        }
        fn list_commits(&self, _repo_path: &Path, _limit: usize) -> DomainResult<Vec<CommitSummary>> {
            Ok(vec![])
        }
        fn list_stashes(&self, _repo_path: &Path) -> DomainResult<Vec<StashEntry>> {
            Ok(vec![])
        }
        fn working_status(&self, _repo_path: &Path) -> DomainResult<WorkingTreeStatus> {
            Ok(WorkingTreeStatus {
                staged: self.staged.clone(),
                unstaged: vec![],
            })
        }
        fn commit_diff(&self, _repo_path: &Path, _oid: &str) -> DomainResult<Vec<DiffFile>> {
            Ok(vec![])
        }
        fn working_file_diff(
            &self,
            _repo_path: &Path,
            file_path: &str,
            _staged: bool,
        ) -> DomainResult<DiffFile> {
            Ok(DiffFile {
                path: file_path.to_string(),
                old_path: None,
                status: FileChangeStatus::Modified,
                additions: 2,
                deletions: 1,
                is_binary: false,
                hunks: vec![DiffHunk {
                    header: "@@ -1,2 +1,3 @@".into(),
                    raw_patch: String::new(),
                    lines: vec![
                        DiffLine {
                            kind: DiffLineKind::Deletion,
                            old_lineno: Some(1),
                            new_lineno: None,
                            content: "oldCall();\n".into(),
                        },
                        DiffLine {
                            kind: DiffLineKind::Addition,
                            old_lineno: None,
                            new_lineno: Some(1),
                            content: "refreshToken();\n".into(),
                        },
                    ],
                }],
            })
        }
    }

    #[derive(Default)]
    struct MemTierConfig {
        tier: Mutex<AiModelTier>,
    }

    impl ConfigStorePort for MemTierConfig {
        fn load_recent(&self) -> DomainResult<Vec<RecentRepository>> {
            Ok(vec![])
        }
        fn record_recent(&self, _path: &Path, _name: &str) -> DomainResult<Vec<RecentRepository>> {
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
        fn get_repo_profile(&self, _repo_path: &Path) -> DomainResult<Option<String>> {
            Ok(None)
        }
        fn set_repo_profile(&self, _repo_path: &Path, _profile_id: Option<&str>) -> DomainResult<()> {
            Ok(())
        }
        fn load_preferred_ai_tier(&self) -> DomainResult<AiModelTier> {
            Ok(*self.tier.lock().unwrap())
        }
        fn save_preferred_ai_tier(&self, tier: AiModelTier) -> DomainResult<AiModelTier> {
            *self.tier.lock().unwrap() = tier;
            Ok(tier)
        }
    }

    #[test]
    fn generates_sanitized_commit_message_and_summarizes_lockfiles() {
        let ai = Arc::new(FakeAi::default());
        let queries = Arc::new(FakeQueries {
            staged: vec![
                FileChange {
                    path: "src/auth.ts".into(),
                    old_path: None,
                    status: FileChangeStatus::Modified,
                    staged: true,
                },
                FileChange {
                    path: "pnpm-lock.yaml".into(),
                    old_path: None,
                    status: FileChangeStatus::Modified,
                    staged: true,
                },
            ],
        });
        let cfg = Arc::new(MemTierConfig::default());
        let slice = AiSlice::with_config(ai.clone(), queries, cfg.clone());

        slice.set_preferred_tier(AiModelTier::Ultralight).unwrap();
        assert_eq!(cfg.load_preferred_ai_tier().unwrap(), AiModelTier::Ultralight);

        let msg = slice.generate_commit_message(Path::new("/tmp/repo")).unwrap();
        assert_eq!(msg, "feat(auth): add token refresh handler");

        let excerpt = ai.last_excerpt.lock().unwrap().clone();
        assert!(excerpt.contains("=== src/auth.ts (+2 / -1) ==="));
        assert!(excerpt.contains("+refreshToken();"));
        assert!(excerpt.contains("pnpm-lock.yaml (lockfile diff summarized)"));
        assert_eq!(
            ai.last_branch.lock().unwrap().as_deref(),
            Some("feature/ai-commit")
        );
    }

    #[test]
    fn rejects_ai_commit_when_nothing_is_staged_and_strips_fences_in_conflict_suggestion() {
        let ai = Arc::new(FakeAi::default());
        let empty_queries = Arc::new(FakeQueries { staged: vec![] });
        let slice = AiSlice::new(ai, empty_queries);

        assert!(slice.generate_commit_message(Path::new("/tmp/repo")).is_err());

        let suggestion = slice
            .suggest_conflict_resolution(
                "src/app.ts",
                &ConflictBlock {
                    index: 0,
                    id: "conflict-0".into(),
                    start_line: 1,
                    end_line: 5,
                    ours_label: "HEAD".into(),
                    theirs_label: "feat".into(),
                    base_content: None,
                    ours_content: "const a = 1;".into(),
                    theirs_content: "const b = 2;".into(),
                    context_before: String::new(),
                    context_after: String::new(),
                },
            )
            .unwrap();
        assert_eq!(suggestion.resolved_content, "const a = 1;\nconst b = 2;");
        assert_eq!(
            suggestion.explanation,
            "Combina ambos cambios sin pérdida funcional."
        );
    }
}
