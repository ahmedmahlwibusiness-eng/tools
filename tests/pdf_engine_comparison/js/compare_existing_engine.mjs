#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const require = createRequire(import.meta.url);
const PX = require(path.resolve("assets/engine-pdf.js"));

const EXPECTED = [
  { account: "100100", currency: "USD", debit: "1250.00", credit: "" },
  { account: "100200", currency: "YER", debit: "", credit: "175000.00" },
  { account: "100300", currency: "USD", debit: "", credit: "875.50" },
  { account: "100400", currency: "YER", debit: "528902.50", credit: "" },
  { account: "100500", currency: "USD", debit: "1308.22", credit: "" },
  { account: "100600", currency: "YER", debit: "", credit: "183150.00" },
];

function hasArabic(value) {
  return /[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/.test(value);
}

async function extractPages(filePath) {
  const bytes = new Uint8Array(await fs.readFile(filePath));
  const task = getDocument({ data: bytes, disableWorker: true, verbosity: 0 });
  const document = await task.promise;
  const pages = [];
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();
    const items = textContent.items
      .filter((item) => item.str && item.str.trim())
      .map((item) => {
        const matrix = item.transform;
        return {
          s: item.str,
          x: matrix[4],
          y: viewport.height - matrix[5],
          w: item.width,
          h: Math.abs(matrix[3]) || item.height || 10,
        };
      });
    pages.push({ items, scanned: items.length < 3 });
  }
  await document.destroy();
  return pages;
}

function buildLikeReader(pages) {
  const fixMode = "auto";
  const fixedPages = PX.prep(
    pages.map((page) => page.items),
    fixMode,
    pages.map((page) => page.scanned),
  );
  let latinCount = 0;
  let arabicCount = 0;
  for (const page of fixedPages) {
    for (const item of page) {
      const letters = item.s.match(/[A-Za-z\u0600-\u06ff]/g) || [];
      const arabic = item.s.match(/[\u0600-\u06ff]/g) || [];
      latinCount += letters.length;
      arabicCount += arabic.length;
    }
  }
  const rtl = latinCount ? arabicCount > latinCount * 0.4 : false;
  const built = PX.buildAll(
    fixedPages.map((items) => PX.lines(items)),
    { gap: 0.9, rtl, hdr: "once" },
  );
  return { built, rtl, latinCount, arabicCount };
}

function inspectBuilt(built, rtl) {
  const rows = [];
  for (const page of built) {
    for (const row of page.rows || []) {
      if (!row.some((cell) => String(cell || "").trim())) continue;
      rows.push(row.map((cell) => String(cell || "").trim()));
    }
  }
  const joined = rows.flat().join("\n");
  const ids = [...new Set(joined.match(/\b10010[0-9]\b|\b100[23456]00\b/g) || [])].sort();
  const amountCandidates = new Set(
    [...joined.matchAll(/(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}/g)]
      .map((match) => match[0].replace(/,/g, "")),
  );
  const foundAmounts = [...amountCandidates].filter((amount) =>
    EXPECTED.some((record) =>
      [record.debit, record.credit].includes(amount),
    ),
  ).sort();

  const actualByAccount = new Map();
  for (const row of rows) {
    const accountMatch = row.join(" ").match(/\b(100100|100200|100300|100400|100500|100600)\b/);
    if (!accountMatch) continue;
    const account = accountMatch[1];
    const currency = row[2] || "";
    const extractAmount = (cell) => {
      const match = String(cell || "").match(/(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}/);
      return match ? match[0].replace(/,/g, "") : "";
    };
    const debit = extractAmount(row[3]);
    const credit = extractAmount(row[4]);
    const amounts = [debit, credit].filter(Boolean);
    actualByAccount.set(account, { row, currency, debit, credit, amounts });
  }

  const expectedIds = EXPECTED.map((record) => record.account);
  const foundIds = [...actualByAccount.keys()].sort();
  const correctlyPlaced = [];
  const columnMismatches = {};
  for (const expected of EXPECTED) {
    const actual = actualByAccount.get(expected.account);
    if (
      actual &&
      actual.currency === expected.currency &&
      actual.debit === expected.debit &&
      actual.credit === expected.credit
    ) {
      correctlyPlaced.push(expected.account);
    } else {
      columnMismatches[expected.account] = {
        expected: {
          currency: expected.currency,
          debit: expected.debit,
          credit: expected.credit,
        },
        actual: actual
          ? {
              currency: actual.currency,
              debit: actual.debit,
              credit: actual.credit,
              row: actual.row,
            }
          : null,
      };
    }
  }
  return {
    rows,
    rtl,
    accountIdsFound: ids,
    accountIdsCount: ids.length,
    expectedAccountIdsCount: expectedIds.length,
    foundAmounts,
    amountsCount: foundAmounts.length,
    expectedAmountsCount: 6,
    correctlyPlacedRows: correctlyPlaced.length,
    expectedCorrectlyPlacedRows: EXPECTED.length,
    correctlyPlacedAccountIds: correctlyPlaced,
    columnMismatches,
    tableCount: built.reduce((total, page) => total + (page.tables || 0), 0),
    actualByAccount: Object.fromEntries(actualByAccount),
    expectedAccountIds: expectedIds,
    allAccountsFound: expectedIds.every((id) => foundIds.includes(id)),
    allAmountsInCorrectColumns: correctlyPlaced.length === EXPECTED.length,
  };
}

async function main() {
  const inputs = [
    {
      key: "ruled",
      file: "artifacts/synthetic-arabic-ledger.pdf",
    },
    {
      key: "borderless",
      file: "artifacts/synthetic-arabic-ledger-borderless.pdf",
    },
  ];
  const report = {
    extractor: "existing_pdfjs_engine",
    note: "Uses the repository's reader.js coordinate mapping and engine-pdf.js PX.prep/PX.lines/PX.buildAll path.",
    fixtures: {},
  };
  for (const input of inputs) {
    const pages = await extractPages(input.file);
    const built = buildLikeReader(pages);
    report.fixtures[input.key] = {
      pageCount: pages.length,
      ...inspectBuilt(built.built, built.rtl),
      latinCount: built.latinCount,
      arabicCount: built.arabicCount,
    };
  }
  const outputPath = "reports/pdfjs-engine-comparison.json";
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, JSON.stringify(report, null, 2), "utf8");
  console.log(JSON.stringify(report, null, 2));

  const failures = [];
  for (const [fixtureName, result] of Object.entries(report.fixtures)) {
    if (result.pageCount !== 2) failures.push(`${fixtureName}: expected 2 pages, got ${result.pageCount}`);
    if (result.accountIdsCount !== EXPECTED.length) {
      failures.push(`${fixtureName}: account IDs ${result.accountIdsCount}/${EXPECTED.length}`);
    }
    if (result.amountsCount !== 6) {
      failures.push(`${fixtureName}: amounts ${result.amountsCount}/6`);
    }
    if (!result.allAmountsInCorrectColumns) {
      failures.push(
        `${fixtureName}: correct account/currency/debit/credit rows ${result.correctlyPlacedRows}/${result.expectedCorrectlyPlacedRows}`,
      );
    }
  }
  if (failures.length) {
    console.error("PDF.js engine acceptance failed:\\n" + failures.map((failure) => "- " + failure).join("\\n"));
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exitCode = 1;
});
