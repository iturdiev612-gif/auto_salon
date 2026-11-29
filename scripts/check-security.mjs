import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertPublicEnvironment } from '../config/public-env.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const problems = [];
const secretPattern =
  /\b(?:sk_live_[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[A-Z0-9]{16})\b|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/;

async function inspect(directory) {
  for (const entry of await readdir(path.join(root, directory), { withFileTypes: true })) {
    const relative = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await inspect(relative);
      continue;
    }
    if (!/\.(?:jsx?|mjs|json)$/.test(entry.name)) continue;
    const text = await readFile(path.join(root, relative), 'utf8');
    if (secretPattern.test(text)) problems.push(`${relative}: possible embedded credential`);
    if (directory.split(path.sep)[0] === 'src') {
      if (/\bprocess\.env\b|\bnode:/.test(text))
        problems.push(`${relative}: server-only dependency in browser source`);
      const imports = text.matchAll(/(?:from\s*|import\s*\()(['"])([^'"]+)\1/g);
      for (const [, , specifier] of imports) {
        if (!specifier.startsWith('.')) continue;
        const resolved = path.resolve(root, path.dirname(relative), specifier);
        const safe = path.relative(path.join(root, 'src'), resolved);
        if (safe.startsWith('..') || path.isAbsolute(safe))
          problems.push(`${relative}: browser import escapes src/`);
      }
    }
  }
}

for (const entry of await readdir(root)) {
  if (!/^\.env(?:\.|$)/.test(entry)) continue;
  const text = await readFile(path.join(root, entry), 'utf8');
  const names = Object.fromEntries(
    [...text.matchAll(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/gm)].map((match) => [
      match[1],
      '',
    ]),
  );
  try {
    assertPublicEnvironment(names);
  } catch (error) {
    problems.push(`${entry}: ${error.message}`);
  }
}
try {
  assertPublicEnvironment(process.env);
} catch (error) {
  problems.push(error.message);
}
await inspect('src');
await inspect('server');
await inspect('api');
if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
} else
  console.log(
    'Security checks passed: browser/server boundary, public environment allowlist, common credential patterns.',
  );
