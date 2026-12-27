import type { DiffFile, DiffLine } from "../../shared/types";

export interface SplitDiffRow {
  left: DiffLine | null;
  right: DiffLine | null;
}

/**
 * Pairs consecutive deletion and addition runs within a hunk so modified lines
 * align side-by-side while context lines appear on both sides.
 */
export function pairHunkLines(lines: DiffLine[]): SplitDiffRow[] {
  const rows: SplitDiffRow[] = [];
  let i = 0;

  while (i < lines.length) {
    const current = lines[i];
    if (current.kind === "context" || current.kind === "header") {
      rows.push({ left: current, right: current });
      i += 1;
      continue;
    }

    const deletions: DiffLine[] = [];
    const additions: DiffLine[] = [];

    while (i < lines.length && lines[i].kind === "deletion") {
      deletions.push(lines[i]);
      i += 1;
    }
    while (i < lines.length && lines[i].kind === "addition") {
      additions.push(lines[i]);
      i += 1;
    }

    const maxLen = Math.max(deletions.length, additions.length);
    for (let k = 0; k < maxLen; k += 1) {
      rows.push({
        left: deletions[k] ?? null,
        right: additions[k] ?? null,
      });
    }
  }

  return rows;
}

const LOCKFILE_NAMES = new Set([
  "cargo.lock",
  "pnpm-lock.yaml",
  "package-lock.json",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
  "composer.lock",
  "gemfile.lock",
  "poetry.lock",
  "uv.lock",
]);

export function shouldAutoCollapseFile(file: DiffFile, totalFiles: number): {
  collapsed: boolean;
  reason: string | null;
} {
  const baseName = (file.path.split("/").pop() ?? file.path).toLowerCase();
  if (
    LOCKFILE_NAMES.has(baseName) ||
    baseName.endsWith(".min.js") ||
    baseName.endsWith(".min.css") ||
    baseName.endsWith(".map")
  ) {
    return { collapsed: true, reason: "lockfile / generated" };
  }

  const totalChanged = file.additions + file.deletions;
  if (totalFiles > 1 && totalChanged > 400) {
    return { collapsed: true, reason: `${totalChanged} changed lines` };
  }
  if (totalChanged > 1200) {
    return { collapsed: true, reason: `${totalChanged} changed lines` };
  }

  return { collapsed: false, reason: null };
}

export type TokenKind = "plain" | "keyword" | "string" | "comment" | "number" | "type";

export interface SyntaxToken {
  kind: TokenKind;
  text: string;
}

type LangFamily = "rust" | "ts" | "json" | "toml" | "css" | "md" | "plain";

const RUST_KEYWORDS = new Set([
  "as", "async", "await", "break", "const", "continue", "crate", "dyn", "else",
  "enum", "extern", "false", "fn", "for", "if", "impl", "in", "let", "loop",
  "match", "mod", "move", "mut", "pub", "ref", "return", "self", "Self",
  "static", "struct", "super", "trait", "true", "type", "unsafe", "use",
  "where", "while",
]);

const TS_KEYWORDS = new Set([
  "as", "async", "await", "break", "case", "catch", "class", "const", "continue",
  "default", "delete", "do", "else", "enum", "export", "extends", "false",
  "finally", "for", "from", "function", "if", "implements", "import", "in",
  "instanceof", "interface", "let", "new", "null", "of", "private", "protected",
  "public", "readonly", "return", "satisfies", "static", "super", "switch",
  "this", "throw", "true", "try", "type", "typeof", "undefined", "var", "void",
  "while", "yield",
]);

const CSS_KEYWORDS = new Set([
  "@import", "@media", "@supports", "@keyframes", "@layer", "var", "calc",
  "color-mix", "light-dark", "solid", "none", "auto", "inherit", "transparent",
]);

export function detectLanguage(filePath: string): LangFamily {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".rs")) return "rust";
  if (
    lower.endsWith(".ts") ||
    lower.endsWith(".tsx") ||
    lower.endsWith(".js") ||
    lower.endsWith(".jsx") ||
    lower.endsWith(".mjs") ||
    lower.endsWith(".cjs")
  ) {
    return "ts";
  }
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".toml") || lower.endsWith(".yaml") || lower.endsWith(".yml")) {
    return "toml";
  }
  if (lower.endsWith(".css") || lower.endsWith(".scss")) return "css";
  if (lower.endsWith(".md") || lower.endsWith(".mdx")) return "md";
  return "plain";
}

const CODE_TOKEN_RE =
  /(\/\/.*$|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b0x[0-9a-fA-F_]+\b|\b\d+(?:\.\d+)?\b|@[a-zA-Z_-]+|\b[A-Za-z_][A-Za-z0-9_]*\b)/gm;

const TOML_TOKEN_RE =
  /(#.*$|"(?:\\.|[^"\\])*"|'(?:[^'])*'|\b(?:true|false)\b|\b\d+(?:\.\d+)?\b|^\[[^\]]+\])/gm;

export function tokenizeCodeLine(content: string, lang: LangFamily): SyntaxToken[] {
  if (lang === "plain" || content.length === 0 || content.length > 500) {
    return [{ kind: "plain", text: content }];
  }

  if (lang === "md") {
    if (/^\s*#{1,6}\s/.test(content)) {
      return [{ kind: "keyword", text: content }];
    }
    if (/^\s*(?:[-*+]|\d+\.)\s/.test(content)) {
      return [{ kind: "type", text: content }];
    }
    return [{ kind: "plain", text: content }];
  }

  const regex = lang === "toml" ? TOML_TOKEN_RE : CODE_TOKEN_RE;
  regex.lastIndex = 0;

  const tokens: SyntaxToken[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(content)) !== null) {
    if (match.index > cursor) {
      tokens.push({ kind: "plain", text: content.slice(cursor, match.index) });
    }
    const raw = match[0];
    let kind: TokenKind = "plain";

    if (raw.startsWith("//") || raw.startsWith("/*") || (lang === "toml" && raw.startsWith("#"))) {
      kind = "comment";
    } else if (raw.startsWith('"') || raw.startsWith("'") || raw.startsWith("`")) {
      kind = "string";
    } else if (lang === "toml" && raw.startsWith("[")) {
      kind = "type";
    } else if (/^(?:0x|\d)/.test(raw)) {
      kind = "number";
    } else if (lang === "rust" && RUST_KEYWORDS.has(raw)) {
      kind = "keyword";
    } else if (lang === "ts" && TS_KEYWORDS.has(raw)) {
      kind = "keyword";
    } else if (lang === "json" && (raw === "true" || raw === "false" || raw === "null")) {
      kind = "keyword";
    } else if (lang === "toml" && (raw === "true" || raw === "false")) {
      kind = "keyword";
    } else if (lang === "css" && CSS_KEYWORDS.has(raw)) {
      kind = "keyword";
    } else if ((lang === "rust" || lang === "ts") && /^[A-Z][A-Za-z0-9_]*$/.test(raw)) {
      kind = "type";
    }

    tokens.push({ kind, text: raw });
    cursor = match.index + raw.length;
  }

  if (cursor < content.length) {
    tokens.push({ kind: "plain", text: content.slice(cursor) });
  }

  return tokens.length > 0 ? tokens : [{ kind: "plain", text: content }];
}
