// Writes the precache list and a version hash into sw.js. Run after changing any shipped file.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

export function precache(root = fileURLToPath(new URL('..', import.meta.url))) {
  const files = ['index.html', 'manifest.webmanifest'];
  for (const dir of ['css', 'src', 'data', 'icons'])
    for (const f of readdirSync(join(root, dir), { recursive: true, withFileTypes: true }))
      if (f.isFile() && !f.name.startsWith('.')) files.push(join(f.parentPath, f.name).slice(root.replace(/\/$/, '').length + 1));
  files.sort();
  const hash = createHash('sha256');
  for (const f of files) hash.update(f).update(readFileSync(join(root, f)));
  return { files, version: hash.digest('hex').slice(0, 12) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const sw = new URL('../sw.js', import.meta.url), { files, version } = precache();
  const text = readFileSync(sw, 'utf8').replace(/const VERSION = .*;/, `const VERSION = '${version}';`).replace(/const FILES = [\s\S]*?\];/, `const FILES = ${JSON.stringify(['./', ...files])};`);
  writeFileSync(sw, text);
  console.log(`sw.js: ${files.length} files, version ${version}`);
}
