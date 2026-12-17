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
const clientHelpers = new Function(
  extractFunction(client, "overlapsNightWindow") + "\n" +
  extractFunction(client, "classifyWorkday") +
  "\nreturn { classifyWorkday };"
)();
const workerHelpers = new Function(
  extractFunction(worker, "classifyOvertimeType") +
  "\nreturn { classifyOvertimeType };"
)();
for (const [source, classify] of [
  ["browser", (date, start, end, special, label) => clientHelpers.classifyWorkday(date, start, end, special, label).type],
  ["worker", (date, start, end, special) => workerHelpers.classifyOvertimeType(date, start, end, special)]
]) {
  test(`${source}: ordinary weekday is automatic`, () => {
    assert.equal(classify("2026-12-17", "09:00", "12:00", false, ""), "ordinary");
  });
  test(`${source}: Friday is automatically classified as weekly rest`, () => {
    assert.equal(classify("2026-12-18", "09:00", "12:00", false, ""), "rest");
  });
  test(`${source}: work overlapping 20:00–05:00 is automatically night work`, () => {
    assert.equal(classify("2026-12-17", "21:30", "02:00", false, ""), "night");
  });
  test(`${source}: a marked special day overrides weekday and night classification`, () => {
    assert.equal(classify("2026-12-18", "21:30", "02:00", true, "جرد سنوي"), "holiday");
  });
}
