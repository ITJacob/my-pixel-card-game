import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

function sources(directory) {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? sources(path) : path.endsWith('.ts') ? [path] : [];
  });
}

test('sim and run stay free of Pixi, DOM, wall time and ambient randomness', () => {
  const files = [...sources('src/sim'), ...(existsSync('src/run') ? sources('src/run') : [])];
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /from ['"]pixi\.js|Math\.random\(|Date\.now\(|document\.|window\./, file);
    assert.doesNotMatch(text, /hp[^\n;]*[<>]=?\s*0\.\d+/i, `floating-point HP comparison in ${file}`);
  }
});
