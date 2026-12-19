import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const index = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const styles = await readFile(new URL('../assets/tools.css', import.meta.url), 'utf8');
const core = await readFile(new URL('../assets/core.js', import.meta.url), 'utf8');

test('employee homepage groups tools and supports responsive search', () => {
  assert.ok(index.includes('assets/tools.css?v=49'), 'homepage must request the current base stylesheet');
  assert.ok(index.includes('assets/core.js?v=69'), 'homepage must request the current core script');
  assert.ok(index.includes('مساحة عملك المتكاملة'), 'homepage must show the enterprise command-center hero');
  assert.ok(index.includes('id="tool-search-input"'), 'homepage must expose the persistent tool search');
  assert.ok(index.includes('id="tool-cards"'), 'homepage must retain the permission-filtered tool catalogue mount');
  assert.ok(core.includes("search.addEventListener('input'"), 'search must filter the actual catalogue');
  assert.ok(styles.includes('.tool-group-grid'));
});
