import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export function requireSourceDirectoryLimit(counts, maximum = 6) {
  const violations = Object.entries(counts).filter(([, count]) => count > maximum);
  assert.equal(
    violations.length,
    0,
    `Source directories must contain at most ${maximum} direct files:\n${violations
      .map(([directory, count]) => `${directory}: ${count}`)
      .join('\n')}`,
  );
}

export function inspectSourceLayout(sourceRoot) {
  const counts = {};
  const files = [];
  function visit(directory) {
    const entries = readdirSync(directory, { withFileTypes: true });
    const relative = path.relative(sourceRoot, directory).replaceAll('\\', '/') || '.';
    counts[relative] = entries.filter((entry) => entry.isFile()).length;
    for (const entry of entries) {
      const filename = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        visit(filename);
      } else if (entry.isFile()) {
        files.push(filename);
      }
    }
  }
  visit(sourceRoot);
  requireSourceDirectoryLimit(counts);
  return { counts, files };
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
  const { counts, files } = inspectSourceLayout(sourceRoot);
  console.info(
    `Source layout verified: ${files.length} files; maximum ${Math.max(...Object.values(counts))} direct files per directory.`,
  );
}
