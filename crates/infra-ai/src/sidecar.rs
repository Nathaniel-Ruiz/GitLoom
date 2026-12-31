use std::fs;
use std::net::TcpListener;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use application::{AiAssistantPort, ProcessLogPort};
use domain::{
    AiDownloadProgress, AiDownloadStage, AiModelTier, AiOutputLanguage, AiRuntimeState,
    AiRuntimeStatus, BranchComparison, ConflictBlock, ConflictResolutionSuggestion,
    DEFAULT_AI_IDLE_TIMEOUT_SECS, DomainError, DomainResult, GeneratedPrDraft, PrTemplate,
    ProcessLogSource, ProcessLogStatus,
};

use crate::downloader::{
    download_and_extract_llama_sidecar, sidecar_binary_filename, stream_download_to_file,
};
use crate::openai_client::{
    build_commit_prompts, build_conflict_prompts, build_pr_draft_prompts, chat_completion,
    parse_conflict_ai_reply, parse_pr_draft_ai_reply,
};

type ProgressCallback = Arc<dyn Fn(AiDownloadProgress) + Send + Sync>;

struct RunningSidecar {
    child: Child,
    tier: AiModelTier,
    port: u16,
    last_used: Instant,
}

impl RunningSidecar {
    fn endpoint(&self) -> String {
        format!("http://127.0.0.1:{}", self.port)
    }

    fn is_alive(&mut self) -> bool {
        matches!(self.child.try_wait(), Ok(None))
    }

    fn terminate(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

struct SharedEngineState {
    preferred_tier: AiModelTier,
    preferred_language: AiOutputLanguage,
    downloading: bool,
    running: Option<RunningSidecar>,
}

/// Manages the 100% local on-demand `llama-server` subprocess, internal GGUF/binary downloads,
/// OpenAI `/v1/chat/completions` inference, and automatic idle RAM reclamation (150s default).
pub struct LlamaSidecarManager {
    ai_root_dir: PathBuf,
    idle_timeout: Duration,
    state: Arc<Mutex<SharedEngineState>>,
    progress_listener: Mutex<Option<ProgressCallback>>,
    logger: Option<Arc<dyn ProcessLogPort>>,
    shutdown_watchdog: Arc<AtomicBool>,
}

impl LlamaSidecarManager {
    pub fn new(
        ai_root_dir: PathBuf,
        initial_tier: AiModelTier,
        logger: Option<Arc<dyn ProcessLogPort>>,
    ) -> Self {
        Self::with_idle_timeout(
            ai_root_dir,
            initial_tier,
            Duration::from_secs(DEFAULT_AI_IDLE_TIMEOUT_SECS),
            logger,
        )
    }

    pub fn with_idle_timeout(
        ai_root_dir: PathBuf,
        initial_tier: AiModelTier,
        idle_timeout: Duration,
        logger: Option<Arc<dyn ProcessLogPort>>,
    ) -> Self {
        let state = Arc::new(Mutex::new(SharedEngineState {
            preferred_tier: initial_tier,
            preferred_language: AiOutputLanguage::default(),
            downloading: false,
            running: None,
        }));
        let shutdown_watchdog = Arc::new(AtomicBool::new(false));

        Self::spawn_idle_watchdog(
            state.clone(),
            idle_timeout,
            shutdown_watchdog.clone(),
            logger.clone(),
        );

        Self {
            ai_root_dir,
            idle_timeout,
            state,
            progress_listener: Mutex::new(None),
            logger,
            shutdown_watchdog,
        }
    }

    pub fn set_progress_listener<F>(&self, callback: F)
    where
        F: Fn(AiDownloadProgress) + Send + Sync + 'static,
    {
        let mut guard = self
            .progress_listener
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        *guard = Some(Arc::new(callback));
    }

    fn emit_progress(&self, progress: AiDownloadProgress) {
        let cb = self
            .progress_listener
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone();
        if let Some(listener) = cb {
            listener(progress);
        }
    }

    pub fn bin_dir(&self) -> PathBuf {
        self.ai_root_dir.join("bin")
    }

    pub fn models_dir(&self) -> PathBuf {
        self.ai_root_dir.join("models")
    }

    pub fn model_path(&self, tier: AiModelTier) -> PathBuf {
        self.models_dir().join(tier.spec().model_filename)
    }

    /// Locates an available `llama-server` executable:
    /// 1. `GITLOOM_LLAMA_SERVER_BIN` override (dev / tests)
    /// 2. Internally managed `app_data_dir()/ai/bin/llama-server[.exe]`
    /// 3. Bundled Tauri sibling executable (`externalBin`)
    /// 4. System `PATH` (e.g. `brew install llama.cpp`)
    pub fn resolve_sidecar_binary(&self) -> Option<PathBuf> {
        if let Ok(custom) = std::env::var("GITLOOM_LLAMA_SERVER_BIN") {
            let p = PathBuf::from(custom.trim());
            if p.is_file() {
                return Some(p);
            }
        }

        let bin_name = sidecar_binary_filename();
        let managed = self.bin_dir().join(bin_name);
        if managed.is_file() {
            return Some(managed);
        }

        if let Ok(exe) = std::env::current_exe()
            && let Some(exe_dir) = exe.parent()
        {
            let bundled = exe_dir.join(bin_name);
            if bundled.is_file() {
                return Some(bundled);
            }
        }

        if let Ok(path_var) = std::env::var("PATH") {
            for dir in std::env::split_paths(&path_var) {
                let candidate = dir.join(bin_name);
                if candidate.is_file() {
                    return Some(candidate);
                }
            }
        }

        None
    }

    fn list_installed_tiers(&self) -> Vec<AiModelTier> {
        AiModelTier::all()
            .into_iter()
            .filter(|&tier| {
                fs::metadata(self.model_path(tier))
                    .map(|m| m.is_file() && m.len() > 0)
                    .unwrap_or(false)
            })
            .collect()
    }

    fn snapshot_status(&self, guard: &mut SharedEngineState) -> AiRuntimeStatus {
        // Reap exited child if it terminated on its own.
        if let Some(proc_ref) = guard.running.as_mut()
            && !proc_ref.is_alive()
        {
            guard.running = None;
        }

        let sidecar_installed = self.resolve_sidecar_binary().is_some();
        let installed_tiers = self.list_installed_tiers();
        let (state, active_tier, endpoint) = if guard.downloading {
            (AiRuntimeState::Downloading, None, None)
        } else if let Some(active) = guard.running.as_ref() {
            (
                AiRuntimeState::Running,
                Some(active.tier),
                Some(active.endpoint()),
            )
        } else if sidecar_installed && !installed_tiers.is_empty() {
            (AiRuntimeState::Sleeping, None, None)
        } else {
            (AiRuntimeState::NotInstalled, None, None)
        };

        AiRuntimeStatus {
            preferred_tier: guard.preferred_tier,
            preferred_language: guard.preferred_language,
            state,
            sidecar_installed,
            installed_tiers,
            active_tier,
            endpoint,
            idle_timeout_secs: self.idle_timeout.as_secs(),
            catalog: AiModelTier::catalog(),
        }
    }

    fn spawn_idle_watchdog(
        state: Arc<Mutex<SharedEngineState>>,
        idle_timeout: Duration,
        shutdown_flag: Arc<AtomicBool>,
        logger: Option<Arc<dyn ProcessLogPort>>,
    ) {
        let poll_interval = (idle_timeout / 4)
            .max(Duration::from_millis(60))
            .min(Duration::from_secs(5));

        thread::spawn(move || {
            while !shutdown_flag.load(Ordering::Relaxed) {
                thread::sleep(poll_interval);
                if shutdown_flag.load(Ordering::Relaxed) {
                    break;
                }

                let mut stopped_tier: Option<AiModelTier> = None;
                {
                    let mut guard = state.lock().unwrap_or_else(|e| e.into_inner());
                    let should_stop = guard
                        .running
                        .as_ref()
                        .map(|r| r.last_used.elapsed() >= idle_timeout)
                        .unwrap_or(false);

                    if should_stop
                        && let Some(mut proc_to_kill) = guard.running.take()
                    {
                        stopped_tier = Some(proc_to_kill.tier);
                        proc_to_kill.terminate();
                    }
                }

                if let (Some(log), Some(tier)) = (&logger, stopped_tier) {
                    let id = log.record_start(
                        ProcessLogSource::LocalAi,
                        "llama-server idle shutdown",
                        &format!(
                            "llama-server auto-stop ({}, idle >= {}s)",
                            tier.as_slug(),
                            idle_timeout.as_secs()
                        ),
                        None,
                    );
                    log.record_finish(
                        id,
                        ProcessLogStatus::Success,
                        0,
                        Some(0),
                        "Sidecar detenido por inactividad; 100% de RAM liberada al sistema.".into(),
                        String::new(),
                    );
                }
            }
        });
    }

    fn allocate_free_port() -> DomainResult<u16> {
        let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| {
            DomainError::AiError(format!("Failed allocating free localhost port: {e}"))
        })?;
        let port = listener
            .local_addr()
            .map_err(|e| DomainError::AiError(format!("Failed reading bound port: {e}")))?
            .port();
        Ok(port)
    }

    fn wait_until_healthy(child: &mut Child, port: u16) -> DomainResult<()> {
        let health_url = format!("http://127.0.0.1:{port}/health");
        let agent = ureq::AgentBuilder::new()
            .timeout_connect(Duration::from_millis(400))
            .timeout_read(Duration::from_millis(800))
            .build();

        let deadline = Instant::now() + Duration::from_secs(25);
        while Instant::now() < deadline {
            if let Ok(Some(status)) = child.try_wait() {
                return Err(DomainError::AiError(format!(
                    "llama-server exited prematurely during startup ({status})"
                )));
            }

            if let Ok(resp) = agent.get(&health_url).call()
                && resp.status() == 200
            {
                return Ok(());
            }

            thread::sleep(Duration::from_millis(120));
        }

        Err(DomainError::AiError(
            "Timed out waiting for local llama-server /health readiness".into(),
        ))
    }

    /// Starts `llama-server` on demand if not already warm for `preferred_tier`,
    /// returning the active `http://127.0.0.1:<port>` endpoint.
    fn ensure_engine_endpoint(&self) -> DomainResult<(String, AiModelTier)> {
        let desired_tier = {
            let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
            let preferred = guard.preferred_tier;
            if let Some(running) = guard.running.as_mut() {
                if running.is_alive() && running.tier == preferred {
                    running.last_used = Instant::now();
                    return Ok((running.endpoint(), running.tier));
                }
                running.terminate();
                guard.running = None;
            }
            preferred
        };

        let server_bin = self.resolve_sidecar_binary().ok_or_else(|| {
            DomainError::AiError(
                "Local AI engine (llama-server) is not installed yet. Open Local AI Setup to download it in 1 click.".into(),
            )
        })?;

        let model_file = self.model_path(desired_tier);
        if !model_file.is_file() {
            return Err(DomainError::AiError(format!(
                "Model '{}' is not downloaded yet. Open Local AI Setup to download it in 1 click.",
                desired_tier.spec().label
            )));
        }

        let port = Self::allocate_free_port()?;
        let cmd_preview = format!(
            "llama-server -m {} --host 127.0.0.1 --port {port} -c 4096 -ngl 99",
            desired_tier.spec().model_filename
        );
        let log_id = self.logger.as_ref().map(|l| {
            l.record_start(
                ProcessLogSource::LocalAi,
                "llama-server start",
                &cmd_preview,
                None,
            )
        });
        let boot_started = Instant::now();

        let mut cmd = Command::new(&server_bin);
        cmd.arg("-m")
            .arg(&model_file)
            .arg("--host")
            .arg("127.0.0.1")
            .arg("--port")
            .arg(port.to_string())
            .arg("-c")
            .arg("4096")
            .arg("-ngl")
            .arg("99")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());

        if let Some(bin_parent) = server_bin.parent() {
            #[cfg(target_os = "macos")]
            cmd.env("DYLD_LIBRARY_PATH", bin_parent);
            #[cfg(target_os = "linux")]
            cmd.env("LD_LIBRARY_PATH", bin_parent);
            let _ = bin_parent;
        }

        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x0800_0000);
        }

        let mut child = cmd.spawn().map_err(|e| {
            let msg = format!(
                "Failed spawning llama-server ('{}'): {e}",
                server_bin.display()
            );
            if let (Some(l), Some(id)) = (&self.logger, log_id) {
                l.record_finish(
                    id,
                    ProcessLogStatus::Error,
                    boot_started.elapsed().as_millis() as u64,
                    None,
                    String::new(),
                    msg.clone(),
                );
            }
            DomainError::AiError(msg)
        })?;

        if let Err(err) = Self::wait_until_healthy(&mut child, port) {
            let _ = child.kill();
            let _ = child.wait();
            if let (Some(l), Some(id)) = (&self.logger, log_id) {
                l.record_finish(
                    id,
                    ProcessLogStatus::Error,
                    boot_started.elapsed().as_millis() as u64,
                    None,
                    String::new(),
                    err.to_string(),
                );
            }
            return Err(err);
        }

        let boot_ms = boot_started.elapsed().as_millis() as u64;
        if let (Some(l), Some(id)) = (&self.logger, log_id) {
            l.record_finish(
                id,
                ProcessLogStatus::Success,
                boot_ms,
                Some(0),
                format!(
                    "llama-server activo en http://127.0.0.1:{port} ({})",
                    desired_tier.spec().label
                ),
                String::new(),
            );
        }

        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        // If another thread raced to spawn, terminate duplicate and reuse winner.
        if let Some(existing) = guard.running.as_mut()
            && existing.is_alive()
            && existing.tier == desired_tier
        {
            let _ = child.kill();
            let _ = child.wait();
            existing.last_used = Instant::now();
            return Ok((existing.endpoint(), existing.tier));
        }

        let running = RunningSidecar {
            child,
            tier: desired_tier,
            port,
            last_used: Instant::now(),
        };
        let endpoint = running.endpoint();
        guard.running = Some(running);
        Ok((endpoint, desired_tier))
    }

    fn touch_last_used(&self) {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(running) = guard.running.as_mut() {
            running.last_used = Instant::now();
        }
    }
}

impl Drop for LlamaSidecarManager {
    fn drop(&mut self) {
        self.shutdown_watchdog.store(true, Ordering::Relaxed);
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(mut running) = guard.running.take() {
            running.terminate();
        }
    }
}

impl AiAssistantPort for LlamaSidecarManager {
    fn status(&self) -> DomainResult<AiRuntimeStatus> {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        Ok(self.snapshot_status(&mut guard))
    }

    fn set_preferred_tier(&self, tier: AiModelTier) -> DomainResult<AiRuntimeStatus> {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        guard.preferred_tier = tier;
        // If an engine for the OTHER tier is currently warm, stop it immediately to free RAM.
        if let Some(active) = guard.running.as_ref()
            && active.tier != tier
            && let Some(mut old) = guard.running.take()
        {
            old.terminate();
        }
        Ok(self.snapshot_status(&mut guard))
    }

    fn set_preferred_language(&self, language: AiOutputLanguage) -> DomainResult<AiRuntimeStatus> {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        guard.preferred_language = language;
        Ok(self.snapshot_status(&mut guard))
    }

    fn download_model(&self, tier: AiModelTier) -> DomainResult<AiRuntimeStatus> {
        {
            let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
            if guard.downloading {
                return Err(DomainError::AiError(
                    "An AI download is already in progress".into(),
                ));
            }
            guard.preferred_tier = tier;
            guard.downloading = true;
        }

        let spec = tier.spec();
        let log_id = self.logger.as_ref().map(|l| {
            l.record_start(
                ProcessLogSource::LocalAi,
                "ai model setup",
                &format!("setup {} ({})", spec.model_filename, tier.as_slug()),
                None,
            )
        });
        let started = Instant::now();

        let result: DomainResult<()> = (|| {
            if self.resolve_sidecar_binary().is_none() {
                download_and_extract_llama_sidecar(&self.bin_dir(), tier, &|p| {
                    self.emit_progress(p);
                })?;
            }

            let target_model = self.model_path(tier);
            let already_exists = fs::metadata(&target_model)
                .map(|m| m.is_file() && m.len() > 0)
                .unwrap_or(false);

            if !already_exists {
                stream_download_to_file(
                    &spec.download_url,
                    &target_model,
                    tier,
                    AiDownloadStage::Model,
                    &spec.model_filename,
                    &|p| self.emit_progress(p),
                )?;
            }

            self.emit_progress(AiDownloadProgress {
                tier,
                stage: AiDownloadStage::Complete,
                downloaded_bytes: fs::metadata(&target_model).map(|m| m.len()).unwrap_or(0),
                total_bytes: fs::metadata(&target_model).ok().map(|m| m.len()),
                percent: 100,
                message: format!("{} listo para usarse localmente", spec.label),
            });
            Ok(())
        })();

        let duration_ms = started.elapsed().as_millis() as u64;
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        guard.downloading = false;

        match result {
            Ok(()) => {
                if let (Some(l), Some(id)) = (&self.logger, log_id) {
                    l.record_finish(
                        id,
                        ProcessLogStatus::Success,
                        duration_ms,
                        Some(0),
                        format!("Instalación local completada: {}", spec.model_filename),
                        String::new(),
                    );
                }
                Ok(self.snapshot_status(&mut guard))
            }
            Err(err) => {
                if let (Some(l), Some(id)) = (&self.logger, log_id) {
                    l.record_finish(
                        id,
                        ProcessLogStatus::Error,
                        duration_ms,
                        None,
                        String::new(),
                        err.to_string(),
                    );
                }
                Err(err)
            }
        }
    }

    fn stop_engine(&self) -> DomainResult<AiRuntimeStatus> {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(mut running) = guard.running.take() {
            running.terminate();
        }
        Ok(self.snapshot_status(&mut guard))
    }

    fn generate_commit_message(
        &self,
        staged_diff_excerpt: &str,
        branch_name: Option<&str>,
    ) -> DomainResult<String> {
        let language = {
            let guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
            guard.preferred_language
        };
        let (endpoint, tier) = self.ensure_engine_endpoint()?;
        let (system, user) = build_commit_prompts(staged_diff_excerpt, branch_name, language);

        let log_id = self.logger.as_ref().map(|l| {
            l.record_start(
                ProcessLogSource::LocalAi,
                "POST /v1/chat/completions (commit)",
                &format!(
                    "POST {endpoint}/v1/chat/completions (task=commit, lang={}, tier={})",
                    language.as_code(),
                    tier.as_slug()
                ),
                None,
            )
        });
        let started = Instant::now();

        let res = chat_completion(&endpoint, &system, &user, 220);
        self.touch_last_used();
        let duration_ms = started.elapsed().as_millis() as u64;

        if let (Some(l), Some(id)) = (&self.logger, log_id) {
            match &res {
                Ok(msg) => l.record_finish(
                    id,
                    ProcessLogStatus::Success,
                    duration_ms,
                    Some(200),
                    msg.clone(),
                    String::new(),
                ),
                Err(err) => l.record_finish(
                    id,
                    ProcessLogStatus::Error,
                    duration_ms,
                    None,
                    String::new(),
                    err.to_string(),
                ),
            }
        }

        res
    }

    fn suggest_conflict_resolution(
        &self,
        file_path: &str,
        block: &ConflictBlock,
    ) -> DomainResult<ConflictResolutionSuggestion> {
        let (endpoint, tier) = self.ensure_engine_endpoint()?;
        let (system, user) = build_conflict_prompts(file_path, block);

        let log_id = self.logger.as_ref().map(|l| {
            l.record_start(
                ProcessLogSource::LocalAi,
                "POST /v1/chat/completions (conflict)",
                &format!(
                    "POST {endpoint}/v1/chat/completions (task=conflict, file={file_path}, tier={})",
                    tier.as_slug()
                ),
                None,
            )
        });
        let started = Instant::now();

        let raw_reply = chat_completion(&endpoint, &system, &user, 512);
        self.touch_last_used();
        let duration_ms = started.elapsed().as_millis() as u64;

        match raw_reply {
            Ok(raw) => {
                let suggestion = parse_conflict_ai_reply(&raw);
                if let (Some(l), Some(id)) = (&self.logger, log_id) {
                    l.record_finish(
                        id,
                        ProcessLogStatus::Success,
                        duration_ms,
                        Some(200),
                        suggestion.explanation.clone(),
                        String::new(),
                    );
                }
                Ok(suggestion)
            }
            Err(err) => {
                if let (Some(l), Some(id)) = (&self.logger, log_id) {
                    l.record_finish(
                        id,
                        ProcessLogStatus::Error,
                        duration_ms,
                        None,
                        String::new(),
                        err.to_string(),
                    );
                }
                Err(err)
            }
        }
    }

    fn generate_pr_draft(
        &self,
        template: &PrTemplate,
        comparison: &BranchComparison,
    ) -> DomainResult<GeneratedPrDraft> {
        let (endpoint, tier) = self.ensure_engine_endpoint()?;
        let (system, user) = build_pr_draft_prompts(template, comparison);

        let log_id = self.logger.as_ref().map(|l| {
            l.record_start(
                ProcessLogSource::LocalAi,
                "POST /v1/chat/completions (pr-draft)",
                &format!(
                    "POST {endpoint}/v1/chat/completions (task=pr-draft, {} -> {}, template={}, tier={})",
                    comparison.head_ref,
                    comparison.base_ref,
                    template.id,
                    tier.as_slug()
                ),
                None,
            )
        });
        let started = Instant::now();

        let raw_reply = chat_completion(&endpoint, &system, &user, 768);
        self.touch_last_used();
        let duration_ms = started.elapsed().as_millis() as u64;

        match raw_reply {
            Ok(raw) => {
                let draft = parse_pr_draft_ai_reply(
                    &raw,
                    &comparison.head_ref,
                    &comparison.commits,
                    template.kind,
                );
                if let (Some(l), Some(id)) = (&self.logger, log_id) {
                    l.record_finish(
                        id,
                        ProcessLogStatus::Success,
                        duration_ms,
                        Some(200),
                        format!("Title: {}", draft.title),
                        String::new(),
                    );
                }
                Ok(draft)
            }
            Err(err) => {
                if let (Some(l), Some(id)) = (&self.logger, log_id) {
                    l.record_finish(
                        id,
                        ProcessLogStatus::Error,
                        duration_ms,
                        None,
                        String::new(),
                        err.to_string(),
                    );
                }
                Err(err)
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::downloader::select_llama_release_asset_url;
    use serde_json::json;
    use std::io::{Read, Write};
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn selects_matching_prebuilt_llama_asset_across_platforms() {
        let fake_release = json!({
            "assets": [
                {
                    "name": "cudart-llama-bin-win-cu12.4-x64.zip",
                    "browser_download_url": "https://example.com/cudart.zip"
                },
                {
                    "name": "llama-b5000-bin-macos-arm64.tar.gz",
                    "browser_download_url": "https://example.com/macos-arm64.tar.gz"
                },
                {
                    "name": "llama-b5000-bin-win-cpu-x64.zip",
                    "browser_download_url": "https://example.com/win-x64.zip"
                },
                {
                    "name": "llama-b5000-bin-ubuntu-x64.tar.gz",
                    "browser_download_url": "https://example.com/ubuntu-x64.tar.gz"
                }
            ]
        });

        let (_, mac_url) =
            select_llama_release_asset_url(&fake_release, "macos", "aarch64").unwrap();
        assert_eq!(mac_url, "https://example.com/macos-arm64.tar.gz");

        let (_, win_url) =
            select_llama_release_asset_url(&fake_release, "windows", "x86_64").unwrap();
        assert_eq!(win_url, "https://example.com/win-x64.zip");

        let (_, linux_url) =
            select_llama_release_asset_url(&fake_release, "linux", "x86_64").unwrap();
        assert_eq!(linux_url, "https://example.com/ubuntu-x64.tar.gz");

        // Regression test: when the newest rolling release tag (`b13845`) is still building in CI
        // and only has `cudart-*` uploaded so far, fall back seamlessly to the previous complete release (`b13844`).
        let rolling_releases = json!([
            {
                "tag_name": "b13845",
                "draft": false,
                "assets": [
                    {
                        "name": "cudart-llama-b13845-bin-ubuntu-cuda-12.8-x64.tar.gz",
                        "browser_download_url": "https://example.com/b13845/cudart.tar.gz"
                    }
                ]
            },
            {
                "tag_name": "b13844",
                "draft": false,
                "assets": [
                    {
                        "name": "llama-b13844-bin-macos-arm64.tar.gz",
                        "browser_download_url": "https://example.com/b13844/macos-arm64.tar.gz"
                    }
                ]
            }
        ]);

        let (fallback_name, fallback_url) =
            select_llama_release_asset_url(&rolling_releases, "macos", "aarch64").unwrap();
        assert_eq!(fallback_name, "llama-b13844-bin-macos-arm64.tar.gz");
        assert_eq!(fallback_url, "https://example.com/b13844/macos-arm64.tar.gz");
    }

    #[test]
    fn streams_download_and_chat_completions_against_local_http_mocks() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let temp_dir = std::env::temp_dir().join(format!("gitloom-infra-ai-{nanos}"));
        fs::create_dir_all(&temp_dir).unwrap();

        // 1. Test streaming downloader with Content-Length progress tracking
        let dl_listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let dl_port = dl_listener.local_addr().unwrap().port();
        let dl_handle = thread::spawn(move || {
            let (mut stream, _) = dl_listener.accept().unwrap();
            let mut req_buf = [0u8; 1024];
            let _ = stream.read(&mut req_buf);
            let body = b"GGUF_FAKE_QUANTIZED_WEIGHTS_PAYLOAD_1234567890";
            let header = format!(
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                body.len()
            );
            stream.write_all(header.as_bytes()).unwrap();
            stream.write_all(body).unwrap();
        });

        let dest_model = temp_dir.join("test.gguf");
        let progresses = Arc::new(Mutex::new(Vec::new()));
        let prog_clone = progresses.clone();
        stream_download_to_file(
            &format!("http://127.0.0.1:{dl_port}/model.gguf"),
            &dest_model,
            AiModelTier::Ultralight,
            AiDownloadStage::Model,
            "test.gguf",
            &move |p| prog_clone.lock().unwrap().push(p.percent),
        )
        .unwrap();
        dl_handle.join().unwrap();
        assert!(dest_model.is_file());
        assert!(!progresses.lock().unwrap().is_empty());

        // 2. Test OpenAI /v1/chat/completions client + conflict reply parser
        let oa_listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let oa_port = oa_listener.local_addr().unwrap().port();
        let oa_handle = thread::spawn(move || {
            let (mut stream, _) = oa_listener.accept().unwrap();
            let mut req_buf = [0u8; 4096];
            let read_n = stream.read(&mut req_buf).unwrap();
            let req_text = String::from_utf8_lossy(&req_buf[..read_n]);
            assert!(req_text.contains("POST /v1/chat/completions"));
            assert!(req_text.contains("\"temperature\":0.2"));

            let reply_json = r#"{"choices":[{"message":{"role":"assistant","content":"EXPLANATION: Combina timeout actualizado con constante exportada.\n```ts\nexport const TIMEOUT_MS = 5000;\n```"}}]}"#;
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                reply_json.len(),
                reply_json
            );
            stream.write_all(resp.as_bytes()).unwrap();
        });

        let raw = chat_completion(
            &format!("http://127.0.0.1:{oa_port}"),
            "system",
            "user",
            256,
        )
        .unwrap();
        oa_handle.join().unwrap();

        let parsed = parse_conflict_ai_reply(&raw);
        assert_eq!(
            parsed.explanation,
            "Combina timeout actualizado con constante exportada."
        );
        assert_eq!(parsed.resolved_content, "export const TIMEOUT_MS = 5000;");

        // 3. Test idle watchdog lifecycle when no binary/model is installed yet -> NotInstalled
        let mgr = LlamaSidecarManager::with_idle_timeout(
            temp_dir.join("ai_root"),
            AiModelTier::Light,
            Duration::from_millis(120),
            None,
        );
        let st = mgr.status().unwrap();
        assert_eq!(st.preferred_tier, AiModelTier::Light);
        let switched = mgr.set_preferred_tier(AiModelTier::Ultralight).unwrap();
        assert_eq!(switched.preferred_tier, AiModelTier::Ultralight);

        // 4. End-to-end on-demand subprocess spawn -> /health -> /v1/chat/completions -> idle auto-shutdown
        #[cfg(unix)]
        if Command::new("python3").arg("--version").output().is_ok() {
            use std::os::unix::fs::PermissionsExt;

            let ai_root = temp_dir.join("e2e_ai");
            let bin_dir = ai_root.join("bin");
            let models_dir = ai_root.join("models");
            fs::create_dir_all(&bin_dir).unwrap();
            fs::create_dir_all(&models_dir).unwrap();

            let fake_model = models_dir.join(AiModelTier::Light.spec().model_filename);
            fs::write(&fake_model, b"FAKE_GGUF").unwrap();

            let fake_server = bin_dir.join("llama-server");
            let py_script = r#"#!/usr/bin/env python3
import sys, json
from http.server import BaseHTTPRequestHandler, HTTPServer

port = 8080
for i, arg in enumerate(sys.argv):
    if arg == "--port" and i + 1 < len(sys.argv):
        port = int(sys.argv[i + 1])

class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass
    def do_GET(self):
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b'{"status":"ok"}')
    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0"))
        _ = self.rfile.read(length)
        payload = json.dumps({
            "choices": [{"message": {"role": "assistant", "content": "feat(ai): boot sidecar on demand"}}]
        }).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

HTTPServer(("127.0.0.1", port), Handler).serve_forever()
"#;
            fs::write(&fake_server, py_script).unwrap();
            fs::set_permissions(&fake_server, fs::Permissions::from_mode(0o755)).unwrap();

            let e2e_mgr = LlamaSidecarManager::with_idle_timeout(
                ai_root,
                AiModelTier::Light,
                Duration::from_millis(240),
                None,
            );

            // Starts in Sleeping state (0 MB sidecar RAM)
            assert_eq!(e2e_mgr.status().unwrap().state, AiRuntimeState::Sleeping);

            // Wakes on-demand when generating a commit message
            let commit_msg = e2e_mgr
                .generate_commit_message("+pub struct Sidecar;", Some("feat/ai"))
                .unwrap();
            assert_eq!(commit_msg, "feat(ai): boot sidecar on demand");
            assert_eq!(e2e_mgr.status().unwrap().state, AiRuntimeState::Running);

            // Automatically shuts down after idle timeout (~240ms) returning to Sleeping
            thread::sleep(Duration::from_millis(450));
            assert_eq!(e2e_mgr.status().unwrap().state, AiRuntimeState::Sleeping);
        }

        let _ = fs::remove_dir_all(&temp_dir);
    }
}
