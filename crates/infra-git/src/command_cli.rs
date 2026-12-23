use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use application::GitCommandPort;
use domain::{CommandOutput, DomainError, DomainResult, ResetMode};

#[derive(Debug, Default)]
pub struct GitCliCommandAdapter;

impl GitCliCommandAdapter {
    pub fn new() -> Self {
        Self
    }

    fn run_git(&self, repo_path: &Path, args: &[&str]) -> DomainResult<CommandOutput> {
        let output = Command::new("git")
            .current_dir(repo_path)
            .args(args)
            .output()
            .map_err(|e| DomainError::GitCommand(format!("Failed to execute git: {e}")))?;

        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();

        if output.status.success() {
            Ok(CommandOutput { stdout, stderr })
        } else {
            let detail = if !stderr.is_empty() { stderr } else { stdout };
            Err(DomainError::GitCommand(detail))
        }
    }

    fn run_git_with_stdin(
        &self,
        repo_path: &Path,
        args: &[&str],
        stdin_data: &str,
    ) -> DomainResult<CommandOutput> {
        let mut child = Command::new("git")
            .current_dir(repo_path)
            .args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| DomainError::GitCommand(format!("Failed to spawn git: {e}")))?;

        if let Some(mut stdin) = child.stdin.take() {
            let mut payload = stdin_data.to_string();
            if !payload.ends_with('\n') {
                payload.push('\n');
            }
            stdin
                .write_all(payload.as_bytes())
                .map_err(|e| DomainError::GitCommand(format!("Failed to write patch to git: {e}")))?;
        }

        let output = child
            .wait_with_output()
            .map_err(|e| DomainError::GitCommand(format!("Failed waiting on git: {e}")))?;

        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();

        if output.status.success() {
            Ok(CommandOutput { stdout, stderr })
        } else {
            let detail = if !stderr.is_empty() { stderr } else { stdout };
            Err(DomainError::GitCommand(detail))
        }
    }
}

impl GitCommandPort for GitCliCommandAdapter {
    fn stage_file(&self, repo_path: &Path, file_path: &str) -> DomainResult<()> {
        self.run_git(repo_path, &["add", "--", file_path])?;
        Ok(())
    }

    fn unstage_file(&self, repo_path: &Path, file_path: &str) -> DomainResult<()> {
        // Handles both regular repos and initial unborn-HEAD repos gracefully.
        let res = self.run_git(repo_path, &["restore", "--staged", "--", file_path]);
        if res.is_err() {
            self.run_git(repo_path, &["rm", "--cached", "--", file_path])?;
        }
        Ok(())
    }

    fn stage_all(&self, repo_path: &Path) -> DomainResult<()> {
        self.run_git(repo_path, &["add", "-A"])?;
        Ok(())
    }

    fn unstage_all(&self, repo_path: &Path) -> DomainResult<()> {
        let res = self.run_git(repo_path, &["reset", "HEAD"]);
        if res.is_err() {
            self.run_git(repo_path, &["rm", "-r", "--cached", "."])?;
        }
        Ok(())
    }

    fn discard_file(&self, repo_path: &Path, file_path: &str, untracked: bool) -> DomainResult<()> {
        if untracked {
            self.run_git(repo_path, &["clean", "-fd", "--", file_path])?;
        } else {
            self.run_git(repo_path, &["checkout", "--", file_path])?;
        }
        Ok(())
    }

    fn commit(&self, repo_path: &Path, message: &str) -> DomainResult<CommandOutput> {
        self.run_git(repo_path, &["commit", "-m", message])
    }

    fn commit_amend(&self, repo_path: &Path, message: &str) -> DomainResult<CommandOutput> {
        self.run_git(repo_path, &["commit", "--amend", "-m", message])
    }

    fn apply_hunk_patch(&self, repo_path: &Path, patch: &str, reverse: bool) -> DomainResult<()> {
        let mut args = vec!["apply", "--cached", "--unidiff-zero"];
        if reverse {
            args.push("--reverse");
        }
        args.push("-");
        self.run_git_with_stdin(repo_path, &args, patch)?;
        Ok(())
    }

    fn create_branch(
        &self,
        repo_path: &Path,
        branch_name: &str,
        checkout: bool,
        start_point: Option<&str>,
    ) -> DomainResult<CommandOutput> {
        let mut args = if checkout {
            vec!["switch", "-c", branch_name]
        } else {
            vec!["branch", branch_name]
        };
        if let Some(sp) = start_point {
            args.push(sp);
        }
        self.run_git(repo_path, &args)
    }

    fn checkout_branch(&self, repo_path: &Path, branch_name: &str) -> DomainResult<CommandOutput> {
        let remote_ref = format!("refs/remotes/{branch_name}");
        if self
            .run_git(repo_path, &["show-ref", "--verify", "--quiet", &remote_ref])
            .is_ok()
        {
            if let Some((_, local_name)) = branch_name.split_once('/') {
                let local_ref = format!("refs/heads/{local_name}");
                if self
                    .run_git(repo_path, &["show-ref", "--verify", "--quiet", &local_ref])
                    .is_ok()
                {
                    return self.run_git(repo_path, &["switch", local_name]);
                }
            }
            return self.run_git(repo_path, &["switch", "--track", branch_name]);
        }

        self.run_git(repo_path, &["switch", branch_name])
    }

    fn merge_branch(&self, repo_path: &Path, branch_name: &str) -> DomainResult<CommandOutput> {
        self.run_git(repo_path, &["merge", branch_name])
    }

    fn cherry_pick(&self, repo_path: &Path, oid: &str) -> DomainResult<CommandOutput> {
        self.run_git(repo_path, &["cherry-pick", oid])
    }

    fn reset_to_commit(
        &self,
        repo_path: &Path,
        oid: &str,
        mode: ResetMode,
    ) -> DomainResult<CommandOutput> {
        self.run_git(repo_path, &["reset", mode.as_git_flag(), oid])
    }

    fn stash_save(
        &self,
        repo_path: &Path,
        message: Option<&str>,
        include_untracked: bool,
    ) -> DomainResult<CommandOutput> {
        let mut args = vec!["stash", "push"];
        if include_untracked {
            args.push("-u");
        }
        if let Some(msg) = message {
            args.push("-m");
            args.push(msg);
        }
        self.run_git(repo_path, &args)
    }

    fn stash_apply(&self, repo_path: &Path, index: usize) -> DomainResult<CommandOutput> {
        let target = format!("stash@{{{index}}}");
        self.run_git(repo_path, &["stash", "apply", &target])
    }

    fn stash_pop(&self, repo_path: &Path, index: usize) -> DomainResult<CommandOutput> {
        let target = format!("stash@{{{index}}}");
        self.run_git(repo_path, &["stash", "pop", &target])
    }

    fn stash_drop(&self, repo_path: &Path, index: usize) -> DomainResult<CommandOutput> {
        let target = format!("stash@{{{index}}}");
        self.run_git(repo_path, &["stash", "drop", &target])
    }

    fn fetch(&self, repo_path: &Path) -> DomainResult<CommandOutput> {
        self.run_git(repo_path, &["fetch", "--all", "--prune"])
    }

    fn pull(&self, repo_path: &Path) -> DomainResult<CommandOutput> {
        self.run_git(repo_path, &["pull"])
    }

    fn push(&self, repo_path: &Path) -> DomainResult<CommandOutput> {
        self.run_git(repo_path, &["push"])
    }
}
