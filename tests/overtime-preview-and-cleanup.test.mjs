import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const webOvertimeJs = await readFile(new URL('../assets/overtime.js', import.meta.url), 'utf8');
const overtimeHtml = await readFile(new URL('../overtime.html', import.meta.url), 'utf8');
const localApi = await readFile(new URL('../desktop/server/src/overtime-api.mjs', import.meta.url), 'utf8');
const simpleJs = await readFile(new URL('../desktop/client/public/overtime/overtime-simple.js', import.meta.url), 'utf8');

test('assets/overtime.js defines renderBatches exactly once and overtime.html uses bumped version', () => {
  const matches = webOvertimeJs.match(/function\s+renderBatches\s*\(/g) || [];
  assert.equal(matches.length, 1, 'duplicate renderBatches definition must be removed');
  assert.ok(overtimeHtml.includes('assets/overtime.js?v=7'));
});

test('desktop overtime API exposes read-only dry-run preview endpoint', () => {
  assert.ok(localApi.includes('path === "/api/v1/overtime/preview"'));
  assert.ok(localApi.includes('readOnly: true'));
  assert.ok(localApi.includes('calculateShift('));
  assert.ok(localApi.includes('summarizeSegments('));
  assert.ok(localApi.includes('estimatedAmount'));
  assert.ok(localApi.includes('warnings'));
});

test('desktop overtime quick-entry UI includes preview, copy-last-batch, and bulk-apply controls', () => {
  assert.ok(simpleJs.includes('preview-entry'));
  assert.ok(simpleJs.includes('/api/v1/overtime/preview'));
  assert.ok(simpleJs.includes('copy-last-batch'));
  assert.ok(simpleJs.includes('bulk-apply'));
  assert.ok(simpleJs.includes('معاينة الحساب والتحقق'));
  assert.ok(simpleJs.includes('نسخ من آخر دفعة'));
  assert.ok(simpleJs.includes('تطبيق جماعي'));
});
