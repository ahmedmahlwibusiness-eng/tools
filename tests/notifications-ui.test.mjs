import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const core=await readFile(new URL('../assets/core.js',import.meta.url),'utf8');
const widget=await readFile(new URL('../assets/notifications.js',import.meta.url),'utf8');
const css=await readFile(new URL('../assets/tools.css',import.meta.url),'utf8');
const budgetCss=await readFile(new URL('../assets/budget.css',import.meta.url),'utf8');
const budget=await readFile(new URL('../assets/budget.js',import.meta.url),'utf8');
const budgetHtml=await readFile(new URL('../budget.html',import.meta.url),'utf8');
const worker=await readFile(new URL('../worker/index.js',import.meta.url),'utf8');

test('signed-in tools header provides a notification bell and loads the shared widget',()=>{
  assert.match(core,/id:'app-notifications-toggle'/);
  assert.match(core,/app-notification-badge/);
  assert.match(core,/loadNotificationsWidget\(\)/);
  assert.match(core,/notifications\.js\?v=3/);
  assert.match(core,/budget-reports\.html/);
  assert.match(css,/\.app-notifications-panel/);
  assert.match(css,/\.app-notification-badge/);
  assert.match(css,/body>#app-notifications-panel\.app-notifications-panel/);
  assert.match(css,/position:fixed!important/);
  assert.match(css,/overflow-y:auto/);
});

test('notification inbox displays unread counts, source labels and direct screen navigation',()=>{
  assert.match(widget,/\/api\/notifications/);
  assert.match(widget,/unreadCount/);
  assert.match(widget,/item\.sourceLabel/);
  assert.match(widget,/safeUrl\(item\.url\)/);
  assert.match(widget,/فتح الشاشة/);
  assert.match(widget,/تحديد الكل كمقروء/);
  assert.match(widget,/setInterval/);
  assert.match(widget,/function render\(\)\{\s*updateBadge\(\);\s*if\(!panel\)return;/,'unread badge updates while the panel is closed');
  assert.match(widget,/},5000\);/,'notification badge polls at the same five-second cadence as online users');
  assert.match(widget,/visibilitychange/,'notifications refresh immediately when the page becomes visible');
  assert.match(widget,/function positionPanel/);
  assert.match(widget,/getBoundingClientRect\(\)/);
  assert.match(widget,/viewportWidth-panelWidth-8/);
  assert.match(widget,/D\.body\.appendChild\(panel\)/);
  assert.match(widget,/window\.addEventListener\('resize',positionPanel\)/);
});

test('approval notifications navigate directly to the budget or variance screen',()=>{
  assert.match(budget,/params\.get\('budgetId'\)/);
  assert.match(budget,/params\.get\('section'\)==='variance'/);
  assert.match(budget,/openBudget\(requestedBudget\)/);
  assert.match(budgetHtml,/budget-reports-cta/);
  assert.match(budgetHtml,/مركز تقارير الميزانية/);
  assert.match(budgetCss,/\.budget-reports-cta/);
});

test('Worker routes notifications by account key and supports mark-read actions',()=>{
  assert.match(worker,/APP_NOTIFICATION_PREFIX/);
  assert.match(worker,/sha256Hex\(actor\.key\)/);
  assert.match(worker,/appNotificationRoute/);
  assert.match(worker,/read-all/);
  assert.match(worker,/appendAppNotification/);
  assert.match(worker,/notifyBudgetApprovers/);
  assert.match(worker,/budget_variance_submitted/);
});
