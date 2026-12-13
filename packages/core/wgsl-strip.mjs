/**
 * Build-time WGSL comment and whitespace stripper for `@underglass/core`.
 *
 * Only transforms JS/TS template literals explicitly preceded by a `/* wgsl *\/` tag comment,
 * preserving `${...}` interpolations, nested templates, WGSL token boundaries and all non-WGSL
 * strings/URLs/regexes untouched. Supports nested WGSL block comments (`/* /* *\/ *\/`).
 */

const WGSL_TAG = /^\/\*\s*wgsl\s*\*\/$/i;

// Keywords after which `/` begins a regular expression literal rather than division.
const REGEX_PRECEDING_KEYWORDS = new Set([
  "return", "throw", "case", "in", "of", "instanceof", "typeof", "void",
  "delete", "await", "yield", "new", "else", "do",
]);

// Characters after which `/` begins a regular expression literal rather than division.
const REGEX_PRECEDING_PUNCT = new Set([
  "(", "[", "{", ",", ";", ":", "=", "!", "?", "&", "|", "^", "~",
  "+", "-", "*", "%", "<", ">", "\n",
]);

function canStartRegex(source, slashIndex) {
  let i = slashIndex - 1;
  while (i >= 0 && (source[i] === " " || source[i] === "\t" || source[i] === "\r")) i--;
  if (i < 0) return true;
  const ch = source[i];
  if (REGEX_PRECEDING_PUNCT.has(ch)) return true;
  if (/[A-Za-z0-9_$]/.test(ch)) {
    let start = i;
    while (start > 0 && /[A-Za-z0-9_$]/.test(source[start - 1])) start--;
    const word = source.slice(start, i + 1);
    return REGEX_PRECEDING_KEYWORDS.has(word);
  }
  return false;
}

function skipString(source, start) {
  const quote = source[start];
  let i = start + 1;
  while (i < source.length) {
    if (source[i] === "\\") { i += 2; continue; }
    if (source[i] === quote) return i + 1;
    i++;
  }
  return source.length;
}

function skipRegex(source, start) {
  let i = start + 1;
  let inClass = false;
  while (i < source.length) {
    const ch = source[i];
    if (ch === "\\") { i += 2; continue; }
    if (ch === "[") { inClass = true; i++; continue; }
    if (ch === "]") { inClass = false; i++; continue; }
    if (ch === "/" && !inClass) {
      i++;
      while (i < source.length && /[a-z]/i.test(source[i])) i++;
      return i;
    }
    if (ch === "\n" || ch === "\r") return start + 1;
    i++;
  }
  return source.length;
}

function skipLineComment(source, start) {
  let i = start + 2;
  while (i < source.length && source[i] !== "\n" && source[i] !== "\r") i++;
  return i;
}

function skipBlockComment(source, start) {
  const end = source.indexOf("*/", start + 2);
  return end === -1 ? source.length : end + 2;
}

/**
 * Strips WGSL line comments (`// ...`) and nested block comments (`/* ... *\/`) from a single
 * template quasi. Returns `null` if a comment remains open at the end of the quasi (meaning an
 * interpolation appeared inside a comment), signaling callers to leave the template untouched.
 */
function stripWgslComments(quasi) {
  let out = "";
  let i = 0;
  while (i < quasi.length) {
    const ch = quasi[i];
    const next = quasi[i + 1];
    if (ch === "/" && next === "/") {
      i += 2;
      while (i < quasi.length && quasi[i] !== "\n" && quasi[i] !== "\r") i++;
      // If the quasi ended before a newline while still inside `//`, a `${...}` followed on this line.
      if (i >= quasi.length) return { text: out, openComment: true };
      continue;
    }
    if (ch === "/" && next === "*") {
      let depth = 1;
      let hadNewline = false;
      i += 2;
      while (i < quasi.length && depth > 0) {
        if (quasi[i] === "/" && quasi[i + 1] === "*") {
          depth++;
          i += 2;
        } else if (quasi[i] === "*" && quasi[i + 1] === "/") {
          depth--;
          i += 2;
        } else {
          if (quasi[i] === "\n" || quasi[i] === "\r") hadNewline = true;
          i++;
        }
      }
      if (depth > 0) return { text: out, openComment: true };
      out += hadNewline ? "\n" : " ";
      continue;
    }
    out += ch;
    i++;
  }
  return { text: out, openComment: false };
}

/**
 * Normalizes whitespace in a WGSL template's quasis after comments are stripped, preserving
 * token boundaries across `${...}` interpolations.
 */
export function stripWgslQuasis(quasis) {
  const commentFree = [];
  for (let idx = 0; idx < quasis.length; idx++) {
    const endsBeforeExpr = idx < quasis.length - 1;
    const stripped = stripWgslComments(quasis[idx]);
    // Do not drop or alter a template where `${...}` sits inside an open WGSL comment.
    if (stripped.openComment && endsBeforeExpr) return quasis.slice();
    commentFree.push(stripped.text);
  }

  return commentFree.map((raw, idx) => {
    const startsAfterExpr = idx > 0;
    const endsBeforeExpr = idx < commentFree.length - 1;
    const normalized = raw.replace(/\r\n?/g, "\n");
    const lines = normalized.split("\n");

    const cleaned = lines.map((line, lineIndex) => {
      let text = line.replace(/[ \t]+/g, " ");
      if (lineIndex > 0 || !startsAfterExpr) text = text.replace(/^ /, "");
      if (lineIndex < lines.length - 1 || !endsBeforeExpr) text = text.replace(/ $/, "");
      return text;
    });

    if (cleaned.length === 1) return cleaned[0];

    const kept = cleaned.filter(line => line.length > 0);
    const needLeadingNewline = startsAfterExpr && cleaned[0] === "";
    const needTrailingNewline = endsBeforeExpr && cleaned[cleaned.length - 1] === "";

    if (kept.length === 0) {
      return startsAfterExpr && endsBeforeExpr ? "\n" : "";
    }
    return `${needLeadingNewline ? "\n" : ""}${kept.join("\n")}${needTrailingNewline ? "\n" : ""}`;
  });
}

/** Strips WGSL comments and unnecessary whitespace from a standalone WGSL string (no interpolations). */
export function stripWgslSource(wgsl) {
  return stripWgslQuasis([wgsl])[0];
}

/**
 * Parses a JS template literal starting at the opening backtick `start`, recursively transforming
 * any nested `/* wgsl *\/` template literals inside `${...}` expressions.
 */
function scanTemplate(source, start, stripThisTemplate) {
  const quasis = [];
  const expressions = [];
  let i = start + 1;
  let quasiStart = i;

  while (i < source.length) {
    const ch = source[i];
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === "`") {
      quasis.push(source.slice(quasiStart, i));
      const finalQuasis = stripThisTemplate ? stripWgslQuasis(quasis) : quasis;
      let rebuilt = "`";
      for (let q = 0; q < finalQuasis.length; q++) {
        rebuilt += finalQuasis[q];
        if (q < expressions.length) rebuilt += `\${${expressions[q]}}`;
      }
      rebuilt += "`";
      return { end: i + 1, text: rebuilt };
    }
    if (ch === "$" && source[i + 1] === "{") {
      quasis.push(source.slice(quasiStart, i));
      const expr = scanRange(source, i + 2, true);
      expressions.push(expr.text);
      i = expr.end;
      quasiStart = i;
      continue;
    }
    i++;
  }

  // Unterminated template literal: return source verbatim.
  return { end: source.length, text: source.slice(start) };
}

/**
 * Scans JS/TS code from `start` until EOF (or matching `}` when `stopAtBrace` is true),
 * stripping only template literals explicitly tagged with `/* wgsl *\/`.
 */
function scanRange(source, start, stopAtBrace) {
  let out = "";
  let i = start;
  let braceDepth = 0;

  while (i < source.length) {
    const ch = source[i];

    if (stopAtBrace && ch === "}" && braceDepth === 0) {
      return { end: i + 1, text: out };
    }

    if (ch === "{") {
      braceDepth++;
      out += ch;
      i++;
      continue;
    }
    if (ch === "}") {
      if (braceDepth > 0) braceDepth--;
      out += ch;
      i++;
      continue;
    }

    if (ch === "'" || ch === "\"") {
      const end = skipString(source, i);
      out += source.slice(i, end);
      i = end;
      continue;
    }

    if (ch === "`") {
      const tpl = scanTemplate(source, i, false);
      out += tpl.text;
      i = tpl.end;
      continue;
    }

    if (ch === "/" && source[i + 1] === "/") {
      const end = skipLineComment(source, i);
      out += source.slice(i, end);
      i = end;
      continue;
    }

    if (ch === "/" && source[i + 1] === "*") {
      const end = skipBlockComment(source, i);
      const comment = source.slice(i, end);
      if (WGSL_TAG.test(comment)) {
        let after = end;
        while (after < source.length && (source[after] === " " || source[after] === "\t" || source[after] === "\r" || source[after] === "\n")) after++;
        if (source[after] === "`") {
          const tpl = scanTemplate(source, after, true);
          // Preserve a space before the template if omitting `/* wgsl */` would merge with a keyword (e.g. `return/* wgsl */`...``).
          out += source.slice(end, after) || (out.length > 0 && /[A-Za-z0-9_$]$/.test(out) ? " " : "");
          out += tpl.text;
          i = tpl.end;
          continue;
        }
      }
      out += comment;
      i = end;
      continue;
    }

    if (ch === "/" && canStartRegex(source, i)) {
      const end = skipRegex(source, i);
      out += source.slice(i, end);
      i = end;
      continue;
    }

    out += ch;
    i++;
  }

  return { end: source.length, text: out };
}

/**
 * Transforms all `/* wgsl *\/`-tagged template literals in JS/TS source code by stripping WGSL
 * comments and redundant indentation/blank lines. Non-WGSL strings, URLs and templates are untouched.
 */
export function transformWgslTemplates(code) {
  if (!/\/\*\s*wgsl\s*\*\//i.test(code)) return code;
  return scanRange(code, 0, false).text;
}

function normalizePath(path) {
  return path.replace(/\\/g, "/").replace(/^([A-Za-z]):\//, (_, drive) => `${drive.toLowerCase()}:/`);
}

/** Vite build plugin that strips WGSL comments and unnecessary whitespace from `@underglass/core` sources. */
export function stripWgslPlugin(srcRoot) {
  const normalizedRoot = srcRoot ? `${normalizePath(srcRoot).replace(/\/+$/, "")}/` : undefined;
  return {
    name: "underglass-strip-wgsl",
    enforce: "pre",
    transform(code, id) {
      const file = normalizePath(id.split("?")[0]);
      if (!file.endsWith(".ts")) return null;
      if (normalizedRoot && !file.startsWith(normalizedRoot)) return null;
      const transformed = transformWgslTemplates(code);
      if (transformed === code) return null;
      return { code: transformed, map: null };
    },
  };
}
