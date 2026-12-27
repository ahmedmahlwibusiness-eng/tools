import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const worker = await readFile(new URL('../worker/index.js', import.meta.url), 'utf8');
const chat = await readFile(new URL('../assets/chat.js', import.meta.url), 'utf8');
const core = await readFile(new URL('../assets/core.js', import.meta.url), 'utf8');
const chatCss = await readFile(new URL('../assets/chat.css', import.meta.url), 'utf8');
const toolsCss = await readFile(new URL('../assets/tools.css', import.meta.url), 'utf8');
const adminHtml = await readFile(new URL('../admin.html', import.meta.url), 'utf8');
const adminCompactCss = await readFile(new URL('../assets/admin-compact.css', import.meta.url), 'utf8');

test('only managers can assign chat group creation access to active employees', () => {
  assert.ok(worker.includes('const CHAT_GROUP_MANAGERS_KEY = "chat-group-managers-v1"'));
  assert.ok(worker.includes('async function chatCanManageGroups(env, identity)'));
  assert.ok(worker.includes('if (!isAdmin(auth.email, env, auth))'));
  assert.ok(worker.includes('user.role !== "user" || user.enabled !== true'));
  assert.ok(worker.includes('if (type === "group" && !(await chatCanManageGroups(env, auth)))'));
  assert.ok(chat.includes("state.groupAccess.canCreateGroups"));
  assert.ok(chat.includes("state.groupAccess.isManager"));
  assert.ok(chat.includes("request('/api/chat/group-permissions',{method:'PUT'"));
});

test('group access may be delegated to one employee and revoked by the manager', () => {
  assert.ok(worker.includes('return Array.isArray(settings && settings.usernames) && settings.usernames.includes(username)'));
  assert.ok(worker.includes('usernames, updatedAt: now'));
  assert.ok(chat.includes("const selected=new Set(Array.isArray(data.usernames)?data.usernames:[])"));
  assert.ok(chat.includes("map(input=>input.value)"));
  assert.ok(chat.includes("إدارة صلاحيات المجموعات متاحة للمدير فقط."));
});

test('the global communication shortcut matches header buttons while remaining visually distinct and labeled on mobile', () => {
  assert.ok(toolsCss.includes('min-height:2.55rem;padding:.48rem .78rem'));
  assert.ok(toolsCss.includes('background:color-mix(in srgb,var(--c2) 22%,var(--card))'));
  assert.ok(toolsCss.includes('.head-reminders>.btn-nav-communications .btn-label{display:inline-block}'));
  assert.ok(core.includes("text:'التواصل'"));
});

test('incoming messages expose per-conversation unread counts and clear them after reading', () => {
  assert.ok(worker.includes('unreadCount: !hasMessage || person.key === senderKey ? 0 : priorUnread + 1'));
  assert.ok(worker.includes('lastMessageSenderKey: hasMessage ? senderKey'));
  assert.ok(worker.includes('unreadCount: 0,'));
  assert.ok(worker.includes('totalUnread, conversations: visibleConversations'));
  assert.ok(chat.includes('conversation.unreadCount'));
  assert.ok(chat.includes('chat-total-unread'));
});

test('the global tools header checks for new chat messages and offers browser alerts', () => {
  assert.ok(core.includes("fetch(base+'/api/chat/conversations'"));
  assert.ok(core.includes('function alertChatInbox(fresh)'));
  assert.ok(core.includes('new Notification(title'));
  assert.ok(core.includes('function enableChatAlerts()'));
  assert.ok(core.includes('id:\'chat-header-unread\''));
  assert.ok(chat.includes('TG.enableChatAlerts'));
  assert.ok(chatCss.includes('.chat-total-unread{'));
  assert.ok(toolsCss.includes('.chat-header-unread{'));
});

test('authenticated presence shows online state inside conversations without a duplicate online-users list', () => {
  assert.ok(worker.includes('const ONLINE_PRESENCE_PREFIX = "online-presence:"'));
  assert.ok(worker.includes('const ONLINE_PRESENCE_TTL_SECONDS = 180'));
  assert.ok(worker.includes('const ONLINE_PRESENCE_ACTIVE_MS = 120000'));
  assert.ok(worker.includes('url.pathname === "/api/presence/heartbeat"'));
  assert.ok(worker.includes('url.pathname === "/api/presence/online"'));
  assert.ok(core.includes('function sendPresenceHeartbeat()'));
  assert.ok(core.includes("fetch(base+'/api/presence/heartbeat'"));
  assert.ok(core.includes('function startPresenceMonitor()'));
  assert.ok(core.includes("id:'online-users-toggle'"));
  assert.ok(worker.includes('url.pathname === "/api/presence/count"'));
  assert.ok(core.includes("fetch(base+'/api/presence/count'"));
  assert.ok(core.includes('function updateOnlineUserCount(value)'));
  assert.ok(core.includes('presenceRefreshTimer=setInterval(refreshOnlineCount,5000)'));
  assert.ok(core.includes("if($('#online-users-popover'))refreshOnlineUsers()"));
  assert.ok(!chat.includes('المستخدمون المتصلون الآن'));
  assert.ok(!chat.includes('renderOnlineUsers'));
  assert.ok(chat.includes('function refreshPresenceStatuses()'));
  assert.ok(chat.includes("badge.textContent=online?'متصل':'غير متصل'"));
  assert.ok(chat.includes('state.presencePoll=setInterval(refreshPresenceStatuses,10000)'));
  assert.ok(chatCss.includes('.chat-presence-badge.online{color:#15803d'));
  assert.ok(toolsCss.includes('.head-reminders>.btn-nav-online'));
  assert.ok(toolsCss.includes('.online-users-popover'));
});

test('individual member tool permissions use fixed square selectable tiles on desktop and mobile', () => {
  assert.ok(adminHtml.includes('grid-template-columns:repeat(auto-fill,104px)'));
  assert.ok(adminHtml.includes('grid-auto-rows:104px'));
  assert.ok(adminHtml.includes('width:104px;height:104px;min-height:104px;max-height:104px;min-width:104px'));
  assert.ok(adminHtml.includes('box-sizing:border-box'));
  assert.ok(!adminHtml.includes('grid-template-columns:repeat(2,minmax(0,1fr))'));
  assert.ok(adminHtml.includes('.directory-permission:has(input:checked)'));
});

 
test('internal staff tool permissions render as fixed square tiles on desktop and mobile', () => {
  assert.ok(adminHtml.includes('id="management-permissions-panel"'));
  assert.ok(adminCompactCss.includes('#management-permissions-panel .admin-default-list'));
  assert.ok(adminCompactCss.includes('grid-template-columns:repeat(auto-fill,104px)'));
  assert.ok(adminCompactCss.includes('grid-auto-rows:104px'));
  assert.ok(adminCompactCss.includes('#management-permissions-panel .admin-default-check'));
  assert.ok(adminCompactCss.includes('width:104px;'));
  assert.ok(adminCompactCss.includes('height:104px;'));
  assert.ok(adminCompactCss.includes('box-sizing:border-box'));
  assert.ok(adminCompactCss.includes('align-items:stretch'));
  assert.ok(adminCompactCss.includes('align-self:center'));
  assert.ok(adminHtml.includes('assets/admin-compact.css?v=4'));
});
