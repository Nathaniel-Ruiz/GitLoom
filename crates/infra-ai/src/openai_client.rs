use std::time::Duration;

use domain::{
    ConflictBlock, ConflictResolutionSuggestion, DomainError, DomainResult,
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

pub fn build_commit_prompts(staged_diff_excerpt: &str, branch_name: Option<&str>) -> (String, String) {
    let system = "\
You are a senior software engineer writing concise Conventional Commit messages.
Output ONLY the commit message (no markdown fences, no commentary, no quotes).
Format: <type>(<optional-scope>): <imperative summary under 72 chars>
Allowed types: feat, fix, refactor, perf, docs, test, build, ci, chore.
If multiple distinct changes warrant detail, add a blank line and at most 2 short bullet lines."
        .to_string();

    let mut user = String::with_capacity(staged_diff_excerpt.len() + 128);
    if let Some(branch) = branch_name.map(str::trim).filter(|b| !b.is_empty()) {
        user.push_str(&format!("Active Git branch: {branch}\n\n"));
    }
    user.push_str("Write a Conventional Commit message for these staged changes:\n\n");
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
