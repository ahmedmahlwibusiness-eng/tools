# Opening-balance reconciliation v9.4 integration

## Scope and isolation

This integration replaces only the opening-balances UI/engine path on `reconcile.html`.
The daily-movement matcher (`assets/engine-recon.js` and its associated workflow) is not changed.

The legacy opening UI remains in the repository for rollback, but `assets/tools-opening-v94.js` registers the v9.4 interface before `assets/tools.js` initializes the page. The v9.4 bridge and worker are independent assets.

## Runtime flow

1. The browser reads the selected workbooks with FileReader. XLS/XLSM/CSV inputs are normalized in memory to XLSX with the existing SheetJS library. Original filenames are retained for report traceability.
2. File bytes are transferred to a Web Worker. They are not posted to an application endpoint.
3. The worker starts Pyodide and installs openpyxl, then loads the versioned v9.4 Python source bundle from `assets/python/`.
4. The worker invokes the v9.4 browser adapter, which calls the native `run_pipeline`, writes the XLSX report, and returns the comparison result plus workbook bytes.
5. The bridge checks XLSX ZIP structure, byte count, and workbook metadata before making a download link available.
6. Human review decisions are passed back to the same Python worker. The adapter regenerates the report after a review decision.

Pyodide and openpyxl are downloaded from their public package/CDN hosts on first use. User workbook contents remain in the browser's local worker memory; they are not uploaded to the application's web server.

## Output contract

The exported workbook is produced by the v9.4 engine and must retain:
- Five sheets: لوحة المعلومات, ملخص, بيانات الملفات, الفارق, الخلاصة.
- Three charts and four filter validations in the embedded dashboard.
- Per-currency totals; no cross-currency summation or implicit conversion.

The worker refuses to deliver a report if the pipeline reports incomplete coverage or if the workbook metadata does not meet the above contract.

## Manual review

The UI presents candidate choices for a single-record review item. It does not offer single-candidate approval for grouped review items; those remain explicitly marked for collective/manual resolution. Selecting a candidate sends its record UID and match ID to Python, which applies the review and rebuilds the report.

## Local checks

From the repository root:

```bash
node --check assets/opening-reconciler-v94-worker.js
node --check assets/opening-reconciler-v94-bridge.js
node --check assets/tools-opening-v94.js
node --test tests/opening-reconciler-v94-bridge.test.mjs tests/opening-reconciler-v94-bundle.test.mjs
python -m pip install openpyxl==3.1.5
python -m unittest discover -s tests -p 'test_opening_reconciler_v94_app.py'
```

The bundle test reconstructs and decompresses the exact worker payload. The Python integration test exercises two separate file groups, checks original filename traceability, verifies the generated Excel workbook, and exercises review approval/re-export.

## Rollback

To roll back the opening-balance UI, remove the two v9.4 script tags from `reconcile.html` or revert the integration PR. The legacy opening UI remains in `assets/tools-opening.js` and the existing daily-movement matcher is not affected.

## Release gate

This branch is not production-published. Before merging to `main`, perform a real browser test with the supported browsers and two real, distinct opening-balance exports. Check first-run Pyodide loading, multiple file selection on both sides, review decisions, workbook download/opening in Excel, and the per-currency dashboard. The automated tests do not substitute for that browser acceptance test.
