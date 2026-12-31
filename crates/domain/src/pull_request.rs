use serde::{Deserialize, Serialize};

use crate::model::{CommitSummary, FileChangeStatus};

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum PrChangeKind {
    #[default]
    Feature,
    Fix,
    Hotfix,
    Update,
    Custom,
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum PrTemplateSource {
    #[default]
    Builtin,
    Repository,
    User,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PrTemplate {
    pub id: String,
    pub name: String,
    pub kind: PrChangeKind,
    pub source: PrTemplateSource,
    pub body_markdown: String,
    pub is_builtin: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PrChangedFile {
    pub path: String,
    pub old_path: Option<String>,
    pub status: FileChangeStatus,
    pub additions: usize,
    pub deletions: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BranchComparison {
    pub base_ref: String,
    pub head_ref: String,
    pub merge_base_oid: Option<String>,
    pub commits: Vec<CommitSummary>,
    pub files: Vec<PrChangedFile>,
    pub total_additions: usize,
    pub total_deletions: usize,
    pub diff_excerpt: String,
    pub compare_web_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GeneratedPrDraft {
    pub title: String,
    pub body_markdown: String,
}

/// Returns the 4 standard industry Pull Request templates shipped inside GitLoom.
pub fn builtin_pr_templates() -> Vec<PrTemplate> {
    vec![
        PrTemplate {
            id: "builtin-feature".to_string(),
            name: "Feature — Nueva Funcionalidad".to_string(),
            kind: PrChangeKind::Feature,
            source: PrTemplateSource::Builtin,
            is_builtin: true,
            body_markdown: "\
## Resumen
Describe brevemente la funcionalidad introducida y el valor para el usuario.

## Motivación y Contexto
¿Qué necesidad o historia resuelve este cambio?

## Cambios Principales
- 

## Cómo Probarlo
1. 

## Checklist
- [ ] Tipos y compilación verificados sin errores
- [ ] Pruebas unitarias / integración agregadas o actualizadas
- [ ] Sin secretos ni archivos sensibles en el diff"
                .to_string(),
        },
        PrTemplate {
            id: "builtin-fix".to_string(),
            name: "Fix — Corrección de Bug".to_string(),
            kind: PrChangeKind::Fix,
            source: PrTemplateSource::Builtin,
            is_builtin: true,
            body_markdown: "\
## Problema / Causa Raíz
Describe el comportamiento defectuoso observado y qué lo originaba.

## Solución Aplicada
Explica cómo corrige el problema este cambio sin introducir regresiones.

## Archivos / Componentes Afectados
- 

## Verificación de Regresión
- [ ] Caso que fallaba reproducido y validado
- [ ] Suite de pruebas existente en verde"
                .to_string(),
        },
        PrTemplate {
            id: "builtin-hotfix".to_string(),
            name: "Hotfix — Parche Urgente".to_string(),
            kind: PrChangeKind::Hotfix,
            source: PrTemplateSource::Builtin,
            is_builtin: true,
            body_markdown: "\
## Impacto e Incidente
Describe el síntoma crítico en producción y su alcance.

## Mitigación Inmediata
Detalle puntual del parche mínimo aplicado.

## Plan de Rollback
¿Cómo revertir de forma segura si se presenta un efecto secundario?

## Validación Rápida Post-Deploy
- [ ] Smoke test crítico verificado
- [ ] Monitoreo / logs sin errores nuevos"
                .to_string(),
        },
        PrTemplate {
            id: "builtin-update".to_string(),
            name: "Update / Refactor — Mejora Técnica".to_string(),
            kind: PrChangeKind::Update,
            source: PrTemplateSource::Builtin,
            is_builtin: true,
            body_markdown: "\
## Objetivo de la Actualización / Refactor
Explica qué se simplifica, actualiza u optimiza.

## Cambios Técnicos
- 

## Compatibilidad y Notas de Migración
Indica si existen breaking changes, nuevas dependencias o ajustes de configuración.

## Validación
- [ ] Comportamiento funcional preservado
- [ ] Build y tests en verde"
                .to_string(),
        },
    ]
}

/// Infers `PrChangeKind` from a repository template filename (e.g. `bug_fix.md` -> `Fix`).
pub fn infer_pr_kind_from_name(name: &str) -> PrChangeKind {
    let lower = name.to_ascii_lowercase();
    if lower.contains("hotfix") || lower.contains("incident") {
        PrChangeKind::Hotfix
    } else if lower.contains("fix") || lower.contains("bug") {
        PrChangeKind::Fix
    } else if lower.contains("feat") {
        PrChangeKind::Feature
    } else if lower.contains("update") || lower.contains("refactor") || lower.contains("chore") {
        PrChangeKind::Update
    } else {
        PrChangeKind::Custom
    }
}

/// Normalizes SSH or HTTPS Git remote URLs into a clean web repository URL without credentials or `.git`.
/// Examples:
/// - `git@github.com:org/repo.git` -> `Some("https://github.com/org/repo")`
/// - `ssh://git@gitlab.acme.io:2222/group/sub/repo.git` -> `Some("https://gitlab.acme.io/group/sub/repo")`
/// - `https://user:token@bitbucket.org/team/repo.git/` -> `Some("https://bitbucket.org/team/repo")`
pub fn normalize_remote_web_url(raw_url: &str) -> Option<String> {
    let trimmed = raw_url.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return None;
    }

    // Ignore local filesystem paths (`/path/to/repo`, `file://...`)
    if trimmed.starts_with('/') || trimmed.starts_with('.') || trimmed.starts_with("file://") {
        return None;
    }

    let strip_dot_git = |s: &str| -> String {
        s.trim_end_matches('/')
            .strip_suffix(".git")
            .unwrap_or(s.trim_end_matches('/'))
            .trim_matches('/')
            .to_string()
    };

    if let Some(rest) = trimmed
        .strip_prefix("https://")
        .or_else(|| trimmed.strip_prefix("http://"))
    {
        let scheme = if trimmed.starts_with("http://") {
            "http"
        } else {
            "https"
        };
        let (authority, path) = rest.split_once('/')?;
        let host = authority
            .rsplit_once('@')
            .map(|(_, h)| h)
            .unwrap_or(authority);
        let clean_path = strip_dot_git(path);
        if host.is_empty() || clean_path.is_empty() {
            return None;
        }
        return Some(format!("{scheme}://{host}/{clean_path}"));
    }

    if let Some(rest) = trimmed.strip_prefix("ssh://") {
        let (authority, path) = rest.split_once('/')?;
        let host_port = authority
            .rsplit_once('@')
            .map(|(_, h)| h)
            .unwrap_or(authority);
        // Strip custom SSH port (`gitlab.acme.io:2222` -> `gitlab.acme.io`)
        let host = host_port
            .split_once(':')
            .map(|(h, _)| h)
            .unwrap_or(host_port);
        let clean_path = strip_dot_git(path);
        if host.is_empty() || clean_path.is_empty() {
            return None;
        }
        return Some(format!("https://{host}/{clean_path}"));
    }

    // SCP-like SSH syntax: `git@github.com:org/repo.git`
    if let Some((user_host, path)) = trimmed.split_once(':')
        && !user_host.contains('/')
    {
        let host = user_host
            .rsplit_once('@')
            .map(|(_, h)| h)
            .unwrap_or(user_host);
        let clean_path = strip_dot_git(path);
        if !host.is_empty() && !clean_path.is_empty() {
            return Some(format!("https://{host}/{clean_path}"));
        }
    }

    None
}

fn strip_remote_prefix<'a>(branch_ref: &'a str) -> &'a str {
    branch_ref
        .trim()
        .strip_prefix("refs/heads/")
        .or_else(|| branch_ref.trim().strip_prefix("refs/remotes/origin/"))
        .or_else(|| branch_ref.trim().strip_prefix("origin/"))
        .unwrap_or_else(|| branch_ref.trim())
}

fn percent_encode_query_component(raw: &str) -> String {
    let mut encoded = String::with_capacity(raw.len() + 8);
    for b in raw.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            encoded.push(b as char);
        } else {
            encoded.push_str(&format!("%{b:02X}"));
        }
    }
    encoded
}

/// Builds a direct provider URL to open a new Pull Request / Merge Request comparing `base..head`.
pub fn build_new_pr_web_url(remote_web_url: &str, base_ref: &str, head_ref: &str) -> String {
    let base_url = remote_web_url.trim().trim_end_matches('/');
    let base_branch = strip_remote_prefix(base_ref);
    let head_branch = strip_remote_prefix(head_ref);
    let lower_url = base_url.to_ascii_lowercase();

    if lower_url.contains("gitlab") {
        format!(
            "{base_url}/-/merge_requests/new?merge_request%5Bsource_branch%5D={}&merge_request%5Btarget_branch%5D={}",
            percent_encode_query_component(head_branch),
            percent_encode_query_component(base_branch)
        )
    } else if lower_url.contains("bitbucket") {
        format!(
            "{base_url}/pull-requests/new?source={}&dest={}",
            percent_encode_query_component(head_branch),
            percent_encode_query_component(base_branch)
        )
    } else {
        // GitHub Cloud & GitHub Enterprise default
        format!("{base_url}/compare/{base_branch}...{head_branch}?expand=1")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exposes_four_standard_builtin_pr_templates() {
        let builtins = builtin_pr_templates();
        assert_eq!(builtins.len(), 4);
        assert_eq!(builtins[0].kind, PrChangeKind::Feature);
        assert_eq!(builtins[1].kind, PrChangeKind::Fix);
        assert_eq!(builtins[2].kind, PrChangeKind::Hotfix);
        assert_eq!(builtins[3].kind, PrChangeKind::Update);
        assert!(builtins.iter().all(|t| t.is_builtin && t.source == PrTemplateSource::Builtin));
    }

    #[test]
    fn normalizes_ssh_and_https_remotes_and_builds_provider_pr_urls() {
        assert_eq!(
            normalize_remote_web_url("git@github.com:Nathaniel-Ruiz/GitLoom.git").as_deref(),
            Some("https://github.com/Nathaniel-Ruiz/GitLoom")
        );
        assert_eq!(
            normalize_remote_web_url("ssh://git@gitlab.company.io:2222/core/platform/api.git")
                .as_deref(),
            Some("https://gitlab.company.io/core/platform/api")
        );
        assert_eq!(
            normalize_remote_web_url("https://user:secret@bitbucket.org/acme/service.git/")
                .as_deref(),
            Some("https://bitbucket.org/acme/service")
        );
        assert!(normalize_remote_web_url("/tmp/local-bare-repo.git").is_none());

        assert_eq!(
            build_new_pr_web_url(
                "https://github.com/Nathaniel-Ruiz/GitLoom",
                "origin/main",
                "feat/pr-templates"
            ),
            "https://github.com/Nathaniel-Ruiz/GitLoom/compare/main...feat/pr-templates?expand=1"
        );
        assert_eq!(
            build_new_pr_web_url(
                "https://gitlab.com/org/app",
                "main",
                "fix/auth-token"
            ),
            "https://gitlab.com/org/app/-/merge_requests/new?merge_request%5Bsource_branch%5D=fix%2Fauth-token&merge_request%5Btarget_branch%5D=main"
        );
        assert_eq!(
            build_new_pr_web_url(
                "https://bitbucket.org/org/app",
                "main",
                "hotfix/urgent"
            ),
            "https://bitbucket.org/org/app/pull-requests/new?source=hotfix%2Furgent&dest=main"
        );
    }
}
