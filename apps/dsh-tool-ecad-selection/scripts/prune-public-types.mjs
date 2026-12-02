import { readdir, readFile, unlink } from 'node:fs/promises';
import path from 'node:path';

import ts from 'typescript';

const root = path.resolve(import.meta.dirname, '../lib/types');
const pending = ['index.d.ts', 'client/index.d.ts'].map((file) => path.join(root, file));
const retained = new Set();
while (pending.length) {
  const file = pending.pop();
  if (retained.has(file)) {
    continue;
  }
  if (!file.startsWith(`${root}${path.sep}`)) {
    throw new Error('Public declaration escaped its generated directory');
  }
  const source = await readFile(file, 'utf8');
  retained.add(file);
  for (const imported of ts.preProcessFile(source, true, true).importedFiles) {
    if (imported.fileName.startsWith('.')) {
      pending.push(
        path.resolve(
          path.dirname(file),
          imported.fileName.replace(/\.(?:[cm]?js|tsx?)$/u, '.d.ts'),
        ),
      );
    }
  }
}
// tsc follows implementation imports while emitting declarations. Only its
// actual public declaration closure belongs in the npm artifact; private IDE
// and internal workspace declarations are not a second public API.
for (const file of await readdir(root, { recursive: true })) {
  const absolute = path.join(root, file);
  if (/\.d\.ts(?:\.map)?$/u.test(file) && !retained.has(absolute)) {
    await unlink(absolute);
  }
}
console.info(`Retained ${retained.size} public declaration files`);
