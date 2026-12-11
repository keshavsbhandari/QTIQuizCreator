// highlight.js with the languages instructors use most, bundled locally.
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import css from 'highlight.js/lib/languages/css';
import go from 'highlight.js/lib/languages/go';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import kotlin from 'highlight.js/lib/languages/kotlin';
import markdown from 'highlight.js/lib/languages/markdown';
import matlab from 'highlight.js/lib/languages/matlab';
import php from 'highlight.js/lib/languages/php';
import plaintext from 'highlight.js/lib/languages/plaintext';
import python from 'highlight.js/lib/languages/python';
import r from 'highlight.js/lib/languages/r';
import ruby from 'highlight.js/lib/languages/ruby';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import swift from 'highlight.js/lib/languages/swift';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';
import { escapeHtml } from './html';

const REGISTERED = {
  python, java, cpp, c, csharp, javascript, typescript, go, rust, kotlin, swift, php, ruby, r, matlab,
  sql, bash, json, xml, css, yaml, markdown, plaintext,
};
for (const [name, language] of Object.entries(REGISTERED)) {
  hljs.registerLanguage(name, language);
}

/** Choices for the language menus. "auto" guesses from the code. */
export const LANGUAGES: { id: string; label: string }[] = [
  { id: 'auto', label: 'Detect automatically' },
  { id: 'python', label: 'Python' },
  { id: 'java', label: 'Java' },
  { id: 'cpp', label: 'C++' },
  { id: 'c', label: 'C' },
  { id: 'csharp', label: 'C#' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'typescript', label: 'TypeScript' },
  { id: 'go', label: 'Go' },
  { id: 'rust', label: 'Rust' },
  { id: 'kotlin', label: 'Kotlin' },
  { id: 'swift', label: 'Swift' },
  { id: 'php', label: 'PHP' },
  { id: 'ruby', label: 'Ruby' },
  { id: 'r', label: 'R' },
  { id: 'matlab', label: 'MATLAB' },
  { id: 'sql', label: 'SQL' },
  { id: 'bash', label: 'Shell (Bash)' },
  { id: 'json', label: 'JSON' },
  { id: 'xml', label: 'HTML / XML' },
  { id: 'css', label: 'CSS' },
  { id: 'yaml', label: 'YAML' },
  { id: 'plaintext', label: 'Plain text' },
];

// highlight.js's guess is a close call between C-like languages (Java often scores as
// TypeScript), so unmistakable clues decide first.
const CLUES: [string, RegExp][] = [
  ['java', /\bSystem\.(out|err)\.print|\bpublic\s+static\s+void\s+main\s*\(|^\s*import\s+java(x)?\./m],
  ['csharp', /\bConsole\.(Write|Read)|^\s*using\s+System(\.[\w.]+)?\s*;/m],
  ['typescript', /\binterface\s+\w+\s*\{[^}]*:\s*\w+|\)\s*:\s*(string|number|boolean|void)\b|\b(let|const)\s+\w+\s*:\s*(string|number|boolean)\b/],
  ['javascript', /\bconsole\.log\(|\bdocument\.\w+|\brequire\(['"]|\bexport\s+(default|const|function)\b/],
  ['cpp', /^\s*#include\s*[<"]|\bstd::|\bcout\s*<</m],
  ['python', /^\s*def\s+\w+\s*\(.*\)\s*(->\s*[\w\[\], .]+)?:\s*$|^\s*(from\s+[\w.]+\s+)?import\s+[\w., ]+\s*$(?![\s\S]*;)|\bprint\(/m],
  ['go', /^\s*package\s+\w+\s*$|\bfunc\s+\w+\s*\(|\bfmt\.Print/m],
  ['rust', /\bfn\s+main\s*\(\)|\blet\s+mut\s+|\bprintln!\(/],
  ['sql', /^\s*(SELECT|INSERT\s+INTO|CREATE\s+TABLE|UPDATE\s+\w+\s+SET)\b/im],
];

/** Highlighted HTML (with hljs classes) and the language used. Accepts aliases like "py" or "c++". */
export function highlightCode(code: string, language: string): { html: string; language: string } {
  const wanted = language.trim().toLowerCase();
  try {
    if (wanted && wanted !== 'auto' && hljs.getLanguage(wanted)) {
      return { html: hljs.highlight(code, { language: wanted, ignoreIllegals: true }).value, language: wanted };
    }
    if (code.trim()) {
      const clue = CLUES.find(([, pattern]) => pattern.test(code));
      if (clue) {
        return { html: hljs.highlight(code, { language: clue[0], ignoreIllegals: true }).value, language: clue[0] };
      }
      const auto = hljs.highlightAuto(code);
      return { html: auto.value, language: auto.language ?? 'plaintext' };
    }
  } catch {
    // fall through to plain text
  }
  return { html: escapeHtml(code), language: 'plaintext' };
}
