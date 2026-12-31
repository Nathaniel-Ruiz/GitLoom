use std::time::Duration;

use domain::{
    AiOutputLanguage, BranchComparison, CommitSummary, ConflictBlock,
    ConflictResolutionSuggestion, DomainError, DomainResult, GeneratedPrDraft, PrChangeKind,
    PrTemplate,
};
use serde_json::{Value, json};

/// Sends a standard OpenAI Chat Completions (`POST /v1/chat/completions`) request
/// to the local `llama-server` endpoint with `temperature: 0.2`.
pub fn chat_completion(
    base_endpoint: &str,
    system_prompt: &str,
    user_prompt: &str,
    max_tokens: u32,
) -> DomainResult<String> {
    let url = format!("{}/v1/chat/completions", base_endpoint.trim_end_matches('/'));
    let payload = json!({
        "model": "local-qwen2.5-coder",
        "temperature": 0.2,
        "max_tokens": max_tokens,
        "stream": false,
        "messages": [
            { "role": "system", "content": system_prompt },
            { "role": "user", "content": user_prompt }
        ]
    });

    let body = serde_json::to_string(&payload)
        .map_err(|e| DomainError::AiError(format!("Failed encoding OpenAI request: {e}")))?;

    let agent = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(5))
        .timeout_read(Duration::from_secs(90))
        .build();

    let resp = agent
        .post(&url)
        .set("Content-Type", "application/json")
        .send_string(&body)
        .map_err(|e| match e {
            ureq::Error::Status(code, resp) => {
                let raw = resp.into_string().unwrap_or_default();
                DomainError::AiError(format!(
                    "Local llama-server returned HTTP {code}: {}",
                    raw.chars().take(240).collect::<String>()
                ))
            }
            ureq::Error::Transport(err) => DomainError::AiError(format!(
                "Failed communicating with local llama-server: {err}"
            )),
        })?;

    let raw_json = resp
        .into_string()
        .map_err(|e| DomainError::AiError(format!("Failed reading llama-server response: {e}")))?;

    let parsed: Value = serde_json::from_str(&raw_json).map_err(|e| {
        DomainError::AiError(format!("Invalid OpenAI JSON from llama-server: {e}"))
    })?;

    let content = parsed
        .pointer("/choices/0/message/content")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| {
            DomainError::AiError(
                "Local AI returned no message content in choices[0].message.content".into(),
            )
        })?;

    Ok(content.to_string())
}

pub fn build_commit_prompts(
    staged_diff_excerpt: &str,
    branch_name: Option<&str>,
    language: AiOutputLanguage,
) -> (String, String) {
    let system = match language {
        AiOutputLanguage::Spanish => "\
Eres un ingeniero de software senior que redacta mensajes Conventional Commits claros, naturales y legibles para humanos.
Responde ÚNICAMENTE con el mensaje de commit (sin bloques ``` ni explicaciones extra).

REGLAS OBLIGATORIAS:
1. Idioma: 100% ESPAÑOL natural con ortografía y acentos correctos (á, é, í, ó, ú, ñ). PROHIBIDO mezclar inglés y español (cero Spanglish como \"implement plantillas\").
2. Primera línea (máximo 68 caracteres): <tipo>(<scope>): <resumen claro en español>
   - <tipo> permitido: feat, fix, refactor, perf, docs, test, build, ci, chore.
   - <scope>: UNA sola palabra corta en minúsculas (ej. pr, ai, git, ui, logs, auth). PROHIBIDO poner rutas con '/' como (apps/desktop) o (crates/domain).
   - PROHIBIDO copiar nombres de archivos o slugs con guiones (ej. \"pr-est-ndar-normalizador-de-urls\"). Escribe palabras normales separadas por espacios.
3. Si los cambios abarcan varios archivos o capacidades, deja una línea en blanco y agrega 2 o 3 viñetas cortas con `- ` explicando qué se hizo.

EJEMPLO INCORRECTO (PROHIBIDO):
feat(apps/desktop): implement plantillas pr-est-ndar-repo-custom-normalizador-de-urls-web

EJEMPLO CORRECTO:
feat(pr): agregar plantillas de PR y comparación de ramas con git2

- Incluye plantillas estándar (Feature, Fix, Hotfix, Update) y lectura de .github/.gitlab.
- Normaliza URLs remotas para abrir Pull Requests en GitHub, GitLab y Bitbucket."
            .to_string(),
        AiOutputLanguage::English => "\
You are a senior software engineer writing clean, human-readable Conventional Commit messages.
Output ONLY the commit message (no ``` fences, no quotes, no extra commentary).

STRICT RULES:
1. Language: 100% natural ENGLISH. NEVER mix English and Spanish.
2. Header line (max 68 chars): <type>(<scope>): <clear imperative summary>
   - Allowed <type>: feat, fix, refactor, perf, docs, test, build, ci, chore.
   - <scope>: ONE short lowercase word (e.g. pr, ai, git, ui, logs, auth). NEVER use folder paths with '/' like (apps/desktop) or (crates/domain).
   - NEVER copy hyphenated file slugs (e.g. \"pr-standard-url-normalizer-branch-diff\"). Write normal space-separated words.
3. If multiple files or capabilities changed, add a blank line and 2 or 3 concise `- ` bullet points summarizing the key changes.

BAD EXAMPLE (FORBIDDEN):
feat(apps/desktop): add pr-templates-repo-custom-url-normalizer-and-git2-branch-compare

GOOD EXAMPLE:
feat(pr): add PR templates and git2 branch comparison

- Bundle Feature, Fix, Hotfix, and Update templates plus .github/.gitlab discovery.
- Normalize remote URLs for GitHub, GitLab, and Bitbucket compare links."
            .to_string(),
    };

    let mut user = String::with_capacity(staged_diff_excerpt.len() + 160);
    if let Some(branch) = branch_name.map(str::trim).filter(|b| !b.is_empty()) {
        user.push_str(&format!("Active Git branch: {branch}\n"));
    }
    match language {
        AiOutputLanguage::Spanish => {
            user.push_str(
                "\nRedacta un mensaje Conventional Commit legible en ESPAÑOL para estos cambios staged:\n\n",
            );
        }
        AiOutputLanguage::English => {
            user.push_str(
                "\nWrite a clean, readable Conventional Commit message in ENGLISH for these staged changes:\n\n",
            );
        }
    }
    user.push_str(staged_diff_excerpt);

    (system, user)
}

pub fn build_conflict_prompts(file_path: &str, block: &ConflictBlock) -> (String, String) {
    let system = "\
You resolve Git merge conflicts accurately without losing needed functionality or introducing conflict markers.
Respond in this EXACT two-part format:
EXPLANATION: <one concise sentence explaining how you merged both sides>
```
<only the resolved code replacing the conflict block, with NO <<<<<<< ======= >>>>>>> markers>
```"
        .to_string();

    let mut user = format!(
        "File: {file_path} (lines {}..{})\n",
        block.start_line, block.end_line
    );
    if !block.context_before.is_empty() {
        user.push_str(&format!(
            "\nContext immediately BEFORE conflict:\n```\n{}\n```\n",
            block.context_before
        ));
    }
    user.push_str(&format!(
        "\nCurrent branch ({}):\n```\n{}\n```\n",
        if block.ours_label.is_empty() {
            "HEAD"
        } else {
            &block.ours_label
        },
        block.ours_content
    ));
    if let Some(base) = block.base_content.as_deref() {
        user.push_str(&format!("\nCommon base:\n```\n{base}\n```\n"));
    }
    user.push_str(&format!(
        "\nIncoming branch ({}):\n```\n{}\n```\n",
        if block.theirs_label.is_empty() {
            "incoming"
        } else {
            &block.theirs_label
        },
        block.theirs_content
    ));
    if !block.context_after.is_empty() {
        user.push_str(&format!(
            "\nContext immediately AFTER conflict:\n```\n{}\n```\n",
            block.context_after
        ));
    }

    (system, user)
}

/// Extracts `EXPLANATION:` and fenced code from the model's response gracefully.
pub fn parse_conflict_ai_reply(raw: &str) -> ConflictResolutionSuggestion {
    let trimmed = raw.trim();
    let mut explanation = String::new();
    let mut remainder = trimmed;

    for line in trimmed.lines() {
        let clean_line = line.trim();
        if let Some(rest) = clean_line
            .strip_prefix("EXPLANATION:")
            .or_else(|| clean_line.strip_prefix("Explanation:"))
            .or_else(|| clean_line.strip_prefix("**EXPLANATION:**"))
        {
            explanation = rest.trim().to_string();
            if let Some(pos) = trimmed.find(line) {
                remainder = trimmed[pos + line.len()..].trim();
            }
            break;
        }
    }

    let resolved_content = if let Some(fence_start) = remainder.find("```") {
        let after_open = &remainder[fence_start + 3..];
        let code_body = if let Some(nl) = after_open.find('\n') {
            &after_open[nl + 1..]
        } else {
            after_open
        };
        if let Some(fence_end) = code_body.rfind("```") {
            code_body[..fence_end]
                .trim_end_matches(&['\r', '\n'][..])
                .to_string()
        } else {
            code_body.trim_end_matches(&['\r', '\n'][..]).to_string()
        }
    } else {
        remainder.to_string()
    };

    if explanation.is_empty() {
        explanation = "Fusión sugerida combinando los cambios de ambas ramas.".to_string();
    }

    ConflictResolutionSuggestion {
        resolved_content,
        explanation,
    }
}

pub fn build_pr_draft_prompts(
    template: &PrTemplate,
    comparison: &BranchComparison,
) -> (String, String) {
    let kind_guidance = match template.kind {
        PrChangeKind::Feature => "Focus on the new capability, user value, key implementation bullets, and verification steps.",
        PrChangeKind::Fix => "Focus on the observed bug/root cause, how the fix resolves it safely, affected files, and regression checks.",
        PrChangeKind::Hotfix => "Focus on urgent production impact, minimal surgical mitigation, rollback safety, and post-deploy smoke checks.",
        PrChangeKind::Update => "Focus on refactor/update goals, technical improvements, compatibility/migration notes, and build/test verification.",
        PrChangeKind::Custom => "Follow every section and checklist item of the provided template faithfully.",
    };

    let system = format!(
        "\
You are a senior software engineer drafting a clear, accurate Pull Request from real Git commits and diffs.
{kind_guidance}
Write in the SAME language used by the provided template headings (e.g. Spanish if headings are in Spanish, English if in English).
Preserve every Markdown heading (`## ...`) and `- [ ]` checklist line from the template, replacing placeholder instructions with concrete facts from the commits and changed files. Do not invent changes not present in the diff.
Respond in this EXACT format:
TITLE: <concise Conventional Commit PR title under 72 chars>
---
<filled Markdown body>"
    );

    let mut user = String::with_capacity(4096);
    user.push_str(&format!(
        "Pull Request branches: `{}` -> `{}`\nTemplate: {} ({:?})\n\n",
        comparison.head_ref, comparison.base_ref, template.name, template.kind
    ));

    user.push_str(&format!("Commits ({}):\n", comparison.commits.len()));
    for commit in comparison.commits.iter().take(25) {
        user.push_str(&format!("- {} {}\n", commit.short_oid, commit.message_summary));
        if let Some(body) = commit.message_body.as_deref() {
            let first_body_line = body.lines().next().unwrap_or("").trim();
            if !first_body_line.is_empty() {
                user.push_str(&format!("  ({first_body_line})\n"));
            }
        }
    }

    user.push_str(&format!(
        "\nChanged files ({}, +{} / -{}):\n",
        comparison.files.len(),
        comparison.total_additions,
        comparison.total_deletions
    ));
    for file in comparison.files.iter().take(30) {
        user.push_str(&format!(
            "- {:?} {} (+{} / -{})\n",
            file.status, file.path, file.additions, file.deletions
        ));
    }

    if !comparison.diff_excerpt.trim().is_empty() {
        let excerpt: String = comparison.diff_excerpt.chars().take(3_200).collect();
        user.push_str("\nDiff excerpt:\n");
        user.push_str(&excerpt);
        user.push('\n');
    }

    user.push_str("\nFill this Markdown template:\n");
    user.push_str(&template.body_markdown);

    (system, user)
}

fn kind_prefix(kind: PrChangeKind) -> &'static str {
    match kind {
        PrChangeKind::Feature => "feat",
        PrChangeKind::Fix => "fix",
        PrChangeKind::Hotfix => "hotfix",
        PrChangeKind::Update => "refactor",
        PrChangeKind::Custom => "chore",
    }
}

fn fallback_pr_title(
    head_ref: &str,
    commits: &[CommitSummary],
    kind: PrChangeKind,
) -> String {
    if let Some(latest) = commits.first() {
        let summary = latest.message_summary.trim();
        if !summary.is_empty() {
            return summary.to_string();
        }
    }
    let clean_branch = head_ref
        .trim()
        .rsplit('/')
        .next()
        .unwrap_or(head_ref)
        .replace(['-', '_'], " ");
    format!("{}: {}", kind_prefix(kind), clean_branch)
}

/// Parses `TITLE: ...\n---\n<markdown>` from local LLM output with resilient fallbacks
/// for small 0.5B/1.5B instruct models.
pub fn parse_pr_draft_ai_reply(
    raw: &str,
    head_ref: &str,
    commits: &[CommitSummary],
    kind: PrChangeKind,
) -> GeneratedPrDraft {
    let trimmed = raw.trim();
    let mut extracted_title = String::new();
    let mut body_start_offset = 0usize;

    if let Some(first_line) = trimmed.lines().next() {
        let clean_first = first_line.trim().trim_matches('*').trim();
        if let Some(rest) = clean_first
            .strip_prefix("TITLE:")
            .or_else(|| clean_first.strip_prefix("Title:"))
            .or_else(|| clean_first.strip_prefix("TÍTULO:"))
            .or_else(|| clean_first.strip_prefix("Título:"))
        {
            extracted_title = rest
                .trim()
                .trim_matches(&['"', '`', '*'][..])
                .trim()
                .to_string();
            body_start_offset = first_line.len();
        }
    }

    let mut body = trimmed[body_start_offset..].trim_start();
    if let Some(after_sep) = body.strip_prefix("---") {
        body = after_sep.trim_start();
    }

    // Strip accidental outer ```markdown ... ``` fence while keeping internal code blocks intact.
    let lower_body = body.to_ascii_lowercase();
    let cleaned_body = if (lower_body.starts_with("```markdown") || lower_body.starts_with("```md"))
        && body.ends_with("```")
        && let Some(nl) = body.find('\n')
    {
        body[nl + 1..body.len() - 3].trim().to_string()
    } else {
        body.trim().to_string()
    };

    let title = if extracted_title.is_empty() {
        fallback_pr_title(head_ref, commits, kind)
    } else {
        extracted_title
    };

    GeneratedPrDraft {
        title,
        body_markdown: cleaned_body,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use domain::{FileChangeStatus, PrChangedFile, builtin_pr_templates};

    #[test]
    fn builds_pr_prompt_and_parses_structured_and_fenced_replies() {
        let feat_tpl = &builtin_pr_templates()[0];
        let comparison = BranchComparison {
            base_ref: "main".into(),
            head_ref: "feat/pr-ai".into(),
            merge_base_oid: Some("1111111".into()),
            commits: vec![CommitSummary {
                oid: "abcdef123456".into(),
                short_oid: "abcdef1".into(),
                message_summary: "feat(pr): add local AI PR draft composer".into(),
                message_body: None,
                author_name: "Nathaniel".into(),
                author_email: "n@gitloom.dev".into(),
                timestamp: 1_700_000_000,
                parents: vec![],
                refs: vec![],
            }],
            files: vec![PrChangedFile {
                path: "src/pr.rs".into(),
                old_path: None,
                status: FileChangeStatus::Added,
                additions: 48,
                deletions: 0,
            }],
            total_additions: 48,
            total_deletions: 0,
            diff_excerpt: "=== src/pr.rs (+48 / -0) ===\n+pub struct PrModal;\n".into(),
            compare_web_url: None,
        };

        let (sys, usr) = build_pr_draft_prompts(feat_tpl, &comparison);
        assert!(sys.contains("TITLE:"));
        assert!(usr.contains("`feat/pr-ai` -> `main`"));
        assert!(usr.contains("## Resumen"));

        let model_reply = "\
TITLE: \"feat(pr): add local AI PR draft composer\"
---
```markdown
## Resumen
Agrega redacción asistida de Pull Requests usando el Sidecar local.

## Cambios Principales
- Implementa `generate_pr_draft` con ```rust\nfn demo() {}\n```
```";

        let draft = parse_pr_draft_ai_reply(
            model_reply,
            &comparison.head_ref,
            &comparison.commits,
            feat_tpl.kind,
        );
        assert_eq!(draft.title, "feat(pr): add local AI PR draft composer");
        assert!(draft.body_markdown.starts_with("## Resumen"));
        // Inner rust code block is preserved while outer markdown fence was stripped
        assert!(draft.body_markdown.contains("```rust"));

        // Fallback title synthesis when small model omits `TITLE:` prefix
        let body_only = "## Resumen\nSolo cuerpo rellenado.";
        let fallback = parse_pr_draft_ai_reply(
            body_only,
            &comparison.head_ref,
            &comparison.commits,
            feat_tpl.kind,
        );
        assert_eq!(fallback.title, "feat(pr): add local AI PR draft composer");
        assert_eq!(fallback.body_markdown, "## Resumen\nSolo cuerpo rellenado.");
    }
}
