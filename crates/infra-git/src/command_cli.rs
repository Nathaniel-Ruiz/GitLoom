use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Arc;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use application::{AuthResolverPort, GitCommandPort, ProcessLogPort};
use domain::{
    CommandOutput, DomainError, DomainResult, GitExecutionAuth, MergeStrategy, ProcessLogSource,
    ProcessLogStatus, PullStrategy, ResetMode,
};

/// RAII guard for an ephemeral `GIT_ASKPASS` helper script.
/// Secrets are never written into the script file; the script reads credentials
/// exclusively from child-process environment variables and is deleted on `Drop`.
struct EphemeralAskPass {
    dir_path: PathBuf,
    script_path: PathBuf,
}

impl EphemeralAskPass {
    fn create() -> DomainResult<Self> {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let pid = std::process::id();
        let dir_path = std::env::temp_dir().join(format!("gitloom-askpass-{pid}-{nanos}"));
        fs::create_dir_all(&dir_path)
            .map_err(|e| DomainError::GitCommand(format!("Failed creating askpass dir: {e}")))?;

        #[cfg(unix)]
        let script_path = {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&dir_path, fs::Permissions::from_mode(0o700)).map_err(|e| {
                DomainError::GitCommand(format!("Failed setting askpass dir permissions: {e}"))
            })?;
            let path = dir_path.join("askpass.sh");
            let script = "#!/bin/sh\ncase \"$1\" in\n  *sername*|*SERNAME*) printf '%s\\n' \"$GITLOOM_ASKPASS_USER\" ;;\n  *) printf '%s\\n' \"$GITLOOM_ASKPASS_TOKEN\" ;;\nesac\n";
            fs::write(&path, script)
                .map_err(|e| DomainError::GitCommand(format!("Failed writing askpass: {e}")))?;
            fs::set_permissions(&path, fs::Permissions::from_mode(0o700)).map_err(|e| {
                DomainError::GitCommand(format!("Failed setting askpass permissions: {e}"))
            })?;
            path
        };

        #[cfg(windows)]
        let script_path = {
            let path = dir_path.join("askpass.cmd");
            let script = "@echo off\r\necho %~1 | findstr /i \"username\" >nul\r\nif %errorlevel%==0 (\r\n  echo %GITLOOM_ASKPASS_USER%\r\n) else (\r\n  echo %GITLOOM_ASKPASS_TOKEN%\r\n)\r\n";
            fs::write(&path, script)
                .map_err(|e| DomainError::GitCommand(format!("Failed writing askpass: {e}")))?;
            path
        };

        Ok(Self {
            dir_path,
            script_path,
        })
    }
}

impl Drop for EphemeralAskPass {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.dir_path);
    }
}

#[derive(Default)]
pub struct GitCliCommandAdapter {
    auth_resolver: Option<Arc<dyn AuthResolverPort>>,
    logger: Option<Arc<dyn ProcessLogPort>>,
}

impl std::fmt::Debug for GitCliCommandAdapter {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("GitCliCommandAdapter")
            .field("has_auth_resolver", &self.auth_resolver.is_some())
            .field("has_logger", &self.logger.is_some())
            .finish()
    }
}

impl GitCliCommandAdapter {
    pub fn new() -> Self {
        Self {
            auth_resolver: None,
            logger: None,
        }
    }

    pub fn with_auth_resolver(resolver: Arc<dyn AuthResolverPort>) -> Self {
        Self {
            auth_resolver: Some(resolver),
            logger: None,
        }
    }

    pub fn with_process_logger(mut self, logger: Arc<dyn ProcessLogPort>) -> Self {
        self.logger = Some(logger);
        self
    }

    fn resolve_repo_auth(&self, repo_path: &Path) -> Option<GitExecutionAuth> {
        self.auth_resolver
            .as_ref()
            .and_then(|r| r.resolve_auth(repo_path).ok().flatten())
    }

    fn base_command(repo_path: &Path) -> Command {
        let mut cmd = Command::new("git");
        cmd.current_dir(repo_path);
        cmd.env("GIT_TERMINAL_PROMPT", "0");
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x0800_0000);
        }
        cmd
    }

    fn is_internal_probe(args: &[&str]) -> bool {
        matches!(
            args,
            ["show-ref", "--verify", "--quiet", ..]
                | ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]
                | ["remote", "get-url", ..]
                | ["remote"]
                | ["status", "--porcelain"]
                | ["for-each-ref", ..]
        )
    }

    fn format_git_display(args: &[&str]) -> (String, String) {
        let sub = args.first().copied().unwrap_or("command");
        let title = format!("git {sub}");
        let formatted_args: Vec<String> = args
            .iter()
            .map(|a| {
                if a.is_empty() || a.contains(char::is_whitespace) {
                    format!("\"{}\"", a.replace('"', "\\\""))
                } else {
                    (*a).to_string()
                }
            })
            .collect();
        let command = format!("git {}", formatted_args.join(" "));
        (title, command)
    }

    fn collect_output_logged(
        &self,
        repo_path: &Path,
        mut cmd: Command,
        args_for_log: &[&str],
    ) -> DomainResult<CommandOutput> {
        let should_log = !Self::is_internal_probe(args_for_log);
        let log_id = if should_log {
            self.logger.as_ref().map(|logger| {
                let (title, command_str) = Self::format_git_display(args_for_log);
                logger.record_start(
                    ProcessLogSource::Git,
                    &title,
                    &command_str,
                    Some(repo_path),
                )
            })
        } else {
            None
        };

        let started = Instant::now();
        let output_res = cmd.output();
        let duration_ms = started.elapsed().as_millis() as u64;

        match output_res {
            Ok(output) => {
                let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
                let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
                let exit_code = output.status.code();

                if output.status.success() {
                    if let (Some(logger), Some(id)) = (&self.logger, log_id) {
                        logger.record_finish(
                            id,
                            ProcessLogStatus::Success,
                            duration_ms,
                            exit_code,
                            stdout.clone(),
                            stderr.clone(),
                        );
                    }
                    Ok(CommandOutput { stdout, stderr })
                } else {
                    if let (Some(logger), Some(id)) = (&self.logger, log_id) {
                        logger.record_finish(
                            id,
                            ProcessLogStatus::Error,
                            duration_ms,
                            exit_code,
                            stdout.clone(),
                            stderr.clone(),
                        );
                    }
                    let detail = if !stderr.is_empty() { stderr } else { stdout };
                    Err(DomainError::GitCommand(detail))
                }
            }
            Err(err) => {
                let msg = format!("Failed to execute git: {err}");
                if let (Some(logger), Some(id)) = (&self.logger, log_id) {
                    logger.record_finish(
                        id,
                        ProcessLogStatus::Error,
                        duration_ms,
                        None,
                        String::new(),
                        msg.clone(),
                    );
                }
                Err(DomainError::GitCommand(msg))
            }
        }
    }

    fn run_git(&self, repo_path: &Path, args: &[&str]) -> DomainResult<CommandOutput> {
        let mut cmd = Self::base_command(repo_path);
        cmd.args(args);
        self.collect_output_logged(repo_path, cmd, args)
    }

    fn run_git_with_identity(
        &self,
        repo_path: &Path,
        args: &[&str],
    ) -> DomainResult<CommandOutput> {
        let mut cmd = Self::base_command(repo_path);
        if let Some(auth) = self.resolve_repo_auth(repo_path) {
            cmd.arg("-c")
                .arg(format!("user.name={}", auth.git_name))
                .arg("-c")
                .arg(format!("user.email={}", auth.git_email));
        }
        cmd.args(args);
        self.collect_output_logged(repo_path, cmd, args)
    }

    fn run_git_remote(&self, repo_path: &Path, args: &[&str]) -> DomainResult<CommandOutput> {
        let mut cmd = Self::base_command(repo_path);
        let mut _askpass_guard: Option<EphemeralAskPass> = None;

        if let Some(auth) = self.resolve_repo_auth(repo_path) {
            cmd.arg("-c")
                .arg(format!("user.name={}", auth.git_name))
                .arg("-c")
                .arg(format!("user.email={}", auth.git_email));

            if let Some(ssh_key) = auth.ssh_key_path {
                let escaped = ssh_key.replace('"', "\\\"");
                cmd.env(
                    "GIT_SSH_COMMAND",
                    format!("ssh -i \"{escaped}\" -o IdentitiesOnly=yes"),
                );
            } else if let Some((username, token)) = auth.https_credentials {
                let guard = EphemeralAskPass::create()?;
                cmd.env("GIT_ASKPASS", &guard.script_path)
                    .env("SSH_ASKPASS_REQUIRE", "force")
                    .env("GITLOOM_ASKPASS_USER", username)
                    .env("GITLOOM_ASKPASS_TOKEN", token);
                _askpass_guard = Some(guard);
            }
        }

        cmd.args(args);
        self.collect_output_logged(repo_path, cmd, args)
    }

    fn run_git_with_stdin(
        &self,
        repo_path: &Path,
        args: &[&str],
        stdin_data: &str,
    ) -> DomainResult<CommandOutput> {
        let log_id = self.logger.as_ref().map(|logger| {
            let (title, command_str) = Self::format_git_display(args);
            logger.record_start(
                ProcessLogSource::Git,
                &title,
                &command_str,
                Some(repo_path),
            )
        });
        let started = Instant::now();

        let mut child = match Self::base_command(repo_path)
            .args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
        {
            Ok(c) => c,
            Err(e) => {
                let msg = format!("Failed to spawn git: {e}");
                if let (Some(logger), Some(id)) = (&self.logger, log_id) {
                    logger.record_finish(
                        id,
                        ProcessLogStatus::Error,
                        started.elapsed().as_millis() as u64,
                        None,
                        String::new(),
                        msg.clone(),
                    );
                }
                return Err(DomainError::GitCommand(msg));
            }
        };

        if let Some(mut stdin) = child.stdin.take() {
            let mut payload = stdin_data.to_string();
            if !payload.ends_with('\n') {
                payload.push('\n');
            }
            if let Err(e) = stdin.write_all(payload.as_bytes()) {
                let msg = format!("Failed to write patch to git: {e}");
                if let (Some(logger), Some(id)) = (&self.logger, log_id) {
                    logger.record_finish(
                        id,
                        ProcessLogStatus::Error,
                        started.elapsed().as_millis() as u64,
                        None,
                        String::new(),
                        msg.clone(),
                    );
                }
                return Err(DomainError::GitCommand(msg));
            }
        }

        let output = match child.wait_with_output() {
            Ok(o) => o,
            Err(e) => {
                let msg = format!("Failed waiting on git: {e}");
                if let (Some(logger), Some(id)) = (&self.logger, log_id) {
                    logger.record_finish(
                        id,
                        ProcessLogStatus::Error,
                        started.elapsed().as_millis() as u64,
                        None,
                        String::new(),
                        msg.clone(),
                    );
                }
                return Err(DomainError::GitCommand(msg));
            }
        };

        let duration_ms = started.elapsed().as_millis() as u64;
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let exit_code = output.status.code();

        if output.status.success() {
            if let (Some(logger), Some(id)) = (&self.logger, log_id) {
                logger.record_finish(
                    id,
                    ProcessLogStatus::Success,
                    duration_ms,
                    exit_code,
                    stdout.clone(),
                    stderr.clone(),
                );
            }
            Ok(CommandOutput { stdout, stderr })
        } else {
            if let (Some(logger), Some(id)) = (&self.logger, log_id) {
                logger.record_finish(
                    id,
                    ProcessLogStatus::Error,
                    duration_ms,
                    exit_code,
                    stdout.clone(),
                    stderr.clone(),
                );
            }
            let detail = if !stderr.is_empty() { stderr } else { stdout };
            Err(DomainError::GitCommand(detail))
        }
    }
    fn resolve_push_remote(&self, repo_path: &Path) -> Option<String> {
        if self
            .run_git(repo_path, &["remote", "get-url", "origin"])
            .is_ok()
        {
            return Some("origin".to_string());
        }
        let out = self.run_git(repo_path, &["remote"]).ok()?;
        out.stdout
            .lines()
            .map(str::trim)
            .find(|line| !line.is_empty())
            .map(ToOwned::to_owned)
    }

    fn append_gitignore_pattern(repo_path: &Path, pattern: &str) -> DomainResult<bool> {
        let gitignore_path = repo_path.join(".gitignore");
        let existing = if gitignore_path.exists() {
            fs::read_to_string(&gitignore_path)
                .map_err(|e| DomainError::GitCommand(format!("Failed reading .gitignore: {e}")))?
        } else {
            String::new()
        };

        if existing.lines().any(|line| line.trim() == pattern) {
            return Ok(false);
        }

        let mut updated = existing;
        if !updated.is_empty() && !updated.ends_with('\n') {
            updated.push('\n');
        }
        updated.push_str(pattern);
        updated.push('\n');

        fs::write(&gitignore_path, updated)
            .map_err(|e| DomainError::GitCommand(format!("Failed writing .gitignore: {e}")))?;
        Ok(true)
    }
}

impl GitCommandPort for GitCliCommandAdapter {
    fn init_repository(
        &self,
        repo_path: &Path,
        default_branch: &str,
    ) -> DomainResult<CommandOutput> {
        fs::create_dir_all(repo_path).map_err(|e| {
            DomainError::GitCommand(format!(
                "Failed to create directory '{}': {e}",
                repo_path.display()
            ))
        })?;

        match self.run_git(repo_path, &["init", "-b", default_branch]) {
            Ok(output) => Ok(output),
            Err(_) => {
                let output = self.run_git(repo_path, &["init"])?;
                let target_ref = format!("refs/heads/{default_branch}");
                let _ = self.run_git(repo_path, &["symbolic-ref", "HEAD", &target_ref]);
                Ok(output)
            }
        }
    }

    fn stage_file(&self, repo_path: &Path, file_path: &str) -> DomainResult<()> {
        self.run_git(repo_path, &["add", "--", file_path])?;
        Ok(())
    }

    fn unstage_file(&self, repo_path: &Path, file_path: &str) -> DomainResult<()> {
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

    fn ignore_and_untrack(
        &self,
        repo_path: &Path,
        pattern: &str,
        target_path: Option<&str>,
    ) -> DomainResult<CommandOutput> {
        Self::append_gitignore_pattern(repo_path, pattern)?;
        if let Some(path) = target_path {
            self.run_git(
                repo_path,
                &["rm", "-r", "--cached", "--ignore-unmatch", "--", path],
            )
        } else {
            Ok(CommandOutput {
                stdout: format!("Added '{pattern}' to .gitignore"),
                stderr: String::new(),
            })
        }
    }

    fn purge_file_from_history(
        &self,
        repo_path: &Path,
        file_path: &str,
        add_to_gitignore: bool,
    ) -> DomainResult<CommandOutput> {
        let disk_path = repo_path.join(file_path);
        let preserved_bytes = if disk_path.is_file() {
            Some(fs::read(&disk_path).map_err(|e| {
                DomainError::GitCommand(format!("Failed backing up '{}': {e}", file_path))
            })?)
        } else {
            None
        };

        let has_commits = self
            .run_git(repo_path, &["rev-parse", "--verify", "--quiet", "HEAD"])
            .is_ok();

        if !has_commits {
            if add_to_gitignore {
                Self::append_gitignore_pattern(repo_path, file_path)?;
            }
            let out = self.run_git(
                repo_path,
                &["rm", "-r", "--cached", "--ignore-unmatch", "--", file_path],
            )?;
            if let Some(bytes) = preserved_bytes {
                if let Some(parent) = disk_path.parent() {
                    let _ = fs::create_dir_all(parent);
                }
                let _ = fs::write(&disk_path, bytes);
            }
            return Ok(out);
        }

        // Normalize target file state so filter-branch sees a clean index for it,
        // and temporarily stash any unrelated dirty files so nothing is lost.
        let _ = self.run_git(repo_path, &["reset", "HEAD", "--", file_path]);
        if self
            .run_git(repo_path, &["checkout", "HEAD", "--", file_path])
            .is_err()
        {
            let _ = fs::remove_file(&disk_path);
        }

        let status_before = self
            .run_git(repo_path, &["status", "--porcelain"])
            .map(|o| o.stdout)
            .unwrap_or_default();
        let created_temp_stash = if !status_before.trim().is_empty() {
            self.run_git_with_identity(
                repo_path,
                &["stash", "push", "-u", "-m", "gitloom-temp-pre-purge"],
            )
            .is_ok()
        } else {
            false
        };

        let filter_args = [
            "filter-branch",
            "--force",
            "--index-filter",
            "git rm -rf --cached --ignore-unmatch -- \"$GITLOOM_PURGE_PATH\"",
            "--prune-empty",
            "--tag-name-filter",
            "cat",
            "--",
            "--branches",
            "--tags",
        ];
        let mut filter_cmd = Self::base_command(repo_path);
        filter_cmd
            .env("FILTER_BRANCH_SQUELCH_WARNING", "1")
            .env("GITLOOM_PURGE_PATH", file_path)
            .args(filter_args);
        let filter_res =
            self.collect_output_logged(repo_path, filter_cmd, &["filter-branch", "--force", file_path]);

        // Clean up backup refs under refs/original/* so `git log --all` no longer references the secret.
        if let Ok(orig_refs) = self.run_git(
            repo_path,
            &["for-each-ref", "--format=%(refname)", "refs/original/"],
        ) {
            for refname in orig_refs.stdout.lines().map(str::trim).filter(|r| !r.is_empty()) {
                let _ = self.run_git(repo_path, &["update-ref", "-d", refname]);
            }
        }
        let _ = fs::remove_dir_all(repo_path.join(".git/refs/original"));

        if created_temp_stash {
            let _ = self.run_git(repo_path, &["stash", "pop"]);
        }

        if add_to_gitignore {
            let _ = Self::append_gitignore_pattern(repo_path, file_path);
        }

        if let Some(bytes) = preserved_bytes {
            if let Some(parent) = disk_path.parent() {
                fs::create_dir_all(parent).map_err(|e| {
                    DomainError::GitCommand(format!("Failed restoring parent directory: {e}"))
                })?;
            }
            fs::write(&disk_path, bytes).map_err(|e| {
                DomainError::GitCommand(format!(
                    "Purged history, but failed restoring local file '{}': {e}",
                    file_path
                ))
            })?;
        }

        filter_res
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

    fn commit(&self, repo_path: &Path, message: &str) -> DomainResult<CommandOutput> {
        self.run_git_with_identity(repo_path, &["commit", "-m", message])
    }

    fn commit_amend(&self, repo_path: &Path, message: &str) -> DomainResult<CommandOutput> {
        self.run_git_with_identity(repo_path, &["commit", "--amend", "-m", message])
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

    fn force_move_branch(
        &self,
        repo_path: &Path,
        branch_name: &str,
        target_ref: &str,
    ) -> DomainResult<CommandOutput> {
        self.run_git(repo_path, &["branch", "-f", branch_name, target_ref])
    }

    fn delete_local_branch(
        &self,
        repo_path: &Path,
        branch_name: &str,
        force: bool,
    ) -> DomainResult<CommandOutput> {
        let flag = if force { "-D" } else { "-d" };
        self.run_git(repo_path, &["branch", flag, branch_name])
    }

    fn merge_branch(
        &self,
        repo_path: &Path,
        branch_name: &str,
        strategy: MergeStrategy,
    ) -> DomainResult<CommandOutput> {
        let mut args = vec!["merge"];
        match strategy {
            MergeStrategy::Default => {}
            MergeStrategy::NoFastForward => args.push("--no-ff"),
            MergeStrategy::Squash => args.push("--squash"),
        }
        args.push(branch_name);
        self.run_git_with_identity(repo_path, &args)
    }

    fn rebase_branch(
        &self,
        repo_path: &Path,
        onto_branch: &str,
        auto_stash: bool,
    ) -> DomainResult<CommandOutput> {
        let mut args = vec!["rebase"];
        if auto_stash {
            args.push("--autostash");
        }
        args.push(onto_branch);
        self.run_git_with_identity(repo_path, &args)
    }

    fn cherry_pick(&self, repo_path: &Path, oid: &str) -> DomainResult<CommandOutput> {
        self.run_git_with_identity(repo_path, &["cherry-pick", oid])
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
        self.run_git_with_identity(repo_path, &args)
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

    fn add_remote(&self, repo_path: &Path, name: &str, url: &str) -> DomainResult<CommandOutput> {
        self.run_git(repo_path, &["remote", "add", name, url])
    }

    fn set_remote_url(
        &self,
        repo_path: &Path,
        name: &str,
        url: &str,
    ) -> DomainResult<CommandOutput> {
        self.run_git(repo_path, &["remote", "set-url", name, url])
    }

    fn remove_remote(&self, repo_path: &Path, name: &str) -> DomainResult<CommandOutput> {
        self.run_git(repo_path, &["remote", "remove", name])
    }

    fn fetch(&self, repo_path: &Path, prune: bool) -> DomainResult<CommandOutput> {
        let mut args = vec!["fetch", "--all"];
        if prune {
            args.push("--prune");
        }
        self.run_git_remote(repo_path, &args)
    }

    fn pull(
        &self,
        repo_path: &Path,
        strategy: PullStrategy,
        auto_stash: bool,
    ) -> DomainResult<CommandOutput> {
        let mut args = vec!["pull", strategy.as_git_flag()];
        if auto_stash && strategy != PullStrategy::FastForwardOnly {
            args.push("--autostash");
        }
        self.run_git_remote(repo_path, &args)
    }

    fn push(&self, repo_path: &Path, auto_set_upstream: bool) -> DomainResult<CommandOutput> {
        if auto_set_upstream {
            let has_upstream = self
                .run_git(
                    repo_path,
                    &["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"],
                )
                .is_ok();
            if !has_upstream {
                if let Some(remote_name) = self.resolve_push_remote(repo_path) {
                    return self.run_git_remote(
                        repo_path,
                        &["push", "--set-upstream", &remote_name, "HEAD"],
                    );
                }
            }
        }
        self.run_git_remote(repo_path, &["push"])
    }

    fn push_to_remote(&self, repo_path: &Path, remote_name: &str) -> DomainResult<CommandOutput> {
        self.run_git_remote(repo_path, &["push", "--set-upstream", remote_name, "HEAD"])
    }

    fn apply_local_identity(
        &self,
        repo_path: &Path,
        git_name: &str,
        git_email: &str,
    ) -> DomainResult<()> {
        self.run_git(repo_path, &["config", "--local", "user.name", git_name])?;
        self.run_git(repo_path, &["config", "--local", "user.email", git_email])?;
        Ok(())
    }
}
