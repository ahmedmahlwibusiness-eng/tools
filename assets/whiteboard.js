(function () {
  "use strict";
  var TG = window.TG, BK = window.BrandKit, $ = function (id) { return document.getElementById(id); };
  var root = $("whiteboard-root");
  if (!root || !TG || !BK) return;
  var shell = root.querySelector(".wb-shell"), svg = $("wb-canvas");
  var state = { id: BK.randomId("board_"), name: "لوحة جديدة", type: "blank", nodes: [], edges: [] };
  var selected = "", connectMode = false, connectFirst = "", drag = null, pan = null, viewport = { zoom: 1, x: 0, y: 0 }, history = [], future = [], saveTimer = null, dirty = false, saveRevision = 0;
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
      w: type === "sticky" ? 260 : type === "circle" ? 190 : type === "text" ? 320 : type === "image" ? 360 : 280,
      h: type === "sticky" ? 170 : type === "circle" ? 150 : type === "text" ? 85 : type === "image" ? 220 : 120, color: color || colorSet()[0] };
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
    } else if (type === "process") {
      var labels=["استلام الطلب","التحقق من البيانات","مراجعة المسؤول","الاعتماد","التنفيذ","الأرشفة"];
      var prev=""; labels.forEach(function(label,i){var id=add(label,90+i*245,390,colors[i%3],i===3?"circle":"box");if(prev)edge(prev,id);prev=id;});
    } else if (type === "project") {
      var root=add("المشروع",660,55,colors[0],"circle");
      var projectBranches=[]; [["التخطيط",150,300],["التنفيذ",540,300],["المتابعة",930,300],["التسليم",1250,300]].forEach(function(d,i){var id=add(d[0],d[1],d[2],colors[(i+1)%3]);projectBranches.push(id);edge(root,id);});
      [["تحديد النطاق",150,560],["الموارد والميزانية",480,560],["مؤشرات الإنجاز",810,560],["النتائج",1140,560]].forEach(function(d,i){var id=add(d[0],d[1],d[2],colors[(i+2)%3],"sticky");edge(projectBranches[i],id);});
    } else if (type === "meeting") {
      var center=add("موضوع الاجتماع",660,370,colors[0],"circle");
      [["الأفكار",180,150],["القرارات",1080,150],["الملاحظات",180,650],["المهام",1080,650]].forEach(function(d,i){var id=add(d[0],d[1],d[2],colors[(i+1)%3],"sticky");edge(center,id);});
    } else if (type === "floorplan") {
      add("الاستقبال",180,150,colors[0]);add("مكتب الإدارة",570,150,colors[1]);add("الاجتماعات",960,150,colors[2]);
      add("المالية",180,470,colors[2]);add("الموظفون",570,470,colors[0]);add("الخدمات",960,470,colors[1]);
    } else if (type === "infographic") {
      add("المؤشر الرئيسي",660,70,colors[0],"circle");
      [["الإنتاجية",150,360],["الجودة",520,360],["التكلفة",890,360],["الإنجاز",1260,360]].forEach(function(d,i){var id=add(d[0],d[1],d[2],colors[(i+1)%3]);edge(state.nodes[0].id,id);});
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
    if ($("wb-background")) $("wb-background").value = /^#[0-9a-f]{6}$/i.test(state.background || "") ? state.background : "#ffffff";
    var defs = svgEl("defs");
    var marker = svgEl("marker", { id: "wb-arrow", markerWidth: "10", markerHeight: "10", refX: "8", refY: "3", orient: "auto", markerUnits: "strokeWidth" });
    marker.appendChild(svgEl("path", { d: "M0,0 L0,6 L9,3 z", fill: colorSet()[0] })); defs.appendChild(marker);
    var grid = svgEl("pattern", { id: "wb-grid", width: "24", height: "24", patternUnits: "userSpaceOnUse" });
    grid.appendChild(svgEl("path", { d: "M24 0H0V24", fill: "none", stroke: "#e6ebf3", "stroke-width": "1" }));
    defs.appendChild(grid); svg.appendChild(defs);
    svg.appendChild(svgEl("rect", { x: -10000, y: -10000, width: 20000, height: 20000, fill: state.background || "#ffffff", rx: 0 }));
    svg.appendChild(svgEl("rect", { x: -10000, y: -10000, width: 20000, height: 20000, fill: "url(#wb-grid)" }));
    state.edges.forEach(function (edge) {
      var a = nodeById(edge.from), b = nodeById(edge.to); if (!a || !b) return;
      var ca = center(a), cb = center(b);
      svg.appendChild(svgEl("line", { x1: ca.x, y1: ca.y, x2: cb.x, y2: cb.y, class: "wb-edge", stroke: colorSet()[1], "marker-end": "url(#wb-arrow)" }));
    });
    state.nodes.forEach(function (node) {
      var group = svgEl("g", { class: "wb-node" + (selected === node.id ? " selected" : ""), "data-node-id": node.id, transform: "translate(" + node.x + " " + node.y + ")" });
      var rectAttrs = { x: 0, y: 0, width: node.w, height: node.h, rx: node.type === "sticky" ? 8 : 18, fill: node.type === "text" || node.type === "image" ? "transparent" : (node.color || "#315b86"), stroke: node.type === "text" ? "transparent" : "#ffffff", "stroke-width": 2 };
      if (node.type === "circle") group.appendChild(svgEl("ellipse", { cx: node.w/2, cy: node.h/2, rx: node.w/2, ry: node.h/2, fill: node.color || "#315b86", stroke: "#ffffff", "stroke-width": 3 }));
      else group.appendChild(svgEl("rect", rectAttrs));
      if (node.type === "sticky") {
        group.querySelector("rect").setAttribute("fill", node.color || "#f5d982");
        group.querySelector("rect").setAttribute("stroke", "#d9c47c");
      }
      if (node.type === "image" && node.image) {
        group.appendChild(svgEl("image", {x:0,y:0,width:node.w,height:node.h,href:node.image,preserveAspectRatio:"xMidYMid meet"}));
      }
      var lines = node.type === "image" ? [] : String(node.text || "").split(/\n/), maxLines = node.type === "circle" ? 4 : 5;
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
    updateProperties(); renderTree();
  }
  function renderTree() {
    var host=$("wb-tree"); if(!host)return; host.textContent="";
    var children={}; state.edges.forEach(function(e){(children[e.from]||(children[e.from]=[])).push(e.to);});
    var incoming={}; state.edges.forEach(function(e){incoming[e.to]=true;});
    function branch(id,depth,seen){if(seen[id])return;seen[id]=true;var n=nodeById(id);if(!n)return;var row=document.createElement("button");row.type="button";row.className="wb-tree-item"+(selected===id?" is-active":"");row.style.setProperty("--tree-depth",Math.min(depth,8));row.textContent=n.text||"عنصر بلا عنوان";row.addEventListener("click",function(){selected=id;draw();});host.appendChild(row);(children[id]||[]).forEach(function(child){branch(child,depth+1,seen);});}
    var seen={};state.nodes.filter(function(n){return !incoming[n.id];}).forEach(function(n){branch(n.id,0,seen);});
    state.nodes.forEach(function(n){if(!seen[n.id])branch(n.id,0,seen);});
    if(!state.nodes.length)host.textContent="لا توجد عناصر بعد.";
  }
  function updateProperties() {
    var node = nodeById(selected), text = $("wb-node-text"), color = $("wb-node-color");
    text.disabled = !node; color.disabled = !node; $("wb-duplicate").disabled = !node; $("wb-delete").disabled = !node;
    $("wb-selection-hint").textContent = node ? "عنصر محدد" : connectMode ? "اختر عنصرين لربطهما" : "حدد عنصرًا لتعديله";
    text.value = node ? node.text : ""; color.value = node ? node.color || "#315b86" : "#315b86";
    if ($("wb-add-child")) $("wb-add-child").disabled = !node;
    if ($("wb-remove-parent")) $("wb-remove-parent").disabled = !node || !state.edges.some(function(e){return e.to===node.id;});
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
  $("wb-add-child").addEventListener("click",function(){var parent=nodeById(selected);if(!parent)return;remember();var child=newNode("عنصر تابع","box",parent.x+35,parent.y+parent.h+105,colorSet()[1]);state.nodes.push(child);state.edges=state.edges.filter(function(e){return !(e.from===parent.id&&e.to===child.id);});state.edges.push({id:BK.randomId("e_"),from:parent.id,to:child.id});selected=child.id;draw();scheduleSave();});
  $("wb-remove-parent").addEventListener("click",function(){if(!selected)return;remember();state.edges=state.edges.filter(function(e){return e.to!==selected;});draw();scheduleSave();});
  $("wb-background").addEventListener("change",function(){remember();state.background=this.value;draw();scheduleSave();});
  $("wb-fullscreen").addEventListener("click",function(){var target=document.querySelector(".wb-editor");if(!document.fullscreenElement){if(target.requestFullscreen)target.requestFullscreen();}else if(document.exitFullscreen)document.exitFullscreen();});
  $("wb-page-size").addEventListener("change",function(){var size=applyPrintPageSize(this.value);msg("تم ضبط مقاس الطباعة: "+size);});
  $("wb-copy-prompt").addEventListener("click",function(){var p=$("wb-ai-prompt").value.trim();if(!p){msg("اكتب وصف التصميم أولاً.",true);return;}var full="أنشئ تصميماً احترافياً باللغة العربية مع مراعاة اتجاه RTL. "+p+" اجعل النصوص العربية صحيحة وواضحة، والتخطيط متوازناً، ولا تضف شعارات أو بيانات غير مذكورة. أخرج تصميماً عالي الدقة مناسباً للاستخدام والطباعة.";if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(full).then(function(){msg("تم نسخ وصف التصميم. افتح Gemini والصقه في Nano Banana.");},function(){msg("تعذر النسخ التلقائي؛ حدد النص وانسخه يدوياً.",true);});}else{msg("المتصفح لا يدعم النسخ التلقائي؛ انسخ الوصف يدوياً.",true);}});
  $("wb-image-upload").addEventListener("change",function(){var file=this.files&&this.files[0];if(!file)return;if(file.size>8*1024*1024){msg("حجم الصورة يتجاوز 8 ميغابايت.",true);this.value="";return;}var reader=new FileReader();reader.onload=function(){remember();var node=newNode("صورة مضافة","image",viewport.x+500,viewport.y+300);node.image=String(reader.result);state.nodes.push(node);selected=node.id;draw();scheduleSave();msg("أُدرجت الصورة داخل اللوحة.");};reader.readAsDataURL(file);this.value="";});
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
    if ((state.nodes.length || dirty) && !window.confirm("إنشاء لوحة جديدة؟ سيتم حفظ التعديلات الحالية أولاً.")) return;
    var begin = function () {
      remember(); state = { id: BK.randomId("board_"), name: "لوحة جديدة", type: "blank", nodes: [], edges: [], view: { zoom: 1, x: 0, y: 0 } };
      viewport = { zoom: 1, x: 0, y: 0 }; selected = ""; $("wb-project-name").value = state.name; draw(); scheduleSave();
    };
    if (dirty) saveProject(true).then(function (saved) { if (saved) begin(); }); else begin();
  });
  $("wb-project-name").addEventListener("input", function () { state.name = this.value.slice(0,100); $("wb-board-caption").textContent = state.name; scheduleSave(); });
  function scheduleSave() {
    dirty = true; saveRevision += 1; clearTimeout(saveTimer); msg("تغييرات غير محفوظة…");
    saveTimer = setTimeout(function () { saveProject(true); }, 900);
  }
  function saveProject(silent) {
    state.name = $("wb-project-name").value.trim() || "لوحة بدون اسم";
    var revision = saveRevision, snapshot = clone(state);
    return BK.saveProject("whiteboard", snapshot).then(function () {
      if (revision === saveRevision) dirty = false;
      msg(dirty ? "تم حفظ النسخة السابقة؛ توجد تعديلات أحدث قيد الحفظ." : "تم الحفظ على هذا الجهاز بنجاح.");
      return refreshProjects().catch(function () { msg("حُفظ المشروع، لكن تعذّر تحديث قائمة المشاريع.", true); });
    }).then(function () { return true; }).catch(function (error) {
      msg(error && error.message ? error.message : "تعذّر حفظ المشروع. لم يتم تأكيد الحفظ.", true); return false;
    });
  }
  $("wb-save").addEventListener("click", function () {
    saveProject(false).then(function (saved) { if (saved && !dirty) msg("تم حفظ المشروع بنجاح."); });
  });
  function refreshProjects() {
    return BK.listProjects("whiteboard").then(function (items) {
      var select = $("wb-projects"), current = select.value;
      select.innerHTML = '<option value="">اختر مشروعًا محفوظًا</option>';
      items.forEach(function (item) { var op = document.createElement("option"); op.value = item.id; op.textContent = item.name || "لوحة بدون اسم"; select.appendChild(op); });
      if (items.some(function (item) { return item.id === current; })) select.value = current;
    });
  }
  $("wb-refresh-projects").addEventListener("click", function () {
    refreshProjects().catch(function (error) { msg(error.message || "تعذّر تحديث قائمة المشاريع.", true); });
  });
  $("wb-load-project").addEventListener("click", function () {
    var id = $("wb-projects").value; if (!id) return;
    function openProject() {
      BK.getProject("whiteboard", id).then(function (item) {
        if (!item) { msg("المشروع المطلوب غير موجود.", true); return; }
        state = { id:item.id, name:item.name||"لوحة", type:item.type||"blank", nodes:item.nodes||[], edges:item.edges||[], view:item.view||{zoom:1,x:0,y:0}, background:item.background||"#ffffff" };
        dirty = false; selected=""; $("wb-project-name").value=state.name; $("wb-template").value=state.type; draw(); msg("تم فتح المشروع المحفوظ.");
      }).catch(function (error) { msg(error.message || "تعذّر فتح المشروع المحفوظ.", true); });
    }
    if (dirty) {
      if (!window.confirm("توجد تعديلات غير محفوظة. هل تحفظها قبل فتح المشروع الآخر؟")) return;
      saveProject(true).then(function (saved) { if (saved) openProject(); });
    } else openProject();
  });
  $("wb-delete-project").addEventListener("click", function () {
    var id=$("wb-projects").value; if(!id)return;
    if(!window.confirm("حذف المشروع المحفوظ من هذا الجهاز؟ لا يمكن التراجع عن الحذف."))return;
    BK.deleteProject("whiteboard",id).then(refreshProjects).then(function(){msg("تم حذف المشروع المحفوظ.");})
      .catch(function(error){msg(error.message || "تعذّر حذف المشروع المحفوظ.",true);});
  });
  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function(){URL.revokeObjectURL(url);},1500);
  }
  function exportBounds() {
    var minX=0,minY=0,maxX=1600,maxY=1000,padding=60;
    state.nodes.forEach(function(node){minX=Math.min(minX,Number(node.x)||0);minY=Math.min(minY,Number(node.y)||0);maxX=Math.max(maxX,(Number(node.x)||0)+(Number(node.w)||0));maxY=Math.max(maxY,(Number(node.y)||0)+(Number(node.h)||0));});
    minX-=padding;minY-=padding;maxX+=padding;maxY+=padding;
    return {x:minX,y:minY,width:Math.max(320,maxX-minX),height:Math.max(240,maxY-minY)};
  }
  function svgSource() {
    var copy=svg.cloneNode(true),bounds=exportBounds();copy.setAttribute("xmlns",ns);
    copy.setAttribute("viewBox",[bounds.x,bounds.y,bounds.width,bounds.height].join(" "));
    copy.setAttribute("width",String(Math.ceil(bounds.width)));copy.setAttribute("height",String(Math.ceil(bounds.height)));
    return new XMLSerializer().serializeToString(copy);
  }
  function applyPrintPageSize(value) {
    var allowed=["A4 landscape","A4 portrait","A3 landscape","A3 portrait"];
    if(allowed.indexOf(value)<0)value="A4 landscape";
    var style=document.getElementById("wb-print-page-style");
    if(!style){style=document.createElement("style");style.id="wb-print-page-style";document.head.appendChild(style);}
    style.textContent="@media print{@page{size:"+value+";margin:8mm}}";return value;
  }
  var printViewBox=null;
  window.addEventListener("beforeprint",function(){var bounds=exportBounds();printViewBox=svg.getAttribute("viewBox");svg.setAttribute("viewBox",[bounds.x,bounds.y,bounds.width,bounds.height].join(" "));});
  window.addEventListener("afterprint",function(){if(printViewBox)svg.setAttribute("viewBox",printViewBox);printViewBox=null;});
  $("wb-export-svg").addEventListener("click", function () { downloadBlob(new Blob([svgSource()],{type:"image/svg+xml;charset=utf-8"}),(state.name||"whiteboard")+".svg"); });
  $("wb-export-png").addEventListener("click", function () {
    var blob = new Blob([svgSource()],{type:"image/svg+xml;charset=utf-8"}), url = URL.createObjectURL(blob), image = new Image();
    image.onload = function () {
      var canvas=document.createElement("canvas"),scale=Math.min(1,5000/Math.max(image.naturalWidth,image.naturalHeight));
      canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
      var context=canvas.getContext("2d");context.fillStyle="#fff";context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);
      canvas.toBlob(function(png){if(png)downloadBlob(png,(state.name||"whiteboard")+".png");else msg("تعذّر إنشاء ملف PNG.",true);URL.revokeObjectURL(url);},"image/png");
    };
    image.onerror = function () { URL.revokeObjectURL(url); msg("تعذّر تصدير الصورة. جرّب تصدير SVG.",true); }; image.src=url;
  });
  $("wb-print").addEventListener("click", function () { window.print(); });
  $("wb-export-json").addEventListener("click", function () { downloadBlob(new Blob([JSON.stringify(state,null,2)],{type:"application/json"}),(state.name||"whiteboard")+".json"); });
  function normalizeImportedProject(data,fileName) {
    if(!data||typeof data!=="object"||!Array.isArray(data.nodes)||!Array.isArray(data.edges))throw new Error("صيغة المشروع غير صحيحة.");
    if(data.nodes.length>500)throw new Error("المشروع يتجاوز الحد المسموح: 500 عنصر.");
    if(data.edges.length>1000)throw new Error("المشروع يتجاوز الحد المسموح: 1000 رابط.");
    var allowed=["box","sticky","circle","text","image"],ids={},nodes=[];
    data.nodes.forEach(function(source,index){
      if(!source||typeof source!=="object")throw new Error("بيانات العنصر رقم "+(index+1)+" غير صحيحة.");
      var id=String(source.id||"");if(!id||id.length>100||ids[id])throw new Error("توجد معرّفات عناصر مفقودة أو مكررة.");ids[id]=true;
      var type=allowed.indexOf(source.type)>=0?source.type:"box",x=Number(source.x),y=Number(source.y),w=Number(source.w),h=Number(source.h);
      if(![x,y,w,h].every(Number.isFinite))throw new Error("إحداثيات أو أبعاد أحد العناصر غير صالحة.");
      var color=/^#[0-9a-f]{6}$/i.test(String(source.color||""))?source.color:"#315b86";
      var node={id:id,type:type,x:Math.max(-9500,Math.min(9500,x)),y:Math.max(-9500,Math.min(9500,y)),w:Math.max(50,Math.min(1600,w)),h:Math.max(40,Math.min(1000,h)),color:color,text:String(source.text||"").slice(0,300)};
      if(type==="image"){var imageData=String(source.image||"");if(imageData.length>12*1024*1024)throw new Error("إحدى الصور تتجاوز الحد المسموح داخل المشروع.");if(!/^data:image\/(?:png|jpeg|webp|svg\+xml);base64,/i.test(imageData))throw new Error("بيانات إحدى الصور غير آمنة أو غير مدعومة.");node.image=imageData;}
      nodes.push(node);
    });
    var edges=[],pairs={},graph={};
    data.edges.forEach(function(edge,index){if(!edge||!ids[String(edge.from)]||!ids[String(edge.to)]||edge.from===edge.to)throw new Error("الرابط رقم "+(index+1)+" يشير إلى عنصر غير صالح.");var key=String(edge.from)+">"+String(edge.to);if(pairs[key])throw new Error("توجد روابط مكررة في المشروع.");pairs[key]=true;(graph[edge.from]||(graph[edge.from]=[])).push(edge.to);edges.push({id:String(edge.id||BK.randomId("e_")),from:String(edge.from),to:String(edge.to)});});
    function reaches(start,goal){var stack=[start],seen={};while(stack.length){var current=stack.pop();if(current===goal)return true;if(seen[current])continue;seen[current]=true;(graph[current]||[]).forEach(function(next){stack.push(next);});}return false;}
    edges.forEach(function(edge){if(reaches(edge.to,edge.from))throw new Error("المشروع يحتوي على حلقة في شجرة العلاقات.");});
    var view=data.view||{zoom:1,x:0,y:0};if(!Number.isFinite(Number(view.zoom))||!Number.isFinite(Number(view.x))||!Number.isFinite(Number(view.y)))view={zoom:1,x:0,y:0};
    return {id:BK.randomId("board_"),name:String(data.name||String(fileName||"لوحة مستوردة").replace(/\.json$/i,"")).slice(0,100),type:["blank","mindmap","org","flow","swot","process","project","meeting","floorplan","infographic"].indexOf(data.type)>=0?data.type:"blank",nodes:nodes,edges:edges,view:{zoom:Math.max(.5,Math.min(3,Number(view.zoom))),x:Math.max(-9500,Math.min(9500,Number(view.x))),y:Math.max(-9500,Math.min(9500,Number(view.y)))},background:/^#[0-9a-f]{6}$/i.test(String(data.background||""))?data.background:"#ffffff"};
  }
  $("wb-import-json").addEventListener("change", function () {
    var file=this.files&&this.files[0]; if(!file)return;
    if(file.size>20*1024*1024){msg("ملف المشروع أكبر من الحد المسموح (20 ميغابايت).",true);this.value="";return;}
    var reader=new FileReader();
    reader.onload=function(){try{var data=JSON.parse(reader.result),normalized=normalizeImportedProject(data,file.name);if(dirty&&!window.confirm("توجد تعديلات غير محفوظة. هل تريد استبدال اللوحة الحالية بالملف المستورد؟"))return;remember();state=normalized;$("wb-project-name").value=state.name;$("wb-template").value=state.type;restoreViewport(state.view);selected="";draw();scheduleSave();msg("تم التحقق من الملف واستيراد المشروع.");}catch(error){msg(error.message||"تعذّر استيراد المشروع.",true);}};
    reader.readAsText(file,"utf-8");this.value="";
  });
  $("wb-undo").addEventListener("click",function(){if(!history.length)return;future.push(clone(state));state=history.pop();selected="";draw();scheduleSave();updateHistoryButtons();});
  $("wb-redo").addEventListener("click",function(){if(!future.length)return;history.push(clone(state));state=future.pop();selected="";draw();scheduleSave();updateHistoryButtons();});
  window.addEventListener("beforeunload",function(event){if(dirty){event.preventDefault();event.returnValue="";}});
  function initialize() {
    applyPrintPageSize($("wb-page-size").value);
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