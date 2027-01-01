import { loadPyodide } from "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/pyodide.mjs";

const ASSET_VERSION = "9";
const PYODIDE_BASE = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/";
const PYTHON_SOURCE = new URL("./python/pdf_to_excel.py?v=" + ASSET_VERSION, import.meta.url);
const CAMELOT_SOURCE = new URL("./python/camelot_engine.py?v=" + ASSET_VERSION, import.meta.url);
const PDFPLUMBER_SOURCE = new URL("./python/pdfplumber_engine.py?v=" + ASSET_VERSION, import.meta.url);
const SMART_ENGINE_PARTS = [
  new URL("./python/pdf_smart_engine_v23_parts/part-00.b64?v=" + ASSET_VERSION, import.meta.url),
  new URL("./python/pdf_smart_engine_v23_parts/part-01a.b64?v=" + ASSET_VERSION, import.meta.url),
  new URL("./python/pdf_smart_engine_v23_parts/part-01b.b64?v=" + ASSET_VERSION, import.meta.url),
  new URL("./python/pdf_smart_engine_v23_parts/part-02.b64?v=" + ASSET_VERSION, import.meta.url),
  new URL("./python/pdf_smart_engine_v23_parts/part-03.b64?v=" + ASSET_VERSION, import.meta.url),
  new URL("./python/pdf_smart_engine_v23_parts/part-04.b64?v=" + ASSET_VERSION, import.meta.url),
  new URL("./python/pdf_smart_engine_v23_parts/part-05.b64?v=" + ASSET_VERSION, import.meta.url),
  new URL("./python/pdf_smart_engine_v23_parts/part-06.b64?v=" + ASSET_VERSION, import.meta.url),
  new URL("./python/pdf_smart_engine_v23_parts/part-07.b64?v=" + ASSET_VERSION, import.meta.url),
  new URL("./python/pdf_smart_engine_v23_parts/part-08.b64?v=" + ASSET_VERSION, import.meta.url),
  new URL("./python/pdf_smart_engine_v23_parts/part-09.b64?v=" + ASSET_VERSION, import.meta.url),
  new URL("./python/pdf_smart_engine_v23_parts/part-10.b64?v=" + ASSET_VERSION, import.meta.url),
  new URL("./python/pdf_smart_engine_v23_parts/part-11.b64?v=" + ASSET_VERSION, import.meta.url),
  new URL("./python/pdf_smart_engine_v23_parts/part-12.b64?v=" + ASSET_VERSION, import.meta.url),
  new URL("./python/pdf_smart_engine_v23_parts/part-13.b64?v=" + ASSET_VERSION, import.meta.url),
  new URL("./python/pdf_smart_engine_v23_parts/part-14.b64?v=" + ASSET_VERSION, import.meta.url),
  new URL("./python/pdf_smart_engine_v23_parts/part-15.b64?v=" + ASSET_VERSION, import.meta.url),
  new URL("./python/pdf_smart_engine_v23_parts/part-16.b64?v=" + ASSET_VERSION, import.meta.url)
];
const SMART_ENGINE_ARCHIVE_SIZE = 40859;
const SMART_ENGINE_ARCHIVE_SHA256 = "cf91da381f7696570ce53e55b2131ce9e429f73f5047d16b463e6db0d27dba29";
let smartEnginePromise = null;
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
        PDFPLUMBER_SOURCE,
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


async function ensureSmartEngine(pyodide, id) {
  if (!smartEnginePromise) {
    smartEnginePromise = (async () => {
      await ensurePdfPlumber(pyodide, id);
      report(id, "تحميل أجزاء حزمة محرك PDF الذكي v2.3…");
      const encodedParts = await Promise.all(SMART_ENGINE_PARTS.map(async (url) => {
        const response = await fetch(url, { cache: "no-cache" });
        if (!response.ok) throw new Error("تعذّر تحميل جزء من حزمة المحرك الذكي (HTTP " + response.status + ").");
        return (await response.text()).trim();
      }));
      const encoded = encodedParts.join("");
      if (encoded.length !== 54480) throw new Error("حزمة المحرك الذكي غير مكتملة (طول Base64 غير مطابق).");
      const binary = atob(encoded);
      const archiveBytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
      if (archiveBytes.byteLength !== SMART_ENGINE_ARCHIVE_SIZE) throw new Error("حجم حزمة المحرك الذكي غير مطابق.");
      const digest = await crypto.subtle.digest("SHA-256", archiveBytes);
      const digestHex = Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
      if (digestHex !== SMART_ENGINE_ARCHIVE_SHA256) throw new Error("فشل التحقق من سلامة حزمة المحرك الذكي.");
      const archivePath = "/tmp/pdf-smart-engine-v23.tar.gz";
      pyodide.FS.writeFile(archivePath, archiveBytes);
      try {
        await pyodide.runPythonAsync(`
import os, sys, tarfile
from pathlib import PurePosixPath
_archive_path = "/tmp/pdf-smart-engine-v23.tar.gz"
_target_root = "/app"
os.makedirs(_target_root, exist_ok=True)
with tarfile.open(_archive_path, "r:gz") as _archive:
    _members = _archive.getmembers()
    for _member in _members:
        _name = _member.name
        _parts = PurePosixPath(_name).parts
        if _name.startswith("/") or not _parts or _parts[0] != "pdf_to_excel_engine" or ".." in _parts or ":" in _parts[0]:
            raise ValueError("Unsafe path in PDF smart engine archive")
        if not (_member.isfile() or _member.isdir()):
            raise ValueError("Unsupported archive entry in PDF smart engine")
    _archive.extractall(path=_target_root, members=_members)
if _target_root not in sys.path:
    sys.path.insert(0, _target_root)
from pdf_to_excel_engine import WorkerBridge
_PDF_SMART_BRIDGE_V23 = WorkerBridge()
`);
      } finally {
        try { pyodide.FS.unlink(archivePath); } catch (_) {}
      }
      report(id, "محرك PDF الذكي v2.3 جاهز.");
    })().catch((error) => {
      smartEnginePromise = null;
      throw error;
    });
  }
  return smartEnginePromise;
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

    if (data.action === "smart-extract-pdf") {
      const payload = data.payload || {};
      if (!(payload.pdf instanceof ArrayBuffer)) throw new Error("لم تصل بيانات PDF إلى المحرك الذكي.");
      const pdfBytes = new Uint8Array(payload.pdf);
      if (!pdfBytes.length) throw new Error("ملف PDF فارغ.");
      if (pdfBytes.byteLength > 80 * 1024 * 1024) throw new Error("حجم PDF يتجاوز الحد المحلي لمحرك PDF الذكي (80 ميجابايت).");
      await ensureSmartEngine(pyodide, id);
      report(id, "تحليل بنية الصفحات واستخراج البيانات بالمحرك الذكي v2.3…");
      pyodide.globals.set("_SMART_PDF_BYTES", pdfBytes);
      pyodide.globals.set("_SMART_PDF_PROGRESS", (current, total, message) => {
        report(id, message || ("معالجة الصفحة " + current + " من " + total));
      });
      try {
        const resultJson = await pyodide.runPythonAsync(`
import json
_smart_result = _PDF_SMART_BRIDGE_V23.dispatch(
    "extract-pdf",
    {"pdf_bytes": bytes(_SMART_PDF_BYTES), "include_rows": True},
    on_progress=lambda current, total, message: _SMART_PDF_PROGRESS(current, total, message)
)
json.dumps(_smart_result, ensure_ascii=False)
`);
        self.postMessage({ id, kind: "result", result: JSON.parse(String(resultJson)) });
      } finally {
        pyodide.globals.delete("_SMART_PDF_BYTES");
        pyodide.globals.delete("_SMART_PDF_PROGRESS");
      }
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
      try {
        await ensureCamelot(pyodide, id);
        report(id, "تجربة Camelot 1.0.9 على الصفحات المتعثرة…");
        pyodide.FS.writeFile(INPUT_PDF_PATH, pdfBytes);
        const options = payload.options || {};
        const result = runJsonFunction(pyodide, "extract_camelot", {
          path: INPUT_PDF_PATH,
          pages: payload.pages || [],
          direction: options.dir || "auto"
        });
        self.postMessage({ id, kind: "result", result });
      } catch (camelotError) {
        report(id, "تعذّر تشغيل Camelot — جارٍ المتابعة تلقائياً عبر pdfplumber…");
        try {
          await ensurePdfPlumber(pyodide, id);
          pyodide.FS.writeFile(INPUT_PDF_PATH, pdfBytes);
          const options = payload.options || {};
          const fallbackResult = runJsonFunction(pyodide, "extract_pdfplumber", {
            path: INPUT_PDF_PATH,
            direction: options.dir || "auto"
          });
          fallbackResult.fallback = "pdfplumber";
          fallbackResult.notes = Array.isArray(fallbackResult.notes) ? fallbackResult.notes : [];
          fallbackResult.notes.push("تم التبديل تلقائياً من Camelot إلى pdfplumber بسبب تعذّر تشغيل Camelot.");
          self.postMessage({ id, kind: "result", result: fallbackResult });
        } catch (fallbackError) {
          throw new Error("تعذّر استخراج الجداول عبر Camelot وpdfplumber. تأكد من أن ملف PDF نصي وليس صورة ممسوحة ضوئياً.");
        }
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
