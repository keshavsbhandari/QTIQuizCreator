// Chrome Web Store rule: a Manifest V3 extension may not ship the address of a host that
// serves code. Fails the build if anything in the output mentions a CDN.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const OUTPUT = path.resolve('.output/chrome-mv3');
const CODE_HOSTS = /\b(cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|esm\.sh|cdn\.skypack\.dev|jspm\.(io|dev)|ajax\.googleapis\.com|code\.jquery\.com|stackpath\.bootstrapcdn\.com|use\.fontawesome\.com|fonts\.googleapis\.com)\b/i;

async function* files(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      yield* files(full);
    } else if (/\.(js|mjs|html|css|json)$/.test(entry.name)) {
      yield full;
    }
  }
}

// Chrome also refuses to load a script holding a Unicode noncharacter (wxt.config.ts escapes them).
const NONCHARACTER = /[\uFDD0-\uFDEF\uFFFE\uFFFF]/;

const hits = [];
for await (const file of files(OUTPUT)) {
  const text = await readFile(file, 'utf8');
  const match = text.match(CODE_HOSTS);
  if (match) {
    hits.push(`${path.relative(OUTPUT, file)}: ${match[0]}`);
  }
  if (file.endsWith('.js') && NONCHARACTER.test(text)) {
    hits.push(`${path.relative(OUTPUT, file)}: a Unicode noncharacter, which Chrome will not load`);
  }
}
if (hits.length) {
  console.error(`Problems found in the build:\n  ${hits.join('\n  ')}`);
  process.exit(1);
}
console.log('No remote code hosts in .output/chrome-mv3.');
