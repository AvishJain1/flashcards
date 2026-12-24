// Checks the offline cache list and the manifest against the files on disk.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const shell = [...read('sw.js').match(/SHELL = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

test('every cached file exists', () => {
  for (const f of shell) assert.ok(existsSync(new URL(f, root)), `${f} is missing`);
});

test('every script, style and font is cached for offline use', () => {
  for (const [dir, ext] of [['js', '.js'], ['css', '.css'], ['fonts', '.woff2']]) {
    for (const f of readdirSync(new URL(`${dir}/`, root))) {
      if (f.endsWith(ext)) assert.ok(shell.includes(`${dir}/${f}`), `${dir}/${f} is not cached`);
    }
  }
});

test('the manifest is installable', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.ok(m.name && m.short_name && m.start_url);
  assert.equal(m.display, 'standalone');
  for (const i of m.icons) assert.ok(existsSync(new URL(i.src, root)), `${i.src} is missing`);
});
