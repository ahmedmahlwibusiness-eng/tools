(function () {
  "use strict";
  var DB_NAME = "tg-tools-workspace";
  var DB_VERSION = 1;
  var DB_PROMISE = null;
  var ACTIVE_KEY = "tg:brand-kit-active";

  function openDb() {
    if (DB_PROMISE) return DB_PROMISE;
    DB_PROMISE = new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error("التخزين المحلي المتقدم غير متاح في هذا المتصفح.")); return; }
      var request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = function () {
        var db = request.result;
        if (!db.objectStoreNames.contains("brands")) db.createObjectStore("brands", { keyPath: "id" });
        if (!db.objectStoreNames.contains("projects")) db.createObjectStore("projects", { keyPath: "key" });
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error || new Error("تعذّر فتح التخزين المحلي.")); };
    });
    return DB_PROMISE;
  }

  function transact(storeName, mode, action) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(storeName, mode);
        var store = tx.objectStore(storeName);
        var req = action(store);
        var result;
        if (req) {
          req.onsuccess = function () { result = req.result; };
          req.onerror = function () { reject(req.error); };
        }
        tx.oncomplete = function () { resolve(result); };
        tx.onerror = function () { reject(tx.error || new Error("تعذّر حفظ البيانات.")); };
        tx.onabort = function () { reject(tx.error || new Error("أُلغيت عملية الحفظ.")); };
      });
    });
  }

  function ownerKey() {
    try {
      var auth = window.TG && window.TG.store && window.TG.store.get("auth", null);
      var identity = auth && (auth.uid || auth.username || auth.email);
      return "member-" + encodeURIComponent(String(identity || "guest"));
    } catch (_) { return "member-guest"; }
  }
  function activeStorageKey() { return ACTIVE_KEY + ":" + ownerKey(); }

  function randomId(prefix) {
    var bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    return prefix + Array.prototype.map.call(bytes, function (b) { return b.toString(16).padStart(2, "0"); }).join("");
  }

  function safeLogoData(value) {
    var data = String(value || "");
    return data.length <= 1000000 && /^data:image\\/png;base64,[A-Za-z0-9+/]+={0,2}$/i.test(data) ? data : "";
  }

  function readFile(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || "")); };
      reader.onerror = function () { reject(new Error("تعذّرت قراءة صورة الشعار.")); };
      reader.readAsDataURL(file);
    });
  }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var image = new Image();
      image.onload = function () { resolve(image); };
      image.onerror = function () { reject(new Error("الصورة غير صالحة أو لا يمكن قراءتها.")); };
      image.src = src;
    });
  }

  function colorDistance(a, b) {
    var ar = parseInt(a.slice(1, 3), 16), ag = parseInt(a.slice(3, 5), 16), ab = parseInt(a.slice(5, 7), 16);
    var br = parseInt(b.slice(1, 3), 16), bg = parseInt(b.slice(3, 5), 16), bb = parseInt(b.slice(5, 7), 16);
    return Math.sqrt((ar - br) * (ar - br) + (ag - bg) * (ag - bg) + (ab - bb) * (ab - bb));
  }

  function extractPalette(imageData) {
    var buckets = Object.create(null);
    var data = imageData.data;
    for (var i = 0; i < data.length; i += 4) {
      var alpha = data[i + 3] / 255;
      if (alpha < 0.45) continue;
      var r = data[i], g = data[i + 1], b = data[i + 2];
      var max = Math.max(r, g, b), min = Math.min(r, g, b);
      var saturation = max === 0 ? 0 : (max - min) / max;
      var lightness = (max + min) / 510;
      if (lightness > 0.94 || lightness < 0.09) continue;
      if (saturation < 0.12 && lightness > 0.72) continue;
      var qr = Math.round(r / 32) * 32, qg = Math.round(g / 32) * 32, qb = Math.round(b / 32) * 32;
      var key = [Math.min(255, qr), Math.min(255, qg), Math.min(255, qb)].map(function (v) { return v.toString(16).padStart(2, "0"); }).join("");
      buckets[key] = (buckets[key] || 0) + 1;
    }
    var sorted = Object.keys(buckets).sort(function (a, b) { return buckets[b] - buckets[a]; });
    var chosen = [];
    sorted.forEach(function (hex) {
      var color = "#" + hex;
      if (chosen.every(function (item) { return colorDistance(item, color) > 52; })) chosen.push(color);
    });
    if (!chosen.length) chosen = ["#315b86", "#2f8b83", "#c69b4c"];
    while (chosen.length < 3) chosen.push(chosen[chosen.length - 1]);
    return chosen.slice(0, 5);
  }

  function normalizeImage(file) {
    if (!file || !/^image\/(png|jpeg|webp|svg\+xml)$/i.test(file.type || "")) {
      return Promise.reject(new Error("ارفع شعارًا بصيغة PNG أو JPG أو WebP أو SVG."));
    }
    if (file.size > 5 * 1024 * 1024) return Promise.reject(new Error("حجم الشعار أكبر من 5 ميغابايت."));
    return readFile(file).then(loadImage).then(function (image) {
      var scale = Math.min(1, 1200 / Math.max(image.naturalWidth || image.width, image.naturalHeight || image.height));
      var width = Math.max(1, Math.round((image.naturalWidth || image.width) * scale));
      var height = Math.max(1, Math.round((image.naturalHeight || image.height) * scale));
      var canvas = document.createElement("canvas");
      canvas.width = width; canvas.height = height;
      var ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(image, 0, 0, width, height);
      var logoData = canvas.toDataURL("image/png");
      var sample = document.createElement("canvas");
      sample.width = 96; sample.height = 96;
      var sampleCtx = sample.getContext("2d", { willReadFrequently: true });
      sampleCtx.drawImage(image, 0, 0, 96, 96);
      return { logoData: logoData, palette: extractPalette(sampleCtx.getImageData(0, 0, 96, 96)) };
    });
  }

  function saveBrand(brand) {
    var scope = ownerKey();
    var rawId = brand.id && String(brand.id).indexOf(scope + ":") === 0 ? String(brand.id).slice(scope.length + 1) : (brand.id || randomId("brand_"));
    var item = Object.assign({}, brand, { id: scope + ":" + rawId, ownerKey: scope, updatedAt: new Date().toISOString() });
    return transact("brands", "readwrite", function (store) { return store.put(item); }).then(function () { return item; });
  }
  function listBrands() {
    return transact("brands", "readonly", function (store) { return store.getAll(); }).then(function (items) {
      return (items || []).filter(function (item) { return item.ownerKey === ownerKey(); })
        .sort(function (a, b) { return String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")); });
    });
  }
  function getBrand(id) {
    return transact("brands", "readonly", function (store) { return store.get(id); }).then(function (brand) {
      return brand && brand.ownerKey === ownerKey() ? brand : null;
    });
  }
  function removeBrand(id) {
    return transact("brands", "readwrite", function (store) { return store.delete(id); });
  }
  function activeId() {
    try { return localStorage.getItem(activeStorageKey()) || ""; } catch (_) { return ""; }
  }
  function setActive(brand) {
    try { localStorage.setItem(activeStorageKey(), brand && brand.id ? brand.id : ""); } catch (_) {}
    return brand;
  }
  function getActive() {
    var id = activeId();
    return id ? getBrand(id) : Promise.resolve(null);
  }

  function saveProject(app, project) {
    var scope = ownerKey();
    var item = Object.assign({}, project, { key: app + ":" + scope + ":" + project.id, app: app, ownerKey: scope, updatedAt: new Date().toISOString() });
    return transact("projects", "readwrite", function (store) { return store.put(item); }).then(function () { return item; });
  }
  function listProjects(app) {
    return transact("projects", "readonly", function (store) { return store.getAll(); }).then(function (items) {
      return (items || []).filter(function (item) { return item.app === app && item.ownerKey === ownerKey(); })
        .sort(function (a, b) { return String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")); });
    });
  }
  function getProject(app, id) {
    return transact("projects", "readonly", function (store) { return store.get(app + ":" + ownerKey() + ":" + id); });
  }
  function deleteProject(app, id) {
    return transact("projects", "readwrite", function (store) { return store.delete(app + ":" + ownerKey() + ":" + id); });
  }

  function applyTo(root, brand) {
    if (!root) return;
    if (!brand) {
      ["--brand-primary","--brand-secondary","--brand-accent","--brand-pale","--brand-ink","--brand-logo"].forEach(function (key) { root.style.removeProperty(key); });
      if (root.dataset) delete root.dataset.brandId;
      return;
    }
    var colors = (brand.palette || []).slice();
    var primary = brand.primary || colors[0] || "#315b86";
    var secondary = brand.secondary || colors[1] || "#2f8b83";
    var accent = brand.accent || colors[2] || "#c69b4c";
    root.style.setProperty("--brand-primary", primary);
    root.style.setProperty("--brand-secondary", secondary);
    root.style.setProperty("--brand-accent", accent);
    root.style.setProperty("--brand-pale", brand.pale || "#f2f5f8");
    root.style.setProperty("--brand-ink", brand.ink || "#263445");
    var logoData = safeLogoData(brand.logoData);
    root.style.setProperty("--brand-logo", logoData ? "url(\"" + logoData + "\")" : "none");
    root.dataset.brandId = brand.id || "";
  }

  function mount(host, options) {
    options = options || {};
    host.innerHTML = '<section class="brand-kit-card" aria-label="استوديو الهوية البصرية">' +
      '<div class="brand-kit-heading"><div><span class="brand-kit-kicker">هوية الشركة</span><h2>استوديو الهوية البصرية</h2><p>ارفع الشعار ليستخرج النظام ألوانه محليًا، ثم احفظ الهوية لاستخدامها في التصميم.</p></div><span class="brand-kit-mark">✦</span></div>' +
      '<div class="brand-kit-controls"><label class="brand-kit-upload"><input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml"><span class="brand-kit-upload-icon">＋</span><strong>رفع شعار الشركة</strong><small>PNG · JPG · WebP · SVG حتى 5MB</small></label>' +
      '<div class="brand-kit-fields"><label>اسم الشركة أو العلامة<input class="bk-name" type="text" maxlength="100" placeholder="اسم الشركة"></label><label>الهويات المحفوظة<select class="bk-saved"><option value="">اختر هوية محفوظة</option></select></label></div></div>' +
      '<div class="brand-kit-palette"><div class="brand-kit-palette-head"><strong>ألوان الهوية</strong><small class="bk-status" role="status">لم تُرفع صورة بعد</small></div>' +
      '<div class="brand-kit-colors"><label><span>أساسي</span><input class="bk-primary" type="color" value="#315b86"></label><label><span>ثانوي</span><input class="bk-secondary" type="color" value="#2f8b83"></label><label><span>تمييز</span><input class="bk-accent" type="color" value="#c69b4c"></label></div>' +
      '<div class="brand-kit-swatches"></div><div class="brand-kit-preview"><div class="bk-logo-preview"><span>ش</span></div><div><strong class="bk-preview-name">هوية الشركة</strong><small>معاينة ألوان الهوية</small></div><div class="bk-preview-buttons"><i>زر أساسي</i><i>بطاقة</i></div></div>' +
      '<div class="brand-kit-actions"><button type="button" class="btn bk-save">حفظ واعتماد الهوية</button><button type="button" class="btn bk-reset">مسح الاختيار</button></div>' +
      '<p class="brand-kit-privacy">تُحلّل الصورة داخل المتصفح فقط. تُحفظ الهوية في هذا الجهاز ولا تُرسل إلى خادم خارجي.</p></div></section>';

    var file = host.querySelector('input[type=file]');
    var name = host.querySelector(".bk-name");
    var saved = host.querySelector(".bk-saved");
    var primary = host.querySelector(".bk-primary");
    var secondary = host.querySelector(".bk-secondary");
    var accent = host.querySelector(".bk-accent");
    var swatches = host.querySelector(".brand-kit-swatches");
    var status = host.querySelector(".bk-status");
    var previewLogo = host.querySelector(".bk-logo-preview");
    var previewName = host.querySelector(".bk-preview-name");
    var previewButtons = host.querySelector(".bk-preview-buttons");
    var state = { id: "", name: "", logoData: "", palette: [], primary: primary.value, secondary: secondary.value, accent: accent.value };

    function statusText(value, bad) { status.textContent = value; status.classList.toggle("is-error", !!bad); }
    function drawPreview() {
      state.name = name.value.trim();
      state.primary = primary.value; state.secondary = secondary.value; state.accent = accent.value;
      previewName.textContent = state.name || "هوية الشركة";
      previewLogo.innerHTML = "";
      var logoData = safeLogoData(state.logoData);
      if (logoData) {
        var img = document.createElement("img"); img.src = logoData; img.alt = "شعار الشركة"; previewLogo.appendChild(img);
      } else {
        previewLogo.textContent = (state.name || "ش").slice(0, 1);
      }
      previewLogo.style.background = state.primary;
      previewButtons.style.setProperty("--brand-primary", state.primary);
      previewButtons.style.setProperty("--brand-secondary", state.secondary);
      previewButtons.style.setProperty("--brand-accent", state.accent);
      swatches.innerHTML = "";
      (state.palette.length ? state.palette : [state.primary, state.secondary, state.accent]).forEach(function (color) {
        var chip = document.createElement("button"); chip.type = "button"; chip.className = "brand-kit-swatch";
        chip.style.background = color; chip.title = color; chip.setAttribute("aria-label", "اختيار اللون " + color);
        chip.addEventListener("click", function () { primary.value = color; drawPreview(); });
        swatches.appendChild(chip);
      });
    }
    function fill(brand) {
      state = Object.assign({ id: "", name: "", logoData: "", palette: [] }, brand || {});
      name.value = state.name || "";
      primary.value = state.primary || (state.palette[0] || "#315b86");
      secondary.value = state.secondary || (state.palette[1] || "#2f8b83");
      accent.value = state.accent || (state.palette[2] || "#c69b4c");
      drawPreview();
      if (options.onApply && brand) options.onApply(brand);
    }
    function refreshSaved() {
      listBrands().then(function (items) {
        saved.innerHTML = '<option value="">اختر هوية محفوظة</option>';
        items.forEach(function (item) {
          var option = document.createElement("option"); option.value = item.id; option.textContent = item.name || "هوية بدون اسم"; saved.appendChild(option);
        });
        if (state.id) saved.value = state.id;
      }).catch(function () { statusText("تعذّر الوصول إلى التخزين المحلي.", true); });
    }
    file.addEventListener("change", function () {
      if (!file.files || !file.files[0]) return;
      statusText("جارٍ تحليل ألوان الشعار داخل المتصفح…");
      normalizeImage(file.files[0]).then(function (result) {
        state.logoData = result.logoData;
        state.palette = result.palette;
        primary.value = result.palette[0] || "#315b86";
        secondary.value = result.palette[1] || result.palette[0] || "#2f8b83";
        accent.value = result.palette[2] || result.palette[1] || "#c69b4c";
        drawPreview(); statusText("تم استخراج الألوان. راجعها قبل الاعتماد.");
      }).catch(function (error) { statusText(error.message, true); });
    });
    [name, primary, secondary, accent].forEach(function (input) { input.addEventListener("input", drawPreview); });
    saved.addEventListener("change", function () {
      if (!saved.value) return;
      getBrand(saved.value).then(function (brand) {
        if (!brand) return;
        fill(brand); setActive(brand); applyTo(host.closest("[data-brand-scope]") || host, brand); statusText("تم تحميل الهوية المحفوظة.");
      });
    });
    host.querySelector(".bk-save").addEventListener("click", function () {
      state.name = name.value.trim();
      if (!state.name) { statusText("اكتب اسم الشركة أو العلامة أولًا.", true); name.focus(); return; }
      if (!state.logoData && !state.id) { statusText("ارفع شعار الشركة أولًا.", true); file.click(); return; }
      state.primary = primary.value; state.secondary = secondary.value; state.accent = accent.value;
      state.palette = state.palette.length ? state.palette : [state.primary, state.secondary, state.accent];
      saveBrand(state).then(function (brand) {
        state = brand; setActive(brand); applyTo(host.closest("[data-brand-scope]") || host, brand);
        refreshSaved(); saved.value = brand.id; statusText("تم حفظ الهوية واعتمادها على هذه الأداة.");
        if (options.onApply) options.onApply(brand);
      }).catch(function (error) { statusText(error.message || "تعذّر حفظ الهوية.", true); });
    });
    host.querySelector(".bk-reset").addEventListener("click", function () {
      state = { id: "", name: "", logoData: "", palette: [], primary: "#315b86", secondary: "#2f8b83", accent: "#c69b4c" };
      name.value = ""; file.value = ""; primary.value = state.primary; secondary.value = state.secondary; accent.value = state.accent;
      applyTo(host.closest("[data-brand-scope]") || host, null); drawPreview(); statusText("تم مسح الاختيار الحالي. الهويات المحفوظة لم تُحذف.");
      if (options.onApply) options.onApply(null);
    });
    refreshSaved();
    getActive().then(function (brand) {
      if (brand) { fill(brand); applyTo(host.closest("[data-brand-scope]") || host, brand); statusText("تم تحميل الهوية المعتمدة على هذا الجهاز."); }
    }).catch(function (error) { statusText(error.message || "التخزين المحلي غير متاح.", true); });
    drawPreview();
    return { getCurrent: function () { return Object.assign({}, state); }, apply: fill };
  }

  window.BrandKit = {
    mount: mount, saveBrand: saveBrand, listBrands: listBrands, getBrand: getBrand, getActive: getActive,
    setActive: setActive, applyTo: applyTo, saveProject: saveProject, listProjects: listProjects,
    getProject: getProject, deleteProject: deleteProject, randomId: randomId
  };
})();