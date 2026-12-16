import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const index = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const styles = await readFile(new URL('../assets/tools.css', import.meta.url), 'utf8');

test('employee homepage tool cards keep a square aspect ratio and do not stretch vertically', () => {
  assert.ok(index.includes('assets/tools.css?v=46'), 'homepage must request the updated stylesheet');
  assert.ok(styles.includes('main.wrap.tools-home>#tool-cards.tool-cards'), 'layout fix must target the employee homepage grid');
  assert.ok(styles.includes('align-content:start'));
  assert.ok(styles.includes('align-items:start'));
  assert.ok(styles.includes('grid-auto-rows:max-content'));
  assert.ok(styles.includes('main.wrap.tools-home>#tool-cards.tool-cards>.tool-card'));
  assert.ok(styles.includes('aspect-ratio:1 / 1'));
  assert.ok(styles.includes('align-self:start'));
  assert.ok(styles.includes('height:auto'));
  assert.ok(styles.includes('min-height:0'));
});
