use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, Instant};

use domain::{
    AiDownloadProgress, AiDownloadStage, AiModelTier, DomainError, DomainResult,
};
use serde_json::Value;

const LLAMA_CPP_RELEASES_API: &str =
    "https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=10";
const STREAM_CHUNK_SIZE: usize = 64 * 1024;
const PROGRESS_EMIT_INTERVAL: Duration = Duration::from_millis(80);

pub fn sidecar_binary_filename() -> &'static str {
    if cfg!(target_os = "windows") {
        "llama-server.exe"
    } else {
        "llama-server"
    }
}

/// Streams a URL into `dest_path` atomically via a `.part` temporary file,
/// reporting real-time byte progress to `on_progress`.
pub fn stream_download_to_file(
    url: &str,
    dest_path: &Path,
    tier: AiModelTier,
    stage: AiDownloadStage,
    label: &str,
    on_progress: &dyn Fn(AiDownloadProgress),
) -> DomainResult<()> {
    if let Some(parent) = dest_path.parent() {
        fs::create_dir_all(parent).map_err(|e| {
            DomainError::AiError(format!(
                "Failed creating AI directory '{}': {e}",
                parent.display()
            ))
        })?;
    }

    let part_path = dest_path.with_extension("part");
    let _ = fs::remove_file(&part_path);

    on_progress(AiDownloadProgress {
        tier,
        stage,
        downloaded_bytes: 0,
        total_bytes: None,
        percent: 0,
        message: format!("Conectando para descargar {label}..."),
    });

    let resp = ureq::get(url)
        .set("User-Agent", "GitLoom-Desktop")
        .call()
        .map_err(|e| DomainError::AiError(format!("Download failed for {label}: {e}")))?;

    let total_bytes = resp
        .header("Content-Length")
        .and_then(|raw| raw.parse::<u64>().ok())
        .filter(|&len| len > 0);

    let mut reader = resp.into_reader();
    let mut out_file = File::create(&part_path).map_err(|e| {
        DomainError::AiError(format!(
            "Failed creating temporary file '{}': {e}",
            part_path.display()
        ))
    })?;

    let mut buf = vec![0u8; STREAM_CHUNK_SIZE];
    let mut downloaded_bytes: u64 = 0;
    let mut last_emit = Instant::now() - PROGRESS_EMIT_INTERVAL;
    let mut last_percent: u8 = 0;

    loop {
        let read_n = reader.read(&mut buf).map_err(|e| {
            let _ = fs::remove_file(&part_path);
            DomainError::AiError(format!("Network stream interrupted while downloading {label}: {e}"))
        })?;
        if read_n == 0 {
            break;
        }

        out_file.write_all(&buf[..read_n]).map_err(|e| {
            let _ = fs::remove_file(&part_path);
            DomainError::AiError(format!("Disk write error while saving {label}: {e}"))
        })?;

        downloaded_bytes += read_n as u64;
        let percent = total_bytes
            .map(|total| ((downloaded_bytes.saturating_mul(100)) / total).min(99) as u8)
            .unwrap_or(50);

        if last_emit.elapsed() >= PROGRESS_EMIT_INTERVAL || percent > last_percent {
            last_emit = Instant::now();
            last_percent = percent;
            let mb_done = downloaded_bytes as f64 / (1024.0 * 1024.0);
            let msg = if let Some(total) = total_bytes {
                let mb_total = total as f64 / (1024.0 * 1024.0);
                format!("Descargando {label}: {mb_done:.1} / {mb_total:.1} MB")
            } else {
                format!("Descargando {label}: {mb_done:.1} MB")
            };
            on_progress(AiDownloadProgress {
                tier,
                stage,
                downloaded_bytes,
                total_bytes,
                percent,
                message: msg,
            });
        }
    }

    out_file
        .flush()
        .map_err(|e| DomainError::AiError(format!("Failed flushing {label}: {e}")))?;
    drop(out_file);

    fs::rename(&part_path, dest_path).map_err(|e| {
        let _ = fs::remove_file(&part_path);
        DomainError::AiError(format!(
            "Failed finalizing downloaded file '{}': {e}",
            dest_path.display()
        ))
    })?;

    Ok(())
}

/// Resolves the best prebuilt `llama.cpp` release asset URL for `(os, arch)`.
/// Accepts either a list of recent releases (`/releases?per_page=10`) or a single release object,
/// automatically skipping brand-new rolling tags whose CI matrix has not uploaded this OS/arch binary yet.
pub fn select_llama_release_asset_url(
    releases_json: &Value,
    os: &str,
    arch: &str,
) -> Option<(String, String)> {
    let wanted_tokens: &[&str] = match (os, arch) {
        ("macos", "aarch64") => &["macos-arm64"],
        ("macos", "x86_64") => &["macos-x64"],
        ("windows", "x86_64") => &["win-cpu-x64", "win-x64"],
        ("windows", "aarch64") => &["win-cpu-arm64", "win-arm64"],
        ("linux", "x86_64") => &["ubuntu-x64", "linux-x64"],
        ("linux", "aarch64") => &["ubuntu-arm64", "linux-arm64"],
        _ => return None,
    };

    let release_objects: Vec<&Value> = if let Some(arr) = releases_json.as_array() {
        arr.iter().collect()
    } else {
        vec![releases_json]
    };

    for release_obj in release_objects {
        if release_obj
            .get("draft")
            .and_then(Value::as_bool)
            .unwrap_or(false)
        {
            continue;
        }
        let Some(assets) = release_obj.get("assets").and_then(Value::as_array) else {
            continue;
        };

        for token in wanted_tokens {
            for asset in assets {
                let name = asset.get("name").and_then(Value::as_str).unwrap_or("");
                let lower = name.to_ascii_lowercase();
                let is_archive = lower.ends_with(".tar.gz")
                    || lower.ends_with(".tgz")
                    || lower.ends_with(".zip");
                let is_cudart_only = lower.starts_with("cudart-");
                if is_archive && !is_cudart_only && lower.contains(token) {
                    if let Some(url) = asset.get("browser_download_url").and_then(Value::as_str) {
                        return Some((name.to_string(), url.to_string()));
                    }
                }
            }
        }
    }

    None
}

/// Downloads and extracts the prebuilt `llama-server` binary (plus its companion shared libraries)
/// into `bin_dir` without requiring Homebrew or terminal usage.
pub fn download_and_extract_llama_sidecar(
    bin_dir: &Path,
    tier: AiModelTier,
    on_progress: &dyn Fn(AiDownloadProgress),
) -> DomainResult<PathBuf> {
    fs::create_dir_all(bin_dir).map_err(|e| {
        DomainError::AiError(format!(
            "Failed creating sidecar bin dir '{}': {e}",
            bin_dir.display()
        ))
    })?;

    let release_resp = ureq::get(LLAMA_CPP_RELEASES_API)
        .set("User-Agent", "GitLoom-Desktop")
        .set("Accept", "application/vnd.github+json")
        .call()
        .map_err(|e| {
            DomainError::AiError(format!("Failed querying llama.cpp releases: {e}"))
        })?;
    let release_text = release_resp.into_string().map_err(|e| {
        DomainError::AiError(format!("Failed reading llama.cpp release metadata: {e}"))
    })?;
    let release_json: Value = serde_json::from_str(&release_text).map_err(|e| {
        DomainError::AiError(format!("Invalid JSON in llama.cpp release metadata: {e}"))
    })?;

    let os = std::env::consts::OS;
    let arch = std::env::consts::ARCH;
    let (asset_name, asset_url) = select_llama_release_asset_url(&release_json, os, arch)
        .ok_or_else(|| {
            DomainError::AiError(format!(
                "No official prebuilt llama-server archive found for {os}/{arch}"
            ))
        })?;

    let extract_staging = bin_dir.join("_extract_tmp");
    let _ = fs::remove_dir_all(&extract_staging);
    fs::create_dir_all(&extract_staging).map_err(|e| {
        DomainError::AiError(format!("Failed creating extraction staging dir: {e}"))
    })?;

    let archive_path = extract_staging.join(&asset_name);
    stream_download_to_file(
        &asset_url,
        &archive_path,
        tier,
        AiDownloadStage::Sidecar,
        "motor local llama-server",
        on_progress,
    )?;

    extract_archive(&archive_path, &extract_staging)?;
    let _ = fs::remove_file(&archive_path);

    let bin_name = sidecar_binary_filename();
    let mut found_server: Option<PathBuf> = None;
    let mut files_to_copy = Vec::new();
    collect_runtime_files(&extract_staging, bin_name, &mut found_server, &mut files_to_copy)?;

    if found_server.is_none() {
        let _ = fs::remove_dir_all(&extract_staging);
        return Err(DomainError::AiError(format!(
            "Downloaded archive '{asset_name}' did not contain '{bin_name}'"
        )));
    }

    for src in files_to_copy {
        if let Some(fname) = src.file_name() {
            let dst = bin_dir.join(fname);
            let _ = fs::remove_file(&dst);

            #[cfg(unix)]
            if let Ok(meta) = fs::symlink_metadata(&src)
                && meta.file_type().is_symlink()
                && let Ok(link_target) = fs::read_link(&src)
                && let Some(target_name) = link_target.file_name()
            {
                if std::os::unix::fs::symlink(target_name, &dst).is_ok() {
                    continue;
                }
            }

            fs::copy(&src, &dst).map_err(|e| {
                DomainError::AiError(format!(
                    "Failed installing sidecar runtime file '{}': {e}",
                    dst.display()
                ))
            })?;
        }
    }

    let final_server = bin_dir.join(bin_name);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&final_server, fs::Permissions::from_mode(0o755)).map_err(|e| {
            DomainError::AiError(format!("Failed setting executable bit on llama-server: {e}"))
        })?;
    }

    let _ = fs::remove_dir_all(&extract_staging);
    Ok(final_server)
}

fn extract_archive(archive_path: &Path, dest_dir: &Path) -> DomainResult<()> {
    let tar_status = Command::new("tar")
        .arg("-xf")
        .arg(archive_path)
        .arg("-C")
        .arg(dest_dir)
        .status();

    if let Ok(status) = tar_status
        && status.success()
    {
        return Ok(());
    }

    #[cfg(not(target_os = "windows"))]
    {
        let unzip_status = Command::new("unzip")
            .arg("-oq")
            .arg(archive_path)
            .arg("-d")
            .arg(dest_dir)
            .status();
        if let Ok(status) = unzip_status
            && status.success()
        {
            return Ok(());
        }
    }

    Err(DomainError::AiError(format!(
        "Failed extracting archive '{}'",
        archive_path.display()
    )))
}

fn collect_runtime_files(
    dir: &Path,
    bin_name: &str,
    found_server: &mut Option<PathBuf>,
    out_files: &mut Vec<PathBuf>,
) -> DomainResult<()> {
    let entries = fs::read_dir(dir)
        .map_err(|e| DomainError::AiError(format!("Failed reading extracted archive: {e}")))?;

    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_runtime_files(&path, bin_name, found_server, out_files)?;
            continue;
        }

        let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        let lower = name.to_ascii_lowercase();
        let is_server = name == bin_name;
        let is_shared_lib = lower.ends_with(".dylib")
            || lower.contains(".so")
            || lower.ends_with(".dll")
            || lower.ends_with(".metal");

        if is_server {
            *found_server = Some(path.clone());
            out_files.push(path);
        } else if is_shared_lib {
            out_files.push(path);
        }
    }
    Ok(())
}
