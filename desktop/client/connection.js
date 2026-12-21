const form = document.querySelector("#connect-form");
const input = document.querySelector("#server-url");
const button = document.querySelector("#connect-button");
const status = document.querySelector("#status");
const version = document.querySelector("#app-version");

async function initialize() {
  const config = await window.toolsCenterDesktop.getConfig();
  input.value = config.serverUrl || "";
  version.textContent = "الإصدار " + config.appVersion + " · الجهاز " + config.deviceName;
}
window.toolsCenterDesktop.onConnectionMessage(message => { status.textContent = message; });

form.addEventListener("submit", async event => {
  event.preventDefault();
  status.textContent = "يجري اختبار الاتصال بالخادم…";
  button.disabled = true;
  try {
    const result = await window.toolsCenterDesktop.connect(input.value);
    if (!result.ok) status.textContent = result.message;
  } catch (error) {
    status.textContent = error?.message || "تعذر الاتصال بالخادم.";
  } finally {
    button.disabled = false;
  }
});
initialize().catch(() => { status.textContent = "تعذر تحميل إعدادات الاتصال المحلية."; });
