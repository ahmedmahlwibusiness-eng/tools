import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { TeamTaskStore, cleanAssistantScopes, hasAssistantScope, teamTaskDepartmentAllowed } from '../worker/index.js';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');

function memoryStorage() {
  const values = new Map();
  return {
    async get(key) { return values.get(key) ?? null; },
    async put(key, value) { values.set(key, structuredClone(value)); },
    async delete(key) { return values.delete(key); },
    async list({prefix = ''} = {}) {
      return new Map([...values.entries()].filter(([key]) => key.startsWith(prefix)).map(([k,v])=>[k,structuredClone(v)]));
    },
    async transaction(fn) { return fn(); }
  };
}
function store() {
  const storage = memoryStorage();
  const instance = new TeamTaskStore({storage}, {});
  return {instance, storage};
}
const actor = {key:'i:manager',displayName:'مدير القسم',username:'manager'};
const assignee = {key:'i:worker',displayName:'الموظف',username:'worker',department:'الحسابات',jobTitle:'محاسب'};

test('team task Durable Object validates required title and due date', () => {
  const {instance}=store();
  assert.throws(()=>instance.clean({title:'',dueDate:'2026-12-30'},actor,assignee),/عنوان التكليف مطلوب/);
  assert.throws(()=>instance.clean({title:'عمل',dueDate:'غير صالح'},actor,assignee),/تاريخ تسليم صحيح/);
});

test('team task records are created centrally and have an initial audit event', async () => {
  const {instance,storage}=store();
  const response=await instance.fetch(new Request('https://tasks/command',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command:'create',actor,assignee,data:{title:'إعداد تقرير',dueDate:'2026-12-30',department:'الحسابات'}})}));
  assert.equal(response.status,201);
  const {task}=await response.json();
  assert.match(task.id,/^task-/);
  assert.equal(task.status,'assigned');
  assert.equal(task.assignee.key,assignee.key);
  assert.equal(task.events[0].action,'created');
  assert.ok(await storage.get('task:'+task.id));
});

test('employee progress cannot exceed 100 and submission requires completion', async () => {
  const {instance}=store();
  const created=await instance.fetch(new Request('https://tasks/command',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command:'create',actor,assignee,data:{title:'إعداد تقرير',dueDate:'2026-12-30'}})}));
  const {task}=await created.json();
  const bad=await instance.fetch(new Request('https://tasks/command',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command:'update',id:task.id,actor:assignee,data:{progress:120}})}));
  assert.equal(bad.status,400);
  const pending=await instance.fetch(new Request('https://tasks/command',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command:'submit',id:task.id,actor:assignee})}));
  assert.equal(pending.status,400);
});

test('review requires a reason for returning and logs approval decisions', async () => {
  const {instance}=store();
  const call=async body=>instance.fetch(new Request('https://tasks/command',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}));
  const {task}=await (await call({command:'create',actor,assignee,data:{title:'إعداد تقرير',dueDate:'2026-12-30'}})).json();
  await call({command:'update',id:task.id,actor:assignee,data:{progress:100}});
  await call({command:'submit',id:task.id,actor:assignee});
  const invalid=await call({command:'review',id:task.id,actor,data:{decision:'return',note:''}});
  assert.equal(invalid.status,400);
  const approved=await call({command:'review',id:task.id,actor,data:{decision:'approve',note:'تمت المطابقة'}});
  const result=await approved.json();
  assert.equal(result.task.status,'approved');
  assert.equal(result.task.events.at(-1).action,'approved');
});

test('team task tool is separately permissioned and assistant scope is explicit', async () => {
  const worker=await read('../worker/index.js');
  const core=await read('../assets/core.js');
  const admin=await read('../assets/admin.js');
  const page=await read('../team-tasks.html');
  assert.ok(worker.includes('"team_tasks"'));
  assert.ok(worker.includes('manage_team_tasks'));
  assert.ok(worker.includes('/api/team-tasks'));
  assert.ok(worker.includes('TEAM_TASK_STORE'));
  assert.ok(core.includes("id:'team_tasks'"));
  assert.ok(page.includes('إدارة التكليفات المشتركة'));
});

test('team task assistant delegation does not grant a manager scope to other roles', () => {
  assert.deepEqual(cleanAssistantScopes(['manage_team_tasks','manage_team_tasks','other']),['manage_team_tasks']);
  assert.equal(hasAssistantScope({internal:true,role:'assistant',assistantScopes:['manage_team_tasks']},'manage_team_tasks'),true);
  assert.equal(hasAssistantScope({internal:true,role:'user',assistantScopes:['manage_team_tasks']},'manage_team_tasks'),false);
});

test('closing a task preserves its record and audit trail instead of hard deleting it', async () => {
  const {instance,storage}=store();
  const create=await instance.fetch(new Request('https://tasks/command',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command:'create',actor,assignee,data:{title:'مراجعة عهدة',dueDate:'2026-12-30'}})}));
  const {task}=await create.json();
  const closed=await instance.fetch(new Request('https://tasks/command',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command:'delete',id:task.id,actor})}));
  assert.equal(closed.status,200);
  const stored=await storage.get('task:'+task.id);
  assert.equal(stored.status,'cancelled');
  assert.equal(stored.events.at(-1).action,'cancelled');
  assert.ok(stored.deletedAt);
});

test('team task page includes overdue monitoring and department reporting exports', async () => {
  const page=await read('../team-tasks.html');
  const script=await read('../assets/team-tasks.js');
  assert.ok(page.includes('tt-overdue-alert'));
  assert.ok(page.includes('tt-report-rows'));
  assert.ok(page.includes('tt-export-report'));
  assert.ok(script.includes('function isOverdue'));
  assert.ok(script.includes('function renderReports'));
  assert.ok(script.includes('function exportReport'));
  assert.ok(script.includes('due_soon'));
});

test('assistant task manager scope is restricted to the exact assigned department', () => {
  assert.equal(teamTaskDepartmentAllowed({department:'الحسابات'}, 'الحسابات'), true);
  assert.equal(teamTaskDepartmentAllowed({department:' الحسابات '}, 'الحسابات'), true);
  assert.equal(teamTaskDepartmentAllowed({department:'المخازن'}, 'الحسابات'), false);
  assert.equal(teamTaskDepartmentAllowed({department:'الحسابات'}, ''), false);
  assert.equal(teamTaskDepartmentAllowed({department:''}, 'الحسابات'), false);
});
test('team task reports support employee and delivery-date period filters', async () => {
  const page=await read('../team-tasks.html');
  const script=await read('../assets/team-tasks.js');
  assert.ok(page.includes('tt-report-from'));
  assert.ok(page.includes('tt-report-to'));
  assert.ok(page.includes('tt-employee-report-rows'));
  assert.ok(script.includes('function reportTasks'));
  assert.ok(script.includes('tt-employee-report-rows'));
});
