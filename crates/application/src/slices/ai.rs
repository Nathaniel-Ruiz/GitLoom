use std::path::Path;
use std::sync::Arc;

use domain::{
    AiModelTier, AiOutputLanguage, AiRuntimeStatus, BranchComparison, ConflictBlock,
    ConflictResolutionSuggestion, DiffFile, DiffLineKind, DomainError, DomainResult, FileChange,
    GeneratedPrDraft, PrTemplate,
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

    pub fn set_preferred_language(
        &self,
        language: AiOutputLanguage,
    ) -> DomainResult<AiRuntimeStatus> {
        if let Some(cfg) = self.config.as_ref() {
            cfg.save_preferred_ai_language(language)?;
        }
        self.ai.set_preferred_language(language)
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

    pub fn generate_pr_draft(
        &self,
        template: &PrTemplate,
        comparison: &BranchComparison,
    ) -> DomainResult<GeneratedPrDraft> {
        if comparison.commits.is_empty() && comparison.files.is_empty() {
            return Err(DomainError::InvalidInput(
                "No differences found between the selected branches to draft a Pull Request".into(),
            ));
        }
        if template.body_markdown.trim().is_empty() {
            return Err(DomainError::InvalidInput(
                "Pull Request template Markdown cannot be empty".into(),
            ));
        }

        let mut draft = self.ai.generate_pr_draft(template, comparison)?;
        draft.title = sanitize_commit_message(&draft.title);
        draft.body_markdown = strip_outer_markdown_fence(&draft.body_markdown);
        if draft.body_markdown.trim().is_empty() {
            return Err(DomainError::AiError(
                "Local AI returned an empty Pull Request body".into(),
            ));
        }
        Ok(draft)
    }

    fn build_smart_staged_diff_excerpt(
        &self,
        repo_path: &Path,
        staged_files: &[FileChange],
    ) -> DomainResult<String> {
        // Prioritize real source code files ahead of docs, and keep generated vault/audit slug files
        // and lockfiles last so small 1.5B/0.5B models read actual code instead of copying filename slugs.
        let mut ordered: Vec<&FileChange> = staged_files.iter().collect();
        ordered.sort_by_key(|f| classify_file_priority(&f.path));

        let has_primary_files = ordered
            .iter()
            .any(|f| classify_file_priority(&f.path) < 2);
        let only_lockfiles = ordered.iter().all(|f| is_noisy_lockfile(&f.path));

        let mut out = String::with_capacity(MAX_DIFF_EXCERPT_CHARS.min(2048));
        if let Some(scope_hint) = infer_clean_scope(staged_files) {
            out.push_str(&format!("Suggested single-word scope: {scope_hint}\n"));
        }

        let mut omitted_audit_files = 0usize;
        out.push_str("Primary staged files:\n");
        for file in &ordered {
            if has_primary_files && is_generated_audit_or_vault_file(&file.path) {
                omitted_audit_files += 1;
                continue;
            }
            out.push_str(&format!("- {:?}: {}\n", file.status, file.path));
        }
        if omitted_audit_files > 0 {
            out.push_str(&format!(
                "- (+{omitted_audit_files} internal documentation/audit log files updated)\n"
            ));
        }
        out.push('\n');

        for file in ordered {
            if out.len() >= MAX_DIFF_EXCERPT_CHARS {
                out.push_str("\n[... remaining staged diffs omitted to fit local context window]\n");
                break;
            }

            if has_primary_files && is_generated_audit_or_vault_file(&file.path) {
                continue;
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

fn is_generated_audit_or_vault_file(path: &str) -> bool {
    let lower = path.to_ascii_lowercase();
    lower.contains("-vault/changes/")
        || lower.contains("-vault/tasks/")
        || lower.contains("-vault/specs/")
        || lower.contains("-vault/readme.md")
        || lower.starts_with(".anvil/")
}

fn classify_file_priority(path: &str) -> u8 {
    if is_noisy_lockfile(path) || is_generated_audit_or_vault_file(path) {
        2
    } else if path.ends_with(".md") || path.ends_with(".txt") {
        1
    } else {
        0
    }
}

/// Infers a clean 1-word Conventional Commit scope from staged file paths (never a slash path).
pub fn infer_clean_scope(staged_files: &[FileChange]) -> Option<&'static str> {
    let mut counts: std::collections::HashMap<&'static str, usize> =
        std::collections::HashMap::new();

    for file in staged_files {
        if is_noisy_lockfile(&file.path) || is_generated_audit_or_vault_file(&file.path) {
            continue;
        }
        let lower = file.path.to_ascii_lowercase();
        let bucket = if lower.contains("pull_request") || lower.contains("/pr/") {
            Some("pr")
        } else if lower.contains("conflict") {
            Some("conflicts")
        } else if lower.contains("infra-ai")
            || lower.contains("/ai/")
            || lower.ends_with("/ai.rs")
            || lower.contains("sidecar")
        {
            Some("ai")
        } else if lower.contains("process_log")
            || lower.contains("activity_log")
            || lower.contains("/logs/")
        {
            Some("logs")
        } else if lower.contains("remote") || lower.contains("hosting") || lower.contains("publish")
        {
            Some("remotes")
        } else if lower.contains("profile") || lower.contains("keyring") {
            Some("profiles")
        } else if lower.contains("preference") || lower.contains("/settings/") || lower.contains("theme") {
            Some("settings")
        } else if lower.contains("graph") {
            Some("graph")
        } else if lower.contains("diff") {
            Some("diff")
        } else if lower.contains("staging") {
            Some("staging")
        } else if lower.contains("stash") {
            Some("stash")
        } else if lower.contains("branch") {
            Some("branches")
        } else if lower.contains("infra-git") {
            Some("git")
        } else {
            None
        };

        if let Some(s) = bucket {
            *counts.entry(s).or_insert(0) += 1;
        }
    }

    counts
        .into_iter()
        .max_by_key(|(_, count)| *count)
        .map(|(scope, _)| scope)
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

/// Strips accidental markdown code fences/quotes, simplifies slash-path scopes
/// (`feat(apps/desktop):` -> `feat(desktop):`), and repairs long kebab-case filename slugs.
pub fn sanitize_commit_message(raw: &str) -> String {
    let stripped = strip_code_fences(raw);
    let trimmed = stripped.trim();
    let unquoted = if (trimmed.starts_with('"') && trimmed.ends_with('"') && trimmed.len() >= 2)
        || (trimmed.starts_with('`') && trimmed.ends_with('`') && trimmed.len() >= 2)
    {
        trimmed[1..trimmed.len() - 1].trim()
    } else {
        trimmed
    };

    if unquoted.is_empty() {
        return String::new();
    }

    let mut lines = unquoted.lines();
    let first_line = lines.next().unwrap_or("").trim();
    let rest: Vec<&str> = lines.collect();

    let cleaned_header = normalize_conventional_header(first_line);
    if rest.is_empty() {
        cleaned_header
    } else {
        let body = rest.join("\n").trim().to_string();
        if body.is_empty() {
            cleaned_header
        } else {
            format!("{cleaned_header}\n\n{body}")
        }
    }
}

fn normalize_conventional_header(header: &str) -> String {
    let Some((prefix_part, summary_part)) = header.split_once(':') else {
        return repair_kebab_slugs(header).trim_end_matches('.').to_string();
    };

    let clean_prefix = if let Some(open_paren) = prefix_part.find('(')
        && let Some(close_paren) = prefix_part[open_paren + 1..].find(')')
    {
        let commit_type = prefix_part[..open_paren].trim();
        let raw_scope = &prefix_part[open_paren + 1..open_paren + 1 + close_paren];
        let bang = if prefix_part[open_paren + 1 + close_paren + 1..].contains('!') {
            "!"
        } else {
            ""
        };
        let simplified_scope = simplify_scope_token(raw_scope);
        if simplified_scope.is_empty() {
            format!("{commit_type}{bang}")
        } else {
            format!("{commit_type}({simplified_scope}){bang}")
        }
    } else {
        prefix_part.trim().to_string()
    };

    let without_period = summary_part.trim().trim_end_matches('.').trim();
    let repaired_summary = repair_kebab_slugs(without_period);

    format!("{clean_prefix}: {repaired_summary}")
}

fn simplify_scope_token(raw_scope: &str) -> String {
    let trimmed = raw_scope.trim().trim_matches('/');
    if trimmed.is_empty() {
        return String::new();
    }

    // Pick the most meaningful segment instead of full directory paths like `apps/desktop` or `crates/infra-ai/src`
    let ignored_segments = ["apps", "crates", "packages", "src", "features", "slices", "shared"];
    let chosen = trimmed
        .split(['/', '\\'])
        .map(str::trim)
        .filter(|seg| !seg.is_empty() && !ignored_segments.contains(&seg.to_ascii_lowercase().as_str()))
        .next_back()
        .or_else(|| trimmed.split(['/', '\\']).next_back())
        .unwrap_or(trimmed);

    // Strip file extensions and `infra-` prefix
    let without_ext = chosen.split('.').next().unwrap_or(chosen);
    let clean = without_ext
        .strip_prefix("infra-")
        .unwrap_or(without_ext)
        .to_ascii_lowercase();
    clean
}

/// Converts accidental multi-word kebab-case filename slugs (e.g. `plantillas-pr-normalizador-de-urls`)
/// into readable space-separated words while preserving legitimate 2-part technical terms (`merge-base`, `utf-8`, `no-ff`).
fn repair_kebab_slugs(summary: &str) -> String {
    summary
        .split_whitespace()
        .map(|token| {
            let hyphen_parts: Vec<&str> = token.split('-').collect();
            let all_alpha_num = hyphen_parts
                .iter()
                .all(|p| !p.is_empty() && p.chars().all(|c| c.is_alphanumeric()));
            if hyphen_parts.len() >= 4 && all_alpha_num {
                hyphen_parts.join(" ")
            } else {
                token.to_string()
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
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

/// Strips only an accidental outer ```markdown ... ``` fence while leaving inner code blocks intact.
pub fn strip_outer_markdown_fence(raw: &str) -> String {
    let trimmed = raw.trim();
    let lower = trimmed.to_ascii_lowercase();
    if (lower.starts_with("```markdown") || lower.starts_with("```md"))
        && trimmed.ends_with("```")
        && let Some(nl) = trimmed.find('\n')
    {
        let inner = &trimmed[nl + 1..trimmed.len() - 3];
        if !inner.contains("\n```\n```") {
            return inner.trim().to_string();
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
                preferred_language: AiOutputLanguage::Spanish,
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
    fn hides_vault_audit_slug_files_and_sanitizes_path_scopes_and_kebab_slugs() {
        let ai = Arc::new(FakeAi::default());
        let queries = Arc::new(FakeQueries {
            staged: vec![
                FileChange {
                    path: "gtiinterpreter-vault/changes/CHANGE-036-implementar-plantillas-pr-est-ndar-repo-custom.md".into(),
                    old_path: None,
                    status: FileChangeStatus::Added,
                    staged: true,
                },
                FileChange {
                    path: "crates/domain/src/pull_request.rs".into(),
                    old_path: None,
                    status: FileChangeStatus::Added,
                    staged: true,
                },
            ],
        });
        let slice = AiSlice::new(ai.clone(), queries);
        let _ = slice.generate_commit_message(Path::new("/tmp/repo")).unwrap();

        let excerpt = ai.last_excerpt.lock().unwrap().clone();
        // Vault change slug filename is omitted so the small model cannot copy its broken-accent slug!
        assert!(!excerpt.contains("pr-est-ndar-repo-custom"));
        assert!(excerpt.contains("crates/domain/src/pull_request.rs"));
        assert!(excerpt.contains("Suggested single-word scope: pr"));

        // Post-sanitizer fixes slash-path scopes and accidental multi-hyphen slugs
        let ugly = "feat(apps/desktop): implement plantillas-pr-normalizador-de-urls-web.";
        assert_eq!(
            sanitize_commit_message(ugly),
            "feat(desktop): implement plantillas pr normalizador de urls web"
        );
        assert_eq!(
            sanitize_commit_message("fix(crates/infra-ai/src/sidecar.rs): handle idle timeout"),
            "fix(sidecar): handle idle timeout"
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
