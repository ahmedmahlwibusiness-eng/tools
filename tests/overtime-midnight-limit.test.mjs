import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

function extractFunction(source, name) {
  const marker = `function ${name}(`;
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, `missing ${name}`);
  const bodyStart = source.indexOf("{", start);
  let depth = 0;
  for (let i = bodyStart; i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}") {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`unclosed function ${name}`);
}

const client = await readFile(new URL("../assets/overtime.js", import.meta.url), "utf8");
const worker = await readFile(new URL("../worker/index.js", import.meta.url), "utf8");

for (const [label, source] of [["browser", client], ["worker", worker]]) {
  const splitSource = extractFunction(source, "splitOvernightMinutes");
  const limitSource = extractFunction(source, "dailyLimitExceeded");
  const helpers = new Function("const num = value => Number.isFinite(Number(value)) ? Number(value) : 0;\n" + splitSource + "\n" + limitSource + "\nreturn { splitOvernightMinutes, dailyLimitExceeded };")();

  test(`${label}: splits 20:30–01:30 across two calendar dates`, () => {
    const split = helpers.splitOvernightMinutes(1230, 1530, 0);
    assert.deepEqual(split, { firstDayMinutes: 210, nextDayMinutes: 90 });
    assert.equal(helpers.dailyLimitExceeded(split.firstDayMinutes / 60, split.nextDayMinutes / 60, 8, 12), false);
  });

  test(`${label}: still warns when 5 overtime hours fall on one date`, () => {
    const split = helpers.splitOvernightMinutes(1020, 1320, 0);
    assert.deepEqual(split, { firstDayMinutes: 300, nextDayMinutes: 0 });
    assert.equal(helpers.dailyLimitExceeded(split.firstDayMinutes / 60, split.nextDayMinutes / 60, 8, 12), true);
  });

  test(`${label}: deducts a break from an overnight shift only once`, () => {
    const split = helpers.splitOvernightMinutes(1230, 1530, 30);
    assert.deepEqual(split, { firstDayMinutes: 180, nextDayMinutes: 90 });
    assert.equal(split.firstDayMinutes + split.nextDayMinutes, 270);
    assert.equal(helpers.dailyLimitExceeded(split.firstDayMinutes / 60, split.nextDayMinutes / 60, 8, 12), false);
  });

  test(`${label}: still flags a genuinely excessive first day`, () => {
    const split = helpers.splitOvernightMinutes(900, 1650, 0);
    assert.deepEqual(split, { firstDayMinutes: 540, nextDayMinutes: 210 });
    assert.equal(helpers.dailyLimitExceeded(split.firstDayMinutes / 60, split.nextDayMinutes / 60, 8, 12), true);
  });
}
