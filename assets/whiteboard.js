(function () {
  "use strict";
  var TG = window.TG, BK = window.BrandKit, $ = function (id) { return document.getElementById(id); };
  var root = $("whiteboard-root");
  if (!root || !TG || !BK) return;
  var shell = root.querySelector(".wb-shell"), svg = $("wb-canvas");
  var state = { id: BK.randomId("board_"), name: "لوحة جديدة", type: "blank", nodes: [], edges: [] };
  var selected = "", connectMode = false, connectFirst = "", drag = null, pan = null, viewport = { zoom: 1, x: 0, y: 0 }, history = [], future = [], saveTimer = null;
  var ns = "http://www.w3.org/2000/svg";
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function msg(text, bad) { $("wb-save-status").textContent = text; $("wb-save-status").style.color = bad ? "#b42318" : ""; }
  function nodeById(id) { return state.nodes.find(function (node) { return node.id === id; }); }
  function colorSet() {
    var style = getComputedStyle(shell);
    return [style.getPropertyValue("--brand-primary").trim() || "#315b86", style.getPropertyValue("--brand-secondary").trim() || "#2f8b83", style.getPropertyValue("--brand-accent").trim() || "#c69b4c"];
  }
  function newNode(text, type, x, y, color) {
    return { id: BK.randomId("n_"), text: text || "اكتب فكرتك هنا", type: type || "box", x: x == null ? 650 : x, y: y == null ? 390 : y,
      w: type === "sticky" ? 260 : type === "circle" ? 190 : type === "text" ? 320 : 280,
      h: type === "sticky" ? 170 : type === "circle" ? 150 : type === "text" ? 85 : 120, color: color || colorSet()[0] };
  }
  function remember() {
    history.push(clone(state)); if (history.length > 40) history.shift(); future = []; updateHistoryButtons();
  }
  function updateHistoryButtons() { $("wb-undo").disabled = !history.length; $("wb-redo").disabled = !future.length; }
  function applyTemplate(type) {
    var colors = colorSet(), nodes = [], edges = [];
    function add(text, x, y, color, shape) { var node = newNode(text, shape || "box", x, y, color); nodes.push(node); return node.id; }
    function edge(from, to) { edges.push({ id: BK.randomId("e_"), from: from, to: to }); }
    if (type === "mindmap") {
      var center = add("الفكرة الرئيسية", 660, 395, colors[0], "circle");
      var points = [[250,150,"المحور الأول"],[660,90,"المحور الثاني"],[1080,150,"المحور الثالث"],[250,650,"المحور الرابع"],[1080,650,"المحور الخامس"]];
      points.forEach(function (p,i) { var id=add(p[2],p[0],p[1],colors[(i+1)%3],"sticky"); edge(center,id); });
    } else if (type === "org") {
      var top = add("المدير العام", 660, 65, colors[0]);
      var depts = [["الإدارة المالية",170,335],["الموارد البشرية",500,335],["الإدارة التجارية",830,335],["إدارة العمليات",1160,335]];
      depts.forEach(function (d,i) { var id=add(d[0],d[1],d[2],colors[(i+1)%3]); edge(top,id);
        var sub=add(i===0?"الحسابات والخزينة":i===1?"التوظيف والتدريب":i===2?"المبيعات والتسويق":"التشغيل والجودة",d[1],600,colors[(i+2)%3],"sticky"); edge(id,sub); });
    } else if (type === "flow") {
      var labels=["بداية","استقبال الطلب","مراجعة البيانات","اتخاذ القرار","تنفيذ الإجراء","نهاية"];
      var previous="";
      labels.forEach(function (label,i) { var id=add(label,95+i*245,390,colors[i%3],i===0||i===5?"circle":"box"); if(previous)edge(previous,id); previous=id; });
    } else if (type === "swot") {
      add("نقاط القوة",170,190,colors[0],"sticky"); add("نقاط الضعف",840,190,colors[1],"sticky");
      add("الفرص",170,560,colors[2],"sticky"); add("التهديدات",840,560,"#b45b5b","sticky");
    }
    state.type = type; state.nodes = nodes; state.edges = edges; selected = ""; connectMode = false; connectFirst = "";
    $("wb-template").value = type; draw(); scheduleSave();
  }
  function svgEl(tag, attrs) {
    var el = document.createElementNS(ns, tag);
    Object.keys(attrs || {}).forEach(function (key) { el.setAttribute(key, attrs[key]); });
    return el;
  }
  function center(node) { return { x: node.x + node.w / 2, y: node.y + node.h / 2 }; }
  function updateViewBox() {
    var width = 1600 / viewport.zoom, height = 1000 / viewport.zoom;
    svg.setAttribute("viewBox", [viewport.x, viewport.y, width, height].join(" "));
    state.view = { zoom: viewport.zoom, x: viewport.x, y: viewport.y };
    $("wb-zoom-value").textContent = Math.round(viewport.zoom * 100) + "%";
  }
  function restoreViewport(saved) {
    viewport = saved && Number.isFinite(saved.zoom) && Number.isFinite(saved.x) && Number.isFinite(saved.y)
      ? { zoom: Math.max(0.5, Math.min(3, saved.zoom)), x: saved.x, y: saved.y }
      : { zoom: 1, x: 0, y: 0 };
    updateViewBox();
  }
  function setZoom(next) {
    var oldWidth = 1600 / viewport.zoom, oldHeight = 1000 / viewport.zoom;
    var centerX = viewport.x + oldWidth / 2, centerY = viewport.y + oldHeight / 2;
    viewport.zoom = Math.max(0.5, Math.min(3, next));
    viewport.x = centerX - (1600 / viewport.zoom) / 2;
    viewport.y = centerY - (1000 / viewport.zoom) / 2;
    updateViewBox(); scheduleSave();
  }
  function draw() {
    if (state.view) restoreViewport(state.view);
    else updateViewBox();
    svg.innerHTML = "";
    var defs = svgEl("defs");
    var marker = svgEl("marker", { id: "wb-arrow", markerWidth: "10", markerHeight: "10", refX: "8", refY: "3", orient: "auto", markerUnits: "strokeWidth" });
    marker.appendChild(svgEl("path", { d: "M0,0 L0,6 L9,3 z", fill: colorSet()[0] })); defs.appendChild(marker);
    var grid = svgEl("pattern", { id: "wb-grid", width: "24", height: "24", patternUnits: "userSpaceOnUse" });
    grid.appendChild(svgEl("path", { d: "M24 0H0V24", fill: "none", stroke: "#e6ebf3", "stroke-width": "1" }));
    defs.appendChild(grid); svg.appendChild(defs);
    svg.appendChild(svgEl("rect", { x: -10000, y: -10000, width: 20000, height: 20000, fill: "#ffffff", rx: 0 }));
    svg.appendChild(svgEl("rect", { x: -10000, y: -10000, width: 20000, height: 20000, fill: "url(#wb-grid)" }));
    state.edges.forEach(function (edge) {
      var a = nodeById(edge.from), b = nodeById(edge.to); if (!a || !b) return;
      var ca = center(a), cb = center(b);
      svg.appendChild(svgEl("line", { x1: ca.x, y1: ca.y, x2: cb.x, y2: cb.y, class: "wb-edge", stroke: colorSet()[1], "marker-end": "url(#wb-arrow)" }));
    });
    state.nodes.forEach(function (node) {
      var group = svgEl("g", { class: "wb-node" + (selected === node.id ? " selected" : ""), "data-node-id": node.id, transform: "translate(" + node.x + " " + node.y + ")" });
      var rectAttrs = { x: 0, y: 0, width: node.w, height: node.h, rx: node.type === "sticky" ? 8 : 18, fill: node.type === "text" ? "transparent" : (node.color || "#315b86"), stroke: node.type === "text" ? "transparent" : "#ffffff", "stroke-width": 2 };
      if (node.type === "circle") group.appendChild(svgEl("ellipse", { cx: node.w/2, cy: node.h/2, rx: node.w/2, ry: node.h/2, fill: node.color || "#315b86", stroke: "#ffffff", "stroke-width": 3 }));
      else group.appendChild(svgEl("rect", rectAttrs));
      if (node.type === "sticky") {
        group.querySelector("rect").setAttribute("fill", node.color || "#f5d982");
        group.querySelector("rect").setAttribute("stroke", "#d9c47c");
      }
      var lines = String(node.text || "").split(/\n/), maxLines = node.type === "circle" ? 4 : 5;
      if (lines.length > maxLines) lines = lines.slice(0, maxLines);
      var lineHeight = node.type === "text" ? 30 : 31;
      var totalHeight = (lines.length - 1) * lineHeight;
      var y = node.h / 2 - totalHeight / 2 + 8;
      lines.forEach(function (line, index) {
        var text = svgEl("text", { x: node.w/2, y: y + index*lineHeight, "text-anchor": "middle", "dominant-baseline": "middle",
          fill: node.type === "sticky" ? "#273449" : node.type === "text" ? "#263445" : "#ffffff", "font-size": node.type === "text" ? 25 : 24, "font-weight": 700, direction: "rtl" });
        text.textContent = line.length > 24 ? line.slice(0,23)+"…" : line;
        group.appendChild(text);
      });
      svg.appendChild(group);
    });
    $("wb-board-caption").textContent = state.name || "لوحة جديدة";
    updateProperties();
  }
  function updateProperties() {
    var node = nodeById(selected), text = $("wb-node-text"), color = $("wb-node-color");
    text.disabled = !node; color.disabled = !node; $("wb-duplicate").disabled = !node; $("wb-delete").disabled = !node;
    $("wb-selection-hint").textContent = node ? "عنصر محدد" : connectMode ? "اختر عنصرين لربطهما" : "حدد عنصرًا لتعديله";
    text.value = node ? node.text : ""; color.value = node ? node.color || "#315b86" : "#315b86";
  }
  function point(event) {
    var p = svg.createSVGPoint(); p.x = event.clientX; p.y = event.clientY;
    return p.matrixTransform(svg.getScreenCTM().inverse());
  }
  svg.addEventListener("pointerdown", function (event) {
    var group = event.target.closest && event.target.closest("[data-node-id]");
    if (!group) {
      selected = ""; draw();
      if (!connectMode) {
        pan = { clientX: event.clientX, clientY: event.clientY, x: viewport.x, y: viewport.y,
          width: 1600 / viewport.zoom, height: 1000 / viewport.zoom };
        try { svg.setPointerCapture(event.pointerId); } catch (_) {}
      }
      return;
    }
    var id = group.getAttribute("data-node-id"), node = nodeById(id); if (!node) return;
    if (connectMode) {
      if (!connectFirst) { connectFirst = id; selected = id; msg("اختر العنصر الثاني لإتمام الربط."); draw(); }
      else if (connectFirst !== id) { remember(); state.edges.push({ id: BK.randomId("e_"), from: connectFirst, to: id }); connectFirst = ""; connectMode = false; $("wb-connect").setAttribute("aria-pressed","false"); selected = id; draw(); scheduleSave(); msg("تم ربط العنصرين."); }
      return;
    }
    selected = id;
    var p = point(event); drag = { id: id, dx: p.x - node.x, dy: p.y - node.y, before: clone(state) };
    try { svg.setPointerCapture(event.pointerId); } catch (_) {}
    draw();
  });
  window.addEventListener("pointermove", function (event) {
    if (pan) {
      var rect = svg.getBoundingClientRect();
      viewport.x = pan.x - (event.clientX - pan.clientX) * pan.width / Math.max(1, rect.width);
      viewport.y = pan.y - (event.clientY - pan.clientY) * pan.height / Math.max(1, rect.height);
      updateViewBox(); return;
    }
    if (!drag) return;
    var p = point(event), node = nodeById(drag.id); if (!node) return;
    node.x = Math.max(-9500, Math.min(9500-node.w, p.x-drag.dx)); node.y = Math.max(-9500, Math.min(9500-node.h, p.y-drag.dy));
    draw();
  });
  function stopDrag() {
    if (pan) { pan = null; state.view = { zoom: viewport.zoom, x: viewport.x, y: viewport.y }; scheduleSave(); return; }
    if (!drag) return;
    var changed = JSON.stringify(drag.before) !== JSON.stringify(state);
    if (changed) { history.push(drag.before); if (history.length>40)history.shift(); future=[]; updateHistoryButtons(); scheduleSave(); }
    drag = null;
  }
  window.addEventListener("pointerup", stopDrag); window.addEventListener("pointercancel", stopDrag);
  svg.addEventListener("dblclick", function (event) {
    var group = event.target.closest && event.target.closest("[data-node-id]"); if (!group) return;
    var node = nodeById(group.getAttribute("data-node-id")); if (!node) return;
    var value = window.prompt("اكتب نص العنصر", node.text); if (value !== null) { remember(); node.text = value.slice(0,300); draw(); scheduleSave(); }
  });
  function addNode(type) {
    remember();
    var count = state.nodes.length, x = viewport.x + (1600 / viewport.zoom) / 2 - 140 + (count % 4) * 35, y = viewport.y + (1000 / viewport.zoom) / 2 - 60 + (count % 5) * 25;
    var colors = colorSet(), color = type === "sticky" ? "#f5d982" : colors[count % colors.length];
    var node = newNode(type === "sticky" ? "ملاحظة جديدة" : type === "circle" ? "موضوع" : type === "text" ? "اكتب نصًا" : "عنصر جديد", type, x, y, color);
    state.nodes.push(node); selected = node.id; draw(); $("wb-node-text").focus(); scheduleSave();
  }
  root.querySelectorAll("[data-add]").forEach(function (button) { button.addEventListener("click", function () { addNode(button.dataset.add); }); });
  $("wb-zoom-in").addEventListener("click", function () { setZoom(viewport.zoom * 1.2); });
  $("wb-zoom-out").addEventListener("click", function () { setZoom(viewport.zoom / 1.2); });
  $("wb-zoom-reset").addEventListener("click", function () { viewport = { zoom: 1, x: 0, y: 0 }; updateViewBox(); scheduleSave(); });
  $("wb-connect").addEventListener("click", function () { connectMode = !connectMode; connectFirst = ""; $("wb-connect").setAttribute("aria-pressed", String(connectMode)); msg(connectMode ? "اختر العنصر الأول ثم العنصر الثاني." : "تم إيقاف وضع الربط."); updateProperties(); });
  var textEditBefore = null;
  $("wb-node-text").addEventListener("focus", function () { textEditBefore = clone(state); });
  $("wb-node-text").addEventListener("input", function () { var node = nodeById(selected); if (!node) return; node.text = this.value; draw(); scheduleSave(); });
  $("wb-node-text").addEventListener("change", function () {
    if (textEditBefore) { history.push(textEditBefore); if (history.length > 40) history.shift(); future = []; updateHistoryButtons(); }
    textEditBefore = null;
  });
  $("wb-node-color").addEventListener("change", function () { var node = nodeById(selected); if (!node) return; remember(); node.color = this.value; draw(); scheduleSave(); });
  $("wb-delete").addEventListener("click", function () { if (!selected) return; remember(); state.nodes = state.nodes.filter(function (node) { return node.id !== selected; }); state.edges = state.edges.filter(function (edge) { return edge.from !== selected && edge.to !== selected; }); selected = ""; draw(); scheduleSave(); });
  $("wb-duplicate").addEventListener("click", function () { var node = nodeById(selected); if (!node) return; remember(); var copy = clone(node); copy.id = BK.randomId("n_"); copy.x += 35; copy.y += 35; copy.text += " - نسخة"; state.nodes.push(copy); selected = copy.id; draw(); scheduleSave(); });
  $("wb-apply-template").addEventListener("click", function () {
    var type = $("wb-template").value;
    if (state.nodes.length && !window.confirm("سيستبدل القالب الحالي عناصر اللوحة. هل تريد المتابعة؟")) return;
    remember(); applyTemplate(type); msg("تم تحميل القالب. أضف العناصر وعدّلها كما تريد.");
  });
  $("wb-new").addEventListener("click", function () {
    if (state.nodes.length && !window.confirm("إنشاء لوحة جديدة؟ سيتم حفظ اللوحة الحالية أولاً في مشاريعك.")) return;
    var begin = function () {
      remember(); state = { id: BK.randomId("board_"), name: "لوحة جديدة", type: "blank", nodes: [], edges: [], view: { zoom: 1, x: 0, y: 0 } };
      viewport = { zoom: 1, x: 0, y: 0 }; selected = ""; $("wb-project-name").value = state.name; draw(); scheduleSave();
    };
    if (state.nodes.length) saveProject(true).then(function (saved) { if (saved) begin(); }); else begin();
  });
  $("wb-project-name").addEventListener("input", function () { state.name = this.value.slice(0,100); $("wb-board-caption").textContent = state.name; scheduleSave(); });
  function scheduleSave() {
    clearTimeout(saveTimer); msg("تغييرات غير محفوظة…");
    saveTimer = setTimeout(function () { saveProject(true); }, 900);
  }
  function saveProject(silent) {
    state.name = $("wb-project-name").value.trim() || "لوحة بدون اسم";
    return BK.saveProject("whiteboard", clone(state)).then(function () { msg("تم الحفظ تلقائيًا على هذا الجهاز."); return refreshProjects(); }).then(function () { return true; })
      .catch(function (error) { msg(error.message || "تعذّر الحفظ المحلي.", true); return false; });
  }
  $("wb-save").addEventListener("click", function () { saveProject(false).then(function () { msg("تم حفظ المشروع."); }); });
  function refreshProjects() {
    return BK.listProjects("whiteboard").then(function (items) {
      var select = $("wb-projects"), current = select.value;
      select.innerHTML = '<option value="">اختر مشروعًا محفوظًا</option>';
      items.forEach(function (item) { var op = document.createElement("option"); op.value = item.id; op.textContent = item.name || "لوحة بدون اسم"; select.appendChild(op); });
      if (items.some(function (item) { return item.id === current; })) select.value = current;
    });
  }
  $("wb-refresh-projects").addEventListener("click", refreshProjects);
  $("wb-load-project").addEventListener("click", function () {
    var id = $("wb-projects").value; if (!id) return;
    BK.getProject("whiteboard", id).then(function (item) {
      if (!item) return; state = { id:item.id, name:item.name||"لوحة", type:item.type||"blank", nodes:item.nodes||[], edges:item.edges||[], view:item.view||{zoom:1,x:0,y:0} };
      selected=""; $("wb-project-name").value=state.name; $("wb-template").value=state.type; draw(); msg("تم فتح المشروع المحفوظ.");
    });
  });
  $("wb-delete-project").addEventListener("click", function () {
    var id=$("wb-projects").value; if(!id)return;
    if(!window.confirm("حذف المشروع المحفوظ من هذا الجهاز؟"))return;
    BK.deleteProject("whiteboard",id).then(refreshProjects).then(function(){msg("تم حذف المشروع المحفوظ.");});
  });
  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function(){URL.revokeObjectURL(url);},1500);
  }
  function svgSource() { var copy = svg.cloneNode(true); copy.setAttribute("xmlns", ns); copy.setAttribute("width","1600"); copy.setAttribute("height","1000"); return new XMLSerializer().serializeToString(copy); }
  $("wb-export-svg").addEventListener("click", function () { downloadBlob(new Blob([svgSource()],{type:"image/svg+xml;charset=utf-8"}),(state.name||"whiteboard")+".svg"); });
  $("wb-export-png").addEventListener("click", function () {
    var blob = new Blob([svgSource()],{type:"image/svg+xml;charset=utf-8"}), url = URL.createObjectURL(blob), image = new Image();
    image.onload = function () { var canvas=document.createElement("canvas");canvas.width=1600;canvas.height=1000;canvas.getContext("2d").fillStyle="#fff";canvas.getContext("2d").fillRect(0,0,1600,1000);canvas.getContext("2d").drawImage(image,0,0);canvas.toBlob(function(png){if(png)downloadBlob(png,(state.name||"whiteboard")+".png");URL.revokeObjectURL(url);},"image/png"); };
    image.onerror = function () { URL.revokeObjectURL(url); msg("تعذّر تصدير الصورة. جرّب تصدير SVG.",true); }; image.src=url;
  });
  $("wb-print").addEventListener("click", function () { window.print(); });
  $("wb-export-json").addEventListener("click", function () { downloadBlob(new Blob([JSON.stringify(state,null,2)],{type:"application/json"}),(state.name||"whiteboard")+".json"); });
  $("wb-import-json").addEventListener("change", function () {
    var file=this.files&&this.files[0]; if(!file)return;
    var reader=new FileReader();
    reader.onload=function(){try{var data=JSON.parse(reader.result);if(!Array.isArray(data.nodes)||!Array.isArray(data.edges))throw new Error("صيغة المشروع غير صحيحة.");remember();state={id:BK.randomId("board_"),name:String(data.name||file.name.replace(/\.json$/i,"")).slice(0,100),type:data.type||"blank",nodes:data.nodes,edges:data.edges,view:data.view||{zoom:1,x:0,y:0}};$("wb-project-name").value=state.name;draw();scheduleSave();msg("تم استيراد المشروع.");}catch(error){msg(error.message||"تعذّر استيراد المشروع.",true);}};
    reader.readAsText(file,"utf-8");this.value="";
  });
  $("wb-undo").addEventListener("click",function(){if(!history.length)return;future.push(clone(state));state=history.pop();selected="";draw();scheduleSave();updateHistoryButtons();});
  $("wb-redo").addEventListener("click",function(){if(!future.length)return;history.push(clone(state));state=future.pop();selected="";draw();scheduleSave();updateHistoryButtons();});
  function initialize() {
    if (!TG.loggedIn()) { TG.goLogin(); return; }
    TG.allowedIds().then(function (ids) {
      if (ids.indexOf("whiteboard") < 0) { var gate=$("wb-access");gate.hidden=false;gate.appendChild(TG.deniedCard());shell.hidden=true;return; }
      BK.mount($("wb-brand-kit"), { onApply:function(brand){BK.applyTo(shell,brand);draw();} });
      BK.getActive().then(function(brand){if(brand)BK.applyTo(shell,brand);draw();});
      refreshProjects(); draw(); updateHistoryButtons();
    });
  }
  initialize();
})();