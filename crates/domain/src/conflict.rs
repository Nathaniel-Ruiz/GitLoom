use serde::{Deserialize, Serialize};

use crate::error::{DomainError, DomainResult};

const CONTEXT_WINDOW_LINES: usize = 5;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ConflictBlock {
    pub index: usize,
    pub id: String,
    /// 1-based line number of the opening `<<<<<<<` marker.
    pub start_line: usize,
    /// 1-based line number of the closing `>>>>>>>` marker.
    pub end_line: usize,
    pub ours_label: String,
    pub theirs_label: String,
    pub base_content: Option<String>,
    pub ours_content: String,
    pub theirs_content: String,
    pub context_before: String,
    pub context_after: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FileConflictsReport {
    pub file_path: String,
    pub blocks: Vec<ConflictBlock>,
    pub total_lines: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", content = "value", rename_all = "camelCase")]
pub enum ConflictResolutionChoice {
    Ours,
    Theirs,
    Both,
    Custom(String),
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ConflictResolutionResult {
    pub file_path: String,
    pub remaining_conflicts: usize,
    pub staged: bool,
}

#[derive(Debug)]
struct RawParsedBlock<'a> {
    start_idx: usize,
    end_idx: usize,
    ours_label: &'a str,
    theirs_label: &'a str,
    ours_lines: Vec<&'a str>,
    base_lines: Option<Vec<&'a str>>,
    theirs_lines: Vec<&'a str>,
}

fn split_normalized_lines(content: &str) -> (Vec<&str>, &'static str, bool) {
    let line_ending = if content.contains("\r\n") {
        "\r\n"
    } else {
        "\n"
    };
    let has_trailing_newline = content.ends_with('\n');

    if content.is_empty() {
        return (Vec::new(), line_ending, false);
    }

    let trimmed_end = content
        .strip_suffix("\r\n")
        .or_else(|| content.strip_suffix('\n'))
        .unwrap_or(content);

    let lines = trimmed_end
        .split('\n')
        .map(|line| line.strip_suffix('\r').unwrap_or(line))
        .collect();

    (lines, line_ending, has_trailing_newline)
}

fn parse_start_marker(line: &str) -> Option<&str> {
    let rest = line.strip_prefix("<<<<<<<")?;
    if rest.is_empty() {
        Some("")
    } else if let Some(label) = rest.strip_prefix(' ') {
        Some(label.trim())
    } else {
        None
    }
}

fn is_base_marker(line: &str) -> bool {
    line == "|||||||" || line.starts_with("||||||| ")
}

fn is_sep_marker(line: &str) -> bool {
    line == "======="
}

fn parse_end_marker(line: &str) -> Option<&str> {
    let rest = line.strip_prefix(">>>>>>>")?;
    if rest.is_empty() {
        Some("")
    } else if let Some(label) = rest.strip_prefix(' ') {
        Some(label.trim())
    } else {
        None
    }
}

fn scan_raw_blocks<'a>(lines: &[&'a str]) -> Vec<RawParsedBlock<'a>> {
    let mut blocks = Vec::new();
    let mut idx = 0;

    while idx < lines.len() {
        let Some(ours_label) = parse_start_marker(lines[idx]) else {
            idx += 1;
            continue;
        };

        let start_idx = idx;
        let mut cursor = idx + 1;
        let mut base_marker_idx: Option<usize> = None;
        let mut sep_marker_idx: Option<usize> = None;
        let mut end_marker_idx: Option<(usize, &'a str)> = None;
        let mut nested_restart = false;

        while cursor < lines.len() {
            let candidate = lines[cursor];
            if sep_marker_idx.is_none() && parse_start_marker(candidate).is_some() {
                // Unclosed outer `<<<<<<<` followed by a fresh `<<<<<<<`: restart from the new marker.
                nested_restart = true;
                idx = cursor;
                break;
            }

            if sep_marker_idx.is_none() && base_marker_idx.is_none() && is_base_marker(candidate) {
                base_marker_idx = Some(cursor);
                cursor += 1;
                continue;
            }

            if sep_marker_idx.is_none() && is_sep_marker(candidate) {
                sep_marker_idx = Some(cursor);
                cursor += 1;
                continue;
            }

            if sep_marker_idx.is_some()
                && let Some(theirs_label) = parse_end_marker(candidate)
            {
                end_marker_idx = Some((cursor, theirs_label));
                break;
            }

            cursor += 1;
        }

        if nested_restart {
            continue;
        }

        if let (Some(sep_idx), Some((end_idx, theirs_label))) = (sep_marker_idx, end_marker_idx) {
            let (ours_lines, base_lines) = if let Some(base_idx) = base_marker_idx {
                (
                    lines[start_idx + 1..base_idx].to_vec(),
                    Some(lines[base_idx + 1..sep_idx].to_vec()),
                )
            } else {
                (lines[start_idx + 1..sep_idx].to_vec(), None)
            };
            let theirs_lines = lines[sep_idx + 1..end_idx].to_vec();

            blocks.push(RawParsedBlock {
                start_idx,
                end_idx,
                ours_label,
                theirs_label,
                ours_lines,
                base_lines,
                theirs_lines,
            });
            idx = end_idx + 1;
        } else {
            // Unclosed marker at EOF; skip safely without panicking.
            idx += 1;
        }
    }

    blocks
}

/// Pure conflict parser for Git standard (`<<<<<<<` / `=======` / `>>>>>>>`)
/// and diff3 (`|||||||`) conflict markers.
pub fn parse_conflict_blocks(file_content: &str) -> Vec<ConflictBlock> {
    let (lines, _, _) = split_normalized_lines(file_content);
    let raw_blocks = scan_raw_blocks(&lines);

    raw_blocks
        .into_iter()
        .enumerate()
        .map(|(index, raw)| {
            let before_start = raw.start_idx.saturating_sub(CONTEXT_WINDOW_LINES);
            let context_before = lines[before_start..raw.start_idx].join("\n");

            let after_start = raw.end_idx + 1;
            let after_end = (after_start + CONTEXT_WINDOW_LINES).min(lines.len());
            let context_after = if after_start < lines.len() {
                lines[after_start..after_end].join("\n")
            } else {
                String::new()
            };

            ConflictBlock {
                index,
                id: format!("conflict-{index}"),
                start_line: raw.start_idx + 1,
                end_line: raw.end_idx + 1,
                ours_label: raw.ours_label.to_string(),
                theirs_label: raw.theirs_label.to_string(),
                base_content: raw.base_lines.map(|b| b.join("\n")),
                ours_content: raw.ours_lines.join("\n"),
                theirs_content: raw.theirs_lines.join("\n"),
                context_before,
                context_after,
            }
        })
        .collect()
}

/// Pure conflict resolver that replaces a single conflict block (`block_index`)
/// with `Ours`, `Theirs`, `Both`, or `Custom(String)`, preserving surrounding lines
/// and the file's original line ending (`\n` vs `\r\n`) and trailing newline.
pub fn apply_conflict_resolution(
    file_content: &str,
    block_index: usize,
    choice: &ConflictResolutionChoice,
) -> DomainResult<String> {
    let (lines, line_ending, has_trailing_newline) = split_normalized_lines(file_content);
    let raw_blocks = scan_raw_blocks(&lines);

    let target = raw_blocks.get(block_index).ok_or_else(|| {
        DomainError::InvalidInput(format!(
            "Conflict block index {block_index} out of range (found {} conflict blocks)",
            raw_blocks.len()
        ))
    })?;

    let mut resolved_lines: Vec<String> = Vec::with_capacity(lines.len());
    for line in &lines[..target.start_idx] {
        resolved_lines.push((*line).to_string());
    }

    match choice {
        ConflictResolutionChoice::Ours => {
            for line in &target.ours_lines {
                resolved_lines.push((*line).to_string());
            }
        }
        ConflictResolutionChoice::Theirs => {
            for line in &target.theirs_lines {
                resolved_lines.push((*line).to_string());
            }
        }
        ConflictResolutionChoice::Both => {
            for line in &target.ours_lines {
                resolved_lines.push((*line).to_string());
            }
            for line in &target.theirs_lines {
                resolved_lines.push((*line).to_string());
            }
        }
        ConflictResolutionChoice::Custom(custom) => {
            if !custom.is_empty() {
                let (custom_lines, _, _) = split_normalized_lines(custom);
                for line in custom_lines {
                    resolved_lines.push(line.to_string());
                }
            }
        }
    }

    for line in &lines[target.end_idx + 1..] {
        resolved_lines.push((*line).to_string());
    }

    if resolved_lines.is_empty() {
        return Ok(String::new());
    }

    let mut output = resolved_lines.join(line_ending);
    if has_trailing_newline {
        output.push_str(line_ending);
    }
    Ok(output)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE_MULTI_CONFLICT: &str = "\
import { api } from './api';

export function greet(name: string) {
<<<<<<< HEAD
  return `Hola, ${name}!`;
=======
  return `Bienvenido, ${name}`;
>>>>>>> feature/spanish-copy
}

export const TIMEOUT_MS =
<<<<<<< HEAD
  3000;
=======
  5000;
>>>>>>> feature/spanish-copy
";

    #[test]
    fn parses_multiple_conflict_blocks_with_line_numbers_and_context() {
        let blocks = parse_conflict_blocks(SAMPLE_MULTI_CONFLICT);
        assert_eq!(blocks.len(), 2);

        assert_eq!(blocks[0].index, 0);
        assert_eq!(blocks[0].id, "conflict-0");
        assert_eq!(blocks[0].start_line, 4);
        assert_eq!(blocks[0].end_line, 8);
        assert_eq!(blocks[0].ours_label, "HEAD");
        assert_eq!(blocks[0].theirs_label, "feature/spanish-copy");
        assert_eq!(blocks[0].ours_content, "  return `Hola, ${name}!`;");
        assert_eq!(blocks[0].theirs_content, "  return `Bienvenido, ${name}`;");
        assert!(blocks[0].context_before.contains("export function greet"));
        assert!(blocks[0].context_after.starts_with('}'));

        assert_eq!(blocks[1].index, 1);
        assert_eq!(blocks[1].start_line, 12);
        assert_eq!(blocks[1].end_line, 16);
        assert_eq!(blocks[1].ours_content, "  3000;");
        assert_eq!(blocks[1].theirs_content, "  5000;");
    }

    #[test]
    fn resolves_ours_theirs_both_and_custom_sequentially() {
        let step1 = apply_conflict_resolution(
            SAMPLE_MULTI_CONFLICT,
            0,
            &ConflictResolutionChoice::Custom("  return `Hola y bienvenido, ${name}!`;".into()),
        )
        .unwrap();

        let remaining = parse_conflict_blocks(&step1);
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].ours_content, "  3000;");

        let step2 =
            apply_conflict_resolution(&step1, 0, &ConflictResolutionChoice::Theirs).unwrap();
        assert!(parse_conflict_blocks(&step2).is_empty());
        assert!(step2.contains("  return `Hola y bienvenido, ${name}!`;"));
        assert!(step2.contains("  5000;"));
        assert!(!step2.contains("<<<<<<<"));
        assert!(!step2.contains("======="));
        assert!(!step2.contains(">>>>>>>"));
    }

    #[test]
    fn handles_diff3_base_section_empty_sides_and_crlf_endings() {
        let diff3_crlf = "line1\r\n<<<<<<< HEAD\r\n||||||| merged common ancestors\r\nold_line\r\n=======\r\nnew_line\r\n>>>>>>> topic\r\nline2\r\n";
        let blocks = parse_conflict_blocks(diff3_crlf);
        assert_eq!(blocks.len(), 1);
        assert_eq!(blocks[0].ours_content, "");
        assert_eq!(blocks[0].base_content.as_deref(), Some("old_line"));
        assert_eq!(blocks[0].theirs_content, "new_line");

        // Choosing Ours when ours has 0 lines removes the conflict cleanly without leaving blank lines.
        let ours_resolved =
            apply_conflict_resolution(diff3_crlf, 0, &ConflictResolutionChoice::Ours).unwrap();
        assert_eq!(ours_resolved, "line1\r\nline2\r\n");

        // Choosing Both concatenates 0 ours lines + 1 theirs line cleanly with CRLF preserved.
        let both_resolved =
            apply_conflict_resolution(diff3_crlf, 0, &ConflictResolutionChoice::Both).unwrap();
        assert_eq!(both_resolved, "line1\r\nnew_line\r\nline2\r\n");
    }

    #[test]
    fn ignores_unclosed_markers_and_rejects_out_of_bounds_index() {
        let malformed = "header\n<<<<<<< HEAD\nunfinished without separator\n";
        assert!(parse_conflict_blocks(malformed).is_empty());
        assert!(
            apply_conflict_resolution(malformed, 0, &ConflictResolutionChoice::Ours).is_err()
        );
    }

    #[test]
    fn conflict_resolution_choice_serializes_cleanly_for_ipc() {
        let ours_json = serde_json::to_string(&ConflictResolutionChoice::Ours).unwrap();
        assert_eq!(ours_json, r#"{"kind":"ours"}"#);

        let custom = ConflictResolutionChoice::Custom("const ok = true;".into());
        let custom_json = serde_json::to_string(&custom).unwrap();
        assert_eq!(
            custom_json,
            r#"{"kind":"custom","value":"const ok = true;"}"#
        );
        let roundtrip: ConflictResolutionChoice = serde_json::from_str(&custom_json).unwrap();
        assert_eq!(roundtrip, custom);
    }
}
