use std::sync::Arc;
use std::time::Instant;

use application::{ProcessLogPort, RemoteHostingPort};
use domain::{
    CreateRemoteRepoRequest, CreatedRemoteRepo, DomainError, DomainResult, GitProfile,
    GitProvider, ProcessLogSource, ProcessLogStatus, ProfileAuthMode, RemoteTransport,
};
use serde_json::{Value, json};

#[derive(Default)]
pub struct HttpRemoteHostingAdapter {
    logger: Option<Arc<dyn ProcessLogPort>>,
}

impl std::fmt::Debug for HttpRemoteHostingAdapter {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("HttpRemoteHostingAdapter")
            .field("has_logger", &self.logger.is_some())
            .finish()
    }
}

impl HttpRemoteHostingAdapter {
    pub fn new() -> Self {
        Self { logger: None }
    }

    pub fn with_process_logger(logger: Arc<dyn ProcessLogPort>) -> Self {
        Self {
            logger: Some(logger),
        }
    }
}

fn encode_base64(input: &[u8]) -> String {
    const TABLE: &[u8; 64] =
        b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((input.len() + 2) / 3 * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;

        out.push(TABLE[((triple >> 18) & 0x3f) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3f) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((triple >> 6) & 0x3f) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(triple & 0x3f) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

fn normalize_host_origin(raw_host: &str, default_host: &str) -> String {
    let trimmed = raw_host.trim().trim_end_matches('/');
    let host = if trimmed.is_empty() {
        default_host
    } else {
        trimmed
    };
    if host.starts_with("http://") || host.starts_with("https://") {
        host.to_string()
    } else {
        format!("https://{host}")
    }
}

fn slugify_bitbucket_repo(name: &str) -> String {
    let slug: String = name
        .trim()
        .to_lowercase()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.' {
                c
            } else {
                '-'
            }
        })
        .collect();
    slug.trim_matches('-').to_string()
}

pub(crate) struct PreparedHostingCall {
    pub endpoint: String,
    pub headers: Vec<(String, String)>,
    pub body: Value,
}

pub(crate) fn prepare_hosting_call(
    profile: &GitProfile,
    token: &str,
    request: &CreateRemoteRepoRequest,
    bitbucket_workspace_override: Option<&str>,
) -> DomainResult<PreparedHostingCall> {
    let desc = request.description.as_deref().unwrap_or("");

    match profile.provider {
        GitProvider::GitHub => {
            let raw_host = profile.effective_host();
            let endpoint = if raw_host.eq_ignore_ascii_case("github.com")
                || raw_host.eq_ignore_ascii_case("api.github.com")
                || raw_host.is_empty()
            {
                "https://api.github.com/user/repos".to_string()
            } else {
                let origin = normalize_host_origin(raw_host, "github.com");
                format!("{origin}/api/v3/user/repos")
            };

            Ok(PreparedHostingCall {
                endpoint,
                headers: vec![
                    ("Authorization".into(), format!("Bearer {token}")),
                    ("Accept".into(), "application/vnd.github+json".into()),
                    ("User-Agent".into(), "GitLoom-Desktop".into()),
                    ("X-GitHub-Api-Version".into(), "2022-11-28".into()),
                ],
                body: json!({
                    "name": request.name,
                    "description": desc,
                    "private": request.private,
                }),
            })
        }
        GitProvider::GitLab => {
            let origin = normalize_host_origin(profile.effective_host(), "gitlab.com");
            let visibility = if request.private { "private" } else { "public" };

            Ok(PreparedHostingCall {
                endpoint: format!("{origin}/api/v4/projects"),
                headers: vec![
                    ("PRIVATE-TOKEN".into(), token.to_string()),
                    ("User-Agent".into(), "GitLoom-Desktop".into()),
                ],
                body: json!({
                    "name": request.name,
                    "description": desc,
                    "visibility": visibility,
                }),
            })
        }
        GitProvider::Bitbucket => {
            let origin = normalize_host_origin(profile.effective_host(), "bitbucket.org");
            let api_origin = if origin == "https://bitbucket.org" {
                "https://api.bitbucket.org".to_string()
            } else {
                origin
            };

            let profile_user = match &profile.auth_mode {
                ProfileAuthMode::HttpsToken { username }
                    if !username.trim().is_empty() && username.trim() != "x-token-auth" =>
                {
                    Some(username.trim())
                }
                _ => None,
            };

            let workspace = bitbucket_workspace_override
                .or(profile_user)
                .ok_or_else(|| {
                    DomainError::InvalidInput(
                        "Bitbucket requires your workspace/username in the HTTPS Profile username field".into(),
                    )
                })?;

            let auth_header = if let Some(user) = profile_user {
                let encoded = encode_base64(format!("{user}:{token}").as_bytes());
                format!("Basic {encoded}")
            } else {
                format!("Bearer {token}")
            };

            let slug = slugify_bitbucket_repo(&request.name);
            if slug.is_empty() {
                return Err(DomainError::InvalidInput(
                    "Invalid Bitbucket repository slug".into(),
                ));
            }

            Ok(PreparedHostingCall {
                endpoint: format!("{api_origin}/2.0/repositories/{workspace}/{slug}"),
                headers: vec![
                    ("Authorization".into(), auth_header),
                    ("User-Agent".into(), "GitLoom-Desktop".into()),
                ],
                body: json!({
                    "scm": "git",
                    "description": desc,
                    "is_private": request.private,
                }),
            })
        }
        GitProvider::Custom => Err(DomainError::InvalidInput(
            "Automatic API creation is supported for GitHub, GitLab (cloud or self-hosted), and Bitbucket. Use 'Connect Existing URL' for custom Git servers.".into(),
        )),
    }
}

pub(crate) fn parse_hosting_response(
    provider: GitProvider,
    transport: RemoteTransport,
    payload: &Value,
) -> DomainResult<CreatedRemoteRepo> {
    let (web_url, ssh_url, https_url) = match provider {
        GitProvider::GitHub => {
            let web = payload
                .get("html_url")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string();
            let ssh = payload
                .get("ssh_url")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string();
            let https = payload
                .get("clone_url")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string();
            (web, ssh, https)
        }
        GitProvider::GitLab => {
            let web = payload
                .get("web_url")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string();
            let ssh = payload
                .get("ssh_url_to_repo")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string();
            let https = payload
                .get("http_url_to_repo")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string();
            (web, ssh, https)
        }
        GitProvider::Bitbucket => {
            let web = payload
                .pointer("/links/html/href")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string();
            let mut ssh = String::new();
            let mut https = String::new();
            if let Some(clones) = payload.pointer("/links/clone").and_then(Value::as_array) {
                for item in clones {
                    let kind = item.get("name").and_then(Value::as_str).unwrap_or_default();
                    let href = item.get("href").and_then(Value::as_str).unwrap_or_default();
                    if kind == "ssh" {
                        ssh = href.to_string();
                    } else if kind == "https" {
                        https = href.to_string();
                    }
                }
            }
            (web, ssh, https)
        }
        GitProvider::Custom => {
            return Err(DomainError::InvalidInput(
                "Unsupported provider response".into(),
            ));
        }
    };

    let selected_remote_url = match transport {
        RemoteTransport::Ssh if !ssh_url.is_empty() => ssh_url.clone(),
        RemoteTransport::Https if !https_url.is_empty() => https_url.clone(),
        _ if !https_url.is_empty() => https_url.clone(),
        _ if !ssh_url.is_empty() => ssh_url.clone(),
        _ => {
            return Err(DomainError::GitCommand(
                "Provider API succeeded, but returned no clone URLs".into(),
            ));
        }
    };

    Ok(CreatedRemoteRepo {
        remote_name: "origin".to_string(),
        web_url,
        ssh_url,
        https_url,
        selected_remote_url,
        pushed: false,
    })
}

fn extract_api_error_detail(raw_body: &str) -> String {
    if let Ok(val) = serde_json::from_str::<Value>(raw_body) {
        if let Some(msg) = val.get("message").and_then(Value::as_str) {
            if let Some(errors) = val.get("errors").and_then(Value::as_array) {
                let extra: Vec<String> = errors
                    .iter()
                    .filter_map(|e| {
                        e.get("message")
                            .and_then(Value::as_str)
                            .map(str::to_string)
                    })
                    .collect();
                if !extra.is_empty() {
                    return format!("{msg} ({})", extra.join("; "));
                }
            }
            return msg.to_string();
        }
        if let Some(err_msg) = val.pointer("/error/message").and_then(Value::as_str) {
            return err_msg.to_string();
        }
    }
    let trimmed = raw_body.trim();
    if trimmed.is_empty() {
        "Unknown API error".to_string()
    } else {
        trimmed.chars().take(240).collect()
    }
}

impl RemoteHostingPort for HttpRemoteHostingAdapter {
    fn create_repository(
        &self,
        profile: &GitProfile,
        token: &str,
        request: &CreateRemoteRepoRequest,
    ) -> DomainResult<CreatedRemoteRepo> {
        let prepared = prepare_hosting_call(profile, token, request, None)?;

        let mut req = ureq::post(&prepared.endpoint).set("Content-Type", "application/json");
        for (k, v) in &prepared.headers {
            req = req.set(k, v);
        }

        let body_str = serde_json::to_string(&prepared.body)
            .map_err(|e| DomainError::GitCommand(format!("Failed serializing API body: {e}")))?;

        let log_id = self.logger.as_ref().map(|logger| {
            logger.record_start(
                ProcessLogSource::HostingApi,
                &format!("POST {}", prepared.endpoint),
                &format!("POST {} (repo: {})", prepared.endpoint, request.name),
                None,
            )
        });
        let started = Instant::now();

        match req.send_string(&body_str) {
            Ok(resp) => {
                let status_code = resp.status() as i32;
                let duration_ms = started.elapsed().as_millis() as u64;
                let text = resp.into_string().map_err(|e| {
                    DomainError::GitCommand(format!("Failed reading provider API response: {e}"))
                })?;
                let json_val: Value = serde_json::from_str(&text).map_err(|e| {
                    DomainError::GitCommand(format!("Invalid JSON from provider API: {e}"))
                })?;
                let parsed = parse_hosting_response(profile.provider, request.transport, &json_val);
                if let (Some(logger), Some(id)) = (&self.logger, log_id) {
                    match &parsed {
                        Ok(created) => logger.record_finish(
                            id,
                            ProcessLogStatus::Success,
                            duration_ms,
                            Some(status_code),
                            format!("Created remote repository: {}", created.selected_remote_url),
                            String::new(),
                        ),
                        Err(err) => logger.record_finish(
                            id,
                            ProcessLogStatus::Error,
                            duration_ms,
                            Some(status_code),
                            String::new(),
                            err.to_string(),
                        ),
                    }
                }
                parsed
            }
            Err(ureq::Error::Status(code, resp)) => {
                let duration_ms = started.elapsed().as_millis() as u64;
                let raw = resp.into_string().unwrap_or_default();
                let detail = extract_api_error_detail(&raw);
                let msg = format!("Provider API returned HTTP {code}: {detail}");
                if let (Some(logger), Some(id)) = (&self.logger, log_id) {
                    logger.record_finish(
                        id,
                        ProcessLogStatus::Error,
                        duration_ms,
                        Some(code as i32),
                        String::new(),
                        msg.clone(),
                    );
                }
                Err(DomainError::GitCommand(msg))
            }
            Err(ureq::Error::Transport(err)) => {
                let duration_ms = started.elapsed().as_millis() as u64;
                let msg = format!("Network error contacting provider API: {err}");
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
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::thread;

    #[test]
    fn prepares_github_gitlab_and_bitbucket_requests_and_parses_responses() {
        let gh_profile = GitProfile {
            id: "gh".into(),
            name: "Personal GitHub".into(),
            color: "#22c55e".into(),
            provider: GitProvider::GitHub,
            provider_host: None,
            git_name: "Dev".into(),
            git_email: "dev@gh.test".into(),
            auth_mode: ProfileAuthMode::SshKey {
                key_path: "/tmp/id_ed25519".into(),
            },
        };
        let req = CreateRemoteRepoRequest {
            profile_id: "gh".into(),
            name: "gitloom-demo".into(),
            description: Some("Personal Git client".into()),
            private: true,
            transport: RemoteTransport::Ssh,
        };

        let gh_call = prepare_hosting_call(&gh_profile, "ghp_test123", &req, None).unwrap();
        assert_eq!(gh_call.endpoint, "https://api.github.com/user/repos");
        assert_eq!(gh_call.body["private"], json!(true));

        let gh_parsed = parse_hosting_response(
            GitProvider::GitHub,
            RemoteTransport::Ssh,
            &json!({
                "html_url": "https://github.com/dev/gitloom-demo",
                "ssh_url": "git@github.com:dev/gitloom-demo.git",
                "clone_url": "https://github.com/dev/gitloom-demo.git"
            }),
        )
        .unwrap();
        assert_eq!(
            gh_parsed.selected_remote_url,
            "git@github.com:dev/gitloom-demo.git"
        );

        // Self-hosted GitLab over HTTPS transport
        let gl_profile = GitProfile {
            id: "gl".into(),
            name: "Corp GitLab".into(),
            color: "#38bdf8".into(),
            provider: GitProvider::GitLab,
            provider_host: Some("gitlab.corp.internal".into()),
            git_name: "Dev".into(),
            git_email: "dev@corp.internal".into(),
            auth_mode: ProfileAuthMode::HttpsToken {
                username: "oauth2".into(),
            },
        };
        let gl_req = CreateRemoteRepoRequest {
            transport: RemoteTransport::Https,
            ..req.clone()
        };
        let gl_call = prepare_hosting_call(&gl_profile, "glpat_abc", &gl_req, None).unwrap();
        assert_eq!(
            gl_call.endpoint,
            "https://gitlab.corp.internal/api/v4/projects"
        );
        assert_eq!(gl_call.body["visibility"], json!("private"));

        // Bitbucket Cloud
        let bb_profile = GitProfile {
            id: "bb".into(),
            name: "Bitbucket".into(),
            color: "#3b82f6".into(),
            provider: GitProvider::Bitbucket,
            provider_host: None,
            git_name: "Dev".into(),
            git_email: "dev@bb.test".into(),
            auth_mode: ProfileAuthMode::HttpsToken {
                username: "nateworkspace".into(),
            },
        };
        let bb_call = prepare_hosting_call(&bb_profile, "bb_app_pw", &req, None).unwrap();
        assert_eq!(
            bb_call.endpoint,
            "https://api.bitbucket.org/2.0/repositories/nateworkspace/gitloom-demo"
        );
    }

    #[test]
    fn roundtrips_against_local_http_mock_server() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();

        let handle = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut buf = [0u8; 2048];
            let n = stream.read(&mut buf).unwrap();
            let raw_req = String::from_utf8_lossy(&buf[..n]);
            assert!(raw_req.contains("POST /api/v4/projects"));
            assert!(raw_req.to_ascii_lowercase().contains("private-token: glpat-local-mock"));

            let body = r#"{"web_url":"http://127.0.0.1/dev/new-app","ssh_url_to_repo":"git@127.0.0.1:dev/new-app.git","http_url_to_repo":"http://127.0.0.1/dev/new-app.git"}"#;
            let resp = format!(
                "HTTP/1.1 201 Created\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            stream.write_all(resp.as_bytes()).unwrap();
        });

        let adapter = HttpRemoteHostingAdapter::new();
        let profile = GitProfile {
            id: "mock-gl".into(),
            name: "Local GitLab".into(),
            color: "#22c55e".into(),
            provider: GitProvider::GitLab,
            provider_host: Some(format!("http://{addr}")),
            git_name: "Dev".into(),
            git_email: "dev@local.test".into(),
            auth_mode: ProfileAuthMode::HttpsToken {
                username: "oauth2".into(),
            },
        };
        let req = CreateRemoteRepoRequest {
            profile_id: "mock-gl".into(),
            name: "new-app".into(),
            description: Some("Created from GitLoom".into()),
            private: true,
            transport: RemoteTransport::Ssh,
        };

        let created = adapter
            .create_repository(&profile, "glpat-local-mock", &req)
            .unwrap();
        assert_eq!(created.selected_remote_url, "git@127.0.0.1:dev/new-app.git");
        assert_eq!(created.web_url, "http://127.0.0.1/dev/new-app");
        handle.join().unwrap();
    }
}
