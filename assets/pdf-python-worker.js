import { loadPyodide } from "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/pyodide.mjs";

const PYODIDE_BASE = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/";
const PYTHON_SOURCE = new URL("./python/pdf_to_excel.py", import.meta.url);
const CAMELOT_SOURCE = new URL("./python/camelot_engine.py", import.meta.url);
const OUTPUT_PATH = "/tmp/pdf-to-excel-local.xlsx";
const INPUT_PDF_PATH = "/tmp/pdf-to-excel-input.pdf";
let pyodidePromise = null;
let pdfPlumberPromise = null;
let camelotPromise = null;
let camelotFailure = null;

function report(id, message) {
  self.postMessage({ id, kind: "progress", message });
}

async function getPython(id) {
  if (!pyodidePromise) {
    pyodidePromise = (async () => {
      report(id, "تحميل بيئة Python داخل المتصفح لأول مرة…");
      const pyodide = await loadPyodide({ indexURL: PYODIDE_BASE });
      report(id, "تجهيز مكتبة إنشاء Excel…");
      await pyodide.loadPackage("micropip");
      const micropip = pyodide.pyimport("micropip");
      try {
        await micropip.install("openpyxl==3.1.5");
      } finally {
        micropip.destroy();
      }
      report(id, "تحميل محرك المعالجة المحلي…");
      const response = await fetch(PYTHON_SOURCE, { cache: "no-cache" });
      if (!response.ok) {
        throw new Error("تعذّر تحميل ملف محرك Python من الموقع (" + response.status + ").");
      }
      const source = await response.text();
      await pyodide.runPythonAsync(source);
      report(id, "محرك Python جاهز.");
      return pyodide;
    })().catch((error) => {
      pyodidePromise = null;
      throw error;
    });
  }
  return pyodidePromise;
}

function runJsonFunction(pyodide, functionName, payload) {
  pyodide.globals.set("_pdf_payload_json", JSON.stringify(payload));
  try {
    const result = pyodide.runPython(
      "json.dumps(" + functionName + "(json.loads(_pdf_payload_json)), ensure_ascii=False)"
    );
    return JSON.parse(result);
  } finally {
    pyodide.globals.delete("_pdf_payload_json");
  }
}

async function ensurePdfPlumber(pyodide, id) {
  if (!pdfPlumberPromise) {
    pdfPlumberPromise = (async () => {
      report(id, "تحميل مكتبة pdfminer.six وpdfplumber لأول مرة…");
      await pyodide.runPythonAsync(
        "import micropip\n" +
        "await micropip.install('pdfminer.six==20260107')\n" +
        "await micropip.install('pdfplumber==0.11.11', deps=False)\n" +
        "await micropip.install('python-bidi==0.4.2')"
      );
      report(id, "تجهيز قارئ الجداول Python داخل المتصفح…");
      const response = await fetch(
        new URL("./python/pdfplumber_engine.py", import.meta.url),
        { cache: "no-cache" }
      );
      if (!response.ok) {
        throw new Error("تعذّر تحميل محرك pdfplumber من الموقع (" + response.status + ").");
      }
      await pyodide.runPythonAsync(await response.text());
      await pyodide.runPythonAsync("import pdfplumber; import pdfminer");
      report(id, "أصبح محرك pdfplumber جاهزاً.");
    })().catch((error) => {
      pdfPlumberPromise = null;
      throw error;
    });
  }
  return pdfPlumberPromise;
}


async function ensureCamelot(pyodide, id) {
  if (camelotFailure) throw new Error(camelotFailure);
  if (!camelotPromise) {
    camelotPromise = (async () => {
      report(id, "تجهيز حزم Camelot المحلية لأول مرة…");
      // Only use the browser-built OpenCV/Pandas packages and text parsers.
      // PDFium, neural ML and Camelot OCR extras are intentionally not installed.
      await pyodide.loadPackage(["opencv-python", "pandas"]);
      await pyodide.runPythonAsync(
        "import micropip\n" +
        "await micropip.install('chardet==5.2.0')\n" +
        "await micropip.install('pypdf==5.9.0')\n" +
        "await micropip.install('tabulate==0.9.0')\n" +
        "await micropip.install('camelot-py==1.0.9', deps=False)"
      );
      const response = await fetch(CAMELOT_SOURCE, { cache: "no-cache" });
      if (!response.ok) {
        throw new Error("تعذّر تحميل محرك Camelot من الموقع (" + response.status + ").");
      }
      await pyodide.runPythonAsync(await response.text());
      await pyodide.runPythonAsync("import camelot, pdfminer, pypdf, cv2, pandas, tabulate");
      const version = pyodide.runPython("camelot.__version__");
      report(id, "أصبح Camelot " + version + " جاهزاً للمقارنة.");
    })().catch((error) => {
      camelotPromise = null;
      camelotFailure = String(error && error.message ? error.message : error).slice(0, 400);
      throw new Error(camelotFailure);
    });
  }
  return camelotPromise;
}

async function handleMessage(event) {
  const data = event.data || {};
  const id = data.id;
  try {
    const pyodide = await getPython(id);
    if (data.action === "init") {
      self.postMessage({ id, kind: "result", result: { ready: true, runtime: "Pyodide 314.0.8" } });
      return;
    }
    if (data.action === "extract-pdf") {
      await ensurePdfPlumber(pyodide, id);
      const payload = data.payload || {};
      if (!(payload.pdf instanceof ArrayBuffer)) {
        throw new Error("لم تصل بيانات ملف PDF إلى محرك Python.");
      }
      const pdfBytes = new Uint8Array(payload.pdf);
      if (!pdfBytes.length) throw new Error("ملف PDF فارغ.");
      if (pdfBytes.byteLength > 80 * 1024 * 1024) {
        throw new Error("حجم PDF يتجاوز الحد المحلي لمحرك pdfplumber (80 ميجابايت).");
      }
      report(id, "قراءة بنية PDF واستخراج الجداول بواسطة pdfplumber…");
      try {
        pyodide.FS.writeFile(INPUT_PDF_PATH, pdfBytes);
        const options = payload.options || {};
        const result = runJsonFunction(pyodide, "extract_pdfplumber", {
          path: INPUT_PDF_PATH,
          direction: options.dir || "auto"
        });
        self.postMessage({ id, kind: "result", result });
      } finally {
        try { pyodide.FS.unlink(INPUT_PDF_PATH); } catch (_) {}
      }
      return;
    }

    if (data.action === "extract-camelot") {
      const payload = data.payload || {};
      if (!(payload.pdf instanceof ArrayBuffer)) {
        throw new Error("لم تصل بيانات PDF إلى محرك Camelot.");
      }
      const pdfBytes = new Uint8Array(payload.pdf);
      if (!pdfBytes.length) throw new Error("ملف PDF فارغ.");
      if (pdfBytes.byteLength > 80 * 1024 * 1024) {
        throw new Error("حجم PDF يتجاوز الحد المحلي لمحرك Camelot (80 ميجابايت).");
      }
      await ensureCamelot(pyodide, id);
      report(id, "تجربة Camelot 1.0.9 على الصفحات المتعثرة…");
      try {
        pyodide.FS.writeFile(INPUT_PDF_PATH, pdfBytes);
        const options = payload.options || {};
        const result = runJsonFunction(pyodide, "extract_camelot", {
          path: INPUT_PDF_PATH,
          pages: payload.pages || [],
          direction: options.dir || "auto"
        });
        self.postMessage({ id, kind: "result", result });
      } finally {
        try { pyodide.FS.unlink(INPUT_PDF_PATH); } catch (_) {}
      }
      return;
    }
    if (data.action === "process") {
      report(id, "تجميع الصفوف ومعالجة البيانات بواسطة Python…");
      const result = runJsonFunction(pyodide, "process_pages", data.payload || {});
      self.postMessage({ id, kind: "result", result });
      return;
    }
    if (data.action === "currency") {
      report(id, "تحديد عملة كل صفحة وربطها بصفوفها بواسطة Python محلي…");
      const result = runJsonFunction(pyodide, "assign_page_currencies", data.payload || {});
      self.postMessage({ id, kind: "result", result });
      return;
    }
    if (data.action === "prepare") {
      report(id, "فحص القيم والتواريخ بواسطة Python داخل المتصفح…");
      const result = runJsonFunction(pyodide, "prepare_sheets", data.payload || {});
      self.postMessage({ id, kind: "result", result });
      return;
    }
    if (data.action === "export") {
      report(id, "إنشاء ملف Excel بواسطة Python وopenpyxl…");
      try {
        pyodide.FS.unlink(OUTPUT_PATH);
      } catch (_) {}
      pyodide.globals.set("_pdf_export_json", JSON.stringify(data.payload || {}));
      try {
        pyodide.runPython(
          "write_xlsx(json.loads(_pdf_export_json), " + JSON.stringify(OUTPUT_PATH) + ")"
        );
      } finally {
        pyodide.globals.delete("_pdf_export_json");
      }
      const output = pyodide.FS.readFile(OUTPUT_PATH);
      const buffer = output.slice().buffer;
      pyodide.FS.unlink(OUTPUT_PATH);
      self.postMessage(
        { id, kind: "result", buffer },
        [buffer]
      );
      return;
    }
    throw new Error("عملية Python غير معروفة.");
  } catch (error) {
    self.postMessage({
      id,
      kind: "error",
      error: String(error && error.message ? error.message : error).slice(0, 1200)
    });
  }
}

self.addEventListener("message", handleMessage);
