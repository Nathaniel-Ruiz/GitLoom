use std::path::Path;
use std::sync::Arc;

use domain::{
    BranchComparison, DomainError, DomainResult, PrTemplate, PrTemplateSource, builtin_pr_templates,
};

use crate::ports::{ConfigStorePort, GitQueryPort};

pub struct PullRequestSlice {
    queries: Arc<dyn GitQueryPort>,
    config: Arc<dyn ConfigStorePort>,
}

impl PullRequestSlice {
    pub fn new(queries: Arc<dyn GitQueryPort>, config: Arc<dyn ConfigStorePort>) -> Self {
        Self { queries, config }
    }

    /// Returns all available Pull Request templates in priority order:
    /// 1. Repository-discovered templates (`.github/` & `.gitlab/`) if `repo_path` is provided
    /// 2. GitLoom's 4 standard builtin templates (`Feature`, `Fix`, `Hotfix`, `Update`)
    /// 3. User-saved custom templates from `config.json`
    pub fn list_templates(&self, repo_path: Option<&Path>) -> DomainResult<Vec<PrTemplate>> {
        let mut templates = Vec::new();

        if let Some(repo) = repo_path
            && let Ok(repo_templates) = self.queries.discover_repo_pr_templates(repo)
        {
            templates.extend(repo_templates);
        }

        templates.extend(builtin_pr_templates());
        templates.extend(self.config.list_custom_pr_templates()?);
        Ok(templates)
    }

    pub fn list_custom_templates(&self) -> DomainResult<Vec<PrTemplate>> {
        self.config.list_custom_pr_templates()
    }

    pub fn save_custom_template(&self, mut template: PrTemplate) -> DomainResult<Vec<PrTemplate>> {
        template.id = template.id.trim().to_string();
        template.name = template.name.trim().to_string();
        template.body_markdown = template.body_markdown.trim().to_string();

        if template.id.is_empty() {
            return Err(DomainError::InvalidInput(
                "PR template ID cannot be empty".into(),
            ));
        }
        if template.id.starts_with("builtin-") || template.id.starts_with("repo-") {
            return Err(DomainError::InvalidInput(
                "Cannot overwrite builtin or repository PR templates".into(),
            ));
        }
        if template.name.is_empty() {
            return Err(DomainError::InvalidInput(
                "PR template name cannot be empty".into(),
            ));
        }
        if template.body_markdown.is_empty() {
            return Err(DomainError::InvalidInput(
                "PR template Markdown body cannot be empty".into(),
            ));
        }

        template.source = PrTemplateSource::User;
        template.is_builtin = false;
        self.config.save_custom_pr_template(template)
    }

    pub fn delete_custom_template(&self, template_id: &str) -> DomainResult<Vec<PrTemplate>> {
        let trimmed = template_id.trim();
        if trimmed.is_empty() {
            return Err(DomainError::InvalidInput(
                "PR template ID cannot be empty".into(),
            ));
        }
        if trimmed.starts_with("builtin-") || trimmed.starts_with("repo-") {
            return Err(DomainError::InvalidInput(
                "Cannot delete builtin or repository PR templates".into(),
            ));
        }
        self.config.delete_custom_pr_template(trimmed)
    }

    pub fn compare_branches(
        &self,
        repo_path: &Path,
        base_ref: &str,
        head_ref: &str,
    ) -> DomainResult<BranchComparison> {
        let clean_base = base_ref.trim();
        let clean_head = head_ref.trim();
        if clean_base.is_empty() || clean_head.is_empty() {
            return Err(DomainError::InvalidInput(
                "Both target (base) and source (head) branches are required".into(),
            ));
        }
        if clean_base == clean_head {
            return Err(DomainError::InvalidInput(
                "Source and target branches must be different to compare changes".into(),
            ));
        }
        self.queries.compare_branches(repo_path, clean_base, clean_head)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use domain::{
        BranchInfo, CommitSummary, DiffFile, GitProfile, PrChangeKind, RecentRepository,
        RemoteInfo, RepoSummary, StashEntry, WorkingTreeStatus,
    };
    use std::sync::Mutex;

    struct StubPrQueries;
    impl GitQueryPort for StubPrQueries {
        fn open_summary(&self, _: &Path) -> DomainResult<RepoSummary> {
            unimplemented!()
        }
        fn list_branches(&self, _: &Path) -> DomainResult<Vec<BranchInfo>> {
            unimplemented!()
        }
        fn list_remotes(&self, _: &Path) -> DomainResult<Vec<RemoteInfo>> {
            unimplemented!()
        }
        fn list_commits(&self, _: &Path, _: usize) -> DomainResult<Vec<CommitSummary>> {
            unimplemented!()
        }
        fn list_stashes(&self, _: &Path) -> DomainResult<Vec<StashEntry>> {
            unimplemented!()
        }
        fn working_status(&self, _: &Path) -> DomainResult<WorkingTreeStatus> {
            unimplemented!()
        }
        fn commit_diff(&self, _: &Path, _: &str) -> DomainResult<Vec<DiffFile>> {
            unimplemented!()
        }
        fn working_file_diff(&self, _: &Path, _: &str, _: bool) -> DomainResult<DiffFile> {
            unimplemented!()
        }
        fn discover_repo_pr_templates(&self, _: &Path) -> DomainResult<Vec<PrTemplate>> {
            Ok(vec![PrTemplate {
                id: "repo-default".into(),
                name: "Repo PR Template".into(),
                kind: PrChangeKind::Custom,
                source: PrTemplateSource::Repository,
                body_markdown: "## Repo Checklist\n- [ ] Signed".into(),
                is_builtin: false,
            }])
        }
    }

    #[derive(Default)]
    struct MemPrConfig {
        custom: Mutex<Vec<PrTemplate>>,
    }

    impl ConfigStorePort for MemPrConfig {
        fn load_recent(&self) -> DomainResult<Vec<RecentRepository>> {
            Ok(vec![])
        }
        fn record_recent(&self, _: &Path, _: &str) -> DomainResult<Vec<RecentRepository>> {
            Ok(vec![])
        }
        fn list_profiles(&self) -> DomainResult<Vec<GitProfile>> {
            Ok(vec![])
        }
        fn save_profile(&self, _: GitProfile) -> DomainResult<Vec<GitProfile>> {
            Ok(vec![])
        }
        fn delete_profile(&self, _: &str) -> DomainResult<Vec<GitProfile>> {
            Ok(vec![])
        }
        fn get_repo_profile(&self, _: &Path) -> DomainResult<Option<String>> {
            Ok(None)
        }
        fn set_repo_profile(&self, _: &Path, _: Option<&str>) -> DomainResult<()> {
            Ok(())
        }
        fn list_custom_pr_templates(&self) -> DomainResult<Vec<PrTemplate>> {
            Ok(self.custom.lock().unwrap().clone())
        }
        fn save_custom_pr_template(&self, template: PrTemplate) -> DomainResult<Vec<PrTemplate>> {
            let mut guard = self.custom.lock().unwrap();
            if let Some(existing) = guard.iter_mut().find(|t| t.id == template.id) {
                *existing = template;
            } else {
                guard.push(template);
            }
            Ok(guard.clone())
        }
        fn delete_custom_pr_template(&self, template_id: &str) -> DomainResult<Vec<PrTemplate>> {
            let mut guard = self.custom.lock().unwrap();
            guard.retain(|t| t.id != template_id);
            Ok(guard.clone())
        }
    }

    #[test]
    fn merges_repo_builtin_and_custom_templates_and_protects_reserved_ids() {
        let slice = PullRequestSlice::new(Arc::new(StubPrQueries), Arc::new(MemPrConfig::default()));

        assert!(
            slice
                .save_custom_template(PrTemplate {
                    id: "builtin-feature".into(),
                    name: "Hack".into(),
                    kind: PrChangeKind::Feature,
                    source: PrTemplateSource::User,
                    body_markdown: "x".into(),
                    is_builtin: false,
                })
                .is_err()
        );
        assert!(slice.delete_custom_template("builtin-fix").is_err());

        slice
            .save_custom_template(PrTemplate {
                id: "custom-release".into(),
                name: "  Release Candidate  ".into(),
                kind: PrChangeKind::Update,
                source: PrTemplateSource::Builtin,
                body_markdown: "  ## Release Notes\n-  ".into(),
                is_builtin: true,
            })
            .unwrap();

        let all = slice.list_templates(Some(Path::new("/tmp/repo"))).unwrap();
        // 1 repo + 4 builtin + 1 custom = 6
        assert_eq!(all.len(), 6);
        assert_eq!(all[0].source, PrTemplateSource::Repository);
        let saved_custom = all.last().unwrap();
        assert_eq!(saved_custom.id, "custom-release");
        assert_eq!(saved_custom.name, "Release Candidate");
        assert_eq!(saved_custom.source, PrTemplateSource::User);
        assert!(!saved_custom.is_builtin);

        assert!(
            slice
                .compare_branches(Path::new("/tmp/repo"), "main", "main")
                .is_err()
        );
    }
}
