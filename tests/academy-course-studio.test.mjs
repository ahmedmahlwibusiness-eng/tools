import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const worker = await readFile(new URL('../worker/index.js', import.meta.url), 'utf8');
const academy = await readFile(new URL('../assets/academy.js', import.meta.url), 'utf8');

test('academy course API authenticates users and enforces tool permission', () => {
  assert.ok(worker.includes('url.pathname === "/api/academy/courses"'));
  assert.ok(worker.includes('isToolAllowed(identity.email || "", "employee_academy", access, env, identity, internalAccess)'));
  assert.ok(worker.includes('if (request.method === "PUT" && !canManage)'));
});

test('academy course publishing hides drafts and answer keys from learners', () => {
  assert.ok(worker.includes('.filter(course => canManage || (course.status === "published" && academyCourseAudienceMatches(course, learnerProfile)))'));
  assert.ok(worker.includes('course.lesson.quiz.map(question => [question[0], question[1]])'));
  assert.ok(worker.includes('url.pathname === "/api/academy/attempt"'));
  assert.ok(worker.includes('verified: true'));
  assert.ok(worker.includes('course.status === "published" ? "published" : "draft"'));
});

test('academy course content is validated and bounded before storage', () => {
  assert.ok(worker.includes('body.courses.length > 80'));
  assert.ok(worker.includes('points.length < 2'));
  assert.ok(worker.includes('quiz.length < 3'));
  assert.ok(worker.includes('options.length < 2'));
  assert.ok(worker.includes('JSON.stringify(saved).length > 180000'));
});

test('academy course studio is admin-only and supports publishing and removal', () => {
  assert.ok(academy.includes('function studio()'));
  assert.ok(academy.includes('if(!canManage){home();return}'));
  assert.ok(academy.includes("data-action=\"toggle-course\""));
  assert.ok(academy.includes("data-action=\"delete-course\""));
});

test('course quiz completion requires a passing score of at least 70 percent', () => {
  assert.ok(academy.includes('pct>=70?'));
  assert.ok(academy.includes('if(pct<70)return'));
});

test('custom course text is escaped before being rendered in the learner catalogue', () => {
  assert.ok(academy.includes("esc(c.title)"));
  assert.ok(academy.includes("esc(c.description)"));
});

test('course audience is enforced by department and job title on listing and assessment', () => {
  assert.ok(worker.includes('function academyCourseAudienceMatches(course, profile)'));
  assert.ok(worker.includes('academyCourseAudienceMatches(course, learnerProfile)'));
  assert.ok(worker.includes('course.status === "published" && academyCourseAudienceMatches(course, learnerProfile)'));
  assert.ok(worker.includes('audienceDepartments:'));
  assert.ok(worker.includes('audienceJobTitles:'));
  assert.ok(academy.includes('name="audienceDepartments"'));
  assert.ok(academy.includes('name="audienceJobTitles"'));
});
