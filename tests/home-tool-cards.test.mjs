import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { readFile } from 'node:fs/promises';

const index = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const styles = await readFile(new URL('../assets/tools.css', import.meta.url), 'utf8');
const core = await readFile(new URL('../assets/core.js', import.meta.url), 'utf8');
const toolsClient = await readFile(new URL('../assets/tools.js', import.meta.url), 'utf8');

test('shared core exports the selector-all helper used by PDF, OCR and reconciliation bootstrapping', () => {
  assert.match(core, /window\.TG=\{[^}]*\$\$:\$\$/);
  assert.match(toolsClient, /G\.\$\$\('\.tgt\[data-tool\]'\)/);
});

test('employee homepage groups tools and supports responsive search', () => {
  assert.match(index,/assets\/tools\.css\?v=\d+/, 'homepage must request a versioned base stylesheet');
  assert.match(index,/assets\/core\.js\?v=\d+/, 'homepage must request a versioned core script');
  assert.ok(index.includes('مساحة عملك المتكاملة'), 'homepage must show the enterprise command-center hero');
  assert.ok(index.includes('id="tool-search-input"'), 'homepage must expose the persistent tool search');
  assert.ok(index.includes('id="tool-cards"'), 'homepage must retain the complete tool catalogue mount');
  assert.ok(core.includes("search.addEventListener('input'"), 'search must filter the actual catalogue');
  assert.ok(styles.includes('.tool-group-grid'));
});


test('all tools remain visible while access stays permission-gated and beta previews are labeled', () => {
  assert.ok(core.includes("TOOLS.forEach(function(t){\n    var granted=ids.indexOf(t.id)>=0;"));
  assert.ok(core.includes("accessible:granted||t.previewOnly===true,beta:t.beta===true"));
  assert.ok(core.includes("tool-card tool-card-locked"));
  assert.ok(core.includes("u:'overtime-beta.html'"));
  assert.ok(core.includes("beta:true,previewOnly:true"));
  assert.ok(existsSync(new URL('../overtime-beta.html', import.meta.url)));
  const preview = readFileSync(new URL('../overtime-beta.html', import.meta.url), 'utf8');
  assert.ok(preview.includes('هذه معاينة مرئية'));
  assert.ok(preview.includes('بيانات توضيحية مصطنعة'));
  assert.ok(preview.includes('data-tab="approval"'));
  assert.ok(preview.includes('data-tab="report"'));
  const previewScript = readFileSync(new URL('../assets/overtime-beta-preview.js', import.meta.url), 'utf8');
  assert.ok(previewScript.includes("activate('overview',false)"));
  assert.ok(!previewScript.includes('fetch('), 'the preview must not call the live API');
});

test('catalog tool ids, category membership and routes stay consistent', () => {
  const catalogMatch = core.match(/var TOOLS=\[([\s\S]*?)\];/);
  const groupsMatch = core.match(/var TOOL_GROUPS=\[([\s\S]*?)\n\];/);
  const toolPageMatch = core.match(/var isToolPage=\[([^\]]+)\]\.indexOf\(here\)>=0;/);

  assert.ok(catalogMatch, 'the central tool catalog must exist');
  assert.ok(groupsMatch, 'the central tool groups must exist');
  assert.ok(toolPageMatch, 'the shared header must define its tool-page routes');

  const tools = [...catalogMatch[1].matchAll(/\{id:'([^']+)',t:'[^']*',u:'([^']+)'/g)]
    .map((match) => ({ id: match[1], url: match[2] }));
  const toolIds = tools.map((tool) => tool.id);
  assert.ok(tools.length > 0, 'the catalog must contain tool entries');
  assert.equal(new Set(toolIds).size, toolIds.length, 'catalog tool ids must be unique');

  const groupedIds = [...groupsMatch[1].matchAll(/ids:\[([^\]]+)\]/g)]
    .flatMap((match) => [...match[1].matchAll(/'([^']+)'/g)].map((item) => item[1]));
  assert.equal(new Set(groupedIds).size, groupedIds.length, 'each tool must belong to one category only');
  assert.deepEqual([...groupedIds].sort(), [...toolIds, 'budget'].sort(),
    'categories must contain every catalog tool plus the separately permission-gated budget');

  for (const tool of tools) {
    const route = tool.url.split(/[?#]/, 1)[0];
    assert.ok(existsSync(new URL('../' + route, import.meta.url)),
      'catalog tool route does not exist: ' + tool.id + ' -> ' + route);
  }
  assert.ok(existsSync(new URL('../budget.html', import.meta.url)),
    'the separately permission-gated budget page must exist');

  const returnRoutes = [...toolPageMatch[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
  for (const tool of tools) {
    const route = tool.url.split(/[?#]/, 1)[0];
    assert.ok(returnRoutes.includes(route), 'tool page is missing the shared return-to-tools link: ' + route);
  }
  assert.ok(returnRoutes.includes('budget.html'),
    'the budget page must expose the shared return-to-tools link');
});


test('all root HTML pages reference existing local files and navigation targets', () => {
  const rootUrl = new URL('../', import.meta.url);
  const pages = readdirSync(rootUrl, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.html'))
    .map((entry) => entry.name);

  assert.ok(pages.length > 0, 'the application must contain HTML pages');
  for (const page of pages) {
    const source = readFileSync(new URL('../' + page, import.meta.url), 'utf8');
    const references = [...source.matchAll(/\b(?:href|src|action)=["']([^"']+)["']/gi)]
      .map((match) => match[1].trim());

    for (const reference of references) {
      if (!reference || /^(?:https?:|\/\/|mailto:|tel:|data:|blob:|javascript:|#)/i.test(reference)) {
        continue;
      }
      let local = reference.split(/[?#]/, 1)[0];
      if (!local || local === '.' || local === './') local = 'index.html';
      else if (local.startsWith('/tools/')) local = local.slice('/tools/'.length);
      else local = local.replace(/^\/+/, '');
      const target = path.posix.normalize(local);
      assert.ok(
        !target.startsWith('../') && existsSync(new URL('../' + target, import.meta.url)),
        'missing local reference in ' + page + ': ' + reference
      );
    }
  }
});
