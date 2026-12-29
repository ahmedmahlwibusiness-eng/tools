const CAPABILITIES_PATH = "/v1/capabilities";
const REQUEST_TIMEOUT_MS = 8000;

function serviceError(message, status = 503) {
  const error = new Error(message);
  error.status = status;
  return error;
}

/**
 * Read the Python service capability document.
 * The destination is environment-controlled, never request-controlled.
 */
export async function getPythonCapabilities(env, fetchImpl = fetch) {
  const rawUrl = String(env.PYTHON_SERVICE_URL || "").trim();
  const token = String(env.PYTHON_SERVICE_TOKEN || "").trim();

  if (!rawUrl || !token) {
    throw serviceError("خدمة Python غير مهيأة بعد على الخادم.");
  }

  let origin;
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash
    ) {
      throw new Error("invalid service URL");
    }
    origin = parsed.origin;
  } catch {
    throw serviceError("عنوان خدمة Python غير صالح؛ يجب أن يكون أصل HTTPS فقط.");
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response;
  try {
    response = await fetchImpl(origin + CAPABILITIES_PATH, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: "Bearer " + token,
      },
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });
  } catch {
    if (controller.signal.aborted) {
      throw serviceError("انتهت مهلة الاتصال بخدمة Python.", 504);
    }
    throw serviceError("تعذّر الاتصال بخدمة Python.", 502);
  } finally {
    clearTimeout(timeoutId);
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw serviceError("أعادت خدمة Python استجابة غير مفهومة.", 502);
  }

  if (!response.ok) {
    throw serviceError("رفضت خدمة Python طلب التحقق من القدرات.", 502);
  }
  if (
    !payload ||
    payload.service !== "document-processing" ||
    payload.api_version !== "v1" ||
    !["scaffold", "ready"].includes(payload.status) ||
    !Array.isArray(payload.operations)
  ) {
    throw serviceError("صيغة قدرات خدمة Python لا تطابق العقد المعتمد.", 502);
  }

  return payload;
}


const PDF_PREVIEW_PATH = "/v1/pdf-to-excel/preview";
const PDF_EXPORT_PATH = "/v1/pdf-to-excel/export";

/**
 * Stream a PDF preview or an XLSX export to the fixed internal Python service.
 * The URL and service credential are read only from Worker environment values.
 */
export async function proxyPythonPdf(env, request, operation, fetchImpl = fetch) {
  const rawUrl = String(env.PYTHON_SERVICE_URL || "").trim();
  const token = String(env.PYTHON_SERVICE_TOKEN || "").trim();
  if (!rawUrl || !token) {
    throw serviceError("خدمة معالجة PDF غير مهيأة بعد على الخادم.");
  }

  let origin;
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash
    ) {
      throw new Error("invalid service URL");
    }
    origin = parsed.origin;
  } catch {
    throw serviceError("عنوان خدمة Python غير صالح؛ يجب أن يكون أصل HTTPS فقط.");
  }

  const path = operation === "preview"
    ? PDF_PREVIEW_PATH
    : operation === "export"
      ? PDF_EXPORT_PATH
      : "";
  if (!path || request.method !== "POST" || !request.body) {
    throw serviceError("طلب معالجة PDF غير صالح.", 400);
  }

  const contentType = request.headers.get("Content-Type") || "";
  if (operation === "preview" && !/^multipart\/form-data;\s*boundary=/i.test(contentType)) {
    throw serviceError("صيغة رفع ملف PDF غير صحيحة.", 415);
  }
  if (operation === "export" && !/^application\/json(?:\s*;|$)/i.test(contentType)) {
    throw serviceError("صيغة بيانات ملف Excel غير صحيحة.", 415);
  }

  let response;
  try {
    response = await fetchImpl(origin + path, {
      method: "POST",
      headers: {
        Accept: operation === "export"
          ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/json"
          : "application/json",
        "Content-Type": contentType,
        Authorization: "Bearer " + token,
      },
      body: request.body,
      cache: "no-store",
      redirect: "error",
    });
  } catch {
    throw serviceError("تعذّر الاتصال بخدمة معالجة PDF.", 502);
  }
  return response;
}

const MATCHING_BASE_PATH = "/v1/matching";

/**
 * Proxy only the fixed matching API surface. The Worker supplies a hashed,
 * authenticated principal; browser-supplied identity headers are never forwarded.
 */
export async function proxyPythonMatching(
  env,
  request,
  operation,
  jobId = "",
  principal = "",
  fetchImpl = fetch,
) {
  const rawUrl = String(env.PYTHON_SERVICE_URL || "").trim();
  const token = String(env.PYTHON_SERVICE_TOKEN || "").trim();
  if (!rawUrl || !token) {
    throw serviceError("خدمة محرك المطابقة غير مهيأة بعد على الخادم.");
  }

  let origin;
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash
    ) {
      throw new Error("invalid service URL");
    }
    origin = parsed.origin;
  } catch {
    throw serviceError("عنوان خدمة Python غير صالح؛ يجب أن يكون أصل HTTPS فقط.");
  }

  if (!/^[0-9a-f]{64}$/.test(String(principal || ""))) {
    throw serviceError("تعذّر التحقق من هوية صاحب عملية المطابقة.", 401);
  }

  const methods = {
    preview: { method: "POST", path: MATCHING_BASE_PATH + "/preview", multipart: true },
    create: { method: "POST", path: MATCHING_BASE_PATH + "/jobs", multipart: true },
    status: { method: "GET", path: MATCHING_BASE_PATH + "/jobs/" + jobId + "/status" },
    result: { method: "GET", path: MATCHING_BASE_PATH + "/jobs/" + jobId + "/result" },
    report: { method: "GET", path: MATCHING_BASE_PATH + "/jobs/" + jobId + "/report" },
    cancel: { method: "POST", path: MATCHING_BASE_PATH + "/jobs/" + jobId + "/cancel" },
  };
  const selected = methods[operation];
  if (!selected || (operation !== "preview" && operation !== "create" && !/^[0-9a-f]{32}$/.test(jobId))) {
    throw serviceError("طلب محرك المطابقة غير صالح.", 400);
  }
  if (request.method !== selected.method) {
    throw serviceError("طريقة طلب محرك المطابقة غير صالحة.", 405);
  }

  const contentType = request.headers.get("Content-Type") || "";
  if (selected.multipart && (!request.body || !/^multipart\/form-data;\s*boundary=/i.test(contentType))) {
    throw serviceError("صيغة رفع ملفات المطابقة غير صحيحة.", 415);
  }

  const headers = {
    Accept: operation === "report"
      ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/json"
      : "application/json",
    Authorization: "Bearer " + token,
    "X-Tools-Principal": principal,
  };
  if (selected.multipart) headers["Content-Type"] = contentType;

  let response;
  try {
    response = await fetchImpl(origin + selected.path, {
      method: selected.method,
      headers,
      body: selected.method === "POST" ? request.body || null : undefined,
      cache: "no-store",
      redirect: "error",
    });
  } catch {
    throw serviceError("تعذّر الاتصال بمحرك المطابقة Python.", 502);
  }
  return response;
}

