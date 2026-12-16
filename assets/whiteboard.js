(function () {
  "use strict";
  var TG = window.TG, BK = window.BrandKit, $ = function (id) { return document.getElementById(id); };
  var root = $("whiteboard-root");
  if (!root || !TG || !BK) return;
  var shell = root.querySelector(".wb-shell"), svg = $("wb-canvas");
  var state = { id: BK.randomId("board_"), name: "تصميم جديد", type: "blank", nodes: [], edges: [], canvas: { width: 1080, height: 1350, format: "post" }, view: { zoom: 1, x: 0, y: 0 } };
  var selected = "", connectMode = false, connectFirst = "", drag = null, pan = null, viewport = { zoom: 1, x: 0, y: 0 }, history = [], future = [], saveTimer = null, dirty = false, saveRevision = 0, pagesRenderSignature = "";
  var ns = "http://www.w3.org/2000/svg";
  var shareParams=new URLSearchParams(location.search),shareFromUrl=String(shareParams.get("canvasShare")||"").slice(0,180),shareToken="",shareRole="",shareReadOnly=false,liveSocket=null,clientId=makeBoardClientId(),remoteCursors={},remoteUsers={},cursorColor="#6955c9",lastCursorAt=0;
  function makeBoardClientId(){var b=new Uint8Array(10);crypto.getRandomValues(b);return"board_"+Array.from(b).map(function(x){return x.toString(16).padStart(2,"0");}).join("");}
  function boardApi(method,path,data,token){var base=String((TG.C||{})["رابط خادم الذكاء الاصطناعي"]||"").trim().replace(/\/$/,""),headers={"Content-Type":"application/json"};if(token)headers.Authorization="Bearer "+token;return fetch(base+path,{method:method,headers:headers,body:data==null?undefined:JSON.stringify(data)}).then(function(r){return r.json().catch(function(){return{};}).then(function(v){if(!r.ok)throw new Error(v.error&&v.error.message||"تعذّر إتمام الطلب.");return v;});});}
  function boardUserName(){var a=TG.store.get("auth",{})||{};return String(a.displayName||a.name||a.username||a.email||"مشارك").slice(0,48);}
  function boardEditable(){return !shareReadOnly;}
  function applyBoardAccess(){
    $("wb-share-open").hidden=!!shareFromUrl;
    $("wb-share-status").hidden=!shareFromUrl&&!shareToken;
    if(shareFromUrl||shareToken){var count=Object.keys(remoteUsers).length+1;$("wb-share-status").textContent=shareReadOnly?"عرض فقط · "+count+" مشارك":"مشاركة مباشرة · "+count+" مشارك";}
    if(!shareReadOnly)return;
    root.classList.add("wb-readonly");
    ["wb-save","wb-undo","wb-redo","wb-connect","wb-add-child","wb-remove-parent","wb-duplicate","wb-delete","wb-layer-up","wb-layer-down","wb-page-duplicate","wb-page-delete","wb-page-add","wb-template","wb-apply-template","wb-new","wb-import-json","wb-brand-kit"].forEach(function(id){var e=$(id);if(e)e.disabled=true;});
    root.querySelectorAll("[data-add],.wb-inspector input,.wb-inspector select,.wb-inspector textarea,.wb-page-actions button").forEach(function(e){e.disabled=true;});
    $("wb-project-name").disabled=true;
  }
  function boardShareKey(){return"creative-board-share-links:"+state.id;}
  function renderBoardShareHistory(){
    var host=$("wb-share-history"),items=[];host.textContent="";try{items=JSON.parse(localStorage.getItem(boardShareKey())||"[]");}catch(_){}
    items.forEach(function(item){var row=document.createElement("div");row.className="wb-share-history-row";var a=document.createElement("a");a.href=item.url;a.textContent=(item.role==="edit"?"تعديل مباشر":"عرض فقط")+" · "+new Date(item.createdAt||Date.now()).toLocaleDateString("ar");a.target="_blank";a.rel="noopener";var b=document.createElement("button");b.type="button";b.textContent="إلغاء";b.addEventListener("click",function(){revokeBoardShare(item.token);});row.append(a,b);host.appendChild(row);});
  }
  function rememberBoardShare(item){var items=[];try{items=JSON.parse(localStorage.getItem(boardShareKey())||"[]");}catch(_){}items.unshift(item);try{localStorage.setItem(boardShareKey(),JSON.stringify(items.slice(0,12)));}catch(_){}}
  function createBoardShare(){
    if(!TG.loggedIn()){msg("سجّل الدخول لإنشاء رابط مشاركة.",true);return;}var button=$("wb-share-create"),role=$("wb-share-role").value==="edit"?"edit":"view";button.disabled=true;syncCurrentPage();state.name=$("wb-project-name").value.trim()||"تصميم جديد";
    TG.getIdToken().then(function(token){if(!token)throw new Error("انتهت الجلسة؛ سجّل الدخول مجددًا.");return boardApi("POST","/api/canvas/share",{role:role,state:clone(state)},token);}).then(function(result){
      var url=new URL(location.href);url.searchParams.set("canvasShare",result.linkToken);$("wb-share-url").value=url.toString();$("wb-share-url").dataset.token=result.linkToken;$("wb-share-result").hidden=false;
      shareToken=result.ownerToken;shareRole="owner";try{sessionStorage.setItem("whiteboard-owner-token:"+state.id,result.ownerToken);}catch(_){}try{localStorage.setItem("whiteboard-last-project",state.id);}catch(_){}
      rememberBoardShare({token:result.linkToken,url:url.toString(),role:role,createdAt:Date.now()});BK.saveProject("whiteboard",clone(state)).catch(function(){});connectBoardRoom(shareToken);renderBoardShareHistory();applyBoardAccess();msg("تم إنشاء رابط المشاركة والمزامنة المباشرة.");
    }).catch(function(e){msg(e.message||"تعذّر إنشاء رابط المشاركة.",true);}).finally(function(){button.disabled=false;});
  }
  function revokeBoardShare(token){if(!token)return;TG.getIdToken().then(function(idToken){return boardApi("DELETE","/api/canvas/share?token="+encodeURIComponent(token),null,idToken);}).then(function(){msg("تم إلغاء رابط المشاركة.");$("wb-share-result").hidden=true;$("wb-share-url").value="";renderBoardShareHistory();}).catch(function(e){msg(e.message||"تعذّر إلغاء الرابط.",true);});}
  function connectBoardRoom(token){
    if(liveSocket){try{liveSocket.close();}catch(_){}liveSocket=null;}if(!token)return;
    var base=String((TG.C||{})["رابط خادم الذكاء الاصطناعي"]||"").trim().replace(/\/$/,"");if(!base)return;var url=new URL(base+"/api/canvas/live");url.protocol=url.protocol==="https:"?"wss:":"ws:";url.searchParams.set("token",token);
    try{liveSocket=new WebSocket(url.toString());}catch(_){return;}
    liveSocket.onopen=function(){liveSocket.send(JSON.stringify({type:"presence",clientId:clientId,name:boardUserName(),color:cursorColor}));$("wb-share-status").hidden=false;applyBoardAccess();};
    liveSocket.onmessage=function(event){var data;try{data=JSON.parse(event.data);}catch(_){return;}if(data.type==="presence"){remoteUsers=data.users||{};delete remoteUsers[clientId];renderBoardCursors();applyBoardAccess();}else if(data.type==="cursor"){if(data.clientId!==clientId){remoteCursors[data.clientId]=data;renderBoardCursors();}}else if(data.type==="leave"){delete remoteUsers[data.clientId];delete remoteCursors[data.clientId];renderBoardCursors();applyBoardAccess();}else if(data.type==="state-refresh"&&data.clientId!==clientId){var active=document.activeElement;if([$("wb-node-text"),$("wb-project-name")].indexOf(active)>=0)return;loadSharedBoard(data.name);}};
    liveSocket.onclose=function(){if(shareToken===token||shareFromUrl===token)setTimeout(function(){if(shareToken===token||shareFromUrl===token)connectBoardRoom(token);},2500);};
    liveSocket.onerror=function(){msg("تعذّر الاتصال المباشر مؤقتًا.",true);};
  }
  function loadSharedBoard(editorName){
    boardApi("GET","/api/canvas/share?token="+encodeURIComponent(shareToken||shareFromUrl)).then(function(result){state=clone(result.state);ensurePageState();loadCurrentPage();selected="";dirty=false;$("wb-project-name").value=state.name||"سبورة مشتركة";$("wb-template").value=state.type||"blank";draw();applyBoardAccess();msg("تحديث مباشر من "+String(editorName||"مشارك")+".");}).catch(function(e){msg(e.message||"تعذّر جلب التحديث المباشر.",true);});
  }
  function boardPointFromEvent(event){var p=svg.createSVGPoint();p.x=event.clientX;p.y=event.clientY;var m=svg.getScreenCTM();return m?p.matrixTransform(m.inverse()):null;}
  function sendBoardCursor(event){if(!liveSocket||liveSocket.readyState!==1||Date.now()-lastCursorAt<80)return;lastCursorAt=Date.now();var p=boardPointFromEvent(event);if(p)liveSocket.send(JSON.stringify({type:"cursor",clientId:clientId,name:boardUserName(),color:cursorColor,x:p.x,y:p.y}));}
  function renderBoardCursors(){var host=$("wb-cursors");if(!host)return;host.textContent="";var rect=stage.getBoundingClientRect(),matrix=svg.getScreenCTM();if(matrix)Object.keys(remoteCursors).forEach(function(id){var c=remoteCursors[id],p=svg.createSVGPoint();p.x=c.x;p.y=c.y;var screen=p.matrixTransform(matrix),wrap=document.createElement("div");wrap.className="wb-cursor";wrap.style.left=(screen.x-rect.left)+"px";wrap.style.top=(screen.y-rect.top)+"px";var color=/^#[0-9a-f]{6}$/i.test(c.color||"")?c.color:"#6955c9",icon=document.createElementNS(ns,"svg");icon.setAttribute("viewBox","0 0 24 28");var shape=document.createElementNS(ns,"path");shape.setAttribute("d","M3 2 21 16l-8 1.5-3.4 7.4z");shape.setAttribute("fill",color);shape.setAttribute("stroke","#fff");shape.setAttribute("stroke-width","1.5");icon.appendChild(shape);var name=document.createElement("span");name.textContent=String(c.name||"مشارك").slice(0,40);name.style.background=color;wrap.append(icon,name);host.appendChild(wrap);});}
  $("wb-share-open").addEventListener("click",function(){$("wb-share-dialog").showModal();$("wb-share-result").hidden=true;renderBoardShareHistory();});
  $("wb-share-create").addEventListener("click",createBoardShare);
  $("wb-share-copy").addEventListener("click",function(){var input=$("wb-share-url");if(!input.value)return;if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(input.value).then(function(){msg("تم نسخ رابط المشاركة.");}).catch(function(){input.select();document.execCommand("copy");});else{input.select();document.execCommand("copy");}});
  $("wb-share-revoke").addEventListener("click",function(){revokeBoardShare($("wb-share-url").dataset.token);});

  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function ensurePageState() {
    if (!Array.isArray(state.pages) || !state.pages.length) {
      state.pages = [{ id: "page_1", title: "صفحة 1", nodes: state.nodes || [], edges: state.edges || [], canvas: state.canvas || { width: 1600, height: 1000, format: "board" }, view: state.view || { zoom: 1, x: 0, y: 0 }, background: state.background || "#ffffff" }];
      state.currentPageId = state.pages[0].id;
    }
    if (!state.currentPageId || !state.pages.some(function (page) { return page.id === state.currentPageId; })) state.currentPageId = state.pages[0].id;
  }
  function syncCurrentPage() {
    ensurePageState();
    var page = state.pages.find(function (item) { return item.id === state.currentPageId; });
    if (!page) return;
    page.nodes = state.nodes; page.edges = state.edges; page.canvas = canvasSize();
    page.view = state.view || { zoom: viewport.zoom, x: viewport.x, y: viewport.y };
    page.background = state.background || "#ffffff";
  }
  function loadCurrentPage() {
    ensurePageState();
    var page = state.pages.find(function (item) { return item.id === state.currentPageId; });
    state.nodes = clone(page.nodes || []); state.edges = clone(page.edges || []);
    state.canvas = clone(page.canvas || { width: 1080, height: 1350, format: "post" });
    state.view = clone(page.view || { zoom: 1, x: 0, y: 0 }); state.background = page.background || "#ffffff";
    viewport = clone(state.view);
  }
  function msg(text, bad) { $("wb-save-status").textContent = text; $("wb-save-status").style.color = bad ? "#b42318" : ""; }
  function nodeById(id) { return state.nodes.find(function (node) { return node.id === id; }); }
  function colorSet() {
    var style = getComputedStyle(shell);
    return [style.getPropertyValue("--brand-primary").trim() || "#315b86", style.getPropertyValue("--brand-secondary").trim() || "#2f8b83", style.getPropertyValue("--brand-accent").trim() || "#c69b4c"];
  }
  var CANVAS_PRESETS = { board: { width: 1600, height: 1000 }, post: { width: 1080, height: 1350 }, square: { width: 1080, height: 1080 }, story: { width: 1080, height: 1920 }, slide: { width: 1920, height: 1080 }, a4: { width: 1240, height: 1754 } };
  function canvasSize() { if (!state.canvas || !Number.isFinite(state.canvas.width) || !Number.isFinite(state.canvas.height)) state.canvas = { width: 1600, height: 1000, format: "board" }; return state.canvas; }
  function newNode(text, type, x, y, color) {
    type = type || "box";
    var dimensions = { box: [280,120], sticky: [260,170], circle: [190,150], text: [420,130], image: [360,220], triangle: [190,160], star: [170,160], arrow: [280,100], line: [280,24], pill: [280,100] }[type] || [280,120];
    return { id: BK.randomId("n_"), text: text == null ? "اكتب فكرتك هنا" : text, type: type, x: x == null ? 650 : x, y: y == null ? 390 : y,
      w: dimensions[0], h: dimensions[1], color: color || colorSet()[0], textColor: type === "sticky" ? "#273449" : type === "text" ? "#263445" : "#ffffff", fontSize: type === "text" ? 34 : 25, fontWeight: 700, align: "center" };
  }
  function remember() {
    if(shareReadOnly)return;
    syncCurrentPage();
    history.push(clone(state)); if (history.length > 40) history.shift(); future = []; updateHistoryButtons();
  }
  function updateHistoryButtons() { $("wb-undo").disabled = !history.length||shareReadOnly; $("wb-redo").disabled = !future.length||shareReadOnly; }
  function applyTemplate(type) {
    var colors = colorSet(), nodes = [], edges = [];
    function add(text, x, y, color, shape, style) { var node = newNode(text, shape || "box", x, y, color); if (style) Object.keys(style).forEach(function (key) { node[key] = style[key]; }); nodes.push(node); return node.id; }
    function edge(from, to) { edges.push({ id: BK.randomId("e_"), from: from, to: to }); }
    if (type.indexOf("design-") === 0) {
      var format = type === "design-post" ? "post" : type === "design-square" ? "square" : type === "design-story" ? "story" : type === "design-presentation" ? "slide" : "a4";
      var preset = CANVAS_PRESETS[format]; state.canvas = { width: preset.width, height: preset.height, format: format };
      var w = preset.width, h = preset.height, pad = Math.round(w * .1), minSide = Math.min(w, h), titleSize = Math.max(48, Math.round(minSide * .075));
      state.background = "#f2ecdf";
      add("", Math.round(w*.55), Math.round(h*.48), "#d6a676", "circle", { w: Math.round(minSide*.55), h: Math.round(minSide*.55), textColor: "#ffffff" });
      add("مِداد", pad, Math.round(h*.07), "#315e4b", "text", { w: Math.round(w*.8), h: 70, fontSize: Math.round(minSide*.035), textColor: "#315e4b", align: "right" });
      add("لحظات\nتُشبهك", pad, Math.round(h*.22), "#263b32", "text", { w: Math.round(w*.78), h: Math.round(h*.22), fontSize: titleSize, textColor: "#263b32", align: "right" });
      add("مجموعة جديدة بتفاصيل هادئة وألوان مستوحاة من الطبيعة.", pad, Math.round(h*.51), "#42594d", "text", { w: Math.round(w*.72), h: Math.round(h*.13), fontSize: Math.max(22, Math.round(minSide*.026)), textColor: "#42594d", align: "right", fontWeight: 500 });
      add("اكتشف المجموعة", pad, Math.round(h*.76), "#315e4b", "pill", { w: Math.round(w*.48), h: Math.max(74, Math.round(minSide*.09)), fontSize: Math.max(20, Math.round(minSide*.024)), textColor: "#ffffff" });
      add("إطلاق جديد · ٢٠٢٦", pad, Math.round(h*.91), "#315e4b", "text", { w: Math.round(w*.8), h: 54, fontSize: Math.max(16, Math.round(minSide*.018)), textColor: "#315e4b", align: "right" });
    } else {
      state.canvas = { width: CANVAS_PRESETS.board.width, height: CANVAS_PRESETS.board.height, format: "board" };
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
        var labels=["بداية","استقبال الطلب","مراجعة البيانات","اتخاذ القرار","تنفيذ الإجراء","نهاية"], previous="";
        labels.forEach(function (label,i) { var id=add(label,95+i*245,390,colors[i%3],i===0||i===5?"circle":"box"); if(previous)edge(previous,id); previous=id; });
      } else if (type === "swot") {
        add("نقاط القوة",170,190,colors[0],"sticky"); add("نقاط الضعف",840,190,colors[1],"sticky");
        add("الفرص",170,560,colors[2],"sticky"); add("التهديدات",840,560,"#b45b5b","sticky");
      } else if (type === "process") {
        var processLabels=["استلام الطلب","التحقق من البيانات","مراجعة المسؤول","الاعتماد","التنفيذ","الأرشفة"], prev="";
        processLabels.forEach(function(label,i){var id=add(label,90+i*245,390,colors[i%3],i===3?"circle":"box");if(prev)edge(prev,id);prev=id;});
      } else if (type === "project") {
        var projectRoot=add("المشروع",660,55,colors[0],"circle"), projectBranches=[];
        [["التخطيط",150,300],["التنفيذ",540,300],["المتابعة",930,300],["التسليم",1250,300]].forEach(function(d,i){var id=add(d[0],d[1],d[2],colors[(i+1)%3]);projectBranches.push(id);edge(projectRoot,id);});
        [["تحديد النطاق",150,560],["الموارد والميزانية",480,560],["مؤشرات الإنجاز",810,560],["النتائج",1140,560]].forEach(function(d,i){var id=add(d[0],d[1],d[2],colors[(i+2)%3],"sticky");edge(projectBranches[i],id);});
      } else if (type === "meeting") {
        var meetingRoot=add("موضوع الاجتماع",660,370,colors[0],"circle");
        [["الأفكار",180,150],["القرارات",1080,150],["الملاحظات",180,650],["المهام",1080,650]].forEach(function(d,i){var id=add(d[0],d[1],d[2],colors[(i+1)%3],"sticky");edge(meetingRoot,id);});
      } else if (type === "floorplan") {
        add("الاستقبال",180,150,colors[0]);add("مكتب الإدارة",570,150,colors[1]);add("الاجتماعات",960,150,colors[2]);
        add("المالية",180,470,colors[2]);add("الموظفون",570,470,colors[0]);add("الخدمات",960,470,colors[1]);
      } else if (type === "infographic") {
        var infographicRoot=add("المؤشر الرئيسي",660,70,colors[0],"circle");
        [["الإنتاجية",150,360],["الجودة",520,360],["التكلفة",890,360],["الإنجاز",1260,360]].forEach(function(d,i){var id=add(d[0],d[1],d[2],colors[(i+1)%3]);edge(infographicRoot,id);});
      }
    }
    state.type = type; state.nodes = nodes; state.edges = edges; selected = ""; connectMode = false; connectFirst = ""; viewport = { zoom: 1, x: 0, y: 0 }; state.view = { zoom: 1, x: 0, y: 0 };
    $("wb-template").value = type; draw(); scheduleSave();
  }
  function svgEl(tag, attrs) {
    var el = document.createElementNS(ns, tag);
    Object.keys(attrs || {}).forEach(function (key) { el.setAttribute(key, attrs[key]); });
    return el;
  }
  function center(node) { return { x: node.x + node.w / 2, y: node.y + node.h / 2 }; }
  function updateViewBox() {
    var canvas = canvasSize(), width = canvas.width / viewport.zoom, height = canvas.height / viewport.zoom;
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
    var canvas = canvasSize(), oldWidth = canvas.width / viewport.zoom, oldHeight = canvas.height / viewport.zoom;
    var centerX = viewport.x + oldWidth / 2, centerY = viewport.y + oldHeight / 2;
    viewport.zoom = Math.max(0.5, Math.min(3, next));
    viewport.x = centerX - (canvas.width / viewport.zoom) / 2;
    viewport.y = centerY - (canvas.height / viewport.zoom) / 2;
    updateViewBox(); scheduleSave();
  }
  function draw() {
    if (state.view) restoreViewport(state.view); else updateViewBox();
    var canvas = canvasSize(), cw = canvas.width, ch = canvas.height;
    svg.innerHTML = "";
    if ($("wb-background")) $("wb-background").value = /^#[0-9a-f]{6}$/i.test(state.background || "") ? state.background : "#ffffff";
    if ($("wb-canvas-size")) $("wb-canvas-size").value = canvas.format || "board";
    updateCustomSizeFields();
    var defs = svgEl("defs");
    var marker = svgEl("marker", { id: "wb-arrow", markerWidth: "10", markerHeight: "10", refX: "8", refY: "3", orient: "auto", markerUnits: "strokeWidth" });
    marker.appendChild(svgEl("path", { d: "M0,0 L0,6 L9,3 z", fill: colorSet()[0] })); defs.appendChild(marker);
    var grid = svgEl("pattern", { id: "wb-grid", width: "24", height: "24", patternUnits: "userSpaceOnUse" });
    grid.appendChild(svgEl("path", { d: "M24 0H0V24", fill: "none", stroke: "#e6ebf3", "stroke-width": "1" })); defs.appendChild(grid); svg.appendChild(defs);
    svg.appendChild(svgEl("rect", { id: "wb-workspace-bg", x: -10000, y: -10000, width: 20000, height: 20000, fill: canvas.format === "free" ? (state.background || "#ffffff") : "#f1f3f7" }));
    svg.appendChild(svgEl("rect", { id: "wb-workspace-grid", x: -10000, y: -10000, width: 20000, height: 20000, fill: "url(#wb-grid)" }));
    if (canvas.format !== "free") svg.appendChild(svgEl("rect", { id: "wb-artboard", x: 0, y: 0, width: cw, height: ch, fill: state.background || "#ffffff", stroke: "#cbd2de", "stroke-width": 3, rx: 8 }));
    state.edges.forEach(function (edge) {
      var a = nodeById(edge.from), b = nodeById(edge.to); if (!a || !b) return;
      var ca = center(a), cb = center(b);
      svg.appendChild(svgEl("line", { x1: ca.x, y1: ca.y, x2: cb.x, y2: cb.y, class: "wb-edge", stroke: colorSet()[1], "marker-end": "url(#wb-arrow)" }));
    });
    state.nodes.forEach(function (node) {
      var group = svgEl("g", { class: "wb-node" + (selected === node.id ? " selected" : ""), "data-node-id": node.id, transform: "translate(" + node.x + " " + node.y + ")" });
      var fill = node.color || "#315b86", stroke = node.stroke || (node.type === "text" || node.type === "image" || node.type === "line" ? "transparent" : "#ffffff");
      if (node.type === "circle") group.appendChild(svgEl("ellipse", { cx: node.w/2, cy: node.h/2, rx: node.w/2, ry: node.h/2, fill: fill, stroke: stroke, "stroke-width": 3 }));
      else if (node.type === "triangle") group.appendChild(svgEl("polygon", { points: "0,"+node.h+" "+(node.w/2)+",0 "+node.w+","+node.h, fill: fill, stroke: stroke, "stroke-width": 3, "stroke-linejoin": "round" }));
      else if (node.type === "star") { var starPoints=[]; for(var si=0;si<10;si++){var sr=si%2===0?Math.min(node.w,node.h)*.48:Math.min(node.w,node.h)*.22,sa=-Math.PI/2+si*Math.PI/5;starPoints.push((node.w/2+Math.cos(sa)*sr)+" "+(node.h/2+Math.sin(sa)*sr));} group.appendChild(svgEl("polygon",{points:starPoints.join(","),fill:fill,stroke:stroke,"stroke-width":3,"stroke-linejoin":"round"})); }
      else if (node.type === "arrow") group.appendChild(svgEl("polygon", { points: "0,"+(node.h*.3)+" "+(node.w*.62)+","+(node.h*.3)+" "+(node.w*.62)+",0 "+node.w+","+(node.h/2)+" "+(node.w*.62)+","+node.h+" "+(node.w*.62)+","+(node.h*.7)+" 0,"+(node.h*.7), fill: fill, stroke: stroke, "stroke-width": 3, "stroke-linejoin": "round" }));
      else if (node.type === "line") group.appendChild(svgEl("line", { x1: 8, y1: node.h/2, x2: node.w-8, y2: node.h/2, stroke: fill, "stroke-width": Math.max(5, Math.min(16,node.h*.45)), "stroke-linecap": "round" }));
      else { var radius = node.type === "sticky" ? 8 : node.type === "pill" ? Math.min(node.h/2,48) : 18; group.appendChild(svgEl("rect", { x: 0, y: 0, width: node.w, height: node.h, rx: radius, fill: node.type === "text" || node.type === "image" ? "transparent" : fill, stroke: stroke, "stroke-width": 3 })); }
      if (node.type === "image" && node.image) group.appendChild(svgEl("image", { x:0, y:0, width:node.w, height:node.h, href:node.image, preserveAspectRatio:"xMidYMid slice" }));
      var fontSize = Math.max(12, Math.min(120, Number(node.fontSize) || (node.type === "text" ? 34 : 25)));
      var lines = node.type === "image" || node.type === "line" ? [] : String(node.text || "").split(/\n/), wrapped = [], maxChars = Math.max(5, Math.floor((node.w-28)/(fontSize*.62)));
      lines.forEach(function(line){var words=line.split(/\s+/),current="";words.forEach(function(word){var candidate=current?current+" "+word:word;if(candidate.length>maxChars&&current){wrapped.push(current);current=word;}else current=candidate;});if(current)wrapped.push(current);});
      lines = wrapped; var maxLines = Math.max(1, Math.min(12, Math.floor((node.h-20)/(fontSize*1.25)))); if(lines.length>maxLines){lines=lines.slice(0,maxLines);lines[maxLines-1]=lines[maxLines-1].replace(/[.…]*$/,"")+"…";}
      var lineHeight = fontSize*1.25, totalHeight = Math.max(0,(lines.length-1)*lineHeight), y = node.h/2-totalHeight/2;
      var align = node.align || "center", tx = align === "right" ? node.w-16 : align === "left" ? 16 : node.w/2, anchor = align === "center" ? "middle" : "start";
      lines.forEach(function(line,index){var text=svgEl("text",{x:tx,y:y+index*lineHeight,"text-anchor":anchor,"dominant-baseline":"middle",fill:node.textColor||(node.type==="sticky"?"#273449":node.type==="text"?"#263445":"#ffffff"),"font-size":fontSize,"font-weight":node.fontWeight||700,direction:"rtl"});text.textContent=line;group.appendChild(text);});
      if(selected===node.id)group.appendChild(svgEl("rect",{class:"wb-resize-handle","data-resize-handle":"se",title:"اسحب لتغيير مقاس العنصر",x:node.w-13,y:node.h-13,width:24,height:24,rx:5,fill:colorSet()[0],stroke:"#ffffff","stroke-width":3}));
      svg.appendChild(group);
    });
    $("wb-board-caption").textContent = state.name || "تصميم جديد";
    if ($("wb-dimensions")) $("wb-dimensions").textContent = canvas.format === "free" ? "لوحة مفتوحة" : canvas.format === "custom" ? (cw + " × " + ch + " px · " + (canvas.width/customUnitPx(canvas.unit||"cm")).toFixed(1) + " × " + (canvas.height/customUnitPx(canvas.unit||"cm")).toFixed(1) + " " + ((canvas.unit||"cm")==="mm"?"مم":"سم")) : cw + " × " + ch;
    updateProperties(); renderTree(); syncCurrentPage(); renderPages(); renderBoardCursors(); applyBoardAccess();
  }
  function renderPages() {
    var host=$("wb-pages"); if(!host)return; ensurePageState();
    var signature=state.currentPageId+"|"+state.pages.map(function(page){return page.id+":"+page.title+":"+page.background;}).join(";");
    if(host.dataset.renderSignature===signature)return;host.dataset.renderSignature=signature;host.textContent="";
    state.pages.forEach(function(page,index){var button=document.createElement("button");button.type="button";button.className="wb-page-card"+(page.id===state.currentPageId?" is-active":"");button.style.setProperty("--page-color",page.background||"#fff");button.setAttribute("aria-label","فتح صفحة "+(index+1));button.setAttribute("aria-pressed",String(page.id===state.currentPageId));var number=document.createElement("span");number.textContent=String(index+1);var name=document.createElement("small");name.textContent=page.title||"صفحة";button.appendChild(number);button.appendChild(name);button.addEventListener("click",function(){switchPage(page.id);});host.appendChild(button);});
  }
  function switchPage(id) {
    syncCurrentPage(); var page=state.pages.find(function(item){return item.id===id;}); if(!page||page.id===state.currentPageId)return;
    state.currentPageId=id; loadCurrentPage(); selected=""; draw(); scheduleSave(); msg("تم فتح "+(page.title||"الصفحة")+".");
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
    var node = nodeById(selected), text = $("wb-node-text"), color = $("wb-node-color"), font = $("wb-node-font-size"), textColor = $("wb-node-text-color"), width = $("wb-node-width"), height = $("wb-node-height"), align = $("wb-node-align");
    text.disabled = !node; color.disabled = !node; font.disabled = !node; textColor.disabled = !node; width.disabled = !node; height.disabled = !node; align.disabled = !node;
    $("wb-duplicate").disabled = !node; $("wb-delete").disabled = !node;
    $("wb-selection-hint").textContent = node ? "عنصر محدد — عدّل خصائصه أدناه" : connectMode ? "اختر عنصرين لربطهما" : "حدد عنصرًا لتعديله";
    text.value = node ? node.text : ""; color.value = node ? node.color || "#315b86" : "#315b86";
    font.value = node ? node.fontSize || 25 : 25; textColor.value = node ? node.textColor || "#ffffff" : "#ffffff";
    width.value = node ? Math.round(node.w) : 280; height.value = node ? Math.round(node.h) : 120; align.value = node ? node.align || "center" : "center";
    if ($("wb-add-child")) $("wb-add-child").disabled = !node;
    if ($("wb-remove-parent")) $("wb-remove-parent").disabled = !node || !state.edges.some(function(e){return e.to===node.id;});
    var index = node ? state.nodes.findIndex(function(item){return item.id===node.id;}) : -1;
    if ($("wb-layer-up")) $("wb-layer-up").disabled = index < 0 || index >= state.nodes.length-1;
    if ($("wb-layer-down")) $("wb-layer-down").disabled = index <= 0;
  }
  function point(event) {
    var p = svg.createSVGPoint(); p.x = event.clientX; p.y = event.clientY;
    return p.matrixTransform(svg.getScreenCTM().inverse());
  }
  var stage=$("wb-stage"),dropDepth=0;
  ["dragenter","dragover"].forEach(function(type){stage.addEventListener(type,function(event){event.preventDefault();dropDepth++;stage.classList.add("is-dragging");});});
  stage.addEventListener("dragleave",function(event){event.preventDefault();dropDepth=Math.max(0,dropDepth-1);if(!dropDepth)stage.classList.remove("is-dragging");});
  stage.addEventListener("drop",function(event){event.preventDefault();dropDepth=0;stage.classList.remove("is-dragging");if(shareReadOnly)return;var files=Array.from(event.dataTransfer.files||[]).filter(function(file){return /^image\/(png|jpeg|webp|svg\+xml)$/i.test(file.type);});if(files[0])insertImageFile(files[0]);else msg("أفلت ملف صورة بصيغة PNG أو JPG أو WebP.",true);});
  svg.addEventListener("pointerdown", function (event) {
    if(shareReadOnly){var readonlyNode=event.target.closest&&event.target.closest("[data-node-id]");if(readonlyNode){selected=readonlyNode.getAttribute("data-node-id");draw();}return;}
    var group = event.target.closest && event.target.closest("[data-node-id]");
    if (!group) {
      selected = ""; draw();
      if (!connectMode) {
        pan = { clientX: event.clientX, clientY: event.clientY, x: viewport.x, y: viewport.y,
          width: canvasSize().width / viewport.zoom, height: canvasSize().height / viewport.zoom };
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
    var p = point(event), resizeHandle = event.target.closest && event.target.closest("[data-resize-handle]");
    if(resizeHandle) drag = { id:id, mode:"resize", startX:p.x, startY:p.y, startW:node.w, startH:node.h, before:clone(state) };
    else drag = { id:id, mode:"move", dx:p.x-node.x, dy:p.y-node.y, before:clone(state) };
    try { svg.setPointerCapture(event.pointerId); } catch (_) {}
    draw();
  });
  window.addEventListener("pointermove", function (event) {
    sendBoardCursor(event);
    if (pan) {
      var rect = svg.getBoundingClientRect();
      viewport.x = pan.x - (event.clientX - pan.clientX) * pan.width / Math.max(1, rect.width);
      viewport.y = pan.y - (event.clientY - pan.clientY) * pan.height / Math.max(1, rect.height);
      updateViewBox(); return;
    }
    if (!drag) return;
    var p = point(event), node = nodeById(drag.id); if (!node) return;
    if(drag.mode==="resize"){node.w=Math.max(50,Math.min(3000,drag.startW+p.x-drag.startX));node.h=Math.max(40,Math.min(3000,drag.startH+p.y-drag.startY));draw();return;}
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
    selected = node.id; draw(); $("wb-node-text").focus(); $("wb-node-text").select(); msg("عدّل النص من لوحة الخصائص.");
  });
  function addNode(type, customText) {
    remember();
    var canvas = canvasSize(), count = state.nodes.length, x = viewport.x + (canvas.width / viewport.zoom) / 2 - 140 + (count % 4) * 35, y = viewport.y + (canvas.height / viewport.zoom) / 2 - 60 + (count % 5) * 25;
    var colors = colorSet(), color = type === "sticky" ? "#f5d982" : colors[count % colors.length];
    var labels = { sticky:"ملاحظة جديدة", circle:"موضوع", text:"اكتب نصًا", image:"صورة مضافة", triangle:"مثلث", star:"نجمة", arrow:"عنوان السهم", line:"", pill:"زر جديد", box:"عنصر جديد" };
    var node = newNode(customText || (labels[type] == null ? "عنصر جديد" : labels[type]), type, x, y, color);
    if (customText && type === "text") node.fontSize = customText === "عنوان رئيسي" ? 50 : customText === "عنوان فرعي" ? 36 : 25;
    state.nodes.push(node); selected = node.id; draw(); $("wb-node-text").focus(); scheduleSave();
  }
  root.querySelectorAll("[data-add]").forEach(function (button) { button.addEventListener("click", function () { addNode(button.dataset.add, button.dataset.label); }); });
  root.querySelectorAll("[data-workspace-tab]").forEach(function(button){button.addEventListener("click",function(){var tab=button.dataset.workspaceTab;root.querySelectorAll("[data-workspace-tab]").forEach(function(item){var active=item===button;item.classList.toggle("is-active",active);item.setAttribute("aria-pressed",String(active));});root.querySelectorAll("[data-workspace-panel]").forEach(function(panel){var active=panel.dataset.workspacePanel===tab;panel.hidden=!active;panel.classList.toggle("is-active",active);});});});
  root.querySelectorAll("[data-use-template]").forEach(function(button){button.addEventListener("click",function(){ $("wb-template").value=button.dataset.useTemplate; $("wb-apply-template").click(); });});
  var templateSearch=$("wb-template-search");if(templateSearch)templateSearch.addEventListener("input",function(){var q=this.value.trim().toLowerCase();root.querySelectorAll(".wb-template-card").forEach(function(card){card.hidden=q&&!(card.dataset.search||card.textContent).toLowerCase().includes(q);});});
  var elementSearch=root.querySelector("[data-element-search]");if(elementSearch)elementSearch.addEventListener("input",function(){var q=this.value.trim().toLowerCase();root.querySelectorAll(".wb-element-card").forEach(function(card){card.hidden=q&&!card.textContent.toLowerCase().includes(q);});});
  root.querySelectorAll("[data-bg]").forEach(function(button){button.addEventListener("click",function(){$("wb-background").value=button.dataset.bg;$("wb-background").dispatchEvent(new Event("change",{bubbles:true}));});});
  $("wb-page-add").addEventListener("click",function(){syncCurrentPage();remember();var id=BK.randomId("page_"),page={id:id,title:"صفحة "+(state.pages.length+1),nodes:[],edges:[],canvas:clone(canvasSize()),view:{zoom:1,x:0,y:0},background:"#ffffff"};state.pages.push(page);state.currentPageId=id;loadCurrentPage();selected="";draw();scheduleSave();msg("تمت إضافة صفحة جديدة.");});
  $("wb-page-duplicate").addEventListener("click",function(){syncCurrentPage();remember();var current=state.pages.find(function(page){return page.id===state.currentPageId;});if(!current)return;var copy=clone(current);copy.id=BK.randomId("page_");copy.title="نسخة "+(state.pages.length+1);var index=state.pages.findIndex(function(page){return page.id===current.id;});state.pages.splice(index+1,0,copy);state.currentPageId=copy.id;loadCurrentPage();selected="";draw();scheduleSave();msg("تم تكرار الصفحة.");});
  $("wb-page-delete").addEventListener("click",function(){ensurePageState();if(state.pages.length<2){msg("يجب أن يحتوي التصميم على صفحة واحدة على الأقل.",true);return;}remember();var index=state.pages.findIndex(function(page){return page.id===state.currentPageId;});state.pages.splice(index,1);var next=state.pages[Math.max(0,index-1)];state.currentPageId=next.id;loadCurrentPage();selected="";draw();scheduleSave();msg("تم حذف الصفحة المحددة.");});
  $("wb-new-project-copy").addEventListener("click",function(){$("wb-new").click();});
  $("wb-zoom-in").addEventListener("click", function () { setZoom(viewport.zoom * 1.2); });
  $("wb-add-child").addEventListener("click",function(){var parent=nodeById(selected);if(!parent)return;remember();var child=newNode("عنصر تابع","box",parent.x+35,parent.y+parent.h+105,colorSet()[1]);state.nodes.push(child);state.edges=state.edges.filter(function(e){return !(e.from===parent.id&&e.to===child.id);});state.edges.push({id:BK.randomId("e_"),from:parent.id,to:child.id});selected=child.id;draw();scheduleSave();});
  $("wb-remove-parent").addEventListener("click",function(){if(!selected)return;remember();state.edges=state.edges.filter(function(e){return e.to!==selected;});draw();scheduleSave();});
  $("wb-background").addEventListener("change",function(){remember();state.background=this.value;draw();scheduleSave();});
  function resizeCanvasTo(width,height,format){
    var old=canvasSize();if(!Number.isFinite(width)||!Number.isFinite(height)||width<40||height<40||width>120000||height>120000){msg("أدخل مقاسًا صحيحًا للوحة.",true);return;}
    var scale=Math.min(width/old.width,height/old.height),offsetX=(width-old.width*scale)/2,offsetY=(height-old.height*scale)/2;
    remember();state.nodes.forEach(function(node){node.x=offsetX+node.x*scale;node.y=offsetY+node.y*scale;node.w*=scale;node.h*=scale;node.fontSize=Math.max(10,Math.round((node.fontSize||25)*scale));});
    state.canvas={width:width,height:height,format:format||"custom",unit:$("wb-custom-unit").value||"cm"};viewport={zoom:1,x:0,y:0};state.view={zoom:1,x:0,y:0};draw();scheduleSave();msg("تم تغيير مقاس مساحة التصميم.");
  }
  function customUnitPx(unit){return unit==="mm"?96/25.4:96/2.54;}
  function updateCustomSizeFields(){
    var fields=$("wb-custom-size-fields"),canvas=canvasSize();fields.hidden=canvas.format!=="custom";
    if(canvas.format==="custom"){var unit=canvas.unit||"cm",factor=customUnitPx(unit);$("wb-custom-unit").value=unit;if(document.activeElement!==$("wb-custom-width"))$("wb-custom-width").value=(canvas.width/factor).toFixed(1).replace(".0","");if(document.activeElement!==$("wb-custom-height"))$("wb-custom-height").value=(canvas.height/factor).toFixed(1).replace(".0","");}
  }
  $("wb-canvas-size").addEventListener("change",function(){
    var preset=CANVAS_PRESETS[this.value];if(preset){resizeCanvasTo(preset.width,preset.height,this.value);return;}
    if(this.value==="free"){remember();canvasSize().format="free";draw();scheduleSave();msg("اللوحة المفتوحة جاهزة؛ وسّع عملك بلا حدود صفحة.");return;}
    if(this.value==="custom"){canvasSize().format="custom";canvasSize().unit=canvasSize().unit||"cm";updateCustomSizeFields();draw();scheduleSave();return;}
  });
  function applyCustomCanvasSize(){
    var factor=customUnitPx($("wb-custom-unit").value),width=Number($("wb-custom-width").value)*factor,height=Number($("wb-custom-height").value)*factor;
    if(!Number.isFinite(width)||!Number.isFinite(height)){msg("أدخل العرض والارتفاع أولًا.",true);return;}
    resizeCanvasTo(width,height,"custom");
  }
  $("wb-custom-width").addEventListener("change",applyCustomCanvasSize);$("wb-custom-height").addEventListener("change",applyCustomCanvasSize);
  $("wb-custom-unit").addEventListener("change",function(){canvasSize().unit=this.value==="mm"?"mm":"cm";updateCustomSizeFields();scheduleSave();});
  $("wb-fullscreen").addEventListener("click",function(){var target=document.querySelector(".wb-main");if(!document.fullscreenElement){if(target.requestFullscreen)target.requestFullscreen();}else if(document.exitFullscreen)document.exitFullscreen();});
  $("wb-page-size").addEventListener("change",function(){var size=applyPrintPageSize(this.value);msg("تم ضبط مقاس الطباعة: "+size);});
  $("wb-copy-prompt").addEventListener("click",function(){var p=$("wb-ai-prompt").value.trim();if(!p){msg("اكتب وصف التصميم أولاً.",true);return;}var full="أنشئ تصميماً احترافياً باللغة العربية مع مراعاة اتجاه RTL. "+p+" اجعل النصوص العربية صحيحة وواضحة، والتخطيط متوازناً، ولا تضف شعارات أو بيانات غير مذكورة. أخرج تصميماً عالي الدقة مناسباً للاستخدام والطباعة.";if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(full).then(function(){msg("تم نسخ وصف التصميم. افتح Gemini والصقه في Nano Banana.");},function(){msg("تعذر النسخ التلقائي؛ حدد النص وانسخه يدوياً.",true);});}else{msg("المتصفح لا يدعم النسخ التلقائي؛ انسخ الوصف يدوياً.",true);}});
  function insertImageData(data,label){
    if(!data||String(data).length>12*1024*1024){msg("الرسم المنسوخ أكبر من الحد المسموح.",true);return;}
    remember();var canvas=canvasSize(),node=newNode(label||"رسم منسوخ","image",viewport.x+canvas.width/(2*viewport.zoom)-180,viewport.y+canvas.height/(2*viewport.zoom)-110);node.image=data;state.nodes.push(node);selected=node.id;draw();scheduleSave();msg("تم لصق الرسم على السبورة.");
  }
  function sanitizeSvgMarkup(markup){
    if(!markup||markup.length>2*1024*1024)return "";
    var doc=new DOMParser().parseFromString(markup,"image/svg+xml"),source=doc.documentElement;if(!source||String(source.localName).toLowerCase()!=="svg"||doc.querySelector("parsererror"))return "";
    var allowed=new Set(["svg","g","path","rect","circle","ellipse","line","polyline","polygon","text","tspan","defs","lineargradient","radialgradient","stop","clippath"]);
    var attrs=new Set(["id","x","y","x1","x2","y1","y2","cx","cy","r","rx","ry","width","height","viewBox","d","points","transform","fill","fill-rule","stroke","stroke-width","stroke-linecap","stroke-linejoin","stroke-dasharray","opacity","fill-opacity","stroke-opacity","font-family","font-size","font-weight","text-anchor","dominant-baseline","offset","stop-color","stop-opacity","gradientUnits","gradientTransform","clip-path","xmlns"]);
    var view=(source.getAttribute("viewBox")||"").trim().split(/[ ,]+/).map(Number);if(view.length!==4||!view.every(Number.isFinite)||view[2]<=0||view[3]<=0)return "";
    var out=document.createElementNS("http://www.w3.org/2000/svg","svg");out.setAttribute("xmlns","http://www.w3.org/2000/svg");out.setAttribute("viewBox",view.join(" "));out.setAttribute("width",String(Math.min(20000,view[2])));out.setAttribute("height",String(Math.min(20000,view[3])));
    function colorAllowed(value){var v=String(value||"").trim().toLowerCase();return ["none","transparent","currentcolor","white","black","red","blue","green"].includes(v)||(/^#[0-9a-f]{3,8}$/i.test(v))||(v.indexOf("rgb(")===0&&v.endsWith(")"))||(v.indexOf("rgba(")===0&&v.endsWith(")"))||(v.indexOf("url(#")===0&&v.endsWith(")"));}
    function copyChildren(from,to){Array.from(from.childNodes||[]).forEach(function(child){if(child.nodeType===3){if(["text","tspan"].includes(String(to.localName).toLowerCase()))to.appendChild(document.createTextNode(String(child.nodeValue||"").slice(0,500)));return;}if(child.nodeType!==1)return;var tag=String(child.localName||"");if(!allowed.has(tag.toLowerCase()))return;var next=document.createElementNS("http://www.w3.org/2000/svg",tag);Array.from(child.attributes||[]).forEach(function(a){if(!attrs.has(a.name)||a.name.toLowerCase().startsWith("on"))return;var value=String(a.value||"").slice(0,4000);if(["fill","stroke","stop-color"].includes(a.name)&&!colorAllowed(value))return;if(a.name==="id"&&!/^[A-Za-z0-9_.-]{1,80}$/.test(value))return;if(a.name==="clip-path"&&!(value.indexOf("url(#")===0&&value.endsWith(")")))return;next.setAttribute(a.name,value);});to.appendChild(next);copyChildren(child,next);});}
    copyChildren(source,out);var clean=new XMLSerializer().serializeToString(out);return clean.length<=2*1024*1024?"data:image/svg+xml;base64,"+btoa(unescape(encodeURIComponent(clean))):"";
  }
  function pasteClipboard(event){
    if(shareReadOnly||!event.clipboardData||/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)||document.activeElement.isContentEditable)return;
    var data=event.clipboardData,items=Array.from(data.items||[]),valid=["image/png","image/jpeg","image/webp","image/svg+xml"];
    var file=items.map(function(item){return item.kind==="file"?item.getAsFile():null;}).find(function(f){return f&&valid.includes(f.type);});
    if(!file&&data.files)file=Array.from(data.files).find(function(f){return valid.includes(f.type);});
    if(file){event.preventDefault();if(file.type==="image/svg+xml"){file.text().then(function(t){var d=sanitizeSvgMarkup(t);if(d)insertImageData(d,file.name||"رسم SVG");else msg("تعذّر قراءة SVG المنسوخ بأمان.",true);});}else insertImageFile(file);return;}
    var html=data.getData("text/html")||"",plain=data.getData("text/plain")||"",markup="";
    if(html){var parsed=new DOMParser().parseFromString(html,"text/html"),svgElement=parsed.querySelector("svg");if(svgElement)markup=new XMLSerializer().serializeToString(svgElement);if(!markup){var image=parsed.querySelector("img"),src=image&&image.getAttribute("src")||"";if(src.startsWith("data:image/svg+xml;base64,")){try{var raw=atob(src.split(",")[1]),bytes=Uint8Array.from(raw,function(ch){return ch.charCodeAt(0);}),svgText=new TextDecoder().decode(bytes),clean=sanitizeSvgMarkup(svgText);if(clean){event.preventDefault();insertImageData(clean,image.alt||"رسم SVG من Canva");return;}}catch(_){}}else if(["data:image/png;base64,","data:image/jpeg;base64,","data:image/webp;base64,"].some(function(prefix){return src.startsWith(prefix); })){event.preventDefault();insertImageData(src,image.alt||"رسم من Canva");return;}}}
    if(!markup&&plain.trim().slice(0,4).toLowerCase()==="<svg")markup=plain.trim();
    if(markup){var safe=sanitizeSvgMarkup(markup);if(safe){event.preventDefault();insertImageData(safe,"شكل من Canva");}else msg("تعذّر استيراد الرسم المنسوخ بأمان. جرّب SVG أو PNG.",true);}
  }
  document.addEventListener("paste",pasteClipboard);
  function insertImageFile(file){if(!file)return;if(file.size>8*1024*1024){msg("حجم الصورة يتجاوز 8 ميغابايت.",true);return;}if(file.type==="image/svg+xml"){file.text().then(function(text){var safe=sanitizeSvgMarkup(text);if(safe)insertImageData(safe,file.name||"رسم SVG");else msg("تعذّر استيراد ملف SVG بأمان.",true);});return;}var reader=new FileReader();reader.onload=function(){insertImageData(String(reader.result),file.name||"صورة منسوخة");};reader.readAsDataURL(file);}
  $("wb-image-upload").addEventListener("change",function(){var file=this.files&&this.files[0];insertImageFile(file);this.value="";});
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
  $("wb-node-font-size").addEventListener("change",function(){var node=nodeById(selected);if(!node)return;remember();node.fontSize=Math.max(12,Math.min(120,Number(this.value)||25));draw();scheduleSave();});
  $("wb-node-text-color").addEventListener("change",function(){var node=nodeById(selected);if(!node)return;remember();node.textColor=this.value;draw();scheduleSave();});
  $("wb-node-width").addEventListener("change",function(){var node=nodeById(selected);if(!node)return;remember();node.w=Math.max(40,Math.min(3000,Number(this.value)||node.w));draw();scheduleSave();});
  $("wb-node-height").addEventListener("change",function(){var node=nodeById(selected);if(!node)return;remember();node.h=Math.max(30,Math.min(3000,Number(this.value)||node.h));draw();scheduleSave();});
  $("wb-node-align").addEventListener("change",function(){var node=nodeById(selected);if(!node)return;remember();node.align=this.value;draw();scheduleSave();});
  $("wb-delete").addEventListener("click", function () { if (!selected) return; remember(); state.nodes = state.nodes.filter(function (node) { return node.id !== selected; }); state.edges = state.edges.filter(function (edge) { return edge.from !== selected && edge.to !== selected; }); selected = ""; draw(); scheduleSave(); });
  $("wb-duplicate").addEventListener("click", function () { var node = nodeById(selected); if (!node) return; remember(); var copy = clone(node); copy.id = BK.randomId("n_"); copy.x += 35; copy.y += 35; copy.text += " - نسخة"; state.nodes.push(copy); selected = copy.id; draw(); scheduleSave(); });
  function moveLayer(delta){var index=state.nodes.findIndex(function(node){return node.id===selected;});var next=index+delta;if(index<0||next<0||next>=state.nodes.length)return;remember();var item=state.nodes[index];state.nodes.splice(index,1);state.nodes.splice(next,0,item);draw();scheduleSave();}
  $("wb-layer-up").addEventListener("click",function(){moveLayer(1)});$("wb-layer-down").addEventListener("click",function(){moveLayer(-1)});
  $("wb-apply-template").addEventListener("click", function () {
    var type = $("wb-template").value;
    if (state.nodes.length && !window.confirm("سيستبدل القالب الحالي عناصر اللوحة. هل تريد المتابعة؟")) return;
    remember(); applyTemplate(type); msg("تم تحميل القالب. أضف العناصر وعدّلها كما تريد.");
  });
  $("wb-new").addEventListener("click", function () {
    if ((state.nodes.length || dirty) && !window.confirm("إنشاء تصميم جديد؟ سيتم حفظ التعديلات الحالية أولاً.")) return;
    var begin = function () {
      remember(); state = { id: BK.randomId("board_"), name: "تصميم جديد", type: "blank", nodes: [], edges: [], canvas: {width:1080,height:1350,format:"post"}, view: { zoom: 1, x: 0, y: 0 }, pages:[{id:"page_1",title:"صفحة 1",nodes:[],edges:[],canvas:{width:1080,height:1350,format:"post"},view:{zoom:1,x:0,y:0},background:"#ffffff"}],currentPageId:"page_1",background:"#ffffff" };
      viewport = { zoom: 1, x: 0, y: 0 }; selected = ""; $("wb-project-name").value = state.name; $("wb-template").value = state.type; draw(); scheduleSave();
    };
    if (dirty) saveProject(true).then(function (saved) { if (saved) begin(); }); else begin();
  });
  $("wb-project-name").addEventListener("input", function () { state.name = this.value.slice(0,100); $("wb-board-caption").textContent = state.name; scheduleSave(); });
  function scheduleSave() {
    if(shareReadOnly)return;
    dirty = true; saveRevision += 1; clearTimeout(saveTimer); msg("تغييرات غير محفوظة…");
    saveTimer = setTimeout(function () { saveProject(true); }, 900);
  }
  function saveProject(silent) {
    if(shareReadOnly)return Promise.resolve(false);
    syncCurrentPage();state.name=$("wb-project-name").value.trim()||"تصميم جديد";
    var revision=saveRevision,snapshot=clone(state),local=TG.loggedIn()?BK.saveProject("whiteboard", snapshot):Promise.resolve();
    return local.then(function(){if(TG.loggedIn()){try{localStorage.setItem("whiteboard-last-project",state.id);}catch(_){}}if(shareToken&&shareRole!=="view")return boardApi("POST","/api/canvas/share?token="+encodeURIComponent(shareToken),{state:snapshot,clientId:clientId,name:boardUserName()});return null;}).then(function(){
      if(revision===saveRevision)dirty=false;
      msg(shareToken?"تم حفظ التغييرات ومزامنتها مباشرة.":TG.loggedIn()?"تم الحفظ على هذا الجهاز بنجاح.":"تمت مزامنة التغييرات.");
      return TG.loggedIn()?refreshProjects().catch(function(){msg("حُفظ المشروع، لكن تعذّر تحديث قائمة المشاريع.",true);}):true;
    }).then(function(){return true;}).catch(function(error){msg(error&&error.message?error.message:"تعذّر حفظ المشروع. لم يتم تأكيد الحفظ.",true);return false;});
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
        openLocalProject(item);msg("تم فتح المشروع المحفوظ.");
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
    var canvas=canvasSize(),minX=0,minY=0,maxX=canvas.width,maxY=canvas.height,padding=canvas.format==="board"?60:0;
    state.nodes.forEach(function(node){minX=Math.min(minX,Number(node.x)||0);minY=Math.min(minY,Number(node.y)||0);maxX=Math.max(maxX,(Number(node.x)||0)+(Number(node.w)||0));maxY=Math.max(maxY,(Number(node.y)||0)+(Number(node.h)||0));});
    minX-=padding;minY-=padding;maxX+=padding;maxY+=padding;
    return {x:minX,y:minY,width:Math.max(320,maxX-minX),height:Math.max(240,maxY-minY)};
  }
  function svgSource() {
    var copy=svg.cloneNode(true),bounds=exportBounds(),workspaceBg=copy.querySelector("#wb-workspace-bg"),workspaceGrid=copy.querySelector("#wb-workspace-grid");if(workspaceBg)workspaceBg.remove();if(workspaceGrid)workspaceGrid.remove();copy.setAttribute("xmlns",ns);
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
  function normalizeImportedProject(data,fileName,skipPages) {
    if(!data||typeof data!=="object"||!Array.isArray(data.nodes)||!Array.isArray(data.edges))throw new Error("صيغة المشروع غير صحيحة.");
    if(data.nodes.length>500)throw new Error("المشروع يتجاوز الحد المسموح: 500 عنصر.");
    if(data.edges.length>1000)throw new Error("المشروع يتجاوز الحد المسموح: 1000 رابط.");
    var allowed=["box","sticky","circle","text","image","triangle","star","arrow","line","pill"],ids={},nodes=[];
    data.nodes.forEach(function(source,index){
      if(!source||typeof source!=="object")throw new Error("بيانات العنصر رقم "+(index+1)+" غير صحيحة.");
      var id=String(source.id||"");if(!id||id.length>100||ids[id])throw new Error("توجد معرّفات عناصر مفقودة أو مكررة.");ids[id]=true;
      var type=allowed.indexOf(source.type)>=0?source.type:"box",x=Number(source.x),y=Number(source.y),w=Number(source.w),h=Number(source.h);
      if(![x,y,w,h].every(Number.isFinite))throw new Error("إحداثيات أو أبعاد أحد العناصر غير صالحة.");
      var color=/^#[0-9a-f]{6}$/i.test(String(source.color||""))?source.color:"#315b86";
      var node={id:id,type:type,x:Math.max(-9500,Math.min(9500,x)),y:Math.max(-9500,Math.min(9500,y)),w:Math.max(40,Math.min(3000,w)),h:Math.max(30,Math.min(3000,h)),color:color,text:String(source.text||"").slice(0,300),fontSize:Math.max(12,Math.min(120,Number(source.fontSize)||25)),textColor:/^#[0-9a-f]{6}$/i.test(String(source.textColor||""))?source.textColor:(type==="sticky"?"#273449":type==="text"?"#263445":"#ffffff"),fontWeight:Number(source.fontWeight)===500?500:700,align:["left","center","right"].indexOf(source.align)>=0?source.align:"center"};
      if(type==="image"){var imageData=String(source.image||"");if(imageData.length>12*1024*1024)throw new Error("إحدى الصور تتجاوز الحد المسموح داخل المشروع.");if(!/^data:image\/(?:png|jpeg|webp|svg\+xml);base64,/i.test(imageData))throw new Error("بيانات إحدى الصور غير آمنة أو غير مدعومة.");node.image=imageData;}
      nodes.push(node);
    });
    var edges=[],pairs={},graph={};
    data.edges.forEach(function(edge,index){if(!edge||!ids[String(edge.from)]||!ids[String(edge.to)]||edge.from===edge.to)throw new Error("الرابط رقم "+(index+1)+" يشير إلى عنصر غير صالح.");var key=String(edge.from)+">"+String(edge.to);if(pairs[key])throw new Error("توجد روابط مكررة في المشروع.");pairs[key]=true;(graph[edge.from]||(graph[edge.from]=[])).push(edge.to);edges.push({id:String(edge.id||BK.randomId("e_")),from:String(edge.from),to:String(edge.to)});});
    function reaches(start,goal){var stack=[start],seen={};while(stack.length){var current=stack.pop();if(current===goal)return true;if(seen[current])continue;seen[current]=true;(graph[current]||[]).forEach(function(next){stack.push(next);});}return false;}
    edges.forEach(function(edge){if(reaches(edge.to,edge.from))throw new Error("المشروع يحتوي على حلقة في شجرة العلاقات.");});
    var view=data.view||{zoom:1,x:0,y:0};if(!Number.isFinite(Number(view.zoom))||!Number.isFinite(Number(view.x))||!Number.isFinite(Number(view.y)))view={zoom:1,x:0,y:0};
    var normalized = {id:BK.randomId("board_"),name:String(data.name||String(fileName||"لوحة مستوردة").replace(/\.json$/i,"")).slice(0,100),type:["blank","mindmap","org","flow","swot","process","project","meeting","floorplan","infographic","design-post","design-square","design-story","design-presentation","design-poster"].indexOf(data.type)>=0?data.type:"blank",canvas:(function(){var c=data.canvas||{},format=CANVAS_PRESETS[c.format]?c.format:(["custom","free"].indexOf(c.format)>=0?c.format:"board"),base=CANVAS_PRESETS[format]||CANVAS_PRESETS.board;return{width:Number.isFinite(Number(c.width))&&Number(c.width)>=40&&Number(c.width)<=120000?Number(c.width):base.width,height:Number.isFinite(Number(c.height))&&Number(c.height)>=40&&Number(c.height)<=120000?Number(c.height):base.height,format:format,unit:c.unit==="mm"?"mm":"cm"};})(),nodes:nodes,edges:edges,view:{zoom:Math.max(.5,Math.min(3,Number(view.zoom))),x:Math.max(-9500,Math.min(9500,Number(view.x))),y:Math.max(-9500,Math.min(9500,Number(view.y)))},background:/^#[0-9a-f]{6}$/i.test(String(data.background||""))?data.background:"#ffffff"};
    if(!skipPages){
      if(Array.isArray(data.pages)&&data.pages.length){
        if(data.pages.length>30)throw new Error("المشروع يتجاوز الحد المسموح: 30 صفحة.");
        var usedPageIds={};
        normalized.pages=data.pages.map(function(source,index){
          var pageData=normalizeImportedProject({name:data.name,type:source.type||data.type,nodes:source.nodes,edges:source.edges,canvas:source.canvas,view:source.view,background:source.background},fileName,true);
          var pageId=String(source.id||("page_"+(index+1)));if(usedPageIds[pageId])pageId=BK.randomId("page_");usedPageIds[pageId]=true;
          return {id:pageId,title:String(source.title||("صفحة "+(index+1))).slice(0,60),nodes:pageData.nodes,edges:pageData.edges,canvas:pageData.canvas,view:pageData.view,background:pageData.background};
        });
        var activePage=normalized.pages.find(function(page){return page.id===data.currentPageId;})||normalized.pages[0];
        normalized.currentPageId=activePage.id;normalized.nodes=clone(activePage.nodes);normalized.edges=clone(activePage.edges);normalized.canvas=clone(activePage.canvas);normalized.view=clone(activePage.view);normalized.background=activePage.background;
      } else {
        normalized.pages=[{id:"page_1",title:"صفحة 1",nodes:normalized.nodes,edges:normalized.edges,canvas:normalized.canvas,view:normalized.view,background:normalized.background}];
        normalized.currentPageId="page_1";
      }
    }
    return normalized;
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
  window.addEventListener("keydown",function(event){if(shareReadOnly)return;var tag=(event.target&&event.target.tagName||"").toLowerCase(),editing=tag==="input"||tag==="textarea"||tag==="select"||event.target&&event.target.isContentEditable,mod=event.ctrlKey||event.metaKey,key=event.key.toLowerCase();if(mod&&key==="s"){event.preventDefault();$("wb-save").click();return;}if(mod&&key==="z"){event.preventDefault();$(event.shiftKey?"wb-redo":"wb-undo").click();return;}if(mod&&key==="d"&&!editing&&selected){event.preventDefault();$("wb-duplicate").click();return;}if(!editing&&(event.key==="Delete"||event.key==="Backspace")&&selected){event.preventDefault();$("wb-delete").click();}});
  window.addEventListener("beforeunload",function(event){if(dirty){event.preventDefault();event.returnValue="";}});
  function openLocalProject(item){
    if(!item)return;if(liveSocket){try{liveSocket.close();}catch(_){}liveSocket=null;}shareToken="";shareRole="";remoteCursors={};remoteUsers={};state={id:item.id,name:item.name||"تصميم",type:item.type||"blank",nodes:item.nodes||[],edges:item.edges||[],canvas:item.canvas||{width:1080,height:1350,format:"post"},view:item.view||{zoom:1,x:0,y:0},background:item.background||"#ffffff",pages:item.pages||null,currentPageId:item.currentPageId||null};
    ensurePageState();loadCurrentPage();dirty=false;selected="";$("wb-project-name").value=state.name;$("wb-template").value=state.type;draw();try{localStorage.setItem("whiteboard-last-project",state.id);}catch(_){}
    var owner="";try{owner=sessionStorage.getItem("whiteboard-owner-token:"+state.id)||"";}catch(_){}if(owner){shareToken=owner;shareRole="owner";connectBoardRoom(owner);}
  }
  function initializeSharedBoard(){
    shareToken=shareFromUrl;boardApi("GET","/api/canvas/share?token="+encodeURIComponent(shareFromUrl)).then(function(result){
      state=clone(result.state);shareRole=result.role||"view";shareReadOnly=shareRole==="view";ensurePageState();loadCurrentPage();$("wb-project-name").value=state.name||"سبورة مشتركة";$("wb-template").value=state.type||"blank";$("wb-access").hidden=true;
      draw();applyBoardAccess();connectBoardRoom(shareFromUrl);msg(shareReadOnly?"رابط عرض فقط.":"لديك صلاحية التعديل المباشر.");
    }).catch(function(error){shell.hidden=true;var gate=$("wb-access");gate.hidden=false;gate.textContent=error.message||"رابط المشاركة غير صالح أو أُلغي.";gate.classList.add("wb-share-error");});
  }
  function initialize() {
    ensurePageState();$("wb-template").value=state.type||"blank";loadCurrentPage();applyPrintPageSize($("wb-page-size").value);
    if(shareFromUrl){initializeSharedBoard();return;}
    if(!TG.loggedIn()){TG.goLogin();return;}
    TG.allowedIds().then(function(ids){
      if(ids.indexOf("whiteboard")<0){var gate=$("wb-access");gate.hidden=false;gate.appendChild(TG.deniedCard());shell.hidden=true;return;}
      BK.mount($("wb-brand-kit"),{onApply:function(brand){BK.applyTo(shell,brand);draw();}});
      BK.getActive().then(function(brand){if(brand)BK.applyTo(shell,brand);draw();});
      refreshProjects().then(function(){var last="";try{last=localStorage.getItem("whiteboard-last-project")||"";}catch(_){}if(last)return BK.getProject("whiteboard",last).then(function(item){if(item)openLocalProject(item);else draw();});draw();}).catch(function(){draw();});
      updateHistoryButtons();var auth=TG.store.get("auth",{})||{};var uid=String(auth.uid||"a");cursorColor=["#257c91","#34785c","#bd7b35","#735fce","#3d69a5","#bb5960"][parseInt(uid,36)%6]||"#6955c9";
    }).catch(function(){TG.goLogin();});
  }
  initialize();
})();
