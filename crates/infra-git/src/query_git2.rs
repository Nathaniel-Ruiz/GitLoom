use std::collections::HashMap;
use std::fs;
use std::path::Path;

use application::GitQueryPort;
use domain::{
    AuthorCount, BranchComparison, BranchInfo, CommitRef, CommitSummary, DailyCommitCount,
    DiffFile, DiffHunk, DiffLine, DiffLineKind, DomainError, DomainResult, FileChange,
    FileChangeStatus, FileTouchCount, PrChangedFile, PrTemplate, PrTemplateSource, RefKind,
    ReflogEntry, RemoteInfo, RepoInsights, RepoSummary, StashEntry, WorkingTreeStatus,
    build_new_pr_web_url, infer_pr_kind_from_name, normalize_remote_web_url,
    parse_reflog_action_and_message, unix_epoch_to_ymd,
};
use git2::{
    BranchType, Commit, Delta, Diff, DiffFormat, DiffOptions, Oid, Repository, Sort, Status,
    StatusOptions,
};

#[derive(Debug, Default)]
pub struct Git2QueryAdapter;

impl Git2QueryAdapter {
    pub fn new() -> Self {
        Self
    }

    fn open_repo(path: &Path) -> DomainResult<Repository> {
        Repository::discover(path).map_err(|err| {
            DomainError::RepositoryNotFound(format!("{} ({err})", path.display()))
        })
    }

    fn repo_root_and_name(repo: &Repository) -> (String, String) {
        let root = repo
            .workdir()
            .unwrap_or_else(|| repo.path())
            .to_path_buf();
        let canonical = root.canonicalize().unwrap_or(root);
        let name = canonical
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("repository")
            .to_string();
        (canonical.to_string_lossy().to_string(), name)
    }

    fn collect_refs(repo: &Repository) -> HashMap<Oid, Vec<CommitRef>> {
        let mut map: HashMap<Oid, Vec<CommitRef>> = HashMap::new();
        let head_name = repo
            .head()
            .ok()
            .filter(|h| h.is_branch())
            .and_then(|h| h.shorthand().map(str::to_string));

        if let Ok(refs) = repo.references() {
            for reference in refs.flatten() {
                let Some(short) = reference.shorthand().map(str::to_string) else {
                    continue;
                };
                if short == "HEAD" || short.ends_with("/HEAD") {
                    continue;
                }
                let kind = if reference.is_branch() {
                    RefKind::LocalBranch
                } else if reference.is_remote() {
                    RefKind::RemoteBranch
                } else if reference.is_tag() {
                    RefKind::Tag
                } else {
                    continue;
                };

                let target_oid = reference
                    .peel_to_commit()
                    .ok()
                    .map(|c| c.id())
                    .or_else(|| reference.target());

                if let Some(oid) = target_oid {
                    let is_head =
                        kind == RefKind::LocalBranch && head_name.as_deref() == Some(short.as_str());
                    map.entry(oid).or_default().push(CommitRef {
                        name: short,
                        kind,
                        is_head,
                    });
                }
            }
        }

        for list in map.values_mut() {
            list.sort_by_key(|r| {
                (
                    !r.is_head,
                    match r.kind {
                        RefKind::LocalBranch => 0,
                        RefKind::RemoteBranch => 1,
                        RefKind::Tag => 2,
                    },
                    r.name.clone(),
                )
            });
        }

        map
    }

    fn parse_diff(diff: &Diff<'_>) -> DomainResult<Vec<DiffFile>> {
        let mut files: Vec<DiffFile> = Vec::new();
        let mut index_by_path: HashMap<String, usize> = HashMap::new();

        for delta in diff.deltas() {
            let new_path = delta
                .new_file()
                .path()
                .or_else(|| delta.old_file().path())
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_default();
            let old_path = delta
                .old_file()
                .path()
                .map(|p| p.to_string_lossy().to_string())
                .filter(|p| p != &new_path);

            let idx = files.len();
            index_by_path.insert(new_path.clone(), idx);
            files.push(DiffFile {
                path: new_path,
                old_path,
                status: map_delta_status(delta.status()),
                additions: 0,
                deletions: 0,
                is_binary: delta.new_file().is_binary() || delta.old_file().is_binary(),
                hunks: Vec::new(),
            });
        }

        let mut file_headers: HashMap<usize, String> = HashMap::new();

        diff.print(DiffFormat::Patch, |delta, hunk, line| {
            let key = delta
                .new_file()
                .path()
                .or_else(|| delta.old_file().path())
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_default();
            let Some(&file_idx) = index_by_path.get(&key) else {
                return true;
            };
            let file = &mut files[file_idx];

            let origin = line.origin();
            if origin == 'F' {
                let raw_hdr = String::from_utf8_lossy(line.content());
                file_headers
                    .entry(file_idx)
                    .or_default()
                    .push_str(&raw_hdr);
                return true;
            }

            if origin == 'H' {
                let raw_hunk_hdr = String::from_utf8_lossy(line.content());
                let header = raw_hunk_hdr.trim_end_matches(['\r', '\n']).to_string();
                let mut raw_patch = file_headers.get(&file_idx).cloned().unwrap_or_default();
                raw_patch.push_str(&raw_hunk_hdr);
                if !raw_patch.ends_with('\n') {
                    raw_patch.push('\n');
                }
                file.hunks.push(DiffHunk {
                    header,
                    raw_patch,
                    lines: Vec::new(),
                });
                return true;
            }

            if matches!(origin, '=' | '>' | '<') {
                if let Some(current_hunk) = file.hunks.last_mut() {
                    let marker = String::from_utf8_lossy(line.content());
                    current_hunk.raw_patch.push_str(&marker);
                    if !current_hunk.raw_patch.ends_with('\n') {
                        current_hunk.raw_patch.push('\n');
                    }
                }
                return true;
            }

            if !matches!(origin, ' ' | '+' | '-') {
                return true;
            }

            if file.hunks.is_empty() {
                let raw_hunk_hdr = hunk
                    .map(|h| String::from_utf8_lossy(h.header()).into_owned())
                    .unwrap_or_else(|| "@@\n".to_string());
                let header = raw_hunk_hdr.trim_end_matches(['\r', '\n']).to_string();
                let mut raw_patch = file_headers.get(&file_idx).cloned().unwrap_or_default();
                raw_patch.push_str(&raw_hunk_hdr);
                if !raw_patch.ends_with('\n') {
                    raw_patch.push('\n');
                }
                file.hunks.push(DiffHunk {
                    header,
                    raw_patch,
                    lines: Vec::new(),
                });
            }

            let kind = match origin {
                '+' => {
                    file.additions += 1;
                    DiffLineKind::Addition
                }
                '-' => {
                    file.deletions += 1;
                    DiffLineKind::Deletion
                }
                _ => DiffLineKind::Context,
            };

            let raw_content = String::from_utf8_lossy(line.content());
            let content = raw_content.trim_end_matches(['\r', '\n']).to_string();

            if let Some(current_hunk) = file.hunks.last_mut() {
                current_hunk.raw_patch.push(origin);
                current_hunk.raw_patch.push_str(&raw_content);
                current_hunk.lines.push(DiffLine {
                    kind,
                    old_lineno: line.old_lineno(),
                    new_lineno: line.new_lineno(),
                    content,
                });
            }

            true
        })
        .map_err(|e| DomainError::GitRead(e.to_string()))?;

        Ok(files)
    }

    fn resolve_commit<'a>(repo: &'a Repository, spec: &str) -> DomainResult<Commit<'a>> {
        let trimmed = spec.trim();
        let candidates = [
            trimmed.to_string(),
            format!("refs/heads/{trimmed}"),
            format!("refs/remotes/{trimmed}"),
            format!("refs/remotes/origin/{trimmed}"),
        ];

        for cand in &candidates {
            if let Ok(obj) = repo.revparse_single(cand)
                && let Ok(commit) = obj.peel_to_commit()
            {
                return Ok(commit);
            }
        }

        Err(DomainError::InvalidInput(format!(
            "Could not resolve branch or commit reference '{trimmed}'"
        )))
    }

    fn build_compact_diff_excerpt(files: &[DiffFile], max_chars: usize) -> String {
        const LOCKFILES: &[&str] = &[
            "pnpm-lock.yaml",
            "package-lock.json",
            "yarn.lock",
            "bun.lock",
            "Cargo.lock",
            "poetry.lock",
            "uv.lock",
        ];

        let is_lock = |path: &str| -> bool {
            let base = path.rsplit('/').next().unwrap_or(path);
            LOCKFILES.contains(&base)
        };

        let only_locks = files.iter().all(|f| is_lock(&f.path));
        let mut out = String::with_capacity(max_chars.min(2048));

        for file in files {
            if out.len() >= max_chars {
                out.push_str("\n[... remaining diff omitted]\n");
                break;
            }
            if !only_locks && is_lock(&file.path) {
                out.push_str(&format!(
                    "--- {} (lockfile +{} / -{})\n",
                    file.path, file.additions, file.deletions
                ));
                continue;
            }
            if file.is_binary {
                out.push_str(&format!("--- {} [binary file]\n", file.path));
                continue;
            }

            let hdr = format!(
                "=== {} (+{} / -{}) ===\n",
                file.path, file.additions, file.deletions
            );
            if out.len() + hdr.len() > max_chars {
                break;
            }
            out.push_str(&hdr);

            for hunk in &file.hunks {
                if out.len() >= max_chars {
                    break;
                }
                out.push_str(&hunk.header);
                out.push('\n');
                for (idx, line) in hunk.lines.iter().enumerate() {
                    if idx >= 45 || out.len() >= max_chars {
                        out.push_str("  ... [hunk truncated]\n");
                        break;
                    }
                    let prefix = match line.kind {
                        DiffLineKind::Addition => '+',
                        DiffLineKind::Deletion => '-',
                        DiffLineKind::Context => ' ',
                        DiffLineKind::Header => '@',
                    };
                    let row = format!("{prefix}{}\n", line.content);
                    if out.len() + row.len() > max_chars {
                        break;
                    }
                    out.push_str(&row);
                }
            }
        }
        out
    }
}

impl GitQueryPort for Git2QueryAdapter {
    fn open_summary(&self, repo_path: &Path) -> DomainResult<RepoSummary> {
        let repo = Self::open_repo(repo_path)?;
        let (path, name) = Self::repo_root_and_name(&repo);
        let is_detached = repo.head_detached().unwrap_or(false);

        let (current_branch, head_oid, ahead, behind) = match repo.head() {
            Ok(head) => {
                let oid = head.target().map(|o| o.to_string());
                let branch_name = if is_detached {
                    None
                } else {
                    head.shorthand().map(str::to_string)
                };
                let (a, b) = head
                    .shorthand()
                    .and_then(|short| repo.find_branch(short, BranchType::Local).ok())
                    .and_then(|branch| {
                        let local_oid = branch.get().target()?;
                        let upstream = branch.upstream().ok()?;
                        let upstream_oid = upstream.get().target()?;
                        repo.graph_ahead_behind(local_oid, upstream_oid).ok()
                    })
                    .unwrap_or((0, 0));
                (branch_name, oid, a, b)
            }
            Err(_) => {
                let unborn_branch = repo
                    .find_reference("HEAD")
                    .ok()
                    .and_then(|head_ref| {
                        head_ref
                            .symbolic_target()
                            .and_then(|sym| sym.strip_prefix("refs/heads/"))
                            .map(str::to_string)
                    });
                (unborn_branch, None, 0, 0)
            }
        };

        Ok(RepoSummary {
            path,
            name,
            current_branch,
            head_oid,
            is_detached,
            ahead,
            behind,
        })
    }

    fn list_branches(&self, repo_path: &Path) -> DomainResult<Vec<BranchInfo>> {
        let repo = Self::open_repo(repo_path)?;
        let mut result = Vec::new();

        for branch_type in [BranchType::Local, BranchType::Remote] {
            let branches = repo
                .branches(Some(branch_type))
                .map_err(|e| DomainError::GitRead(e.to_string()))?;

            for entry in branches.flatten() {
                let (branch, kind) = entry;
                let Ok(Some(name)) = branch.name() else {
                    continue;
                };
                if name.ends_with("/HEAD") {
                    continue;
                }
                let is_head = branch.is_head();
                let is_remote = kind == BranchType::Remote;
                let target_oid = branch
                    .get()
                    .peel_to_commit()
                    .map(|c| c.id().to_string())
                    .unwrap_or_default();

                let (upstream, ahead, behind) = if !is_remote {
                    match branch.upstream() {
                        Ok(up) => {
                            let up_name = up.name().ok().flatten().map(str::to_string);
                            let (a, b) = match (branch.get().target(), up.get().target()) {
                                (Some(lo), Some(uo)) => {
                                    repo.graph_ahead_behind(lo, uo).unwrap_or((0, 0))
                                }
                                _ => (0, 0),
                            };
                            (up_name, a, b)
                        }
                        Err(_) => (None, 0, 0),
                    }
                } else {
                    (None, 0, 0)
                };

                result.push(BranchInfo {
                    name: name.to_string(),
                    is_head,
                    is_remote,
                    target_oid,
                    upstream,
                    ahead,
                    behind,
                });
            }
        }

        result.sort_by_key(|b| (b.is_remote, !b.is_head, b.name.clone()));
        Ok(result)
    }

    fn list_remotes(&self, repo_path: &Path) -> DomainResult<Vec<RemoteInfo>> {
        let repo = Self::open_repo(repo_path)?;
        let names = repo
            .remotes()
            .map_err(|e| DomainError::GitRead(e.to_string()))?;

        let mut remotes = Vec::new();
        for name_opt in names.iter() {
            let Some(name) = name_opt else {
                continue;
            };
            if let Ok(remote) = repo.find_remote(name) {
                let fetch_url = remote.url().unwrap_or_default().to_string();
                let push_url = remote
                    .pushurl()
                    .or_else(|| remote.url())
                    .unwrap_or_default()
                    .to_string();
                remotes.push(RemoteInfo {
                    name: name.to_string(),
                    fetch_url,
                    push_url,
                });
            }
        }

        remotes.sort_by_key(|r| (r.name != "origin", r.name.clone()));
        Ok(remotes)
    }

    fn list_commits(&self, repo_path: &Path, limit: usize) -> DomainResult<Vec<CommitSummary>> {
        let repo = Self::open_repo(repo_path)?;
        let refs_map = Self::collect_refs(&repo);

        let mut revwalk = repo
            .revwalk()
            .map_err(|e| DomainError::GitRead(e.to_string()))?;
        revwalk
            .set_sorting(Sort::TOPOLOGICAL | Sort::TIME)
            .map_err(|e| DomainError::GitRead(e.to_string()))?;

        // Push HEAD first, then all local/remote branches so the graph shows every active branch.
        let _ = revwalk.push_head();
        let _ = revwalk.push_glob("refs/heads/*");
        let _ = revwalk.push_glob("refs/remotes/*");

        let mut commits = Vec::new();
        for oid_res in revwalk.take(limit) {
            let oid = oid_res.map_err(|e| DomainError::GitRead(e.to_string()))?;
            let commit = repo
                .find_commit(oid)
                .map_err(|e| DomainError::GitRead(e.to_string()))?;

            let oid_str = oid.to_string();
            let short_oid = oid_str.chars().take(7).collect();
            let summary = commit.summary().unwrap_or("(no message)").to_string();
            let body = commit
                .body()
                .map(str::trim)
                .filter(|b| !b.is_empty())
                .map(str::to_string);
            let author = commit.author();
            let parents = commit.parent_ids().map(|p| p.to_string()).collect();
            let refs = refs_map.get(&oid).cloned().unwrap_or_default();

            commits.push(CommitSummary {
                oid: oid_str,
                short_oid,
                message_summary: summary,
                message_body: body,
                author_name: author.name().unwrap_or("Unknown").to_string(),
                author_email: author.email().unwrap_or("").to_string(),
                timestamp: commit.time().seconds(),
                parents,
                refs,
            });
        }

        Ok(commits)
    }

    fn list_stashes(&self, repo_path: &Path) -> DomainResult<Vec<StashEntry>> {
        let mut repo = Self::open_repo(repo_path)?;
        let mut entries = Vec::new();
        repo.stash_foreach(|index, message, oid| {
            entries.push(StashEntry {
                index,
                message: message.to_string(),
                oid: oid.to_string(),
            });
            true
        })
        .map_err(|e| DomainError::GitRead(e.to_string()))?;
        Ok(entries)
    }

    fn working_status(&self, repo_path: &Path) -> DomainResult<WorkingTreeStatus> {
        let repo = Self::open_repo(repo_path)?;
        let mut opts = StatusOptions::new();
        opts.include_untracked(true)
            .recurse_untracked_dirs(true)
            .renames_head_to_index(true)
            .renames_index_to_workdir(true);

        let statuses = repo
            .statuses(Some(&mut opts))
            .map_err(|e| DomainError::GitRead(e.to_string()))?;

        let mut staged = Vec::new();
        let mut unstaged = Vec::new();

        for entry in statuses.iter() {
            let s = entry.status();
            let Some(path) = entry.path().map(str::to_string) else {
                continue;
            };

            if s.is_conflicted() {
                unstaged.push(FileChange {
                    path,
                    old_path: None,
                    status: FileChangeStatus::Conflicted,
                    staged: false,
                });
                continue;
            }

            if let Some(staged_status) = map_index_status(s) {
                let old_path = entry
                    .head_to_index()
                    .and_then(|d| d.old_file().path())
                    .map(|p| p.to_string_lossy().to_string())
                    .filter(|p| p != &path);
                staged.push(FileChange {
                    path: path.clone(),
                    old_path,
                    status: staged_status,
                    staged: true,
                });
            }

            if let Some(wt_status) = map_workdir_status(s) {
                let old_path = entry
                    .index_to_workdir()
                    .and_then(|d| d.old_file().path())
                    .map(|p| p.to_string_lossy().to_string())
                    .filter(|p| p != &path);
                unstaged.push(FileChange {
                    path,
                    old_path,
                    status: wt_status,
                    staged: false,
                });
            }
        }

        staged.sort_by(|a, b| a.path.cmp(&b.path));
        unstaged.sort_by(|a, b| a.path.cmp(&b.path));

        Ok(WorkingTreeStatus { staged, unstaged })
    }

    fn commit_diff(&self, repo_path: &Path, oid_str: &str) -> DomainResult<Vec<DiffFile>> {
        let repo = Self::open_repo(repo_path)?;
        let oid = Oid::from_str(oid_str)
            .map_err(|e| DomainError::InvalidInput(format!("Invalid OID '{oid_str}': {e}")))?;
        let commit = repo
            .find_commit(oid)
            .map_err(|e| DomainError::GitRead(e.to_string()))?;
        let tree = commit
            .tree()
            .map_err(|e| DomainError::GitRead(e.to_string()))?;
        let parent_tree = commit.parent(0).ok().and_then(|p| p.tree().ok());

        let mut opts = DiffOptions::new();
        opts.context_lines(3);

        let diff = repo
            .diff_tree_to_tree(parent_tree.as_ref(), Some(&tree), Some(&mut opts))
            .map_err(|e| DomainError::GitRead(e.to_string()))?;

        Self::parse_diff(&diff)
    }

    fn working_file_diff(
        &self,
        repo_path: &Path,
        file_path: &str,
        staged: bool,
    ) -> DomainResult<DiffFile> {
        let repo = Self::open_repo(repo_path)?;
        let mut opts = DiffOptions::new();
        opts.pathspec(file_path)
            .context_lines(3)
            .include_untracked(true)
            .show_untracked_content(true)
            .recurse_untracked_dirs(true);

        let diff = if staged {
            let head_tree = repo
                .head()
                .ok()
                .and_then(|h| h.peel_to_tree().ok());
            repo.diff_tree_to_index(head_tree.as_ref(), None, Some(&mut opts))
                .map_err(|e| DomainError::GitRead(e.to_string()))?
        } else {
            repo.diff_index_to_workdir(None, Some(&mut opts))
                .map_err(|e| DomainError::GitRead(e.to_string()))?
        };

        let mut parsed = Self::parse_diff(&diff)?;
        if let Some(file) = parsed.pop() {
            Ok(file)
        } else {
            Ok(DiffFile {
                path: file_path.to_string(),
                old_path: None,
                status: FileChangeStatus::Modified,
                additions: 0,
                deletions: 0,
                is_binary: false,
                hunks: Vec::new(),
            })
        }
    }

    fn compare_branches(
        &self,
        repo_path: &Path,
        base_ref: &str,
        head_ref: &str,
    ) -> DomainResult<BranchComparison> {
        let repo = Self::open_repo(repo_path)?;
        let refs_map = Self::collect_refs(&repo);

        let base_commit = Self::resolve_commit(&repo, base_ref)?;
        let head_commit = Self::resolve_commit(&repo, head_ref)?;
        let merge_base_oid = repo.merge_base(base_commit.id(), head_commit.id()).ok();

        // Walk exclusive commits in `base..head` (newest first, capped at 200)
        let mut revwalk = repo
            .revwalk()
            .map_err(|e| DomainError::GitRead(e.to_string()))?;
        revwalk
            .set_sorting(Sort::TOPOLOGICAL | Sort::TIME)
            .map_err(|e| DomainError::GitRead(e.to_string()))?;
        revwalk
            .push(head_commit.id())
            .map_err(|e| DomainError::GitRead(e.to_string()))?;
        revwalk
            .hide(base_commit.id())
            .map_err(|e| DomainError::GitRead(e.to_string()))?;

        let mut commits = Vec::new();
        for oid_res in revwalk.take(200) {
            let oid = oid_res.map_err(|e| DomainError::GitRead(e.to_string()))?;
            let commit = repo
                .find_commit(oid)
                .map_err(|e| DomainError::GitRead(e.to_string()))?;
            let oid_str = oid.to_string();
            let short_oid = oid_str.chars().take(7).collect();
            let summary = commit.summary().unwrap_or("(no message)").to_string();
            let body = commit
                .body()
                .map(str::trim)
                .filter(|b| !b.is_empty())
                .map(str::to_string);
            let author = commit.author();
            let parents = commit.parent_ids().map(|p| p.to_string()).collect();
            let refs = refs_map.get(&oid).cloned().unwrap_or_default();

            commits.push(CommitSummary {
                oid: oid_str,
                short_oid,
                message_summary: summary,
                message_body: body,
                author_name: author.name().unwrap_or("Unknown").to_string(),
                author_email: author.email().unwrap_or("").to_string(),
                timestamp: commit.time().seconds(),
                parents,
                refs,
            });
        }

        // Compute tree diff from merge-base (3-dot GitHub/GitLab PR semantics) or base tree fallback
        let origin_tree = merge_base_oid
            .and_then(|mb| repo.find_commit(mb).ok())
            .and_then(|c| c.tree().ok())
            .or_else(|| base_commit.tree().ok());
        let head_tree = head_commit
            .tree()
            .map_err(|e| DomainError::GitRead(e.to_string()))?;

        let mut diff_opts = DiffOptions::new();
        diff_opts.context_lines(2);
        let diff = repo
            .diff_tree_to_tree(origin_tree.as_ref(), Some(&head_tree), Some(&mut diff_opts))
            .map_err(|e| DomainError::GitRead(e.to_string()))?;

        let parsed_files = Self::parse_diff(&diff)?;
        let diff_excerpt = Self::build_compact_diff_excerpt(&parsed_files, 4_500);

        let mut total_additions = 0usize;
        let mut total_deletions = 0usize;
        let files: Vec<PrChangedFile> = parsed_files
            .into_iter()
            .map(|df| {
                total_additions += df.additions;
                total_deletions += df.deletions;
                PrChangedFile {
                    path: df.path,
                    old_path: df.old_path,
                    status: df.status,
                    additions: df.additions,
                    deletions: df.deletions,
                }
            })
            .collect();

        let compare_web_url = self
            .remote_web_url(repo_path)
            .ok()
            .flatten()
            .map(|web| build_new_pr_web_url(&web, base_ref, head_ref));

        Ok(BranchComparison {
            base_ref: base_ref.to_string(),
            head_ref: head_ref.to_string(),
            merge_base_oid: merge_base_oid.map(|o| o.to_string()),
            commits,
            files,
            total_additions,
            total_deletions,
            diff_excerpt,
            compare_web_url,
        })
    }

    fn discover_repo_pr_templates(&self, repo_path: &Path) -> DomainResult<Vec<PrTemplate>> {
        let repo = Self::open_repo(repo_path)?;
        let Some(workdir) = repo.workdir() else {
            return Ok(vec![]);
        };

        let mut discovered: Vec<PrTemplate> = Vec::new();
        let mut seen_paths = std::collections::HashSet::new();

        let single_candidates = [
            (".github/pull_request_template.md", "Repositorio (.github)"),
            (".github/PULL_REQUEST_TEMPLATE.md", "Repositorio (.github)"),
            ("pull_request_template.md", "Repositorio (raíz)"),
            ("docs/pull_request_template.md", "Repositorio (docs)"),
        ];

        for (rel, label) in single_candidates {
            let full = workdir.join(rel);
            if full.is_file() {
                if let Ok(canon) = full.canonicalize()
                    && !seen_paths.insert(canon)
                {
                    continue;
                }
                if let Ok(raw) = fs::read_to_string(&full) {
                    let trimmed = raw.trim();
                    if !trimmed.is_empty() {
                        discovered.push(PrTemplate {
                            id: format!("repo-{}", rel.replace(['/', '.'], "-")),
                            name: format!("Plantilla del {label}"),
                            kind: infer_pr_kind_from_name(rel),
                            source: PrTemplateSource::Repository,
                            body_markdown: trimmed.to_string(),
                            is_builtin: false,
                        });
                    }
                }
            }
        }

        let template_dirs = [
            (".github/PULL_REQUEST_TEMPLATE", "GitHub"),
            (".github/pull_request_template", "GitHub"),
            (".gitlab/merge_request_templates", "GitLab"),
        ];

        for (dir_rel, provider_label) in template_dirs {
            let dir_full = workdir.join(dir_rel);
            if !dir_full.is_dir() {
                continue;
            }
            let Ok(entries) = fs::read_dir(&dir_full) else {
                continue;
            };
            let mut md_files: Vec<_> = entries
                .flatten()
                .map(|e| e.path())
                .filter(|p| {
                    p.is_file()
                        && p.extension()
                            .and_then(|ext| ext.to_str())
                            .map(|ext| ext.eq_ignore_ascii_case("md"))
                            .unwrap_or(false)
                })
                .collect();
            md_files.sort();

            for file_path in md_files {
                if let Ok(canon) = file_path.canonicalize()
                    && !seen_paths.insert(canon)
                {
                    continue;
                }
                let stem = file_path
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("template");
                if let Ok(raw) = fs::read_to_string(&file_path) {
                    let trimmed = raw.trim();
                    if !trimmed.is_empty() {
                        discovered.push(PrTemplate {
                            id: format!(
                                "repo-{}-{}",
                                provider_label.to_ascii_lowercase(),
                                stem.to_ascii_lowercase().replace(' ', "-")
                            ),
                            name: format!("Repo ({provider_label}): {stem}"),
                            kind: infer_pr_kind_from_name(stem),
                            source: PrTemplateSource::Repository,
                            body_markdown: trimmed.to_string(),
                            is_builtin: false,
                        });
                    }
                }
            }
        }

        Ok(discovered)
    }

    fn remote_web_url(&self, repo_path: &Path) -> DomainResult<Option<String>> {
        let remotes = self.list_remotes(repo_path)?;
        for remote in remotes {
            let candidate = if !remote.push_url.is_empty() {
                &remote.push_url
            } else {
                &remote.fetch_url
            };
            if let Some(web) = normalize_remote_web_url(candidate) {
                return Ok(Some(web));
            }
        }
        Ok(None)
    }

    fn list_reflog(&self, repo_path: &Path, limit: usize) -> DomainResult<Vec<ReflogEntry>> {
        let repo = Self::open_repo(repo_path)?;
        let Ok(reflog) = repo.reflog("HEAD") else {
            return Ok(vec![]);
        };

        let mut entries = Vec::new();
        for (index, entry) in reflog.iter().enumerate().take(limit.max(1)) {
            let old_oid = entry.id_old().to_string();
            let new_oid = entry.id_new().to_string();
            let short_new_oid = new_oid.chars().take(7).collect();
            let raw_msg = entry.message().unwrap_or("");
            let (action, message) = parse_reflog_action_and_message(raw_msg);
            let committer = entry.committer();
            let committer_name = committer.name().unwrap_or("Unknown").to_string();
            let timestamp = committer.when().seconds();

            entries.push(ReflogEntry {
                index,
                old_oid,
                new_oid,
                short_new_oid,
                action,
                message,
                committer_name,
                timestamp,
            });
        }

        Ok(entries)
    }

    fn compute_repo_insights(
        &self,
        repo_path: &Path,
        base_branch: Option<&str>,
        max_commits: usize,
    ) -> DomainResult<RepoInsights> {
        let repo = Self::open_repo(repo_path)?;

        // 1. Resolve target base branch (requested -> main -> master -> develop -> HEAD)
        let mut candidates: Vec<String> = Vec::new();
        if let Some(req) = base_branch.map(str::trim).filter(|s| !s.is_empty()) {
            candidates.push(req.to_string());
        }
        for fallback in ["main", "master", "develop", "trunk"] {
            if !candidates.iter().any(|c| c == fallback) {
                candidates.push(fallback.to_string());
            }
        }

        let mut resolved_base_name = String::new();
        let mut resolved_base_commit: Option<Commit<'_>> = None;
        for cand in &candidates {
            if let Ok(c) = Self::resolve_commit(&repo, cand) {
                resolved_base_name = cand.clone();
                resolved_base_commit = Some(c);
                break;
            }
        }
        if resolved_base_commit.is_none()
            && let Ok(head_ref) = repo.head()
            && let Ok(c) = head_ref.peel_to_commit()
        {
            resolved_base_name = head_ref.shorthand().unwrap_or("HEAD").to_string();
            resolved_base_commit = Some(c);
        }

        // Empty unborn repository fallback
        let Some(base_commit) = resolved_base_commit else {
            return Ok(RepoInsights {
                base_branch: base_branch.unwrap_or("main").to_string(),
                total_commits: 0,
                daily_activity: vec![],
                top_authors: vec![],
                hot_files: vec![],
                merged_branches: vec![],
            });
        };
        let base_oid = base_commit.id();

        // 2. Walk commit history across HEAD + base_commit up to `max_commits`
        let mut revwalk = repo
            .revwalk()
            .map_err(|e| DomainError::GitRead(e.to_string()))?;
        revwalk
            .set_sorting(Sort::TIME)
            .map_err(|e| DomainError::GitRead(e.to_string()))?;
        let _ = revwalk.push_head();
        let _ = revwalk.push(base_oid);

        let mut total_commits = 0usize;
        let mut daily_map: HashMap<String, usize> = HashMap::new();
        let mut author_map: HashMap<String, AuthorCount> = HashMap::new();
        let mut file_touches: HashMap<String, usize> = HashMap::new();
        let mut tree_diffs_scanned = 0usize;

        for oid_res in revwalk.take(max_commits.max(1)) {
            let Ok(oid) = oid_res else {
                continue;
            };
            let Ok(commit) = repo.find_commit(oid) else {
                continue;
            };
            total_commits += 1;

            let time = commit.time();
            let local_secs = time.seconds() + i64::from(time.offset_minutes()) * 60;
            let ymd = unix_epoch_to_ymd(local_secs);
            *daily_map.entry(ymd).or_insert(0) += 1;

            let author = commit.author();
            let name = author.name().unwrap_or("Unknown").trim().to_string();
            let email = author.email().unwrap_or("").trim().to_string();
            let key = if !email.is_empty() {
                email.to_ascii_lowercase()
            } else {
                name.to_ascii_lowercase()
            };
            let entry = author_map.entry(key).or_insert_with(|| AuthorCount {
                name: if name.is_empty() {
                    "Unknown".to_string()
                } else {
                    name
                },
                email,
                commits: 0,
            });
            entry.commits += 1;

            // Fast tree-OID delta scan (zero blob decompression) on recent non-merge commits
            if tree_diffs_scanned < 150
                && commit.parent_count() <= 1
                && let Ok(tree) = commit.tree()
            {
                let parent_tree = commit.parent(0).ok().and_then(|p| p.tree().ok());
                if let Ok(diff) = repo.diff_tree_to_tree(parent_tree.as_ref(), Some(&tree), None) {
                    tree_diffs_scanned += 1;
                    for delta in diff.deltas() {
                        if let Some(p) = delta
                            .new_file()
                            .path()
                            .or_else(|| delta.old_file().path())
                            .and_then(|p| p.to_str())
                        {
                            *file_touches.entry(p.to_string()).or_insert(0) += 1;
                        }
                    }
                }
            }
        }

        let mut daily_activity: Vec<DailyCommitCount> = daily_map
            .into_iter()
            .map(|(date, count)| DailyCommitCount { date, count })
            .collect();
        daily_activity.sort_by(|a, b| a.date.cmp(&b.date));

        let mut top_authors: Vec<AuthorCount> = author_map.into_values().collect();
        top_authors.sort_by(|a, b| b.commits.cmp(&a.commits).then_with(|| a.name.cmp(&b.name)));
        top_authors.truncate(10);

        let mut hot_files: Vec<FileTouchCount> = file_touches
            .into_iter()
            .map(|(path, touches)| FileTouchCount { path, touches })
            .collect();
        hot_files.sort_by(|a, b| b.touches.cmp(&a.touches).then_with(|| a.path.cmp(&b.path)));
        hot_files.truncate(8);

        // 3. Detect local branches already fully merged into `base_oid`
        let clean_base_local = resolved_base_name
            .strip_prefix("origin/")
            .unwrap_or(&resolved_base_name);
        let protected_names = ["main", "master", "develop", "trunk"];
        let mut merged_branches = Vec::new();

        if let Ok(branches) = repo.branches(Some(BranchType::Local)) {
            for (branch, _) in branches.flatten() {
                if branch.is_head() {
                    continue;
                }
                let Ok(Some(name)) = branch.name() else {
                    continue;
                };
                if name == resolved_base_name
                    || name == clean_base_local
                    || protected_names.iter().any(|p| name.eq_ignore_ascii_case(p))
                {
                    continue;
                }
                let Ok(tip_commit) = branch.get().peel_to_commit() else {
                    continue;
                };
                let tip_oid = tip_commit.id();
                let is_merged = tip_oid == base_oid
                    || repo.graph_descendant_of(base_oid, tip_oid).unwrap_or(false);
                if is_merged {
                    merged_branches.push(name.to_string());
                }
            }
        }
        merged_branches.sort();

        Ok(RepoInsights {
            base_branch: resolved_base_name,
            total_commits,
            daily_activity,
            top_authors,
            hot_files,
            merged_branches,
        })
    }
}

fn map_delta_status(delta: Delta) -> FileChangeStatus {
    match delta {
        Delta::Added => FileChangeStatus::Added,
        Delta::Deleted => FileChangeStatus::Deleted,
        Delta::Renamed => FileChangeStatus::Renamed,
        Delta::Untracked => FileChangeStatus::Untracked,
        Delta::Conflicted => FileChangeStatus::Conflicted,
        _ => FileChangeStatus::Modified,
    }
}

fn map_index_status(status: Status) -> Option<FileChangeStatus> {
    if status.contains(Status::INDEX_NEW) {
        Some(FileChangeStatus::Added)
    } else if status.contains(Status::INDEX_DELETED) {
        Some(FileChangeStatus::Deleted)
    } else if status.contains(Status::INDEX_RENAMED) {
        Some(FileChangeStatus::Renamed)
    } else if status.intersects(Status::INDEX_MODIFIED | Status::INDEX_TYPECHANGE) {
        Some(FileChangeStatus::Modified)
    } else {
        None
    }
}

fn map_workdir_status(status: Status) -> Option<FileChangeStatus> {
    if status.contains(Status::WT_NEW) {
        Some(FileChangeStatus::Untracked)
    } else if status.contains(Status::WT_DELETED) {
        Some(FileChangeStatus::Deleted)
    } else if status.contains(Status::WT_RENAMED) {
        Some(FileChangeStatus::Renamed)
    } else if status.intersects(Status::WT_MODIFIED | Status::WT_TYPECHANGE) {
        Some(FileChangeStatus::Modified)
    } else {
        None
    }
}
