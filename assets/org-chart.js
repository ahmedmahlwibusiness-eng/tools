(function () {
  "use strict";
  var TG=window.TG,BK=window.BrandKit,$=function(id){return document.getElementById(id);};
  var root=$("org-root"),svg=$("org-canvas"),stage=$("org-stage");
  if(!root||!svg||!stage||!TG||!BK)return;
  var NS="http://www.w3.org/2000/svg",params=new URLSearchParams(location.search);
  var shareFromUrl=String(params.get("share")||"").slice(0,180),shareRole="",liveToken="",liveSocket=null,shareReadOnly=false;
  var clientId=makeId("client_"),cursorColor="#6955c9",selected="",linkMode=false,linkParent="",zoom=1,pan=null;
  var history=[],future=[],saveTimer=0,toastTimer=0,lastCursorAt=0,remoteCursors={},remoteUsers={},syncingRemote=false;
  var COLORS=["#257c91","#34785c","#bd7b35","#735fce","#3d69a5","#bb5960","#507b69","#17817d"];
  var STYLES=["ribbon","portrait","classic","executive","outline","circle","pill","compact"];
  var PRESETS={"a4-l":[29.7,21],"a4-p":[21,29.7],"a3-l":[42,29.7],"a3-p":[29.7,42],"a2-l":[59.4,42],"a2-p":[42,59.4]};
  var TEMPLATES={
    accounting:{title:"شجرة الحسابات",search:"محاسبة مالية حسابات",items:[["الإدارة المالية","المدير المالي",-1,"executive"],["رئيس الحسابات","رئيس الحسابات",0,"ribbon"],["المحاسبة العامة","محاسب عام",1,"portrait"],["حسابات العملاء","محاسب العملاء",1,"classic"],["حسابات الموردين","محاسب الموردين",1,"outline"],["الخزينة والبنوك","أمين الخزينة",0,"pill"],["الرواتب","محاسب الرواتب",0,"compact"],["التكاليف","محاسب التكاليف",0,"circle"],["الأصول الثابتة","محاسب الأصول",2,"portrait"],["الإيرادات","محاسب الإيرادات",2,"classic"],["الضرائب","مسؤول الضرائب",0,"outline"],["التقارير","محلل مالي",0,"pill"]]},
    company:{title:"شركة عامة",search:"شركة ادارة تنفيذي",items:[["المدير العام","الرئيس التنفيذي",-1,"executive"],["المالية","مدير المالية",0,"ribbon"],["الموارد البشرية","مدير الموارد",0,"portrait"],["التشغيل","مدير العمليات",0,"classic"],["المبيعات","مدير المبيعات",0,"outline"],["التقنية","مدير التقنية",0,"pill"],["التوظيف","مسؤول التوظيف",2,"compact"],["التدريب","مسؤول التدريب",2,"circle"],["الجودة","مدير الجودة",3,"ribbon"],["الخدمات","مدير الخدمات",3,"portrait"],["الحسابات","رئيس الحسابات",1,"classic"],["الخزينة","أمين الصندوق",1,"outline"]]},
    finance:{title:"إدارة مالية",search:"ميزانية مراجعة تدقيق",items:[["مدير الشؤون المالية","المدير المالي",-1,"executive"],["الحسابات","رئيس الحسابات",0,"ribbon"],["المراجعة الداخلية","مدقق داخلي",0,"outline"],["التخطيط المالي","محلل مالي",0,"portrait"],["الموازنة","مسؤول الموازنة",2,"pill"],["التحصيل","مسؤول التحصيل",1,"classic"],["المشتريات","مدير المشتريات",0,"circle"],["المدفوعات","مسؤول المدفوعات",1,"compact"]]},
    retail:{title:"سلسلة متاجر",search:"تجزئة فروع مبيعات متجر",items:[["المدير التنفيذي","مدير السلسلة",-1,"executive"],["العمليات","مدير العمليات",0,"ribbon"],["المنطقة الشمالية","مدير منطقة",1,"portrait"],["المنطقة الجنوبية","مدير منطقة",1,"classic"],["المتجر الرئيسي","مدير فرع",2,"outline"],["المبيعات","مدير المبيعات",0,"pill"],["التسويق","مدير التسويق",0,"circle"],["المخزون","مدير المخزون",0,"compact"]]},
    hospital:{title:"مستشفى",search:"صحة طبيب مستشفى",items:[["مدير المستشفى","المدير العام",-1,"executive"],["الإدارة الطبية","المدير الطبي",0,"ribbon"],["الطوارئ","رئيس الطوارئ",1,"portrait"],["العيادات","رئيس العيادات",1,"classic"],["المختبر","رئيس المختبر",1,"outline"],["التمريض","مدير التمريض",0,"pill"],["الصيدلية","مدير الصيدلية",0,"circle"],["المالية","مدير المالية",0,"compact"]]},
    school:{title:"مدرسة",search:"تعليم مدرسة اكاديمية",items:[["مدير المدرسة","مدير",-1,"executive"],["الشؤون التعليمية","وكيل المدرسة",0,"ribbon"],["اللغة العربية","رئيس القسم",1,"portrait"],["الرياضيات","رئيس القسم",1,"classic"],["العلوم","رئيس القسم",1,"outline"],["شؤون الطلاب","مرشد طلابي",0,"pill"],["الأنشطة","مشرف الأنشطة",0,"circle"],["الإدارة","إداري",0,"compact"]]},
    factory:{title:"مصنع",search:"إنتاج جودة صناعة",items:[["مدير المصنع","مدير الموقع",-1,"executive"],["الإنتاج","مدير الإنتاج",0,"ribbon"],["التعبئة","مشرف خط",1,"portrait"],["التشغيل","مشرف تشغيل",1,"classic"],["الصيانة","مدير الصيانة",0,"outline"],["الجودة والسلامة","مدير الجودة",0,"pill"],["المخازن","أمين المخزن",0,"circle"],["الموارد البشرية","مدير الموارد",0,"compact"]]},
    software:{title:"فريق تقني",search:"برمجة تقنية فريق تطوير",items:[["مدير المنتج","مالك المنتج",-1,"executive"],["التطوير","قائد التطوير",0,"ribbon"],["الواجهة الأمامية","مهندس واجهات",1,"portrait"],["الخلفية والبيانات","مهندس برمجيات",1,"classic"],["الاختبار","مهندس جودة",0,"outline"],["التصميم","مصمم تجربة",0,"pill"],["الدعم","مسؤول الدعم",0,"circle"]]},
    government:{title:"جهة حكومية",search:"حكومي مؤسسة إدارة",items:[["رئيس الجهة","رئيس",-1,"executive"],["مكتب الرئيس","مدير المكتب",0,"ribbon"],["الشؤون القانونية","مدير الإدارة",0,"portrait"],["الشؤون المالية","مدير الإدارة",0,"classic"],["الموارد البشرية","مدير الإدارة",0,"outline"],["الخدمات","مدير الخدمات",0,"pill"],["التدقيق","مدير التدقيق",0,"circle"],["الفروع","مدير الفروع",0,"compact"]]},
    construction:{title:"شركة مقاولات",search:"مشاريع هندسة موقع بناء",items:[["المدير العام","المدير التنفيذي",-1,"executive"],["المشاريع","مدير المشاريع",0,"ribbon"],["الهندسة","مدير هندسي",1,"portrait"],["الموقع الأول","مدير موقع",1,"classic"],["الموقع الثاني","مدير موقع",1,"outline"],["المشتريات","مدير المشتريات",0,"pill"],["السلامة","مسؤول السلامة",0,"circle"],["المعدات","مدير المعدات",0,"compact"]]},
    nonprofit:{title:"جمعية أهلية",search:"جمعية خيرية تطوع",items:[["مجلس الإدارة","رئيس المجلس",-1,"executive"],["المدير التنفيذي","مدير تنفيذي",0,"ribbon"],["البرامج","مدير البرامج",1,"portrait"],["التطوع","منسق المتطوعين",1,"classic"],["الشراكات","مدير الشراكات",1,"outline"],["المالية","أمين الصندوق",0,"pill"],["الإعلام","مسؤول الإعلام",1,"circle"]]},
    hotel:{title:"فندق",search:"سياحة ضيافة استقبال",items:[["مدير الفندق","المدير العام",-1,"executive"],["الاستقبال","مدير الاستقبال",0,"ribbon"],["الحجوزات","مشرف حجوزات",1,"portrait"],["خدمة الغرف","مدير الخدمات",0,"classic"],["المطعم","مدير المطعم",0,"outline"],["الصيانة","مشرف الصيانة",0,"pill"],["المحاسبة","رئيس الحسابات",0,"circle"]]},
    project:{title:"فريق مشروع",search:"خطة إدارة مهام مشروع",items:[["مدير المشروع","مدير المشروع",-1,"executive"],["التخطيط","مخطط المشروع",0,"ribbon"],["التصميم","مصمم",0,"portrait"],["التنفيذ","قائد التنفيذ",0,"classic"],["الجودة","مسؤول الجودة",0,"outline"],["التواصل","مسؤول التواصل",0,"pill"],["المخاطر","محلل مخاطر",0,"circle"]]},
    startup:{title:"شركة ناشئة",search:"ستارت اب ريادة اعمال ناشئة",items:[["المؤسس والمدير","الرئيس التنفيذي",-1,"executive"],["المنتج","مدير المنتج",0,"ribbon"],["الهندسة","قائد التقنية",0,"portrait"],["التسويق","مدير النمو",0,"classic"],["المبيعات","قائد المبيعات",0,"outline"],["العمليات","مدير العمليات",0,"pill"],["الدعم","مسؤول دعم العملاء",4,"compact"]]},
    university:{title:"جامعة",search:"جامعة كلية تعليم أكاديمي",items:[["رئيس الجامعة","رئيس الجامعة",-1,"executive"],["الشؤون الأكاديمية","نائب الرئيس",0,"ribbon"],["كلية العلوم","العميد",1,"portrait"],["كلية الإدارة","العميد",1,"classic"],["كلية الهندسة","العميد",1,"outline"],["القبول والتسجيل","المدير",0,"pill"],["البحث العلمي","المدير",0,"circle"]]},
    restaurant:{title:"مطعم",search:"مطعم مقهى ضيافة أغذية",items:[["مدير المطعم","المدير العام",-1,"executive"],["المطبخ","الشيف التنفيذي",0,"ribbon"],["التحضير","رئيس الطهاة",1,"portrait"],["الخدمة","مدير الصالة",0,"classic"],["الطلبات والتوصيل","مشرف التوصيل",0,"outline"],["المشتريات","مسؤول التوريد",0,"pill"],["الحسابات","محاسب",0,"compact"]]},
    media:{title:"فريق إعلامي",search:"إعلام محتوى نشر صحافة",items:[["رئيس التحرير","المدير المسؤول",-1,"executive"],["التحرير","مدير التحرير",0,"ribbon"],["الكتابة","محرر محتوى",1,"portrait"],["التصميم","مدير التصميم",0,"classic"],["الفيديو","منتج مرئي",0,"outline"],["النشر الرقمي","مدير المنصات",0,"pill"],["العلاقات العامة","مسؤول التواصل",0,"circle"]]},
    logistics:{title:"شركة لوجستية",search:"نقل شحن مخازن لوجستيات",items:[["مدير العمليات","المدير التنفيذي",-1,"executive"],["النقل","مدير النقل",0,"ribbon"],["المستودعات","مدير المستودعات",0,"portrait"],["التوزيع","مدير التوزيع",0,"classic"],["خدمة العملاء","مدير الخدمة",0,"outline"],["التخطيط","محلل سلسلة الإمداد",0,"pill"],["السلامة","مسؤول السلامة",0,"compact"]]}
  };
  var state={id:BK.randomId("org_"),name:"الهيكل التنظيمي",type:"org",direction:"down",gap:76,canvas:{mode:"free",unit:"cm",width:42,height:29.7,preset:"custom"},nodes:[],edges:[]};
  function makeId(prefix){var a=new Uint8Array(12);crypto.getRandomValues(a);return prefix+Array.prototype.map.call(a,function(v){return v.toString(16).padStart(2,"0");}).join("");}
  function clone(v){return JSON.parse(JSON.stringify(v));}
  function el(name,attrs){var n=document.createElementNS(NS,name);Object.keys(attrs||{}).forEach(function(k){n.setAttribute(k,attrs[k]);});return n;}
  function toast(s,bad){var n=$("org-toast");n.textContent=s;n.classList.toggle("is-error",!!bad);n.classList.add("is-visible");clearTimeout(toastTimer);toastTimer=setTimeout(function(){n.classList.remove("is-visible");},3200);}
  function status(s,bad){$("org-save-status").textContent=s;$("org-save-status").classList.toggle("is-error",!!bad);}
  function baseUrl(){return String((TG.C||{})["رابط خادم الذكاء الاصطناعي"]||"").trim().replace(/\/$/,"");}
  function request(method,path,data,token){var headers={"Content-Type":"application/json"};if(token)headers.Authorization="Bearer "+token;return fetch(baseUrl()+path,{method:method,headers:headers,body:data==null?undefined:JSON.stringify(data)}).then(function(r){return r.json().catch(function(){return{};}).then(function(j){if(!r.ok)throw new Error(j.error&&j.error.message||"تعذّر إتمام الطلب.");return j;});});}
  function userName(){var a=TG.store.get("auth",{})||{};return String(a.displayName||a.name||a.username||a.email||"مشارك").slice(0,48);}
  function editable(){return !shareReadOnly;}
  function node(id){return state.nodes.find(function(n){return n.id===id;})||null;}
  function sizeFor(style){return style==="circle"?[190,164]:style==="compact"?[226,94]:style==="pill"?[238,100]:[260,118];}
  function addNodeData(name,role,parentId,index,style){var d=sizeFor(style||STYLES[index%STYLES.length]);return{id:makeId("n_"),type:"box",name:name||"قسم جديد",role:role||"",text:(name||"قسم جديد")+(role?"\n"+role:""),parentId:parentId||"",order:index,x:0,y:0,w:d[0],h:d[1],color:COLORS[index%COLORS.length],orgStyle:style||STYLES[index%STYLES.length]};}
  function childrenMap(){var out={};state.nodes.forEach(function(n){if(n.parentId)(out[n.parentId]||(out[n.parentId]=[])).push(n);});Object.keys(out).forEach(function(k){out[k].sort(function(a,b){return a.order-b.order;});});return out;}
  function normalize(){
    var seen=new Set(),ids=new Set();
    state.nodes=state.nodes.slice(0,800).map(function(n,i){n=n&&typeof n==="object"?n:{};var id=String(n.id||makeId("n_")).slice(0,80);if(ids.has(id))id=makeId("n_");ids.add(id);
      var name=String(n.name||String(n.text||"").split(/\r?\n/)[0]||"قسم جديد").slice(0,90),role=String(n.role||String(n.text||"").split(/\r?\n/)[1]||"").slice(0,90),style=STYLES.indexOf(n.orgStyle)>=0?n.orgStyle:"ribbon";
      return{id:id,type:"box",name:name,role:role,text:name+(role?"\n"+role:""),parentId:String(n.parentId||""),order:Number.isFinite(Number(n.order))?Number(n.order):i,x:0,y:0,w:sizeFor(style)[0],h:sizeFor(style)[1],color:/^#[0-9a-f]{6}$/i.test(String(n.color||""))?n.color:COLORS[i%COLORS.length],orgStyle:style};
    });
    state.nodes.forEach(function(n){if(!ids.has(n.parentId)||n.parentId===n.id)n.parentId="";});
    var byId={};state.nodes.forEach(function(n){byId[n.id]=n;});
    state.nodes.forEach(function(n){var cur=n,chain=new Set();while(cur&&cur.parentId){if(chain.has(cur.id)){n.parentId="";break;}chain.add(cur.id);cur=byId[cur.parentId];}});
    state.edges=state.nodes.filter(function(n){return n.parentId;}).map(function(n){return{id:"edge_"+n.id,from:n.parentId,to:n.id};});
    state.name=String(state.name||"الهيكل التنظيمي").slice(0,100);state.direction=state.direction==="right"?"right":"down";state.gap=Math.max(35,Math.min(150,Number(state.gap)||76));
    state.canvas=state.canvas||{};state.canvas.mode=state.canvas.mode==="fixed"?"fixed":"free";state.canvas.unit=state.canvas.unit==="mm"?"mm":"cm";
    state.canvas.width=Math.max(1,Math.min(3000,Number(state.canvas.width)||42));state.canvas.height=Math.max(1,Math.min(3000,Number(state.canvas.height)||29.7));
    state.canvas.preset=String(state.canvas.preset||"custom");
    var depthMemo={};function depth(n,d){if(!n||!n.parentId)return d;return depthMemo[n.id]|| (depthMemo[n.id]=depth(byId[n.parentId],d+1));}
    state.nodes.forEach(function(n){if(depth(n,0)>24)n.parentId="";});
    state.edges=state.nodes.filter(function(n){return n.parentId;}).map(function(n){return{id:"edge_"+n.id,from:n.parentId,to:n.id};});
  }
  function loadState(source){if(!source||!Array.isArray(source.nodes))throw new Error("ملف الهيكل غير صالح.");state={id:String(source.id||BK.randomId("org_")),name:String(source.name||"الهيكل التنظيمي"),type:"org",direction:source.direction||"down",gap:source.gap,canvas:clone(source.canvas||{}),nodes:clone(source.nodes),edges:Array.isArray(source.edges)?clone(source.edges):[]};normalize();}
  function pxUnit(unit){return unit==="mm"?96/25.4:96/2.54;}
  function canvasPx(){return{width:state.canvas.width*pxUnit(state.canvas.unit),height:state.canvas.height*pxUnit(state.canvas.unit)};}
  function roots(){return state.nodes.filter(function(n){return !n.parentId;}).sort(function(a,b){return a.order-b.order;});}
  function layout(){
    normalize();var kids=childrenMap(),gap=Math.max(36,state.gap),pad=100,stepX=310,stepY=236,spans={};
    function span(id){if(spans[id])return spans[id];var n=node(id),arr=kids[id]||[],total=arr.reduce(function(s,c){return s+span(c.id);},0)+Math.max(0,arr.length-1)*gap;return spans[id]=state.direction==="down"?Math.max(n.w,total):Math.max(n.h,total);}
    var rs=roots(),total=rs.reduce(function(s,r){return s+span(r.id);},0)+Math.max(0,rs.length-1)*gap*1.45;
    var maxDepth=0;
    function depth(id,d){maxDepth=Math.max(maxDepth,d);(kids[id]||[]).forEach(function(c){depth(c.id,d+1);});}
    rs.forEach(function(r){depth(r.id,0);});
    var width=state.direction==="down"?Math.max(900,total+pad*2):Math.max(900,pad*2+(maxDepth+1)*stepX);
    var height=state.direction==="down"?Math.max(650,pad*2+(maxDepth+1)*stepY):Math.max(650,total+pad*2);
    function placeDown(id,x,d){var n=node(id),arr=kids[id]||[],s=span(id),childrenWidth=arr.reduce(function(sum,c){return sum+span(c.id);},0)+Math.max(0,arr.length-1)*gap,cur=x+(s-childrenWidth)/2;n.x=x+(s-n.w)/2;n.y=pad+d*stepY;arr.forEach(function(c){placeDown(c.id,cur,d+1);cur+=span(c.id)+gap;});}
    function placeRight(id,bx,y,d){var n=node(id),arr=kids[id]||[],s=span(id),childrenHeight=arr.reduce(function(sum,c){return sum+span(c.id);},0)+Math.max(0,arr.length-1)*gap,cur=y+(s-childrenHeight)/2;n.x=bx-(d+1)*stepX;n.y=cur+(s-n.h)/2;arr.forEach(function(c){placeRight(c.id,bx,cur,d+1);cur+=span(c.id)+gap;});}
    var cursor=pad;
    rs.forEach(function(r){if(state.direction==="down"){placeDown(r.id,cursor,0);cursor+=span(r.id)+gap*1.45;}else{placeRight(r.id,width-pad,cursor,0);cursor+=span(r.id)+gap*1.45;}});
    if(state.canvas.mode==="free"){state.canvas.width=Number((width/pxUnit(state.canvas.unit)).toFixed(1));state.canvas.height=Number((height/pxUnit(state.canvas.unit)).toFixed(1));}
    return{width:width,height:height,pad:pad,page:canvasPx()};
  }
  function currentView(bounds){
    var base=state.canvas.mode==="fixed"?bounds.page:{width:bounds.width,height:bounds.height};
    var w=base.width/zoom,h=base.height/zoom;
    if(!svg.dataset.view){svg.dataset.view=[0,0,base.width,base.height].join(" ");zoom=1;w=base.width;h=base.height;}
    var v=svg.dataset.view.split(" ").map(Number);if(v.length===4&&v.every(Number.isFinite)){var oldZoom=base.width/v[2];if(Math.abs(oldZoom-zoom)>.01){var cx=v[0]+v[2]/2,cy=v[1]+v[3]/2;v=[cx-w/2,cy-h/2,w,h];svg.dataset.view=v.join(" ");}}
    return svg.dataset.view;
  }
  function setZoom(next){var b=layout(),base=state.canvas.mode==="fixed"?b.page:{width:b.width,height:b.height},v=svg.dataset.view?svg.dataset.view.split(" ").map(Number):[0,0,base.width,base.height],cx=v[0]+v[2]/2,cy=v[1]+v[3]/2;zoom=Math.max(.15,Math.min(4,next));var w=base.width/zoom,h=base.height/zoom;svg.dataset.view=[cx-w/2,cy-h/2,w,h].join(" ");draw();}
  function fitView(){zoom=1;var b=layout(),base=state.canvas.mode==="fixed"?b.page:{width:b.width,height:b.height};svg.dataset.view=[0,0,base.width,base.height].join(" ");draw();}
  function addText(group,text,x,y,width,maxLines,size,color,weight){
    var words=String(text||"").split(/\s+/),lines=[],line="";
    words.forEach(function(word){var next=line?line+" "+word:word;if(next.length>22&&line){lines.push(line);line=word;}else line=next;});if(line)lines.push(line);lines=lines.slice(0,maxLines);
    var start=y-(lines.length-1)*size*.55,t=el("text",{x:x,y:start,"text-anchor":"middle","dominant-baseline":"middle",direction:"rtl",fill:color,"font-size":size,"font-weight":weight||600,"font-family":"IBM Plex Sans Arabic,Arial,sans-serif"});
    lines.forEach(function(line,i){var sp=el("tspan",{x:x,dy:i===0?0:size*1.08});sp.textContent=line;t.appendChild(sp);});group.appendChild(t);
  }
  function person(group,x,y,color,scale){
    scale=scale||1;group.appendChild(el("circle",{cx:x,cy:y,r:22*scale,fill:color}));
    group.appendChild(el("circle",{cx:x,cy:y-6*scale,r:6.5*scale,fill:"#fff"}));
    group.appendChild(el("path",{d:"M"+(x-12*scale)+" "+(y+13*scale)+"c1-9 5-13 12-13s11 4 12 13z",fill:"#fff"}));
  }
  function drawNode(n){
    var style=n.orgStyle||"ribbon",g=el("g",{class:"org-node"+(n.id===selected?" is-selected":"")+(n.parentId?"":" is-root"),"data-node-id":n.id,transform:"translate("+n.x+" "+n.y+")"});
    var fill=n.color,card,center=n.w/2;
    if(style==="circle"){card=el("ellipse",{class:"org-card",cx:center,cy:n.h/2,rx:n.w/2-3,ry:n.h/2-3,fill:"#fff",stroke:fill});g.appendChild(card);person(g,center,n.h*.34,fill,.92);addText(g,n.name,center,n.h*.7,n.w-24,2,16,"#233246",700);if(n.role)addText(g,n.role,center,n.h*.86,n.w-24,1,12,"#68778a",500);if(n.id===selected)g.appendChild(el("ellipse",{cx:center,cy:n.h/2,rx:n.w/2-1,ry:n.h/2-1,fill:"none",stroke:"#705bd0","stroke-width":4,"stroke-dasharray":"8 6"}));return g;}
    var radius=style==="pill"?48:style==="compact"?13:style==="outline"?9:style==="executive"?16:14;
    card=el("rect",{class:"org-card",x:1,y:1,width:n.w-2,height:n.h-2,rx:radius,fill:style==="executive"?fill:(style==="portrait"?"#f8fafc":"#fff"),stroke:fill,"stroke-width":style==="executive"?0:2});g.appendChild(card);
    if(style==="executive"){person(g,center,31,"#ffffff",.68);addText(g,n.name,center,75,n.w-22,1,19,"#fff",700);if(n.role)addText(g,n.role,center,99,n.w-22,1,13,"#f3f0ff",500);if(n.id===selected)g.appendChild(el("rect",{x:-5,y:-5,width:n.w+10,height:n.h+10,rx:18,fill:"none",stroke:"#705bd0","stroke-width":4,"stroke-dasharray":"8 6"}));return g;}
    if(style==="ribbon"){g.appendChild(el("rect",{x:7,y:7,width:n.w-14,height:8,rx:4,fill:fill}));g.appendChild(el("path",{d:"M"+(n.w*.40)+" "+(n.h-35)+" H"+(n.w-8)+" V"+(n.h-10)+" H"+(n.w*.40)+" L"+(n.w*.34)+" "+(n.h-22)+" Z",fill:"#f6deb9"}));addText(g,n.name,n.w*.65,49,n.w*.58,2,18,"#263448",700);if(n.role)addText(g,n.role,n.w*.68,n.h-23,n.w*.55,1,12,"#8b5a22",500);return g;}
    if(style==="portrait"||style==="classic"){person(g,43,n.h/2,fill,.9);addText(g,n.name,n.w*.62,n.h*.42,n.w*.68,2,17,"#263448",700);if(n.role)addText(g,n.role,n.w*.62,n.h*.68,n.w*.68,2,12,"#718094",500);}
    else if(style==="compact"||style==="pill"){person(g,34,n.h/2,fill,.64);addText(g,n.name,n.w*.60,n.h*.39,n.w*.70,2,15,"#263448",700);if(n.role)addText(g,n.role,n.w*.60,n.h*.69,n.w*.70,1,11,"#718094",500);}
    else{addText(g,n.name,center,n.h*.43,n.w-28,2,18,"#263448",700);if(n.role)addText(g,n.role,center,n.h*.72,n.w-28,2,12,"#718094",500);}
    if(n.id===selected)g.appendChild(el("rect",{x:-5,y:-5,width:n.w+10,height:n.h+10,rx:style==="circle"?n.h/2:15,fill:"none",stroke:"#705bd0","stroke-width":3,"stroke-dasharray":"8 6"}));
    return g;
  }
  function connector(parent,child){
    if(state.direction==="down"){var x1=parent.x+parent.w/2,y1=parent.y+parent.h,x2=child.x+child.w/2,y2=child.y,mid=(y1+y2)/2;return"M"+x1+" "+y1+" V"+mid+" H"+x2+" V"+y2;}
    var x1=parent.x,y1=parent.y+parent.h/2,x2=child.x+child.w,y2=child.y+child.h/2,mid=(x1+x2)/2;return"M"+x1+" "+y1+" H"+mid+" V"+y2+" H"+x2;
  }
  function safeViewBox(bounds){var base=state.canvas.mode==="fixed"?bounds.page:{width:bounds.width,height:bounds.height};return base.width+" "+base.height;}
  function draw(){
    var b=layout();svg.textContent="";var base=state.canvas.mode==="fixed"?b.page:{width:b.width,height:b.height};
    if(!svg.dataset.view)svg.dataset.view=[0,0,base.width,base.height].join(" ");
    else{var view=svg.dataset.view.split(" ").map(Number);if(view.length!==4||!view.every(Number.isFinite))svg.dataset.view=[0,0,base.width,base.height].join(" ");}
    svg.setAttribute("viewBox",svg.dataset.view);svg.setAttribute("preserveAspectRatio","xMidYMid meet");
    var defs=el("defs",{}),marker=el("marker",{id:"org-arrow",markerWidth:9,markerHeight:9,refX:7,refY:3,orient:"auto"});marker.appendChild(el("path",{d:"M0 0 L0 6 L8 3z",fill:"#8995a4"}));defs.appendChild(marker);
    var grid=el("pattern",{id:"org-grid",width:28,height:28,patternUnits:"userSpaceOnUse"});grid.appendChild(el("path",{d:"M28 0H0V28",fill:"none",stroke:"#e4e8ee","stroke-width":1}));defs.appendChild(grid);svg.appendChild(defs);
    svg.appendChild(el("rect",{x:-10000,y:-10000,width:30000,height:30000,fill:"url(#org-grid)"}));
    if(state.canvas.mode==="fixed")svg.appendChild(el("rect",{class:"org-artboard",x:0,y:0,width:b.page.width,height:b.page.height,fill:"#fff",stroke:"#cbd4df","stroke-width":3,rx:8}));
    var offsetX=state.canvas.mode==="fixed"&&b.width<b.page.width?(b.page.width-b.width)/2:0,offsetY=state.canvas.mode==="fixed"&&b.height<b.page.height?(b.page.height-b.height)/2:0,by={};
    state.nodes.forEach(function(n){by[n.id]=n;});
    state.nodes.forEach(function(n){if(n.parentId&&by[n.parentId]){var p=by[n.parentId];svg.appendChild(el("path",{class:"org-connector"+(!p.parentId?" is-root-line":""),d:connector({x:p.x+offsetX,y:p.y+offsetY,w:p.w,h:p.h},{x:n.x+offsetX,y:n.y+offsetY,w:n.w,h:n.h}),"marker-end":"url(#org-arrow)"}));}});
    state.nodes.forEach(function(n){var copy=Object.assign({},n,{x:n.x+offsetX,y:n.y+offsetY});svg.appendChild(drawNode(copy));});
    $("org-empty").hidden=state.nodes.length>0;$("org-count").textContent=state.nodes.length+" منصب";var overflow=state.canvas.mode==="fixed"&&(b.width>b.page.width||b.height>b.page.height);$("org-overflow").hidden=!overflow;
    updateForm();renderTree();updateInspector();updateControls();renderCursors();
  }
  function updateForm(){
    if(document.activeElement!==$("org-project-name"))$("org-project-name").value=state.name;$("org-direction").value=state.direction;$("org-gap").value=state.gap;$("org-canvas-mode").value=state.canvas.mode;$("org-unit").value=state.canvas.unit;
    $("org-width").value=String(state.canvas.width);$("org-height").value=String(state.canvas.height);$("org-size-preset").value=state.canvas.preset||"custom";
    root.querySelectorAll(".org-size-field,.org-preset-field").forEach(function(x){x.hidden=state.canvas.mode!=="fixed";});
    $("org-canvas-info").textContent=state.canvas.mode==="free"?"لوحة مفتوحة · تتسع تلقائيًا":state.canvas.width+" × "+state.canvas.height+" "+(state.canvas.unit==="cm"?"سم":"مم");
  }
  function renderTree(){
    var host=$("org-tree"),q=$("org-tree-search").value.trim().toLocaleLowerCase("ar"),kids=childrenMap(),seen={},visible={};host.textContent="";
    if(q)state.nodes.forEach(function(n){if((n.name+" "+n.role).toLocaleLowerCase("ar").includes(q)){visible[n.id]=true;var p=node(n.parentId),loop=0;while(p&&loop++<30){visible[p.id]=true;p=node(p.parentId);}}});
    function addRow(n,depth){if(seen[n.id]||(q&&!visible[n.id]))return;seen[n.id]=true;var r=document.createElement("button");r.type="button";r.className="org-tree-row"+(n.id===selected?" is-active":"")+(n.parentId?"":" is-root");r.style.setProperty("--depth",Math.min(depth,12));r.dataset.nodeId=n.id;r.draggable=editable();r.title=(n.parentId?"فرعي":"رئيسي")+" · اسحب إلى عنصر آخر لربطه";
      var ic=document.createElement("span");ic.className="org-tree-root-icon";ic.textContent=n.parentId?"↳":"⌂";var label=document.createElement("span");label.className="org-tree-label";label.textContent=n.name;var level=document.createElement("small");level.className="org-tree-level";level.textContent=n.parentId?"فرعي":"رئيسي";r.append(ic,label,level);
      r.addEventListener("click",function(){if(!editable())return;if(linkMode){if(linkParent===n.id){toast("لا يمكن ربط العنصر بنفسه.",true);return;}setParent(n.id,linkParent);linkParent="";setLinkMode(false);return;}selected=n.id;draw();});
      r.addEventListener("dragstart",function(e){e.dataTransfer.setData("text/org-node",n.id);e.dataTransfer.effectAllowed="move";});r.addEventListener("dragover",function(e){e.preventDefault();r.classList.add("is-drop-target");});r.addEventListener("dragleave",function(){r.classList.remove("is-drop-target");});r.addEventListener("drop",function(e){e.preventDefault();r.classList.remove("is-drop-target");var id=e.dataTransfer.getData("text/org-node");if(id&&id!==n.id)setParent(id,n.id);});
      host.appendChild(r);(kids[n.id]||[]).forEach(function(c){addRow(c,depth+1);});}
    roots().forEach(function(n){addRow(n,0);});state.nodes.forEach(function(n){if(!seen[n.id])addRow(n,0);});
    if(!host.children.length){var empty=document.createElement("div");empty.className="org-tree-empty";empty.textContent=state.nodes.length?"لا توجد نتيجة مطابقة.":"لا توجد مناصب بعد.";host.appendChild(empty);}
  }
  function depthOf(n){var d=0,p=node(n.parentId),seen=new Set();while(p&&!seen.has(p.id)){seen.add(p.id);d++;p=node(p.parentId);}return d;}
  function updateInspector(){
    var n=node(selected);["org-node-name","org-node-role","org-node-style","org-node-color"].forEach(function(id){$(id).disabled=!n||!editable();});
    if(document.activeElement!==$("org-node-name"))$("org-node-name").value=n?n.name:"";if(document.activeElement!==$("org-node-role"))$("org-node-role").value=n?n.role:"";$("org-node-style").value=n?n.orgStyle:"ribbon";$("org-node-color").value=n?n.color:"#257c91";
    $("org-selection-label").textContent=n?(n.parentId?"منصب فرعي · المستوى "+(depthOf(n)+1):"منصب رئيسي · نقطة بداية"):shareReadOnly?"صلاحية عرض فقط":"اختر عنصرًا من الشجرة أو اللوحة";
    $("org-node-level").textContent=n?(n.parentId?"فرعي من "+(node(n.parentId)||{}).name:"رئيسي"):"—";$("org-delete-subtree").disabled=!n||!editable();$("org-delete-node").disabled=!n||!editable();
  }
  function updateControls(){
    var can=editable();["org-add-root","org-add-child","org-add-sibling","org-link-mode","org-auto-layout","org-save","org-project-name","org-direction","org-gap","org-canvas-mode","org-width","org-height","org-unit","org-size-preset","org-template-select","org-use-template"].forEach(function(id){var e=$(id);if(e)e.disabled=!can||(id==="org-add-child"||id==="org-add-sibling")&&!selected;});
    $("org-live-status").hidden=!shareRole;$("org-share-open").hidden=shareReadOnly||!!shareFromUrl;$("org-collab-count").hidden=!shareRole;updateHistoryButtons();
  }
  function updateHistoryButtons(){$("org-undo").disabled=!history.length||!editable();$("org-redo").disabled=!future.length||!editable();}
  function remember(){if(!editable()||syncingRemote)return;history.push(clone(state));if(history.length>60)history.shift();future=[];updateHistoryButtons();}
  function setLinkMode(on){linkMode=!!on;$("org-link-mode").setAttribute("aria-pressed",String(linkMode));if(!on){linkParent="";$("org-link-hint").textContent="اختر عنصرًا ثم اربطه بوالده";}else $("org-link-hint").textContent="اختر العنصر الذي سيصبح فرعًا";}
  function isDescendant(parentId,maybeChild){var cur=node(maybeChild),seen=new Set();while(cur&&cur.parentId&&!seen.has(cur.id)){if(cur.parentId===parentId)return true;seen.add(cur.id);cur=node(cur.parentId);}return false;}
  function setParent(childId,parentId){if(childId===parentId||isDescendant(childId,parentId)){toast("هذا الربط سينشئ حلقة في الشجرة.",true);return;}var c=node(childId);if(!c)return;remember();c.parentId=parentId||"";c.order=Date.now();normalize();selected=c.id;draw();fitView();saveSoon();toast(parentId?"تم ربط المنصب كفرع.":"أصبح المنصب رئيسيًا.");}
  function addNode(parentId,sibling){if(!editable())return;remember();var source=parentId?node(parentId):null,attach=sibling&&source?source.parentId:(source?source.id:""),n=addNodeData("قسم جديد","المسمى الوظيفي",attach,state.nodes.length);if(sibling&&source)n.order=source.order+.5;state.nodes.push(n);normalize();selected=n.id;draw();fitView();saveSoon();$("org-node-name").focus();$("org-node-name").select();}
  function deleteNode(subtree){var n=node(selected);if(!n||!editable())return;if(!window.confirm(subtree?"سيُحذف هذا المنصب وكل فروعه. هل تتابع؟":"سيُحذف هذا المنصب وتصبح فروعه مناصب رئيسية. هل تتابع؟"))return;remember();if(subtree){var kids=childrenMap(),remove=new Set([n.id]),stack=(kids[n.id]||[]).map(function(c){return c.id;});while(stack.length){var id=stack.pop();if(remove.has(id))continue;remove.add(id);(kids[id]||[]).forEach(function(c){stack.push(c.id);});}state.nodes=state.nodes.filter(function(x){return!remove.has(x.id);});}else{state.nodes.forEach(function(x){if(x.parentId===n.id)x.parentId=n.parentId||"";});state.nodes=state.nodes.filter(function(x){return x.id!==n.id;});}selected="";normalize();draw();fitView();saveSoon();}
  function applyTemplate(id,ask){var t=TEMPLATES[id];if(!t||!editable())return;if(ask&&state.nodes.length&&!window.confirm("سيستبدل النموذج الحالي. احفظ نسخة منه إذا أردت الاحتفاظ به. متابعة؟"))return;remember();state.id=BK.randomId("org_");state.name=t.title;state.nodes=[];t.items.forEach(function(a,i){var parent=a[2]>=0&&state.nodes[a[2]]?state.nodes[a[2]].id:"";state.nodes.push(addNodeData(a[0],a[1],parent,i,a[3]));});state.canvas.preset="custom";normalize();selected=state.nodes[0]?state.nodes[0].id:"";$("org-project-name").value=state.name;history=[];future=[];draw();fitView();refreshProjects();saveSoon();toast("تم فتح نموذج "+t.title+".");}
  function renderTemplates(){
    var grid=$("org-template-grid"),select=$("org-template-select");grid.textContent="";select.textContent="";
    Object.keys(TEMPLATES).forEach(function(id){var t=TEMPLATES[id],op=document.createElement("option");op.value=id;op.textContent=t.title;select.appendChild(op);var b=document.createElement("button");b.type="button";b.className="org-template-card";b.dataset.template=id;b.dataset.search=(t.title+" "+t.search).toLocaleLowerCase("ar");var icon=document.createElement("i"),label=document.createElement("span"),small=document.createElement("small");label.textContent=t.title;small.textContent=t.items.length+" مناصب";b.append(icon,label,small);b.addEventListener("click",function(){select.value=id;applyTemplate(id,true);});grid.appendChild(b);});
    select.value=TEMPLATES[params.get("template")]?params.get("template"):"accounting";
  }
  function saveLocal(){if(!TG.loggedIn())return Promise.resolve();return BK.saveProject("whiteboard",clone(state)).then(function(){try{localStorage.setItem("org-chart-last-project",state.id);}catch(_){};});}
  function saveSoon(){if(!editable()||syncingRemote)return;status(liveToken?"جارٍ مزامنة التغييرات…":"حفظ التغييرات…");clearTimeout(saveTimer);saveTimer=setTimeout(function(){saveLocal().then(function(){if(liveToken&&shareRole!=="view")return request("POST","/api/org-charts/share?token="+encodeURIComponent(liveToken),{state:clone(state),clientId:clientId,name:userName()});}).then(function(){status(liveToken?"تمت المزامنة مباشرة.":"تم الحفظ على هذا الجهاز.");}).catch(function(e){status(e.message||"تعذّر الحفظ.",true);});},500);}
  function refreshProjects(){return BK.listProjects("whiteboard").then(function(items){var s=$("org-projects");s.textContent="";var first=document.createElement("option");first.value="";first.textContent="اختر مشروعًا محفوظًا";s.appendChild(first);items.forEach(function(p){var o=document.createElement("option");o.value=p.id;o.textContent=p.name||"هيكل بلا اسم";s.appendChild(o);});return items;}).catch(function(){return[];});}
  function loadProject(id){if(!id)return;BK.getProject("whiteboard",id).then(function(p){if(!p)return;loadState(p);selected=state.nodes[0]?state.nodes[0].id:"";history=[];future=[];draw();fitView();status("تم فتح المشروع المحفوظ.");var key="org-chart-owner-token:"+state.id,token="";try{token=sessionStorage.getItem(key)||"";}catch(_){}if(token){liveToken=token;shareRole="owner";connect(token);}try{localStorage.setItem("org-chart-last-project",state.id);}catch(_){};}).catch(function(e){toast(e.message||"تعذّر فتح المشروع.",true);});}
  function historyMove(back){var from=back?history:future,to=back?future:history;if(!from.length)return;to.push(clone(state));state=from.pop();normalize();selected=node(selected)?selected:(state.nodes[0]&&state.nodes[0].id||"");draw();saveSoon();updateHistoryButtons();}
  function renderShareHistory(){var host=$("org-share-history");host.textContent="";var items=[];try{items=JSON.parse(localStorage.getItem("org-chart-share-links:"+state.id)||"[]");}catch(_){}items.forEach(function(item){var row=document.createElement("div");row.className="org-share-history-row";var a=document.createElement("a");a.href=item.url;a.textContent=(item.role==="edit"?"تعديل مباشر":"عرض فقط")+" · "+new Date(item.createdAt||Date.now()).toLocaleDateString("ar");a.target="_blank";a.rel="noopener";var b=document.createElement("button");b.type="button";b.className="org-danger-btn";b.textContent="إلغاء";b.addEventListener("click",function(){revoke(item.token);});row.append(a,b);host.appendChild(row);});}
  function rememberShare(item){var key="org-chart-share-links:"+state.id,items=[];try{items=JSON.parse(localStorage.getItem(key)||"[]");}catch(_){}items.unshift(item);try{localStorage.setItem(key,JSON.stringify(items.slice(0,12)));}catch(_){}}
  function createShare(){
    if(!TG.loggedIn()){toast("سجّل الدخول لإنشاء رابط مشاركة.",true);return;}var button=$("org-create-share"),role=$("org-share-role").value==="edit"?"edit":"view";button.disabled=true;status("جارٍ إنشاء رابط المشاركة…");
    TG.getIdToken().then(function(token){if(!token)throw new Error("انتهت الجلسة. سجّل الدخول مجددًا.");return request("POST","/api/org-charts/share",{role:role,state:clone(state)},token);}).then(function(r){
      var url=new URL(location.href);url.searchParams.set("share",r.linkToken);$("org-share-url").value=url.toString();$("org-share-url").dataset.token=r.linkToken;$("org-share-result").hidden=false;
      try{sessionStorage.setItem("org-chart-owner-token:"+state.id,r.ownerToken);}catch(_){}liveToken=r.ownerToken;shareRole="owner";shareReadOnly=false;connect(liveToken);rememberShare({token:r.linkToken,url:url.toString(),role:role,createdAt:Date.now()});renderShareHistory();updateControls();status("تم إنشاء رابط "+(role==="edit"?"للتعديل المباشر":"للعرض")+".");toast("شارك الرابط مع من تريد.");
    }).catch(function(e){toast(e.message||"تعذّر إنشاء الرابط.",true);status(e.message||"تعذّر إنشاء الرابط.",true);}).finally(function(){button.disabled=false;});
  }
  function revoke(token){if(!token)return;TG.getIdToken().then(function(id){return request("DELETE","/api/org-charts/share?token="+encodeURIComponent(token),null,id);}).then(function(){toast("تم إلغاء رابط المشاركة.");$("org-share-result").hidden=true;$("org-share-url").value="";renderShareHistory();}).catch(function(e){toast(e.message||"تعذّر إلغاء الرابط.",true);});}
  function connect(token){
    if(liveSocket){try{liveSocket.close();}catch(_){}liveSocket=null;}var base=baseUrl();if(!base||!token)return;var u=new URL(base+"/api/org-charts/live");u.protocol=u.protocol==="https:"?"wss:":"ws:";u.searchParams.set("token",token);
    try{liveSocket=new WebSocket(u.toString());}catch(_){return;}
    liveSocket.onopen=function(){status("متصل بالمشاركين مباشرة.");liveSocket.send(JSON.stringify({type:"presence",clientId:clientId,name:userName(),color:cursorColor}));};
    liveSocket.onmessage=function(event){var m;try{m=JSON.parse(event.data);}catch(_){return;}if(m.type==="presence"){remoteUsers=m.users||{};delete remoteUsers[clientId];renderCursors();}else if(m.type==="cursor"){if(m.clientId!==clientId){remoteCursors[m.clientId]=m;renderCursors();}}else if(m.type==="leave"){delete remoteUsers[m.clientId];delete remoteCursors[m.clientId];renderCursors();}else if(m.type==="state-refresh"&&m.clientId!==clientId){var active=document.activeElement;if([$("org-node-name"),$("org-node-role"),$("org-project-name")].indexOf(active)>=0)return;request("GET","/api/org-charts/share?token="+encodeURIComponent(liveToken)).then(function(r){try{syncingRemote=true;loadState(r.state);selected=node(selected)?selected:"";draw();saveLocal();status("تحديث مباشر من "+String(m.name||"مشارك")+".");}catch(_){}finally{syncingRemote=false;}}).catch(function(){});}};
    liveSocket.onclose=function(){if(liveToken===token){status("انقطع الاتصال؛ جارٍ إعادة المحاولة.");setTimeout(function(){if(liveToken===token)connect(token);},2800);}};liveSocket.onerror=function(){status("تعذّر الاتصال المباشر مؤقتًا.",true);};
  }
  function sendCursor(e){if(!liveSocket||liveSocket.readyState!==1)return;var now=Date.now();if(now-lastCursorAt<70)return;lastCursorAt=now;var p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;var mat=svg.getScreenCTM();if(!mat)return;var q=p.matrixTransform(mat.inverse());liveSocket.send(JSON.stringify({type:"cursor",clientId:clientId,name:userName(),color:cursorColor,x:q.x,y:q.y}));}
  function renderCursors(){var host=$("org-cursors"),rect=stage.getBoundingClientRect(),mat=svg.getScreenCTM();host.textContent="";Object.keys(remoteCursors).forEach(function(id){if(!mat)return;var c=remoteCursors[id],p=svg.createSVGPoint();p.x=c.x;p.y=c.y;var s=p.matrixTransform(mat),wrap=document.createElement("div");wrap.className="org-cursor";wrap.style.left=(s.x-rect.left)+"px";wrap.style.top=(s.y-rect.top)+"px";var color=/^#[0-9a-f]{6}$/i.test(c.color||"")?c.color:"#6955c9",pointer=document.createElementNS(NS,"svg");pointer.setAttribute("viewBox","0 0 24 28");var path=el("path",{d:"M3 2 21 16l-8 1.5-3.4 7.4z",fill:color,stroke:"#fff","stroke-width":1.5});pointer.appendChild(path);var label=document.createElement("span");label.textContent=String(c.name||"مشارك").slice(0,40);label.style.background=color;wrap.append(pointer,label);host.appendChild(wrap);});var count=Object.keys(remoteUsers).length+(shareRole?1:0);$("org-collab-count").textContent=count+" مشارك";$("org-collab-count").hidden=!shareRole;}
  function exportSvg(){draw();var size=layout(),cloneSvg=svg.cloneNode(true);cloneSvg.setAttribute("xmlns",NS);cloneSvg.setAttribute("width",state.canvas.mode==="fixed"?state.canvas.width+(state.canvas.unit==="cm"?"cm":"mm"):Math.round(size.width)+"px");cloneSvg.setAttribute("height",state.canvas.mode==="fixed"?state.canvas.height+(state.canvas.unit==="cm"?"cm":"mm"):Math.round(size.height)+"px");cloneSvg.setAttribute("viewBox","0 0 "+(state.canvas.mode==="fixed"?size.page.width:size.width)+" "+(state.canvas.mode==="fixed"?size.page.height:size.height));var blob=new Blob([new XMLSerializer().serializeToString(cloneSvg)],{type:"image/svg+xml;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=(state.name||"الهيكل").replace(/[\\/:*?"<>|]/g,"-")+".svg";a.click();setTimeout(function(){URL.revokeObjectURL(url);},1000);}
  function canvasChanged(){remember();state.canvas.mode=$("org-canvas-mode").value==="fixed"?"fixed":"free";state.canvas.unit=$("org-unit").value==="mm"?"mm":"cm";state.canvas.width=Math.max(1,Math.min(3000,Number($("org-width").value)||1));state.canvas.height=Math.max(1,Math.min(3000,Number($("org-height").value)||1));state.canvas.preset="custom";svg.dataset.view="";draw();fitView();saveSoon();}
  function changeUnit(unit){if(unit===state.canvas.unit)return;remember();var ratio=pxUnit(state.canvas.unit)/pxUnit(unit);state.canvas.width=Number((state.canvas.width*ratio).toFixed(2));state.canvas.height=Number((state.canvas.height*ratio).toFixed(2));state.canvas.unit=unit;state.canvas.preset="custom";draw();saveSoon();}
  function setPreset(id){var p=PRESETS[id];if(!p)return;remember();state.canvas.mode="fixed";state.canvas.unit="cm";state.canvas.width=p[0];state.canvas.height=p[1];state.canvas.preset=id;svg.dataset.view="";draw();fitView();saveSoon();}
  function bind(){
    $("org-add-root").onclick=function(){addNode("",false);};$("org-add-child").onclick=function(){addNode(selected,false);};$("org-add-sibling").onclick=function(){addNode(selected,true);};$("org-empty-add").onclick=function(){addNode("",false);};
    $("org-link-mode").onclick=function(){if(!selected){toast("اختر المنصب الرئيسي أولًا.",true);return;}linkParent=selected;setLinkMode(!linkMode);};
    $("org-delete-subtree").onclick=function(){deleteNode(true);};$("org-delete-node").onclick=function(){deleteNode(false);};
    $("org-auto-layout").onclick=function(){remember();normalize();draw();fitView();saveSoon();toast("تم ترتيب الفروع تلقائيًا.");};
    $("org-direction").onchange=function(){remember();state.direction=this.value==="right"?"right":"down";svg.dataset.view="";draw();fitView();saveSoon();};
    $("org-gap").oninput=function(){state.gap=Number(this.value);svg.dataset.view="";draw();saveSoon();};
    $("org-canvas-mode").onchange=function(){remember();state.canvas.mode=this.value==="fixed"?"fixed":"free";svg.dataset.view="";draw();fitView();saveSoon();};
    $("org-unit").onchange=function(){changeUnit(this.value);};
    $("org-width").onchange=canvasChanged;$("org-height").onchange=canvasChanged;$("org-size-preset").onchange=function(){setPreset(this.value);};
    $("org-zoom-in").onclick=function(){setZoom(zoom*1.2);};$("org-zoom-out").onclick=function(){setZoom(zoom/1.2);};$("org-fit").onclick=fitView;
    $("org-project-name").oninput=function(){state.name=this.value.slice(0,100);saveSoon();};
    $("org-save").onclick=function(){saveLocal().then(function(){status("تم حفظ المشروع على هذا الجهاز.");refreshProjects();}).catch(function(e){status(e.message||"تعذّر الحفظ.",true);});};
    $("org-refresh-projects").onclick=refreshProjects;$("org-load-project").onclick=function(){loadProject($("org-projects").value);};
    $("org-template-search").oninput=function(){var q=this.value.trim().toLocaleLowerCase("ar");root.querySelectorAll(".org-template-card").forEach(function(b){b.hidden=!!q&&!(b.dataset.search||"").includes(q);});};
    $("org-template-select").onchange=function(){root.querySelectorAll(".org-template-card").forEach(function(b){b.classList.toggle("is-active",b.dataset.template===this.value);},this);};
    $("org-use-template").onclick=function(){applyTemplate($("org-template-select").value,true);};
    $("org-tree-search").oninput=renderTree;
    $("org-node-name").oninput=function(){var n=node(selected);if(!n)return;rememberDebounced("name");n.name=this.value.slice(0,90);n.text=n.name+(n.role?"\n"+n.role:"");draw();saveSoon();};
    $("org-node-role").oninput=function(){var n=node(selected);if(!n)return;rememberDebounced("role");n.role=this.value.slice(0,90);n.text=n.name+(n.role?"\n"+n.role:"");draw();saveSoon();};
    $("org-node-style").onchange=function(){var n=node(selected);if(!n)return;remember();n.orgStyle=this.value;draw();fitView();saveSoon();};
    $("org-node-color").onfocus=function(){if(!colorBefore){remember();colorBefore=true;}};$("org-node-color").oninput=function(){var n=node(selected);if(!n)return;n.color=this.value;draw();saveSoon();};$("org-node-color").onblur=function(){colorBefore=false;};
    $("org-share-open").onclick=function(){$("org-share-dialog").showModal();renderShareHistory();};$("org-create-share").onclick=createShare;
    $("org-copy-share").onclick=function(){var i=$("org-share-url");if(!i.value)return;if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(i.value).then(function(){toast("تم نسخ الرابط.");}).catch(function(){i.select();document.execCommand("copy");toast("تم نسخ الرابط.");});else{i.select();document.execCommand("copy");toast("تم نسخ الرابط.");}};
    $("org-revoke-share").onclick=function(){revoke($("org-share-url").dataset.token);};
    $("org-undo").onclick=function(){historyMove(true);};$("org-redo").onclick=function(){historyMove(false);};
    $("org-project-name").addEventListener("change",function(){state.name=this.value.trim().slice(0,100)||"هيكل تنظيمي";saveSoon();});
    svg.addEventListener("click",function(e){var g=e.target.closest("[data-node-id]");if(g){selected=g.getAttribute("data-node-id");if(linkMode){if(linkParent===selected){toast("اختر عنصرًا آخر ليكون فرعًا.",true);return;}setParent(selected,linkParent);linkParent="";setLinkMode(false);}else draw();}});
    svg.addEventListener("pointerdown",function(e){if(e.target.closest("[data-node-id]"))return;if(e.button===1||e.shiftKey){pan={x:e.clientX,y:e.clientY,v:svg.getAttribute("viewBox").split(" ").map(Number)};try{svg.setPointerCapture(e.pointerId);}catch(_){}}});
    svg.addEventListener("pointermove",function(e){if(pan){var r=svg.getBoundingClientRect(),dx=(e.clientX-pan.x)*pan.v[2]/Math.max(1,r.width),dy=(e.clientY-pan.y)*pan.v[3]/Math.max(1,r.height);svg.dataset.view=[pan.v[0]-dx,pan.v[1]-dy,pan.v[2],pan.v[3]].join(" ");svg.setAttribute("viewBox",svg.dataset.view);return;}sendCursor(e);});
    svg.addEventListener("pointerup",function(){pan=null;});svg.addEventListener("pointercancel",function(){pan=null;});
    svg.addEventListener("wheel",function(e){if(e.ctrlKey||e.metaKey){e.preventDefault();setZoom(zoom*(e.deltaY<0?1.12:.89));}},{passive:false});
    window.addEventListener("resize",renderCursors);$("org-export-svg").onclick=exportSvg;
    window.addEventListener("keydown",function(e){if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"){e.preventDefault();historyMove(e.shiftKey?false:true);}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="y"){e.preventDefault();historyMove(false);}else if((e.key==="Delete"||e.key==="Backspace")&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){deleteNode(false);}});
  }
  var editBefore={};function rememberDebounced(key){if(editBefore[key])return;editBefore[key]=true;remember();setTimeout(function(){editBefore[key]=false;},350);}
  var colorBefore=false;
  function localInit(){
    if(!TG.loggedIn()){TG.goLogin();return;}
    TG.allowedIds().then(function(ids){if(ids.indexOf("whiteboard")<0){var gate=$("org-access");gate.hidden=false;gate.appendChild(TG.deniedCard());$("org-workspace").hidden=true;return;}
      return refreshProjects().then(function(items){var resume="";try{resume=localStorage.getItem("org-chart-last-project")||"";}catch(_){}var saved=items.find(function(p){return p.id===resume;});if(saved){return BK.getProject("whiteboard",saved.id).then(function(p){if(p)loadState(p);selected=state.nodes[0]?state.nodes[0].id:"";draw();fitView();var token="";try{token=sessionStorage.getItem("org-chart-owner-token:"+state.id)||"";}catch(_){}if(token){liveToken=token;shareRole="owner";connect(token);}status("تم استعادة آخر هيكل محفوظ.");});}
        var template=params.get("template");applyTemplateInitial(TEMPLATES[template]?template:"accounting");});
    }).catch(function(){TG.goLogin();});
  }
  function applyTemplateInitial(id){var t=TEMPLATES[id]||TEMPLATES.accounting;state.name=t.title;state.nodes=[];t.items.forEach(function(a,i){state.nodes.push(addNodeData(a[0],a[1],a[2]>=0&&state.nodes[a[2]]?state.nodes[a[2]].id:"",i,a[3]));});normalize();selected=state.nodes[0]?state.nodes[0].id:"";draw();fitView();}
  function sharedInit(){
    status("جارٍ فتح رابط المشاركة…");request("GET","/api/org-charts/share?token="+encodeURIComponent(shareFromUrl)).then(function(r){loadState(r.state);shareRole=r.role||"view";shareReadOnly=shareRole==="view";liveToken=shareFromUrl;renderTemplates();selected=state.nodes[0]?state.nodes[0].id:"";draw();fitView();connect(liveToken);status(shareReadOnly?"رابط عرض فقط.":"لديك صلاحية التعديل المباشر.");updateControls();}).catch(function(e){$("org-workspace").hidden=true;var gate=$("org-access");gate.hidden=false;gate.textContent=e.message||"رابط المشاركة غير صالح أو أُلغي.";gate.classList.add("org-access-error");});
  }
  function boot(){
    try{var auth=TG.store.get("auth",{})||{};var uid=String(auth.uid||"a");cursorColor=COLORS[parseInt(uid,36)%COLORS.length]||COLORS[3];}catch(_){}
    renderTemplates();bind();if(shareFromUrl)sharedInit();else localInit();
  }
  boot();
})();