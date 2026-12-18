use std::path::Path;
use std::process::Command;

use application::GitCommandPort;
use domain::{CommandOutput, DomainError, DomainResult};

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

    fn create_branch(
        &self,
        repo_path: &Path,
        branch_name: &str,
        checkout: bool,
    ) -> DomainResult<CommandOutput> {
        if checkout {
            self.run_git(repo_path, &["switch", "-c", branch_name])
        } else {
            self.run_git(repo_path, &["branch", branch_name])
        }
    }

    fn checkout_branch(&self, repo_path: &Path, branch_name: &str) -> DomainResult<CommandOutput> {
        self.run_git(repo_path, &["switch", branch_name])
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
