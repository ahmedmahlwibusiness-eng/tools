import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const core = await readFile(new URL('../assets/core.js', import.meta.url), 'utf8');
const styles = await readFile(new URL('../assets/premium-shell.css', import.meta.url), 'utf8');
const home = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const admin = await readFile(new URL('../admin.html', import.meta.url), 'utf8');

test('premium workspace navigation preserves permission-based tool visibility', () => {
  assert.ok(core.includes('function refreshPremiumSidebar()'));
  assert.ok(core.includes('allowedIds()'));
  assert.ok(core.includes('if(!loggedIn())'));
  assert.ok(core.includes('premiumNavSection(group.title,group.icon,items)'));
  assert.ok(core.includes("extra.admin"));
  assert.ok(core.includes("j.tools[t.id]===true") || core.includes("ids.indexOf(id)<0"));
  assert.ok(core.includes("premium-nav-expanded"));
  assert.ok(core.includes("premium-nav-open"));
  assert.ok(core.includes("premium-nav-expanded',premiumNavExpanded"));
  assert.ok(core.includes("assets/premium-shell.css?v=3"));
  assert.ok(styles.includes('.premium-sidebar'));
  assert.ok(styles.includes('.workspace-hero'));
  assert.ok(styles.includes('.workspace-search'));
  assert.ok(styles.includes('grid-template-columns:minmax(0,1fr) auto minmax(0,1fr)'));
  assert.ok(styles.includes('height:190px'));
  assert.ok(styles.includes('#chrome,.site-foot{\n width:100%!important'));
  assert.ok(styles.includes('margin-inline-start:0!important'));
  assert.ok(styles.includes('body.has-premium-sidebar'));
  assert.ok(styles.includes('@media(max-width:900px)'));
  assert.ok(styles.includes('.tool-group-grid'));
  assert.ok(styles.includes('.admin-shell'));
  assert.ok(admin.includes('assets/core.js'));
  assert.ok(home.includes('مركز قيادة الأعمال'));
  assert.ok(home.includes('id="tool-search-input"'));
});
