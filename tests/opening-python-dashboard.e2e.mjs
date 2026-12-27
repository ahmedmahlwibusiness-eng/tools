import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createHash } from "node:crypto";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mime = {
  ".html":"text/html; charset=utf-8",
  ".js":"text/javascript; charset=utf-8",
  ".py":"text/plain; charset=utf-8",
  ".css":"text/css; charset=utf-8",
  ".json":"application/json",
  ".wasm":"application/wasm",
  ".data":"application/octet-stream"
};
const server = http.createServer(async (req,res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url,"http://127.0.0.1").pathname);
    const file = path.resolve(root,"."+pathname);
    if (!file.startsWith(root + path.sep)) {
      res.writeHead(403).end("forbidden");
      return;
    }
    const data = await fs.readFile(file);
    res.writeHead(200,{
      "Content-Type":mime[path.extname(file)]||"application/octet-stream",
      "Cache-Control":"no-store"
    });
    res.end(data);
  } catch {
    res.writeHead(404).end("not found");
  }
});
await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
const address = server.address();
const browser = await chromium.launch({headless:true});
const context = await browser.newContext({acceptDownloads:true});
try {
  const page = await context.newPage();
  page.setDefaultTimeout(240000);
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto(
    "http://127.0.0.1:"+address.port+"/tests/fixtures/opening-python-dashboard.html",
    {waitUntil:"domcontentloaded"}
  );
  const summary = await page.evaluate(async()=>await window.runDashboardTest());
  const link = page.locator('[data-tg-excel-download]');
  await link.waitFor({state:"visible"});
  const linkInfo = await link.evaluate(a=>({name:a.download,text:a.textContent,href:!!a.href}));
  assert.equal(summary.ok,true);
  assert.equal(summary.matcher.matched,1);
  assert.equal(summary.matcher.results,1);
  assert.equal(summary.matcher.matchRate,100);
  assert.equal(summary.charts,3);
  assert.equal(summary.validations,4);
  assert.ok(summary.formulas>1000);
  assert.equal(summary.activeSheet,"لوحة المعلومات");
  assert.equal(summary.oldRows,1);
  assert.equal(summary.newRows,6);
  assert.equal(summary.summaryRows,1);
  assert.deepEqual(summary.regionRows,{ "كشف_مقارنة_الحسابات":6 });
  assert.deepEqual(summary.sourceSheetNames,{ "كشف_مقارنة_الحسابات":"ملف كشف_مقارنة_الحسابات" });
  assert.ok(summary.sheets>=13);
  assert.ok(linkInfo.href);
  assert.match(linkInfo.name,/v6\.xlsx$/);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    link.click()
  ]);
  assert.match(download.suggestedFilename(),/v6\.xlsx$/);
  const downloadPath = await download.path();
  const downloadBytes = await fs.readFile(downloadPath);
  const downloadStat = await fs.stat(downloadPath);
  assert.ok(downloadStat.size>10000);
  assert.equal(downloadBytes.subarray(0,4).toString("hex"),"504b0304");
  assert.ok(downloadBytes.lastIndexOf(Buffer.from("504b0506","hex"))>=Math.max(0,downloadBytes.length-65557));
  assert.equal(downloadBytes.length,summary.bytes);
  assert.equal(createHash("sha256").update(downloadBytes).digest("hex"),summary.sha256);
  assert.ok(summary.packageEntries>=20);
  assert.deepEqual(errors,[]);
  const result = {summary,linkInfo,download:{name:download.suggestedFilename(),size:downloadStat.size,sha256:createHash("sha256").update(downloadBytes).digest("hex")},errors};
  process.stdout.write(JSON.stringify(result,null,2)+"\n");
} finally {
  await context.close();
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
