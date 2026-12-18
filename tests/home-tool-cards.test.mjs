import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const index = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const styles = await readFile(new URL('../assets/tools.css', import.meta.url), 'utf8');

test('employee homepage groups tools and supports responsive search', () => {
  assert.ok(index.includes('assets/tools.css?v=48'), 'homepage must request the updated stylesheet');
  assert.ok(index.includes('id="tool-search-input"'), 'homepage must expose the tool search field');
  assert.ok(styles.includes('main.wrap.tools-home>#tool-cards.tool-catalog'));
  assert.ok(styles.includes('.tool-group-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));min-width:0}'));
  assert.ok(styles.includes('.tool-search input:focus-visible'));
  assert.ok(styles.includes('width:min(1180px,calc(100% - 2rem))'));
});
