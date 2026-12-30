/* ============================================================
   core.js — الأساسيات المشتركة لكل صفحات أدوات الأعضاء
   (مساعدات الواجهة + تسجيل الدخول عبر Firebase + بوابة الأعضاء)
   الكود هنا منقول من قالب المدونة مع تعديلات بسيطة للعمل باستقلال.
   ============================================================ */
(function(){
'use strict';
var D=document,H=D.documentElement,B=D.body;
var CORE_SCRIPT_URL=(D.currentScript&&D.currentScript.src)||'';
var $=function(s,c){return(c||D).querySelector(s)},$$=function(s,c){return[].slice.call((c||D).querySelectorAll(s))};
var store={get:function(k,d){try{var v=localStorage.getItem('tg:'+k);return v===null?d:JSON.parse(v)}catch(e){return d}},set:function(k,v){try{localStorage.setItem('tg:'+k,JSON.stringify(v))}catch(e){}}};
var C=window.TGC||{};
function el(tag,attrs,kids){var n=D.createElement(tag);for(var a in attrs||{}){if(a==='text')n.textContent=attrs[a];else if(a.slice(0,2)==='on')n.addEventListener(a.slice(2),attrs[a]);else if(attrs[a]!==null&&attrs[a]!==false)n.setAttribute(a,attrs[a])}[].concat(kids||[]).forEach(function(k){if(k!==null&&k!==undefined)n.appendChild(typeof k==='string'?D.createTextNode(k):k)});return n}
var ICON_SHAPES={
 home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
 user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>',
 mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
 target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
 down:'<path d="m5 9 7 7 7-7"/>',
 'book-open':'<path d="M3 5.5A2.5 2.5 0 0 1 5.5 3H12v17H5.5A2.5 2.5 0 0 0 3 22z"/><path d="M21 5.5A2.5 2.5 0 0 0 18.5 3H12v17h6.5a2.5 2.5 0 0 1 2.5 2z"/>',
 palette:'<path d="M12 3a9 9 0 1 0 0 18h1.2a2 2 0 0 0 1.5-3.3 1.8 1.8 0 0 1 1.4-3h1.4A4.5 4.5 0 0 0 22 10.2C22 6.2 17.5 3 12 3z"/><circle cx="7.5" cy="10" r=".8"/><circle cx="11" cy="7.5" r=".8"/><circle cx="15.5" cy="8.5" r=".8"/>',
 'external-link':'<path d="M14 3h7v7"/><path d="m21 3-10 10"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
 settings:'<path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/><path d="m19.4 15 .1.1 1.1 1.9-1.8 1.8-1.9-1.1a8 8 0 0 1-1.3.5l-.5 2.1h-2.6l-.5-2.1a8 8 0 0 1-1.3-.5l-1.9 1.1L5 17l1.1-1.9a8 8 0 0 1-.5-1.3L3.5 13v-2.6l2.1-.5a8 8 0 0 1 .5-1.3L5 6.7 6.8 5l1.9 1.1a8 8 0 0 1 1.3-.5l.5-2.1h2.6l.5 2.1a8 8 0 0 1 1.3.5L16.8 5l1.8 1.8-1.1 1.9a8 8 0 0 1 .5 1.3l2.1.5v2.6l-2.1.5a8 8 0 0 1-.6 1.4z"/>',
 'log-in':'<path d="M10 17l5-5-5-5"/><path d="M15 12H3"/><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"/>',
 'log-out':'<path d="m14 7 5 5-5 5"/><path d="M19 12H7"/><path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7"/>',
 bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
 'file-text':'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/>',
 'file-spreadsheet':'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 12h8M8 16h8M11 12v7M15 12v7"/>',
 image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="m21 16-5-5-8 9"/>',
 'scan-text':'<path d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2"/><path d="M7 9h10M7 12h10M7 15h6"/>',
 'refresh-cw':'<path d="M20 7v5h-5"/><path d="M4 17v-5h5"/><path d="M5.6 9a7 7 0 0 1 11.6-2L20 12M4 12l2.8 5a7 7 0 0 0 11.6-2"/>',
 download:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
 copy:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
 maximize:'<path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M3 16v3a2 2 0 0 0 2 2h3"/>',
 'zoom-in':'<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5M10.5 7v7M7 10.5h7"/>',
 'zoom-out':'<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5M7 10.5h7"/>',
 'rotate-ccw':'<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
 eye:'<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
 play:'<path d="m8 5 12 7-12 7z"/>',
 'trash-2':'<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/>',
 x:'<path d="m18 6-12 12M6 6l12 12"/>',
 check:'<path d="m5 12 4 4L19 6"/>',
 'check-circle':'<circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/>',
 save:'<path d="M5 3h12l4 4v14H3V3z"/><path d="M7 3v6h10V3M7 21v-7h10v7"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 send:'<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
 key:'<circle cx="8" cy="15" r="5"/><path d="m11.5 11.5 9-9 2 2-3 3 2 2-3 3-2-2-3 3"/>',
 pencil:'<path d="m4 20 4-.8L20 7a2.1 2.1 0 0 0-3-3L5 16z"/><path d="m15 6 3 3"/>',
 pause:'<path d="M8 5h3v14H8zM15 5h3v14h-3z"/>',
 shield:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
 users:'<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
 sparkle:'<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
 'arrow-left':'<path d="M19 12H5M12 19l-7-7 7-7"/>',
 'arrow-right':'<path d="M5 12h14M12 5l7 7-7 7"/>',
 search:'<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
 'message-square':'<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/>',
 history:'<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
 printer:'<path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v7H6z"/>',
 'clipboard-check':'<rect x="5" y="4" width="14" height="18" rx="2"/><path d="M9 4.5h6V2H9zM8 14l2.5 2.5L16 11"/>',
 'upload-cloud':'<path d="M12 16V4M7 9l5-5 5 5"/><path d="M20 16.5a4.5 4.5 0 0 0-1.5-8.7A7 7 0 0 0 5 9a4 4 0 0 0 0 8h3"/>',
 'user-plus':'<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M19 8v6M16 11h6"/>',
 ban:'<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
 lock:'<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/>'
};
ICON_SHAPES.menu='<path d="M4 6h16M4 12h16M4 18h16"/>';
ICON_SHAPES['layout-dashboard']='<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/>';
ICON_SHAPES.sparkles='<path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7z"/><path d="m19 14 .9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9z"/>';
ICON_SHAPES['panel-right-close']='<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M15 3v18M10 9l-3 3 3 3"/>';
ICON_SHAPES['briefcase-business']='<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18M10 12v2h4v-2"/>';;
ICON_SHAPES['message-circle']='<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/>';
ICON_SHAPES['pen-line']='<path d="m12 20 9-9-4-4-9 9-1 5zM16 7l4 4M4 20h4"/>';
ICON_SHAPES['file-chart-column']='<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6"/><path d="M8 17v-3M12 17v-6M16 17v-2"/>';
ICON_SHAPES.languages='<path d="m5 8 6 6M4 14l6-6 2-3M2 5h12M7 2h2M14 21l5-12 5 12M16 17h6"/>';
ICON_SHAPES['list-collapse']='<path d="M3 5h18M3 12h12M3 19h18M19 9l-4 3 4 3"/>';
ICON_SHAPES.lightbulb='<path d="M9 18h6M10 22h4M8 14a6 6 0 1 1 8 0c-1 1-1 2-1 4h-6c0-2 0-3-1-4z"/>';
ICON_SHAPES['spell-check']='<path d="m4 19 4-14 4 14M5.5 14h5M14 14l2 2 4-5"/>';
ICON_SHAPES['git-compare-arrows']='<circle cx="6" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><path d="M6 9v7a2 2 0 0 0 2 2h7M18 15V8a2 2 0 0 0-2-2H9M14 9l2-3 2 3M10 15l-2 3-2-3"/>';
ICON_SHAPES.workflow='<rect x="3" y="3" width="7" height="6" rx="1"/><rect x="14" y="15" width="7" height="6" rx="1"/><path d="M6.5 9v4a2 2 0 0 0 2 2H17M17.5 15V9a2 2 0 0 0-2-2H10"/>';
ICON_SHAPES.award='<circle cx="12" cy="8" r="6"/><path d="m8.2 13-1.2 9 5-3 5 3-1.2-9"/>';
ICON_SHAPES['file-check-2']='<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6"/><path d="m8 15 2.5 2.5L16 12"/>';
ICON_SHAPES['clock-3']='<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>';
ICON_SHAPES.calculator='<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M8 11h2M14 11h2M8 15h2M14 15h2M8 19h2M14 19h2"/>';
var SVG_NS='http://www.w3.org/2000/svg';
var SAFE_SVG_ELEMENTS={path:true,circle:true,rect:true,line:true,polyline:true,polygon:true,ellipse:true,g:true};
var SAFE_SVG_ATTRIBUTES={viewbox:true,d:true,cx:true,cy:true,r:true,rx:true,ry:true,x:true,y:true,width:true,height:true,x1:true,y1:true,x2:true,y2:true,points:true,fill:true,stroke:true,'stroke-width':true,'stroke-linecap':true,'stroke-linejoin':true,'fill-rule':true,opacity:true,'aria-hidden':true,focusable:true,class:true,transform:true};
function safeSvgAttribute(name,value){
 var key=String(name||'').toLowerCase(),v=String(value||'').trim();
 if(!SAFE_SVG_ATTRIBUTES[key])return false;
 if(key==='d')return /^[MmZzLlHhVvCcSsQqTtAa0-9.,\s+-]+$/.test(v);
 if(key==='points')return /^[0-9.,\s+-]+$/.test(v);
 if(key==='viewbox')return /^[0-9.\s+-]+$/.test(v)&&v.split(/\s+/).length===4;
 if(['cx','cy','r','rx','ry','x','y','width','height','x1','y1','x2','y2','stroke-width','opacity'].indexOf(key)>=0)return /^-?(?:\d+\.?\d*|\.\d+)(?:px|%)?$/.test(v);
 if(key==='fill'||key==='stroke')return /^(?:none|currentColor|transparent|black|white|red|green|blue|#[0-9a-f]{3,8})$/i.test(v);
 if(key==='stroke-linecap')return /^(?:butt|round|square)$/i.test(v);
 if(key==='stroke-linejoin')return /^(?:miter|round|bevel)$/i.test(v);
 if(key==='fill-rule')return /^(?:nonzero|evenodd)$/i.test(v);
 if(key==='aria-hidden'||key==='focusable')return /^(?:true|false)$/i.test(v);
 if(key==='class')return /^ic(?:\s+ic-[a-z0-9-]+)*$/i.test(v);
 if(key==='transform')return /^(?:(?:translate|scale|rotate|matrix)\([0-9.,\s+-]+\)\s*)+$/.test(v);
 return false;
}
function cloneSafeSvgChildren(source,target){
 Array.prototype.slice.call(source.childNodes||[]).forEach(function(child){
  if(!child||child.nodeType!==1)return;
  var tag=String(child.localName||child.nodeName||'').toLowerCase();
  if(!SAFE_SVG_ELEMENTS[tag])return;
  var copy=D.createElementNS(SVG_NS,tag);
  Array.prototype.slice.call(child.attributes||[]).forEach(function(attr){
   if(safeSvgAttribute(attr.name,attr.value))copy.setAttribute(attr.name,attr.value);
  });
  target.appendChild(copy);cloneSafeSvgChildren(child,copy);
 });
}
function appendSafeSvgFragment(target,markup){
 var raw=String(markup||'').trim();if(!raw)return false;
 var wrapped=/^<svg\b/i.test(raw)?raw:'<svg xmlns="'+SVG_NS+'" viewBox="0 0 24 24">'+raw+'</svg>';
 var parsed=new DOMParser().parseFromString(wrapped,'image/svg+xml'),root=parsed&&parsed.documentElement;
 if(!root||String(root.localName||'').toLowerCase()!=='svg'||parsed.getElementsByTagName('parsererror').length)return false;
 Array.prototype.slice.call(root.attributes||[]).forEach(function(attr){if(safeSvgAttribute(attr.name,attr.value))target.setAttribute(attr.name,attr.value)});
 cloneSafeSvgChildren(root,target);return true;
}
function appendSafeToolIcon(target,markup){
 var raw=String(markup||'').trim();if(!raw)return false;
 if(/^<span\b/i.test(raw)){
  var parsed=new DOMParser().parseFromString(raw,'text/html'),source=parsed&&parsed.body&&parsed.body.firstElementChild;
  if(source&&String(source.tagName||'').toLowerCase()==='span'&&source.classList.contains('ai-tool-emoji')){
   var emoji=D.createElement('span');emoji.className='ai-tool-emoji';emoji.setAttribute('aria-hidden','true');
   emoji.textContent=String(source.textContent||'').slice(0,8);target.appendChild(emoji);return true;
  }
  return false;
 }
 var svg=D.createElementNS(SVG_NS,'svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
 if(!appendSafeSvgFragment(svg,raw))return false;target.appendChild(svg);return true;
}
function icon(id){
 var s=D.createElementNS('http://www.w3.org/2000/svg','svg');
 s.setAttribute('class','ic ic-'+String(id||'').replace(/[^a-z0-9-]/gi,''));
 s.setAttribute('viewBox','0 0 24 24');s.setAttribute('fill','none');
 s.setAttribute('stroke','currentColor');s.setAttribute('stroke-width','1.8');
 s.setAttribute('stroke-linecap','round');s.setAttribute('stroke-linejoin','round');
 s.setAttribute('aria-hidden','true');s.setAttribute('focusable','false');
 if(ICON_SHAPES[id])appendSafeSvgFragment(s,ICON_SHAPES[id]);
 else{var u=D.createElementNS('http://www.w3.org/2000/svg','use');u.setAttribute('href','#i-'+id);s.appendChild(u)}
 return s;
}
function iconForLabel(label){
 var t=String(label||'').replace(/[\u200e\u200f]/g,'').trim();
 if(/عرض المنجزة|سجل|تاريخ/.test(t))return'history';
 if(/استعادة|الافتراضي|إعادة ضبط/.test(t))return'rotate-ccw';
 if(/إغلاق|إلغاء|مسح|حذف|إخفاء/.test(t))return'trash-2';
 if(/تشغيل|ابدأ|بدء|تنفيذ/.test(t))return'play';
 if(/تنزيل|تحميل|تصدير|Excel|TXT/.test(t))return'download';
 if(/نسخ/.test(t))return'copy';
 if(/ملء الشاشة|إنهاء ملء/.test(t))return'maximize';
 if(/تصغير/.test(t))return'zoom-out';
 if(/تكبير/.test(t))return'zoom-in';
 if(/الحجم الأصلي|إعادة ضبط/.test(t))return'rotate-ccw';
 if(/ألوان مريحة|الألوان الأصلية/.test(t))return'eye';
 if(/إعادة المحاولة|إعادة التحقق|تحديث|إعادة النشر/.test(t))return'refresh-cw';
 if(/اختيار ملف|ملف آخر|رفع|اسحب/.test(t))return'upload-cloud';
 if(/مطابقة|مراجعة|تحقق|تدقيق/.test(t))return'clipboard-check';
 if(/تذكير/.test(t))return'bell';
 if(/المظهر|ألوان|الثيم|الخطوط/.test(t))return'palette';
 if(/إعدادات/.test(t))return'settings';
 if(/الرئيسية|العودة|رجوع|كل أدوات/.test(t))return'arrow-right';
 if(/المدونة|مقال|مقالات|قراءة/.test(t))return'book-open';
 if(/من أنا|حساب|عضو|دخول/.test(t))return'user';
 if(/خروج|إنهاء.*جلسة/.test(t))return'log-out';
 if(/إصدار رمز|استرداد|رمز التأكيد/.test(t))return'key';
 if(/حفظ|اعتماد/.test(t))return'save';
 if(/نشر|إرسال/.test(t))return'send';
 if(/إنشاء|إضافة حساب/.test(t))return'user-plus';
 if(/تفعيل|تأكيد|اعتماد البريد/.test(t))return'check-circle';
 if(/إيقاف|تعطيل/.test(t))return'pause';
 if(/تعديل/.test(t))return'pencil';
 if(/بحث/.test(t))return'search';
 if(/معاينة|صورة/.test(t))return'image';
 if(/PDF|مستند/.test(t))return'file-text';
 return null;
}
function decorateButton(button){
 if(!button||!button.classList||!button.classList.contains('btn')||button.querySelector('.ic'))return;
 var label=button.getAttribute('aria-label')||button.getAttribute('title')||button.textContent||'';
 var glyph=iconForLabel(label);
 if(glyph)button.insertBefore(icon(glyph),button.firstChild);
}
function decorateButtons(root){
 if(!root)return;
 if(root.nodeType===1&&root.matches&&root.matches('.btn'))decorateButton(root);
 if(root.querySelectorAll)root.querySelectorAll('.btn').forEach(decorateButton);
}
function btn(label,ic,fn,cls){
 var glyph=ic||iconForLabel(label);
 return el('button',{type:'button','class':'btn '+(cls||''),onclick:fn},[glyph?icon(glyph):null,el('span',{'class':'btn-label',text:label})]);
}
function today(d){d=d||new Date();return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate()}
function on(key,def){var v=C[key]===undefined?def:C[key];return !/^(لا|no|false|0|إخفاء|اخفاء)$/i.test(v)}
var toastEl,toastT;
function toast(msg,action,fn){if(toastEl)toastEl.remove();clearTimeout(toastT);toastEl=el('div',{'class':'toast',role:'status'},[msg,action?el('button',{type:'button',text:action,onclick:function(){fn();toastEl.remove()}}):null]);($('dialog[open]:last-of-type')||B).appendChild(toastEl);toastT=setTimeout(function(){toastEl.remove()},action?9000:2800)}
var tgErrorDialog=null,tgErrorMessageNode=null,tgErrorDetailsNode=null,tgErrorSourceNode=null,tgErrorQueue=[],tgErrorLastSignature='',tgErrorLastTime=0;
function rawErrorText(error){
 if(error&&typeof error==='object'){
  if(error.stack)return String(error.stack);
  if(error.message)return String(error.message);
  try{return JSON.stringify(error)}catch(e){}
 }
 return String(error||'');
}
function friendlyErrorText(raw){
 var value=String(raw||'').trim();
 if(/signedQuantity\s+is\s+not\s+defined/i.test(value))return'تعذّر إعداد تقرير حركة العهد بسبب خلل في احتساب الكمية المرتبطة بالسند. حدّث الصفحة ثم أعد المحاولة.';
 if(/failed to fetch|networkerror|load failed|network request failed|connection (?:refused|reset|lost)/i.test(value))return'تعذّر الاتصال بالخدمة المطلوبة. تحقق من اتصال الإنترنت ثم أعد المحاولة.';
 if(/permission denied|unauthorized|forbidden|\b401\b|\b403\b|insufficient permission/i.test(value))return'لا تملك صلاحية تنفيذ هذه العملية، أو انتهت جلسة الدخول. سجّل الدخول مجدداً أو راجع صلاحياتك.';
 if(/timeout|timed out|\b5\d\d\b|service unavailable|gateway/i.test(value))return'استغرقت الخدمة وقتاً أطول من المعتاد أو أنها غير متاحة مؤقتاً. أعد المحاولة بعد قليل.';
 if(/auth\/network-request-failed|firebase.*network/i.test(value))return'تعذّر الاتصال بخدمة تسجيل الدخول. تحقق من اتصال الإنترنت ثم أعد المحاولة.';
 if(/[؀-ۿ]/.test(value)&&!/(?:ReferenceError|TypeError|SyntaxError|is not defined|undefined)/i.test(value))return value.slice(0,900);
 return'حدث خطأ غير متوقع أثناء تنفيذ العملية. أعد المحاولة، وإذا تكرر الخلل فتواصل مع مسؤول النظام.';
}
function createErrorDialog(){
 if(tgErrorDialog)return;
 var style=D.getElementById('tg-global-error-style');
 if(!style){
  style=el('style',{id:'tg-global-error-style'});
  style.textContent='.tg-error-dialog{width:min(480px,calc(100% - 28px));max-width:480px;max-height:85vh;padding:0;border:1px solid #e7b7b7;border-radius:20px;background:var(--card,#fff);color:var(--text,#17283c);box-shadow:0 24px 80px #07172b45;overflow:auto}.tg-error-dialog::backdrop{background:rgba(8,18,32,.58);backdrop-filter:blur(3px)}.tg-error-card{padding:24px;direction:rtl;text-align:right;font-family:inherit}.tg-error-head{display:flex;align-items:center;gap:12px;margin-bottom:14px}.tg-error-mark{width:42px;height:42px;flex:none;display:grid;place-items:center;border-radius:50%;background:#fde8e8;color:#a52828;font-size:25px;font-weight:800}.tg-error-title{margin:0;font-size:1.12rem;font-weight:800;color:var(--text,#17283c)}.tg-error-source{display:block;margin-top:3px;font-size:.75rem;color:var(--muted,#788596)}.tg-error-message{margin:0 0 18px;line-height:1.9;font-size:.94rem;color:var(--text,#17283c);overflow-wrap:anywhere}.tg-error-details{margin:-4px 0 18px;color:var(--muted,#687789);font-size:.78rem}.tg-error-details summary{cursor:pointer;font-weight:650}.tg-error-details pre{direction:ltr;text-align:left;white-space:pre-wrap;overflow-wrap:anywhere;max-height:160px;overflow:auto;padding:9px;border-radius:9px;background:var(--surface,#f2f4f8);font:11px/1.5 monospace}.tg-error-actions{display:flex;justify-content:flex-start}.tg-error-close{min-height:42px;padding:9px 22px;border:0;border-radius:11px;background:var(--primary,#183a58);color:#fff;font:inherit;font-weight:700;cursor:pointer}.tg-error-close:focus-visible{outline:3px solid #64a9e8;outline-offset:3px}@media(max-width:480px){.tg-error-card{padding:18px}.tg-error-dialog{border-radius:16px}}';
  D.head.appendChild(style);
 }
 tgErrorDialog=el('dialog',{'class':'tg-error-dialog',dir:'rtl',role:'alertdialog','aria-modal':'true','aria-labelledby':'tg-error-title','aria-describedby':'tg-error-message'});
 var card=el('div',{'class':'tg-error-card'});
 var head=el('div',{'class':'tg-error-head'});
 head.appendChild(el('span',{'class':'tg-error-mark','aria-hidden':'true',text:'!'}));
 var heading=el('div',{});
 heading.appendChild(el('h2',{id:'tg-error-title','class':'tg-error-title',text:'حدث خطأ'}));
 tgErrorSourceNode=el('small',{'class':'tg-error-source',text:'مركز الأدوات'});
 heading.appendChild(tgErrorSourceNode);head.appendChild(heading);
 tgErrorMessageNode=el('p',{id:'tg-error-message','class':'tg-error-message'});
 var details=el('details',{'class':'tg-error-details'});
 details.appendChild(el('summary',{text:'تفاصيل إضافية للمسؤول'}));
 tgErrorDetailsNode=el('pre',{});details.appendChild(tgErrorDetailsNode);
 var close=el('button',{type:'button','class':'tg-error-close',text:'إغلاق الرسالة'});
 close.addEventListener('click',function(){if(tgErrorDialog&&tgErrorDialog.open)tgErrorDialog.close()});
 card.appendChild(head);card.appendChild(tgErrorMessageNode);card.appendChild(details);
 card.appendChild(el('div',{'class':'tg-error-actions'},[close]));
 tgErrorDialog.appendChild(card);B.appendChild(tgErrorDialog);
 tgErrorDialog.addEventListener('close',function(){presentNextError()});
}
function presentNextError(){
 if(!tgErrorDialog||tgErrorDialog.open||!tgErrorQueue.length)return;
 var next=tgErrorQueue.shift();
 tgErrorMessageNode.textContent=next.message;
 tgErrorDetailsNode.textContent=next.detail||'لا تتوفر تفاصيل إضافية.';
 tgErrorSourceNode.textContent=next.source||'مركز الأدوات';
 try{tgErrorDialog.showModal()}catch(error){tgErrorDialog.setAttribute('open','');}
}
function showError(error,meta){
 try{
  var raw=rawErrorText(error),signature=raw.slice(0,500),now=Date.now();
  if(signature&&signature===tgErrorLastSignature&&now-tgErrorLastTime<1800)return;
  tgErrorLastSignature=signature;tgErrorLastTime=now;
  tgErrorQueue.push({message:friendlyErrorText(raw),detail:raw,source:meta&&meta.source?String(meta.source):'مركز الأدوات'});
  createErrorDialog();presentNextError();
 }catch(internalError){
  if(window.console&&console.error)console.error('Global error dialog failed',internalError,error);
 }
}
function isFailureFeedback(message){
 return /^(?:حدث خطأ|خطأ(?:\s|:|：)|تعذّر|تعذر|فشل|لم يتم|لم ينجح|لا يمكن|غير قادر|انتهت جلسة|failed\b|error\b|referenceerror\b|typeerror\b|syntaxerror\b|networkerror\b|unauthorized\b|forbidden\b)/i.test(String(message||'').trim());
}
function installGlobalErrorHandlers(){
 if(window.__TG_GLOBAL_ERROR_HANDLERS__)return;
 window.__TG_GLOBAL_ERROR_HANDLERS__=true;
 window.addEventListener('error',function(event){
  var target=event&&event.target;
  if(target&&target!==window&&/^(SCRIPT|LINK)$/i.test(target.tagName||'')){
   var resource=target.src||target.href||'مورد من موارد الصفحة';
   showError('تعذّر تحميل ملف مطلوب من مركز الأدوات. تحقق من الاتصال ثم حدّث الصفحة.',{source:'تحميل موارد الصفحة: '+resource});
   return;
  }
  if(event&&(event.error||event.message))showError(event.error||event.message,{source:'خطأ أثناء تشغيل الصفحة'});
 },true);
 window.addEventListener('unhandledrejection',function(event){
  showError(event&&event.reason?event.reason:'تعذّر إكمال طلب غير متوقع.',{source:'خطأ أثناء تنفيذ طلب'});
 });
}
function toast(msg,action,fn,kind){
 if(kind==='error'||isFailureFeedback(msg)){showError(msg,{source:'مركز الأدوات'});return}
 if(toastEl)toastEl.remove();clearTimeout(toastT);toastEl=el('div',{'class':'toast',role:'status'},[msg,action?el('button',{type:'button',text:action,onclick:function(){fn();toastEl.remove()}}):null]);($('dialog[open]:last-of-type')||B).appendChild(toastEl);toastT=setTimeout(function(){toastEl.remove()},action?9000:2800)
}
function copy(t){var done=function(){toast('تم النسخ ✓')};var old=function(){var a=el('textarea',{});a.value=t;B.appendChild(a);a.select();try{D.execCommand('copy');done()}catch(e){toast('تعذر النسخ')}a.remove()};if(navigator.clipboard)navigator.clipboard.writeText(t).then(done,old);else old()}

/* تنتقل الجلسة من المدونة عبر تذكرة قصيرة أحادية الاستخدام، لا عبر عنوان الصفحة. */

/* ---------- الإعدادات (من config.js) ---------- */
var AUTH_KEY=(C['مفتاح Firebase']||'').trim(),LOGIN_URL='login.html';
var FIREBASE_PROJECT_ID=String(C['معرف مشروع Firebase']||'tatwir-aldhaat-cef26').trim();
var FIREBASE_AUTH_DOMAIN=String(C['نطاق Firebase']||FIREBASE_PROJECT_ID+'.firebaseapp.com').trim();
var SDK_SESSION='firebase-sdk',authInstance=null,authReadyPromise=null,pendingAuthCredential=null;
var session=store.get('auth',null),guestSession=null,authSubs=[],loginFlowInProgress=false;
function loggedIn(){return !!(session&&((session.internal===true&&session.token)||session.refresh))}
function saveSession(s){var was=loggedIn(),previousAppearanceAccount=appearanceIdentity();session=s;store.set('auth',s);paintAuth();var nextAppearanceAccount=appearanceIdentity();if(!nextAppearanceAccount)resetAppearanceForGuest();else if(previousAppearanceAccount!==nextAppearanceAccount)loadAccountAppearance(true);if(loggedIn()&&!onLoginPage()){loadRemindersWidget();loadSystemInspectorWidget();}if(was!==loggedIn())authSubs.slice().forEach(function(f){try{f()}catch(e){}})}
function authClient(){
 if(authInstance)return authInstance;
 if(!window.firebase||!firebase.auth)throw new Error('تعذّر تحميل مكتبة تسجيل الدخول الآمن. حدّث الصفحة أو تحقق من الاتصال.');
 if(!firebase.apps.length)firebase.initializeApp({apiKey:AUTH_KEY,authDomain:FIREBASE_AUTH_DOMAIN,projectId:FIREBASE_PROJECT_ID});
 authInstance=firebase.auth();
 authReadyPromise=authInstance.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(function(){});
 authInstance.onAuthStateChanged(function(user){
  if(user)saveSdkSession(user).then(function(){if($('#login-slot')&&!loginFlowInProgress)loginPage()}).catch(function(){});
  else if(session&&session.refresh===SDK_SESSION){saveSession(null);if($('#login-slot')&&!loginFlowInProgress)loginPage()}
 });
 return authInstance;
}
function authReady(){var a=authClient();return(authReadyPromise||Promise.resolve()).then(function(){return a})}
function saveSdkSession(user){if(session&&session.internal===true)return Promise.resolve(session.token);return user.getIdToken().then(function(id){var previousAppearanceAccount=appearanceIdentity(),s={email:user.email||'',uid:user.uid,refresh:SDK_SESSION,exp:Date.now()+50*60*1000},was=loggedIn();session=s;store.set('auth',s);paintAuth();if(previousAppearanceAccount!==appearanceIdentity())loadAccountAppearance(true);if(!onLoginPage())loadRemindersWidget();if(!was)authSubs.slice().forEach(function(f){try{f()}catch(e){}});return id})}
function completePendingLink(user){if(!pendingAuthCredential)return Promise.resolve(user);var credential=pendingAuthCredential;pendingAuthCredential=null;return user.linkWithCredential(credential).then(function(r){return r.user}).catch(function(e){pendingAuthCredential=credential;throw e})}
function authErrorText(error){var code=String(error&&error.code||'').replace(/^auth\//,'');var map={'popup-closed-by-user':'تم إغلاق نافذة تسجيل الدخول قبل اكتمال العملية.','cancelled-popup-request':'هناك محاولة تسجيل دخول أخرى قيد التنفيذ.','invalid-credential':'البريد الإلكتروني أو كلمة المرور غير صحيحة.','invalid-login-credentials':'البريد الإلكتروني أو كلمة المرور غير صحيحة.','user-disabled':'تم تعطيل هذا الحساب.','network-request-failed':'تعذّر الاتصال بخدمة تسجيل الدخول. تحقق من الإنترنت وحاول مجدداً.','account-exists-with-different-credential':'هذا البريد مرتبط بطريقة دخول أخرى. سجّل الدخول بالطريقة السابقة أولاً، ثم أعد محاولة ربط الطريقة الجديدة.','credential-already-in-use':'طريقة الدخول هذه مرتبطة بحساب Firebase آخر. لم ندمج الحسابات تلقائياً.','provider-already-linked':'طريقة الدخول هذه مرتبطة بحسابك بالفعل.','no-such-provider':'طريقة الدخول غير مرتبطة بهذا الحساب.','requires-recent-login':'لأسباب أمنية، سجّل الدخول مجدداً ثم أعد محاولة تعديل طرق الدخول.','email-already-in-use':'هذا البريد مرتبط بحساب آخر.','invalid-email':'صيغة البريد الإلكتروني غير صحيحة.','wrong-password':'كلمة المرور غير صحيحة.','user-not-found':'لا يوجد حساب بهذه البيانات.','weak-password':'كلمة المرور ضعيفة (6 أحرف على الأقل).','too-many-requests':'محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة.','operation-not-allowed':'طريقة تسجيل الدخول غير مفعّلة في Firebase.'};return map[code]||'تعذّر إكمال تسجيل الدخول. تحقق من إعدادات Firebase وحاول مجدداً.'}
function providerLogin(){return authReady().then(function(a){var provider=new firebase.auth.GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});var current=a.currentUser;var operation=current?current.linkWithPopup(provider):a.signInWithPopup(provider);return operation.then(function(result){return completePendingLink(result.user)}).catch(function(error){if(error.code==='auth/account-exists-with-different-credential'){pendingAuthCredential=firebase.auth.GoogleAuthProvider.credentialFromError(error)}throw error})})}
function memberProviderLogin(){return authReady().then(function(a){var provider=new firebase.auth.GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});var begin=function(){return a.signInWithPopup(provider)};var operation=a.currentUser?a.signOut().then(begin):begin();return operation.then(function(result){return result.user}).catch(function(error){if(error.code==='auth/account-exists-with-different-credential'){pendingAuthCredential=firebase.auth.GoogleAuthProvider.credentialFromError(error)}throw error})})}
function socialButton(label,say,done){var b=btn(label,'user',function(){b.disabled=true;say('جارٍ الاتصال بخدمة Google…');providerLogin().then(function(user){return saveSdkSession(user).then(function(token){return recordMember(token)}).then(function(){say('تم تسجيل الدخول أو ربط حساب Google بنجاح.','ok');if(done)done()})}).catch(function(e){say(authErrorText(e),'err')}).finally(function(){b.disabled=false})});b.classList.add('auth-social');return b}
function linkGoogleButton(){var b=btn('ربط حساب Google','user',function(){b.disabled=true;providerLogin().then(function(user){return saveSdkSession(user)}).then(function(){toast('تم ربط حساب Google بالحساب نفسه ✓');loginPage()}).catch(function(e){toast(authErrorText(e))}).finally(function(){b.disabled=false})});b.classList.add('auth-social');return b}
function accountLinkPanel(){
 var a=authInstance&&authInstance.currentUser;
 if(!a)return el('div',{'class':'auth-note',text:'سجّل الدخول لعرض طرق الدخول المرتبطة بحسابك.'});
 var ids=(a.providerData||[]).map(function(p){return p.providerId});
 var names={password:'البريد الإلكتروني وكلمة المرور','google.com':'حساب Google'};
 var box=el('div',{'class':'auth-card auth-account-links'},[
  el('b',{text:'طرق الدخول المرتبطة بهذا الحساب'}),
  el('p',{'class':'auth-note',text:a.emailVerified?'بريدك الإلكتروني موثّق. تدار طرق الدخول من هذا الحساب نفسه دون إنشاء ملفات عضوية مكررة.':'البريد الإلكتروني غير موثّق بعد؛ أكّد بريدك قبل استخدام الأدوات المحمية.'})
 ]);
 var list=el('div',{'class':'auth-linked-providers'});
 ids.forEach(function(id){
  var item=el('div',{'class':'auth-linked-provider'},[
   el('span',{text:names[id]||id}),
   el('span',{'class':'status-pill',text:'مرتبط'})
  ]);
  if(ids.length>1){
   item.appendChild(btn('فصل الطريقة',null,function(){
    if(!confirm('هل تريد فصل '+(names[id]||id)+' من هذا الحساب؟ ستبقى طريقة الدخول الأخرى متاحة.'))return;
    var current=authInstance&&authInstance.currentUser;
    if(!current)return toast('سجّل الدخول مجدداً قبل تعديل طرق الدخول.');
    current.unlink(id).then(function(result){
     return saveSdkSession(result.user).then(function(){return result.user.getIdToken(true)}).then(function(token){return recordMember(token)}).then(function(){box.replaceWith(accountLinkPanel());toast('تم فصل طريقة الدخول بنجاح.')});
    }).catch(function(error){toast(authErrorText(error))});
   }));
  }else{
   item.appendChild(el('span',{'class':'auth-note',text:'طريقة الدخول الوحيدة؛ لا يمكن فصلها حتى لا تفقد الوصول إلى الحساب.'}));
  }
  list.appendChild(item);
 });
 box.appendChild(list);
 if(!a.emailVerified)box.appendChild(btn('إعادة إرسال رسالة تأكيد البريد','mail',function(){a.sendEmailVerification().then(function(){toast('أرسلنا رسالة تأكيد جديدة إلى بريدك.')}).catch(function(e){toast(authErrorText(e))})}));
 if(ids.indexOf('google.com')<0){
  var googleLinkButton=btn('ربط حساب Google','user',function(){
   googleLinkButton.disabled=true;
   providerLogin().then(function(user){return saveSdkSession(user).then(function(){return user.getIdToken(true)})}).then(function(token){return recordMember(token)})
    .then(function(){box.replaceWith(accountLinkPanel());toast('تم ربط Google بالحساب نفسه بنجاح.')})
    .catch(function(error){toast(authErrorText(error))})
    .finally(function(){googleLinkButton.disabled=false});
  });
  box.appendChild(googleLinkButton);
 }
 if(ids.indexOf('password')<0){
  var email=el('input',{type:'email',value:a.email||'',autocomplete:'email',dir:'ltr'}),password=el('input',{type:'password',minlength:'6',autocomplete:'new-password',placeholder:'كلمة مرور جديدة',dir:'ltr'}),status=el('p',{'class':'auth-msg',role:'status'}),form=el('form',{'class':'auth-link-fields',onsubmit:function(e){
   e.preventDefault();
   if(!email.value.trim()||password.value.length<6){status.textContent='أدخل البريد وكلمة مرور من 6 أحرف على الأقل.';return}
   if(String(a.email||'').trim().toLowerCase()!==email.value.trim().toLowerCase()){status.textContent='استخدم البريد الإلكتروني المرتبط بالحساب الحالي لربط طريقة الدخول.';return}
   var submit=form.querySelector('button[type=submit]');submit.disabled=true;
   var credential=firebase.auth.EmailAuthProvider.credential(email.value.trim(),password.value);
   authReady().then(function(){var current=authInstance.currentUser;if(!current)throw new Error('سجّل الدخول مرة أخرى قبل ربط البريد.');return current.linkWithCredential(credential)})
    .then(function(r){return saveSdkSession(r.user).then(function(){return r.user.getIdToken(true)})})
    .then(function(token){return recordMember(token)})
    .then(function(){status.textContent='تم ربط البريد وكلمة المرور بالحساب نفسه ✓';password.value='';box.replaceWith(accountLinkPanel())})
    .catch(function(e){status.textContent=authErrorText(e)}).finally(function(){submit.disabled=false});
  }},[
   el('label',null,['البريد الإلكتروني',email]),passwordField('كلمة مرور',password),status,el('button',{type:'submit','class':'btn primary',text:'ربط البريد وكلمة المرور'})
  ]);
  box.appendChild(el('b',{text:'إضافة البريد وكلمة المرور لهذا الحساب'}));box.appendChild(form);
 }
 if(ids.indexOf('google.com')>=0&&ids.indexOf('password')>=0)box.appendChild(el('p',{'class':'auth-note',text:'البريد وGoogle مرتبطان بهوية Firebase واحدة.'}));
 return box;
}
function authMsg(code){code=String(code||'').split(' ')[0];if(/^WEAK_PASSWORD/.test(code))return'كلمة المرور ضعيفة (6 أحرف على الأقل).';return({EMAIL_EXISTS:'هذا البريد مسجّل مسبقاً، جرّب تسجيل الدخول.',INVALID_LOGIN_CREDENTIALS:'البريد أو كلمة المرور غير صحيحة.',EMAIL_NOT_FOUND:'لا يوجد حساب بهذا البريد.',INVALID_PASSWORD:'كلمة المرور غير صحيحة.',USER_DISABLED:'تم تعطيل هذا الحساب.',INVALID_EMAIL:'صيغة البريد الإلكتروني غير صحيحة.',UNAUTHORIZED_DOMAIN:'النطاق غير مضاف إلى النطاقات المسموح بها في Firebase Authentication.',API_KEY_INVALID:'مفتاح Firebase API غير صالح أو لا يخص المشروع الصحيح.',INVALID_ID_TOKEN:'انتهت صلاحية جلسة الدخول؛ سجّل الدخول مجدداً.',MISSING_PASSWORD:'اكتب كلمة المرور.',TOO_MANY_ATTEMPTS_TRY_LATER:'محاولات كثيرة، حاول لاحقاً.',OPERATION_NOT_ALLOWED:'تسجيل الدخول بالبريد غير مفعّل في Firebase.'})[code]||'تعذر إكمال العملية، حاول مرة أخرى.'}
function authPost(url,body,form){return fetch(url,{method:'POST',headers:{'Content-Type':form?'application/x-www-form-urlencoded':'application/json'},body:form?body:JSON.stringify(body)}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error((j.error&&j.error.message)||'ERR');return j},function(){throw new Error('ERR')})})}
function authApi(m,body){return authPost('https://identitytoolkit.googleapis.com/v1/accounts:'+m+'?key='+encodeURIComponent(AUTH_KEY),body)}
function fromTokens(j){return{email:j.email,uid:j.localId||j.user_id,id:j.idToken||j.id_token,refresh:j.refreshToken||j.refresh_token,exp:Date.now()+(+(j.expiresIn||j.expires_in)||3600)*1000-60000}}
function canResetOwnerAccount(){return !(session&&session.internal===true&&session.role!=='owner')}
function getToken(){if(guestSession&&guestSession.token)return Promise.resolve(guestSession.token);if(!loggedIn())return Promise.resolve(null);if(session.internal===true){if(session.exp>Date.now())return Promise.resolve(session.token);saveSession(null);return Promise.resolve(null)}if(session.refresh===SDK_SESSION)return authReady().then(function(a){function tokenFor(user){return user?user.getIdToken():Promise.resolve(null)}if(a.currentUser)return tokenFor(a.currentUser);return new Promise(function(resolve){var stop=a.onAuthStateChanged(function(user){stop();if(!user){saveSession(null);resolve(null)}else tokenFor(user).then(resolve,function(){resolve(null)})})})}).catch(function(){return null});if(session.exp>Date.now())return Promise.resolve(session.id);return authPost('https://securetoken.googleapis.com/v1/token?key='+encodeURIComponent(AUTH_KEY),'grant_type=refresh_token&refresh_token='+encodeURIComponent(session.refresh),true).then(function(j){var s=fromTokens(j);s.email=session.email;saveSession(s);return s.id}).catch(function(){saveSession(null);return null})}
function accountProfileRequest(method,data){
 var base=workerBase();
 return getToken().then(function(token){
  if(!base||!token)throw new Error('انتهت جلسة الدخول أو أن خادم الحسابات غير مضبوط.');
  return fetch(base+'/api/account/profile',{method:method||'GET',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:method==='PUT'?JSON.stringify(data||{}):undefined});
 }).then(function(response){return response.json().catch(function(){return{}}).then(function(payload){if(!response.ok)throw new Error(payload.error&&payload.error.message||'تعذّر تحميل الملف الشخصي.');return payload})});
}
function openAccountProfile(){
 var existing=$('#account-profile-overlay');if(existing){existing.remove();return}
 var status=el('p',{'class':'account-profile-status','role':'status','aria-live':'polite',text:'جارٍ تحميل بيانات حسابك…'});
 var close=function(){var node=$('#account-profile-overlay');if(node)node.remove();D.removeEventListener('keydown',onKey)};
 var onKey=function(event){if(event.key==='Escape')close()};
 var overlay=el('div',{'class':'account-profile-overlay',id:'account-profile-overlay'});
 var dialog=el('section',{'class':'account-profile-dialog','role':'dialog','aria-modal':'true','aria-labelledby':'account-profile-title'});
 var closeButton=el('button',{type:'button','class':'account-profile-close','aria-label':'إغلاق الملف الشخصي',text:'×',onclick:close});
 var header=el('header',{'class':'account-profile-header'},[
  el('div',{},[el('span',{'class':'account-profile-kicker',text:'MY PROFILE / ملف الحساب'}),el('h2',{id:'account-profile-title',text:'ملفي الشخصي'}),el('p',{text:'حدّث بياناتك الوظيفية والشخصية. تبقى صلاحياتك تحت إدارة المدير.'})]),closeButton
 ]);
 var form=el('form',{'class':'account-profile-form'}),controls={};
 function field(labelText,key,maxLength,required){
  var input=el('input',{type:'text',maxlength:String(maxLength),required:required?'required':null,autocomplete:'off',dir:'auto'});
  controls[key]=input;return el('label',{'class':'account-profile-field'},[el('span',{text:labelText}),input]);
 }
 var identity=el('div',{'class':'account-profile-identity'}),identityValue=el('strong',{text:session.email||session.username||'حسابي'});
 identity.appendChild(identityValue);form.appendChild(identity);
 form.appendChild(field('الاسم الظاهر','displayName',80,true));
 form.appendChild(field('المسمى الوظيفي','jobTitle',100,true));
 form.appendChild(field('القسم','department',100,false));
 form.appendChild(field('الرقم الوظيفي','employeeNumber',50,false));
 form.appendChild(field('التخصص','specialization',120,false));
 var save=el('button',{type:'submit','class':'btn primary account-profile-save',text:'حفظ الملف الشخصي'});
 form.appendChild(status);form.appendChild(save);
 form.addEventListener('submit',function(event){
  event.preventDefault();
  if(controls.displayName.value.trim().length<2||controls.jobTitle.value.trim().length<2){status.textContent='الاسم الظاهر والمسمى الوظيفي مطلوبان.';status.classList.add('is-error');return}
  save.disabled=true;status.classList.remove('is-error');status.textContent='جارٍ حفظ التعديلات…';
  var payload={};Object.keys(controls).forEach(function(key){payload[key]=controls[key].value.trim()});
  accountProfileRequest('PUT',payload).then(function(result){
   var profile=result.profile||payload;
   if(session){session.displayName=profile.displayName||session.displayName;session.jobTitle=profile.jobTitle||'';session.department=profile.department||'';session.employeeNumber=profile.employeeNumber||'';session.specialization=profile.specialization||'';saveSession(session)}
   var pop=$('#account-popover');
   if(pop){var strong=pop.querySelector('strong'),small=pop.querySelectorAll('small');if(strong)strong.textContent=session.displayName||session.username;if(small[0])small[0].textContent=session.jobTitle||session.email||session.username;if(small[1])small[1].textContent=session.email||''}
   status.textContent='تم حفظ ملفك الشخصي بنجاح.';status.classList.remove('is-error');
  }).catch(function(error){status.textContent='تعذّر حفظ الملف الشخصي: '+error.message;status.classList.add('is-error')}).finally(function(){save.disabled=false});
 });
 overlay.addEventListener('click',function(event){if(event.target===overlay)close()});
 dialog.appendChild(header);dialog.appendChild(form);overlay.appendChild(dialog);D.body.appendChild(overlay);D.addEventListener('keydown',onKey);
 accountProfileRequest('GET').then(function(result){
  var profile=result.profile||{};Object.keys(controls).forEach(function(key){controls[key].value=profile[key]||''});
  identityValue.textContent=profile.accountType==='local'?'اسم المستخدم: '+(profile.username||'')+' · '+(profile.email||''):profile.email||session.email||'';
  status.textContent='يمكنك تعديل بياناتك الشخصية والوظيفية. لا يمكنك تعديل دور الحساب أو صلاحياته.';save.disabled=false;
 }).catch(function(error){status.textContent='تعذّر تحميل ملفك الشخصي: '+error.message;status.classList.add('is-error');save.disabled=true});
}
function memberApiRequest(path,token,body){
 var base=String(C['رابط خادم الذكاء الاصطناعي']||'').trim();while(base.charAt(base.length-1)==='/')base=base.slice(0,-1);
 if(!base||!token)return Promise.reject(new Error('خدمة تسجيل العضوية غير متاحة حالياً.'));
 return fetch(base+path,{method:'POST',headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body||{})})
  .then(function(r){return r.json().catch(function(){return{}}).then(function(j){
   if(!r.ok)throw new Error(j.error&&j.error.message||'تعذّر إرسال طلب العضوية.');
   return j;
  })});
}
function recordMember(token){
 if(session&&session.internal===true)return Promise.resolve();
 return memberApiRequest('/api/member/track',token,{}).then(function(result){
  if(result&&result.approved===false)throw new Error(result.message||'طلب عضويتك قيد مراجعة الإدارة. ستتمكن من الدخول بعد الموافقة.');
  return true;
 });
}
function trackCurrentMember(){
 if(!loggedIn())return Promise.resolve();
 return getToken().then(function(token){return recordMember(token)}).catch(function(){});
}

/* ---------- التنقل بين الدخول والصفحات ---------- */
function onLoginPage(){return /(^|\/)login(\.html)?$/.test(location.pathname.replace(/\/$/,''))}
function goLogin(){if(!onLoginPage())store.set('next',location.href);location.href=LOGIN_URL}
function goNext(){var n=store.get('next','');store.set('next','');location.href=n&&n.indexOf(location.origin+'/')===0?n:'./'}
function signOut(){
 var finish=function(){saveSession(null);location.href=LOGIN_URL};
 var release=clearPresence();
 try{
  if(session&&session.internal===true){
   var current=session,base=workerBase();
   release.then(function(){return fetch(base+'/api/auth/internal/logout',{method:'POST',headers:{'Authorization':'Bearer '+current.token}})}).catch(function(){}).then(function(){if(authInstance)authInstance.signOut().catch(function(){})}).finally(finish);
   return;
  }
  if(session&&session.refresh===SDK_SESSION){
   release.then(function(){return authReady().then(function(a){return a.signOut()})}).then(finish,finish);
   return;
  }
  if(window.firebase&&firebase.auth&&authInstance){
   release.then(function(){return authInstance.signOut()}).then(finish,finish);
   return;
  }
  release.then(finish,finish);
 }catch(e){Promise.resolve(release).finally(finish)}
}
var TI={
 ai:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z"/></svg>',
 pdf:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>',
 ocr:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 9"/></svg>',
 rec:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg>',
 budget:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3h18v18H3z"/><path d="M7 7h4v4H7zM13 7h4M13 10h4M7 14h10M7 17h10"/></svg>'};
TI.whiteboard='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="15" rx="2"/><path d="M8 22h8M12 19v3M8 9h8M8 13h4"/></svg>';
TI.account_tree='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2.5" width="6" height="5" rx="1"/><rect x="2.5" y="16.5" width="6" height="5" rx="1"/><rect x="15.5" y="16.5" width="6" height="5" rx="1"/><path d="M12 7.5v4.5M5.5 16.5V12H18.5v4.5"/></svg>';
TI.forms_center='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h8l4 4v14H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M14 3v5h5M8 12h8M8 16h8M8 8h2"/></svg>';
TI.certificates='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12a2 2 0 0 1 2 2v14H4V5a2 2 0 0 1 2-2z"/><path d="M8 8h8M8 12h8M8 16h4"/><path d="m15 19 2 3 2-3"/></svg>';
TI.transfer_memos='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3h10l4 4v14H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M15 3v5h4M7 12h10M7 16h6"/><path d="m14 18 2 2 4-5"/></svg>';
TI.employee_custody='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="M8 9h8M8 13h5M8 17h3"/><path d="m16 16 1.5 1.5L21 14"/></svg>';
var TOOL_NAV_ICONS={
 ai_workspace:'message-circle',ai_assistant:'message-circle',ai_writer:'pen-line',ai_report:'file-chart-column',ai_translate:'languages',
 ai_summarize:'list-collapse',ai_self:'target',ai_ideas:'lightbulb',ai_proofread:'spell-check',
 pdf:'file-spreadsheet',ocr:'scan-text',rec:'git-compare-arrows',account_tree:'list-collapse',forms_center:'files',team_tasks:'clipboard-list',whiteboard:'workflow',
 certificates:'award',transfer_memos:'file-check-2',overtime:'clock-3',budget:'calculator',employee_custody:'package-check'
};
var AI_TOOL_ICONS={ai_workspace:'🤖',ai_assistant:'💬',ai_writer:'✍️',ai_report:'📑',ai_translate:'🌐',ai_summarize:'📝',ai_self:'🎯',ai_ideas:'💡',ai_proofread:'🔎'};
Object.keys(AI_TOOL_ICONS).forEach(function(id){TI[id]='<span class="ai-tool-emoji" aria-hidden="true">'+AI_TOOL_ICONS[id]+'</span>';});
/* سجل الأدوات: أضف أداة جديدة هنا ثم أنشئ صفحتها */
var TOOLS=[
 {id:'ai_workspace',t:'المساعد الذكي',u:'ai-chat.html',d:'مساعد واحد للمحادثة والكتابة والتقارير والترجمة والتلخيص والتدقيق والتحليل والتطوير المهني.'},
 {id:'pdf',t:'تحويل PDF إلى Excel',u:'pdf-to-excel.html',d:'استخرج الجداول من PDF (نصي أو ممسوح) إلى Excel مع تحقق حسابي من الأرصدة والمجاميع.'},
 {id:'ocr',t:'استخراج النص من الصور',u:'image-to-text.html',d:'حوّل الصور وخط اليد إلى نص أو جدول، مع تحسين تلقائي للصورة.'},
 {id:'rec',t:'مطابقة الملفات',u:'reconcile.html',d:'طابق كشفين أو حساباً وسيطاً: تصفية جزئية أو متعددة، وتقرير بما لم يُصفَّ.'},
 {id:'account_tree',t:'صانع شجرة دليل الحسابات',u:'account-tree.html',d:'أنشئ دليلاً محاسبياً متعدد المستويات، وحدد نوع كل حساب بنفسك، وصدّر الدليل إلى Excel.'},
 {id:'whiteboard',t:'استوديو الإبداع والتخطيط الذكي',u:'whiteboard.html',d:'صمّم الكليشات والهياكل التنظيمية وشجر العلاقات وخرائط الأفكار وسير العمل والإنفوجرافيك، واستخدم مساعد Nano Banana.'},
 {id:'certificates',t:'مصمم الشهادات',u:'certificate-designer.html',d:'صمّم شهادات احترافية بهوية شركتك وأصدر دفعات من الأسماء عبر CSV.'},
 {id:'transfer_memos',t:'مذكرات التحويل',u:'transfer-memos.html',d:'أنشئ مذكرات رسمية مفردة ومتعددة، مع إجماليات تلقائية ومعاينة A4 وحفظ تلقائي واعتمادات إلكترونية.'},
 {id:'overtime',t:'نظام الأجر الإضافي',u:'overtime-beta.html',d:'معاينة الإصدار المحلي التجريبي لإدارة التكليفات والساعات والمراجعة والاعتماد والصرف.',beta:true,previewOnly:true},
 {id:'forms_center',t:'مركز النماذج والمستندات',u:'forms-center.html',d:'أنشئ نماذج العمل الموحدة واملأها وراجعها واطبعها بصيغة A4 مع مسودات محلية.'},
 {id:'team_tasks',t:'إدارة التكليفات المشتركة',u:'team-tasks.html',d:'وزّع التكليفات على الموظفين والأقسام، وتابع الإنجاز والمراجعة والاعتماد بسجل إجراءات مركزي.'},
 {id:'employee_custody',t:'إدارة عهد الموظفين',u:'custody.html',d:'إدارة بيانات الموظفين والأصناف وسندات التسليم والإرجاع والنقل والجرد، مع صلاحيات دقيقة وسجل تدقيق كامل.'},
 {id:'employee_academy',t:'أكاديمية تطوير الموظفين',u:'academy.html',d:'مسارات تعلم قصيرة واختبارات مهنية ومواقف عملية لقياس التطور الوظيفي.'}
];

/* تصنيف مركزي واحد تستخدمه الصفحة الرئيسية والقائمة الجانبية. */
var TOOL_GROUPS=[
 {id:'ai',title:'الذكاء الاصطناعي',description:'مساعد موحد للمحادثة والكتابة والتحليل والتعلم.',icon:'sparkles',ids:['ai_workspace']},
 {id:'files',title:'معالجة الملفات والبيانات',description:'استخراج النصوص، تحويل الجداول، ومطابقة الكشوف.',icon:'file-spreadsheet',ids:['pdf','ocr','rec']},
 {id:'accounts',title:'المحاسبة والدليل',description:'أنشئ شجرة دليل الحسابات وحدد أنواع الحسابات وعلاقاتها بحرية.',icon:'calculator',ids:['account_tree']},
 {id:'design',title:'التصميم والتخطيط',description:'أنشئ مخططات وشهادات قابلة للتخصيص.',icon:'palette',ids:['whiteboard','certificates']},
 {id:'work',title:'إدارة الأعمال والموازنات',description:'جهّز المذكرات والموازنات وتابع الاعتمادات.',icon:'briefcase-business',ids:['transfer_memos','budget','overtime']},
 {id:'documents',title:'النماذج والمستندات',description:'نماذج موحدة للإجراءات الإدارية والتشغيلية والمالية.',icon:'files',ids:['forms_center']},
 {id:'management',title:'الإدارة والمتابعة',description:'تكليف الموظفين ومتابعة التنفيذ والمراجعة.',icon:'clipboard-list',ids:['team_tasks','employee_custody']},
 {id:'learning',title:'التعلم والتطوير المهني',description:'طوّر مهاراتك وافهم بيئة المصنع واختبر تقدمك.',icon:'book-open',ids:['employee_academy']}
];

/* ---------- صلاحيات الأدوات (من Cloudflare Worker؛ permissions.js ملف قديم غير معتمد) ---------- */
var permsP;
/* يُحمَّل ملف الصلاحيات بمعرّف زمني حتى لا يعلق التعديل في كاش GitHub أو المتصفح */
function loadPerms(){return permsP||(permsP=new Promise(function(res){var s=D.createElement('script');
 s.src='assets/permissions.js?v='+Date.now();
 s.onload=function(){if(!window.TGPERMS&&window.console)console.error('permissions.js: ملف التوافق القديم غير صالح؛ صلاحيات الاستخدام تُحمّل من Cloudflare Worker.');res()};
 s.onerror=function(){if(window.console)console.error('permissions.js: تعذّر تحميل الملف.');res()};D.head.appendChild(s)}))}
function sha256(s){return crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)).then(function(b){return [].map.call(new Uint8Array(b),function(x){return('0'+x.toString(16)).slice(-2)}).join('')})}
function allowedIds(){
 var base=String(C['رابط خادم الذكاء الاصطناعي']||'').trim();while(base.charAt(base.length-1)==='/')base=base.slice(0,-1);
 return getToken().then(function(token){
  if(!base||!token)return [];
  return fetch(base+'/api/permissions',{headers:{'Authorization':'Bearer '+token}}).then(function(r){
   if(r.status===401||r.status===403)return [];
   if(!r.ok)throw new Error('تعذّر تحميل صلاحيات الحساب');
   return r.json();
  }).then(function(j){
   if(!j||!j.tools)throw new Error('رد الصلاحيات غير صحيح');
   if(session&&session.internal===true&&j.profile){
    session.displayName=j.profile.displayName||session.displayName||session.username;
    session.jobTitle=j.profile.jobTitle||'';
    session.role=j.profile.role||session.role;
    store.set('auth',session);
    var accountPanel=$('#account-popover');
    if(accountPanel){
     var strong=accountPanel.querySelector('strong');
     var small=accountPanel.querySelectorAll('small');
     if(strong)strong.textContent=session.displayName;
     if(small[0])small[0].textContent=session.jobTitle||session.email||session.username;
     if(small[1])small[1].textContent=session.jobTitle&&session.email?session.email:'';
    }
   }
   return TOOLS.filter(function(t){return j.tools[t.id]===true}).map(function(t){return t.id});
  });
 }).catch(function(){return []});
}
function deniedCard(){return el('div',{'class':'auth-card'},[el('h2',{text:'هذه الأداة غير متاحة لحسابك'}),el('p',{text:'تواصل مع مدير الموقع إن كنت تحتاج إليها.'}),el('a',{'class':'btn',href:'./',text:'العودة للرئيسية'})])}
/* التنقل الفردي لكل أداة أُلغي؛ تبقى الأدوات في بطاقات الصفحة الرئيسية. */
function paintNav(){return;}
var toolSearchQuery='';
function renderToolCatalog(box,items){
  var groups=TOOL_GROUPS;
  var query=toolSearchQuery.trim().toLocaleLowerCase();
  var visibleCount=0;
  box.textContent='';
  box.classList.remove('tool-cards');
  box.classList.add('tool-catalog');
  groups.forEach(function(group){
   var groupItems=items.filter(function(item){return group.ids.indexOf(item.id)>=0&&(!query||(item.title+' '+item.description).toLocaleLowerCase().indexOf(query)>=0)});
   if(!groupItems.length)return;
   visibleCount+=groupItems.length;
   var section=el('section',{'class':'tool-group','aria-labelledby':'tool-group-'+group.id});
   var head=el('div',{'class':'tool-group-head'}),groupIcon=el('span',{'class':'tool-group-icon','aria-hidden':'true'});
   groupIcon.appendChild(icon(group.icon));
   var copy=el('div',{'class':'tool-group-copy'});
   copy.appendChild(el('h2',{id:'tool-group-'+group.id,text:group.title}));
   copy.appendChild(el('p',{text:group.description}));
   head.appendChild(groupIcon);head.appendChild(copy);head.appendChild(el('span',{'class':'tool-group-count',text:groupItems.length+' أداة'}));
   var grid=el('div',{'class':'tool-cards tool-group-grid'});
   groupItems.forEach(function(item){
    var card=item.accessible?el('a',{'class':'tool-card'+(item.beta?' tool-card-beta':'')+(item.previewOnly?' tool-card-preview':''),
      href:item.url}):el('article',{'class':'tool-card tool-card-locked','aria-disabled':'true'});
    var cardIcon=el('span',{'class':'tool-card-icon','aria-hidden':'true'});appendSafeToolIcon(cardIcon,item.icon);
    var badges=el('div',{'class':'tool-card-badges'});
    if(item.beta)badges.appendChild(el('span',{'class':'tool-card-badge beta',text:'بيتا'}));
    if(!item.accessible)badges.appendChild(el('span',{'class':'tool-card-badge locked',text:'تحتاج صلاحية'}));
    if(item.previewOnly)badges.appendChild(el('span',{'class':'tool-card-badge preview',text:'معاينة'}));
    card.appendChild(cardIcon);card.appendChild(badges);
    card.appendChild(el('h3',{text:item.title}));card.appendChild(el('p',{text:item.description}));
    if(!item.accessible)card.appendChild(el('small',{'class':'tool-card-lock-note',text:'تظهر الأداة في الفهرس، ويفتحها مدير النظام للحسابات المصرح بها.'}));
    var ctaText=!item.accessible?'غير متاحة لهذا الحساب ←':item.previewOnly?'عرض معاينة الإصدار التجريبي ←':'فتح الأداة ←';
    card.appendChild(el('span',{'class':'tool-card-cta',text:ctaText}));grid.appendChild(card);
   });
   section.appendChild(head);section.appendChild(grid);box.appendChild(section);
  });
  var status=$('#tool-search-status');
  var accessibleCount=items.filter(function(item){return item.accessible}).length;
  if(status)status.textContent=query?(visibleCount?'يعرض '+visibleCount+' أداة':'لا توجد أدوات تطابق بحثك.'):(visibleCount?'إجمالي الأدوات: '+visibleCount+' · المتاحة للفتح أو المعاينة: '+accessibleCount:'');
  return visibleCount;
}
function paintCards(){
  var box=$('#tool-cards');if(!box)return;
  var search=$('#tool-search-input');
  if(search&&!search.dataset.bound){search.dataset.bound='true';search.addEventListener('input',function(){toolSearchQuery=search.value;renderToolCatalog(box,box._catalogItems||[])})}
  var base=workerBase();
  Promise.all([
   allowedIds(),
   getToken().then(function(token){
    if(!token||!base)return null;
    return fetch(base+'/api/budgets/access',{headers:{'Authorization':'Bearer '+token},cache:'no-store'})
     .then(function(r){return r.ok?r.json():null}).catch(function(){return null});
   })
  ]).then(function(results){
   var ids=results[0]||[],budgetAccess=results[1];
   var catalogItems=[];
   TOOLS.forEach(function(t){
    var granted=ids.indexOf(t.id)>=0;
    catalogItems.push({
     id:t.id,title:t.t,description:t.d,url:t.u,icon:TI[t.id]||'',
     accessible:granted||t.previewOnly===true,beta:t.beta===true,previewOnly:t.previewOnly===true
    });
   });
   catalogItems.push({
    id:'budget',title:'إنشاء موازنة تقديرية',
    description:'أنشئ ميزانيات أسبوعية أو شهرية أو ربع سنوية، واستورد الحسابات وشاركها بصلاحيات دقيقة.',
    url:'budget.html',icon:TI.budget,accessible:!!(budgetAccess&&budgetAccess.canUse===true),beta:false,previewOnly:false
   });
   box._catalogItems=catalogItems;
   if(catalogItems.length)renderToolCatalog(box,catalogItems);
   else{box.textContent='';box.classList.remove('tool-catalog');box.appendChild(el('p',{'class':'page-lead',text:'لا توجد أدوات مسجلة في فهرس النظام حالياً.'}));}
  }).catch(function(){
   box.textContent='';
   box.classList.remove('tool-catalog');
   box.appendChild(el('p',{'class':'page-lead',text:'تعذّر تحميل الأدوات. حدّث الصفحة وحاول مجدداً.'}));
  });
 }
/* ---------- بوابة الأعضاء ---------- */
function syncEmail(j){var u=j&&j.users&&j.users[0];if(u&&u.email&&session&&u.email!==session.email){session.email=u.email;store.set('auth',session);paintAuth();paintNav();paintCards()}}
function lockCard(){return el('div',{'class':'members-lock tgt-lock'},[el('b',{text:'هذه الأداة متاحة للحسابات المصرّح بها فقط'}),el('span',{text:'استخدم اسم المستخدم المخصص لك، أو تواصل مع مدير النظام لإنشاء حساب.'}),btn('تسجيل الدخول','user',goLogin,'primary')])}
function verify(){return getToken().then(function(t){if(!t)return false;if(guestSession&&guestSession.token){var base=workerBase();return fetch(base+'/api/guest/verify',{headers:{Authorization:'Bearer '+t},cache:'no-store'}).then(function(r){return r.ok}).catch(function(){return false})}if(session&&session.internal===true){var base=workerBase();return fetch(base+'/api/permissions',{headers:{'Authorization':'Bearer '+t}}).then(function(r){if(r.status===401){saveSession(null);return false}return r.ok}).catch(function(){return false})}return authApi('lookup',{idToken:t}).then(function(j){syncEmail(j);return true},function(e){if(/INVALID_ID_TOKEN|USER_NOT_FOUND|TOKEN_EXPIRED|CREDENTIAL_TOO_OLD|USER_DISABLED/.test(e.message))saveSession(null);return false})})}
function ensureGuestSession(){
 if(loggedIn())return Promise.resolve(false);
 if(guestSession&&guestSession.token)return verify().then(function(ok){if(ok)return true;guestSession=null;try{sessionStorage.removeItem('tg:guest-session')}catch(e){}return redeemFromUrl(workerBase())});
 var saved=null;try{saved=JSON.parse(sessionStorage.getItem('tg:guest-session')||'null')}catch(e){}
 if(saved&&saved.token){guestSession=saved;return verify().then(function(ok){if(ok)return true;guestSession=null;try{sessionStorage.removeItem('tg:guest-session')}catch(e){}return redeemFromUrl(workerBase())})}
 return redeemFromUrl(workerBase());
}
function redeemFromUrl(base){
 var params=new URLSearchParams(location.search),linkToken=params.get('guest');
 if(!linkToken)return Promise.resolve(false);
 if(!base)return Promise.reject(new Error('رابط خادم الأدوات غير مضبوط.'));
 return fetch(base+'/api/guest/redeem',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:linkToken}),cache:'no-store'})
  .then(function(response){return response.json().then(function(data){if(!response.ok)throw new Error(data.error&&data.error.message||'رابط الضيف غير صالح.');return data})})
  .then(function(data){guestSession=data;try{sessionStorage.setItem('tg:guest-session',JSON.stringify(data))}catch(e){}params.delete('guest');var query=params.toString();history.replaceState(null,'',location.pathname+(query?'?'+query:'')+location.hash);return true});
}
function guestShareButton(node){
 if(guestSession||!loggedIn()||!node||!node.getAttribute)return;
 var toolId=String(node.getAttribute('data-tool')||'');if(!toolId)return;
 var button=btn('مشاركة كضيف','external-link',function(){
  var days=Number(window.prompt('مدة الرابط بالأيام (1 إلى 90):','7'));if(!Number.isInteger(days)||days<1||days>90)return;
  var maxRaw=window.prompt('الحد الأقصى لمرات الاستخدام؟ اتركه فارغاً دون حد.','');if(maxRaw===null)return;
  var maxUses=maxRaw.trim()===''?null:Number(maxRaw);if(maxUses!==null&&(!Number.isInteger(maxUses)||maxUses<1||maxUses>10000)){toast('أدخل عدداً صحيحاً من 1 إلى 10000.');return}
  button.disabled=true;
  getToken().then(function(token){
   var base=workerBase();if(!base||!token)throw new Error('سجّل الدخول أولاً.');
   return fetch(base+'/api/guest-links',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({toolId:toolId,label:'رابط ضيف — '+toolId,expiresInDays:days,maxUses:maxUses}),cache:'no-store'})
    .then(function(response){return response.json().then(function(data){if(!response.ok)throw new Error(data.error&&data.error.message||'تعذّر إنشاء الرابط.');return data})});
  }).then(function(data){var target=new URL(location.href);target.search='';target.hash='';target.searchParams.set('guest',data.token);copy(target.toString());toast('تم إنشاء رابط الضيف ونسخه ✓')})
   .catch(function(error){toast(error.message||'تعذّر إنشاء رابط الضيف.')})
   .finally(function(){button.disabled=false});
 });
 button.classList.add('guest-share-action');node.appendChild(button);
}
function gate(node,render){var tk=0;
 function run(){var my=++tk;node.textContent='';
  ensureGuestSession().then(function(isGuest){
   if(my!==tk)return;
   if(isGuest){node.appendChild(el('div',{'class':'auth-card',role:'status',text:'جارٍ التحقق من رابط الضيف…'}));return verify().then(function(ok){if(my!==tk)return;node.textContent='';if(ok){var toolId=String(node.getAttribute('data-tool')||'');if(guestSession.toolId!==toolId){node.appendChild(el('div',{'class':'auth-card'},[el('b',{text:'هذا الرابط لا يتيح الوصول إلى هذه الأداة.'})]));return}render(node);node.appendChild(el('p',{'class':'auth-note guest-session-note',text:'أنت تستخدم رابط ضيف. بيانات هذه الجلسة مستقلة ومؤقتة.'}))}else node.appendChild(lockCard())})}
   if((!AUTH_KEY&&!(session&&session.internal===true))||!loggedIn()){node.appendChild(lockCard());return}
   node.appendChild(el('div',{'class':'auth-card',role:'status',text:'جارٍ التحقق من حسابك…'}));
   verify().then(function(ok){if(my!==tk)return;node.textContent='';if(ok){render(node);guestShareButton(node)}else if(!loggedIn())node.appendChild(lockCard());else node.appendChild(el('div',{'class':'auth-card'},[el('p',{text:'تعذّر التحقق من الحساب الآن. تحقق من الاتصال ثم أعد المحاولة.'}),btn('إعادة المحاولة',null,run)]))})
  }).catch(function(error){if(my!==tk)return;node.textContent='';node.appendChild(el('div',{'class':'auth-card'},[el('p',{text:error.message||'تعذّر فتح رابط الضيف.'}),btn('إعادة المحاولة',null,run)]))})
 }
 authSubs.push(run);run()}

/* ---------- هيكل الصفحة: الرأس والتنقل والتذييل ---------- */
function blogUrl(){var u=(C['رابط المدونة']||'').trim();return /^https?:\/\//i.test(u)?u:''}
var adminMenuBusy=false,adminMenuEmail='';
function syncAdminMenu(){
 var acts=$('.head-acts'),current=loggedIn()?String(session.email||session.username||session.uid||'').trim().toLowerCase():'';
 if(!acts)return;
 var existing=$('#admin-nav-link');
 if(!current){if(existing)existing.remove();adminMenuEmail='';return}
 if(existing&&adminMenuEmail!==current){existing.remove();existing=null;adminMenuEmail=''}
 if(existing||adminMenuBusy)return;
 var base=String(C['رابط خادم الذكاء الاصطناعي']||'').trim();while(base.charAt(base.length-1)==='/')base=base.slice(0,-1);
 if(!base)return;
 adminMenuBusy=true;
 getToken().then(function(token){
  if(!token)return null;
  return fetch(base+'/api/permissions',{headers:{'Authorization':'Bearer '+token}}).then(function(r){
   if(!r.ok)return null;
   return r.json();
  });
 }).then(function(data){
  if(!data||data.isAdmin!==true||!loggedIn()||String(session.email||session.username||session.uid||'').trim().toLowerCase()!==current)return;
  var link=el('a',{'class':'btn btn-admin-panel',id:'admin-nav-link',href:'admin.html',title:'لوحة الإدارة'},[icon('shield'),el('span',{'class':'btn-label',text:'لوحة الإدارة'})]);
  var settingsButton=$('#settings-btn');
  if(settingsButton&&settingsButton.parentNode===acts)acts.insertBefore(link,settingsButton.nextSibling);else acts.appendChild(link);
  adminMenuEmail=current;
 }).catch(function(){}).finally(function(){adminMenuBusy=false});
}
function paintAuth(){var is=loggedIn(),b=$('#acct-btn');
 if(b){var t=is?'الحساب':'تسجيل الدخول';b.setAttribute('title',t);b.setAttribute('aria-label',t);b.lastChild.textContent=is?'الحساب':'دخول'}
 var accountPanel=$('#account-popover');if(!is&&accountPanel)accountPanel.remove();
 syncAdminMenu()}
/* ---------- ثيم مركز الأدوات: مطابق لهوية قالب المدونة ---------- */
var APPEARANCE_FONTS={
 "بلكس":{family:"IBM Plex Sans Arabic",query:"IBM+Plex+Sans+Arabic:wght@400;500;600;700"},
 "تجوال":{family:"Tajawal",query:"Tajawal:wght@400;500;700;800"},
 "القاهرة":{family:"Cairo",query:"Cairo:wght@400;600;700;800"},
 "المراعي":{family:"Almarai",query:"Almarai:wght@400;700;800"},
 "كوفي":{family:"Noto Kufi Arabic",query:"Noto+Kufi+Arabic:wght@400;600;700"},
 "أميري":{family:"Amiri",query:"Amiri:wght@400;700"},
 "لاليزار":{family:"Lalezar",query:"Lalezar"},
 "الإسكندرية":{family:"Alexandria",query:"Alexandria:wght@400;600;700;800"},
 "ريم":{family:"Reem Kufi",query:"Reem+Kufi:wght@400;600;700"},
 "مركزي":{family:"Markazi Text",query:"Markazi+Text:wght@400;600;700"},
 "المسيري":{family:"El Messiri",query:"El+Messiri:wght@400;600;700"},
 "تشانغا":{family:"Changa",query:"Changa:wght@400;600;700"}
};
var APPEARANCE_PRESETS={
 growth:{name:"فولاذي",base:"#f2f5f8",surface:"#ffffff",nightBase:"#111d29",nightSurface:"#1b2b3a",primary:"#315b86",secondary:"#26766f",warm:"#8a6528",top:"#203b56"},
 emerald:{name:"زمردي",base:"#f1f7f4",surface:"#ffffff",nightBase:"#10211f",nightSurface:"#1a302c",primary:"#176b53",secondary:"#176b7a",warm:"#8a6a24",top:"#104b3f"},
 sand:{name:"ترابي",base:"#f7f3ea",surface:"#fffdf7",nightBase:"#211b14",nightSurface:"#2d251b",primary:"#80572f",secondary:"#965b32",warm:"#92511f",top:"#654323"},
 royal:{name:"ملكي",base:"#f4f2fa",surface:"#ffffff",nightBase:"#191727",nightSurface:"#26223a",primary:"#51417f",secondary:"#3f5b95",warm:"#91601e",top:"#392d60"},
 rose:{name:"عنابي",base:"#f8f2f4",surface:"#ffffff",nightBase:"#21171c",nightSurface:"#30212a",primary:"#783b4e",secondary:"#824c76",warm:"#99562e",top:"#552b3b"},
 ocean:{name:"محيطي",base:"#f0f5f8",surface:"#ffffff",nightBase:"#101d27",nightSurface:"#192d3a",primary:"#1f5e83",secondary:"#176f7d",warm:"#96512a",top:"#17445f"},
 forest:{name:"غابي",base:"#f2f6f0",surface:"#ffffff",nightBase:"#142017",nightSurface:"#203025",primary:"#3f674b",secondary:"#356b69",warm:"#826228",top:"#2c4b36"}
};
var DEFAULT_APPEARANCE={mode:"light",preset:"growth",font:"بلكس",headFont:"لاليزار",logoFont:"لاليزار",size:100,lh:"1.9",backgroundMode:"grad"};
var appearancePrefs=null,appearancePrefsAccount="",appearancePrefsLoaded=false,appearanceSaveTimer=null,appearanceLoadSequence=0;
var appearanceMedia=window.matchMedia?window.matchMedia("(prefers-color-scheme: dark)"):null;
function defaultAppearance(){
 var result=Object.assign({},DEFAULT_APPEARANCE),publicSettings=window.TG_SYSTEM_PUBLIC||{};
 var identity=publicSettings.identity||{},appearance=publicSettings.appearance||{};
 if(["auto","light","dark","sepia"].includes(appearance.defaultTheme))result.mode=appearance.defaultTheme;
 if(Number.isFinite(Number(appearance.defaultSize)))result.size=Math.min(150,Math.max(85,Number(appearance.defaultSize)));
 if(APPEARANCE_FONTS[appearance.defaultFont])result.font=appearance.defaultFont;
 if(APPEARANCE_FONTS[appearance.defaultHeadingFont]){
  result.headFont=appearance.defaultHeadingFont;
  result.logoFont=appearance.defaultHeadingFont;
 }
 if(identity.primaryColor&&/^#[0-9a-f]{6}$/i.test(identity.primaryColor))result.color=identity.primaryColor;
 if(identity.secondaryColor&&/^#[0-9a-f]{6}$/i.test(identity.secondaryColor))result.secondaryColor=identity.secondaryColor;
 return result;
}
function appearanceIdentity(){
 if(!loggedIn()||!session)return "";
 if(session.internal===true)return "internal:"+String(session.username||"").trim().toLowerCase();
 return "firebase:"+String(session.uid||session.email||"").trim().toLowerCase();
}
function resetAppearanceForGuest(){
 if(appearanceSaveTimer){clearTimeout(appearanceSaveTimer);appearanceSaveTimer=null}
 appearanceLoadSequence++;
 appearancePrefs=defaultAppearance();appearancePrefsAccount="";appearancePrefsLoaded=false;
 applyAppearance();
}
function readAppearancePrefs(){
 var account=appearanceIdentity();
 if(!account){
  if(appearancePrefsAccount||!appearancePrefs){appearancePrefs=defaultAppearance();appearancePrefsAccount="";appearancePrefsLoaded=false}
  return appearancePrefs;
 }
 if(!appearancePrefs||appearancePrefsAccount!==account){
  appearancePrefs=defaultAppearance();appearancePrefsAccount=account;appearancePrefsLoaded=false;
 }
 return appearancePrefs;
}
function mergeAppearancePrefs(source){
 var result=defaultAppearance();
 if(!source||typeof source!=="object"||Array.isArray(source))return result;
 var allowed=["mode","preset","font","headFont","logoFont","size","lh","backgroundMode","color","secondaryColor","warmColor","lightBg","lightText"];
 allowed.forEach(function(key){if(Object.prototype.hasOwnProperty.call(source,key))result[key]=source[key]});
 if(!["light","dark","sepia","auto"].includes(result.mode))result.mode="light";
 if(!APPEARANCE_PRESETS[result.preset])result.preset="growth";
 ["font","headFont","logoFont"].forEach(function(key){if(!APPEARANCE_FONTS[result[key]])result[key]=key==="font"?"بلكس":"لاليزار"});
 result.size=Math.min(150,Math.max(85,Number(result.size)||100));
 if(!["1.6","1.9","2.3"].includes(String(result.lh)))result.lh="1.9";
 if(!["grad","plain"].includes(result.backgroundMode))result.backgroundMode="grad";
 ["color","secondaryColor","warmColor","lightBg","lightText"].forEach(function(key){if(result[key]&&!/^#[0-9a-f]{6}$/i.test(String(result[key])))delete result[key]});
 return result;
}
function loadAccountAppearance(force){
 var account=appearanceIdentity();
 if(!account){resetAppearanceForGuest();return Promise.resolve(false)}
 if(!force&&appearancePrefsLoaded&&appearancePrefsAccount===account)return Promise.resolve(true);
 var sequence=++appearanceLoadSequence;
 var cacheKey="prefs-account:"+account;
 appearancePrefs=mergeAppearancePrefs(store.get(cacheKey,null));appearancePrefsAccount=account;appearancePrefsLoaded=false;applyAppearance();
 var base=workerBase();
 if(!base){appearancePrefsLoaded=true;return Promise.resolve(false)}
 return getToken().then(function(token){
  if(!token)throw new Error("لا توجد جلسة موثقة لتحميل إعدادات المظهر.");
  return fetch(base+"/api/account/appearance",{method:"GET",headers:{"Authorization":"Bearer "+token,"Accept":"application/json"},cache:"no-store"});
 }).then(function(response){
  return response.json().catch(function(){return{}}).then(function(data){
   if(!response.ok)throw new Error(data.error&&data.error.message||"تعذّر تحميل إعدادات المظهر.");
   if(sequence!==appearanceLoadSequence||account!==appearanceIdentity())return false;
   appearancePrefs=mergeAppearancePrefs(data.prefs);appearancePrefsAccount=account;appearancePrefsLoaded=true;store.set(cacheKey,appearancePrefs);applyAppearance();
   return true;
  });
 }).catch(function(error){
  if(sequence===appearanceLoadSequence&&account===appearanceIdentity()){
   appearancePrefs=mergeAppearancePrefs(store.get(cacheKey,null));appearancePrefsAccount=account;appearancePrefsLoaded=true;applyAppearance();
   if(window.console)console.warn("Appearance preferences could not be loaded:",error);
  }
  return false;
 });
}
function persistAccountAppearance(account,prefs){
 if(!account||account!==appearanceIdentity())return Promise.resolve(false);
 var base=workerBase();
 if(!base)return Promise.resolve(false);
 return getToken().then(function(token){
  if(!token||account!==appearanceIdentity())throw new Error("انتهت جلسة الحساب قبل حفظ إعدادات المظهر.");
  return fetch(base+"/api/account/appearance",{method:"PUT",headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({prefs:prefs}),cache:"no-store"});
 }).then(function(response){
  return response.json().catch(function(){return{}}).then(function(data){
   if(!response.ok)throw new Error(data.error&&data.error.message||"تعذّر حفظ إعدادات المظهر.");
   return true;
  });
 }).catch(function(error){
  if(window.console)console.warn("Appearance preferences could not be saved:",error);
  if(account===appearanceIdentity())toast("تعذّر مزامنة إعدادات المظهر مع الحساب. تحقق من الاتصال.");
  return false;
 });
}
function loadAppearanceFont(name,variable){
 var item=APPEARANCE_FONTS[name]||APPEARANCE_FONTS["بلكس"];
 var family=item.family,slug=family.toLowerCase().replace(/[^a-z0-9]+/g,"-"),id="tg-font-"+slug;
 if(!D.getElementById(id)){
  var link=el("link",{id:id,rel:"stylesheet"});
  link.href="https://fonts.googleapis.com/css2?family="+item.query+"&display=swap";
  D.head.appendChild(link);
 }
 H.style.setProperty(variable,"'"+family+"',Tahoma,Arial,sans-serif");
 if(variable==="--head"){
  var lightWeight=/^(Lalezar|Aref Ruqaa Ink|Rakkas|Marhey|Jomhuria|Katibeh)$/i.test(family);
  H.style.setProperty("--hw",lightWeight?"400":"700");
 }
}
function applyAppearance(){
 var a=readAppearancePrefs(),root=D.documentElement;
 var mode=["light","dark","sepia","auto"].includes(a.mode)?a.mode:"auto";
 var active=mode==="auto"?(appearanceMedia&&appearanceMedia.matches?"dark":"light"):mode;
 root.setAttribute("data-theme",active);
 root.setAttribute("data-preset",APPEARANCE_PRESETS[a.preset]?a.preset:"growth");
 root.setAttribute("data-bg",a.backgroundMode==="plain"?"plain":"grad");
 [["--c1",a.color],["--c2",a.secondaryColor],["--c3",a.warmColor]].forEach(function(x){
  if(x[1])root.style.setProperty(x[0],x[1]);else root.style.removeProperty(x[0]);
 });
 if(active==="light"&&a.lightBg)root.style.setProperty("--bg",a.lightBg);else root.style.removeProperty("--bg");
 if(active==="light"&&a.lightText)root.style.setProperty("--text",a.lightText);else root.style.removeProperty("--text");
 var size=Math.min(150,Math.max(85,Number(a.size)||100));
 root.style.fontSize=size+"%";
 loadAppearanceFont(a.font||"بلكس","--font");
 loadAppearanceFont(a.headFont||"لاليزار","--head");
 loadAppearanceFont(a.logoFont||a.headFont||"لاليزار","--logo");
 if(a.lh)root.style.setProperty("--lh",String(a.lh));else root.style.setProperty("--lh","1.9");
}
function setAppearanceSaveStatus(message,state){var status=D.getElementById("appearance-save-status");if(!status)return;status.textContent=message;status.dataset.state=state||"saved"}
function saveAppearancePrefs(){var account=appearanceIdentity();appearancePrefs=mergeAppearancePrefs(appearancePrefs);appearancePrefsLoaded=!!account;if(account)store.set("prefs-account:"+account,appearancePrefs);applyAppearance();if(appearanceSaveTimer)clearTimeout(appearanceSaveTimer);if(!account){setAppearanceSaveStatus("حُفظت على هذا الجهاز فقط","local");return}setAppearanceSaveStatus("جارٍ حفظ التغييرات…","saving");var snapshot=Object.assign({},appearancePrefs);appearanceSaveTimer=setTimeout(function(){appearanceSaveTimer=null;persistAccountAppearance(account,snapshot).then(function(saved){if(account!==appearanceIdentity())return;setAppearanceSaveStatus(saved?"تم الحفظ على حسابك ✓":"تعذّر الحفظ على الحساب",saved?"saved":"error")},function(){setAppearanceSaveStatus("تعذّر الحفظ على الحساب","error")})},350)}
function appearancePanel(){
 if(!D.getElementById("appearance-panel-css")){
  var styleLink=el("link",{id:"appearance-panel-css",rel:"stylesheet"});
  styleLink.href="assets/appearance-panel.css?v=6";D.head.appendChild(styleLink);
 }
 var saved=readAppearancePrefs(),panel=el("section",{"class":"appearance-panel",id:"appearance-panel",hidden:"hidden","aria-label":"إعدادات مركز الأدوات"});
 function field(title,control,help){
  var kids=[el("span",{text:title}),control];
  if(help)kids.push(el("small",{"class":"appearance-field-help",text:help}));
  return el("label",{"class":"appearance-field"},kids);
 }
 function makeSelect(options,value,label,change){
  var select=el("select",{"aria-label":label},options.map(function(o){return el("option",{value:o[0],text:o[1]})}));
  select.value=value;select.addEventListener("change",function(){change(select.value)});return select;
 }
 function section(title,description,items,open){
  return el("details",{"class":"appearance-section",open:open?"open":null},[
   el("summary",{"class":"appearance-section-summary"},[
    el("span",{"class":"appearance-section-heading"},[
     el("strong",{text:title}),el("small",{text:description})
    ]),
    el("span",{"class":"appearance-section-chevron","aria-hidden":"true",text:"⌄"})
   ]),
   el("div",{"class":"appearance-section-content"},items)
  ]);
 }
 var mode=makeSelect([
  ["auto","حسب إعدادات الجهاز"],["light","فاتح"],["dark","ليلي"],["sepia","ورقي مريح"]
 ],saved.mode||"auto","وضع العرض",function(v){saved.mode=v;saveAppearancePrefs()});
 var background=makeSelect([
  ["grad","متدرجة مثل المدونة"],["plain","سادة"]
 ],saved.backgroundMode||"grad","خلفية الصفحات",function(v){saved.backgroundMode=v;saveAppearancePrefs()});
 var fontOptions=Object.keys(APPEARANCE_FONTS).map(function(k){return[k,k+" — "+APPEARANCE_FONTS[k].family]});
 var font=makeSelect(fontOptions,saved.font||"بلكس","خط النصوص",function(v){saved.font=v;saveAppearancePrefs()});
 var headingOptions=[["same","مثل خط النصوص"]].concat(fontOptions);
 var headFont=makeSelect(headingOptions,saved.headFont||"لاليزار","خط العناوين",function(v){
  saved.headFont=v==="same"?(saved.font||"بلكس"):v;saveAppearancePrefs()
 });
 var logoFont=makeSelect(headingOptions,saved.logoFont||"لاليزار","خط اسم المركز",function(v){
  saved.logoFont=v==="same"?(saved.font||"بلكس"):v;saveAppearancePrefs()
 });
 var size=el("input",{type:"range",min:"85",max:"150",step:"5",value:String(saved.size||100),"aria-label":"حجم الخط"});
 var sizeValue=el("output",{"class":"appearance-size",text:(saved.size||100)+"%"});
 size.addEventListener("input",function(){
  saved.size=Number(size.value);sizeValue.textContent=size.value+"%";saveAppearancePrefs()
 });
 var line=makeSelect([
  ["1.6","متقارب"],["1.9","متوسط"],["2.3","واسع"]
 ],saved.lh||"1.9","تباعد الأسطر",function(v){saved.lh=v;saveAppearancePrefs()});
 var colorInputs={};
 function color(key,title,fallback){
  var input=el("input",{type:"color",value:saved[key]||fallback,"aria-label":title});
  input.addEventListener("input",function(){saved[key]=input.value;saveAppearancePrefs()});
  colorInputs[key]=input;return field(title,input);
 }
 var presets=el("div",{"class":"appearance-presets",role:"group","aria-label":"الثيمات اللونية"});
 function updatePresets(){
  $$(".appearance-preset",presets).forEach(function(b){
   b.setAttribute("aria-pressed",String(b.getAttribute("data-preset")===saved.preset))
  });
 }
 Object.keys(APPEARANCE_PRESETS).forEach(function(key){
  var p=APPEARANCE_PRESETS[key];
  presets.appendChild(el("button",{
   type:"button","class":"appearance-preset","data-preset":key,
   "aria-label":"ثيم "+p.name,title:p.name,
   style:"--preset-base:"+p.base+";--preset-surface:"+p.surface+";--preset-night-base:"+p.nightBase+";--preset-night-surface:"+p.nightSurface+";--preset-c:"+p.warm,
   onclick:function(){
    saved.preset=key;delete saved.color;delete saved.secondaryColor;delete saved.warmColor;
    colorInputs.color.value=p.primary;colorInputs.secondaryColor.value=p.secondary;colorInputs.warmColor.value=p.warm;
    updatePresets();saveAppearancePrefs();
   }
  },[el("i",{"aria-hidden":"true"}),el("span",{text:p.name})]));
 });
 var reset=btn("استعادة إعدادات المدونة الافتراضية",null,function(){
  if(!window.confirm("هل تريد استعادة إعدادات المظهر الافتراضية؟ ستُستبدل خياراتك الحالية."))return;
  saved={mode:"light",preset:"growth",font:"بلكس",headFont:"لاليزار",logoFont:"لاليزار",size:100,lh:"1.9",backgroundMode:"grad"};
  appearancePrefs=mergeAppearancePrefs(saved);appearancePrefsAccount=appearanceIdentity();appearancePrefsLoaded=true;saveAppearancePrefs();
  mode.value="light";background.value="grad";font.value="بلكس";
  headFont.value="لاليزار";logoFont.value="لاليزار";
  size.value="100";sizeValue.textContent="100%";line.value="1.9";
  colorInputs.color.value=APPEARANCE_PRESETS.growth.primary;
  colorInputs.secondaryColor.value=APPEARANCE_PRESETS.growth.secondary;
  colorInputs.warmColor.value=APPEARANCE_PRESETS.growth.warm;
  updatePresets();applyAppearance();
 });
 panel.appendChild(el("div",{"class":"appearance-panel-head"},[
  el("div",{"class":"appearance-panel-title"},[
   el("strong",{text:"الإعدادات"}),
   el("small",{text:"إدارة الحساب وكلمة المرور وتخصيص مظهر المركز"}),
   el("small",{"class":"appearance-save-status","id":"appearance-save-status","role":"status","aria-live":"polite",text:appearanceIdentity()?"تم تحميل إعدادات حسابك":"حُفظت على هذا الجهاز فقط"})
  ]),
  el("button",{type:"button","class":"btn icon","aria-label":"إغلاق الإعدادات",title:"إغلاق",text:"×",onclick:function(){panel.hidden=true;["settings-btn","premium-nav-settings"].forEach(function(id){var settingsButton=D.getElementById(id);if(settingsButton)settingsButton.setAttribute("aria-expanded","false")})}})
 ]));
 var securityContent=[];
 var securityMessage=el("p",{"class":"settings-security-message",role:"status","aria-live":"polite"});
 if(!loggedIn()){
  securityContent.push(el("p",{"class":"auth-note",text:"سجّل الدخول لإدارة كلمة مرور حسابك. يمكنك تخصيص المظهر دون تسجيل الدخول."}));
  securityContent.push(btn("تسجيل الدخول","user",goLogin,"primary"));
 }else if(session&&session.internal===true){
  var internalPassword=el("input",{type:"password",minlength:"10",maxlength:"128",autocomplete:"new-password",placeholder:"كلمة المرور الجديدة",dir:"auto"});
  var internalConfirm=el("input",{type:"password",minlength:"10",maxlength:"128",autocomplete:"new-password",placeholder:"تأكيد كلمة المرور الجديدة",dir:"auto"});
  var internalSave=btn("حفظ كلمة المرور الجديدة","save",function(){
   if(internalPassword.value.length<10){securityMessage.textContent="استخدم كلمة مرور لا تقل عن 10 أحرف.";return}
   if(internalPassword.value!==internalConfirm.value){securityMessage.textContent="كلمتا المرور غير متطابقتين.";return}
   internalSave.disabled=true;securityMessage.textContent="جارٍ تحديث كلمة المرور...";
   getToken().then(function(token){
    if(!token)throw new Error("انتهت الجلسة. سجّل الدخول مجدداً.");
    var base=workerBase();if(!base)throw new Error("رابط خادم الحسابات غير مضبوط.");
    return fetch(base+"/api/auth/internal/change-password",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+token},body:JSON.stringify({newPassword:internalPassword.value})}).then(function(r){return r.json().catch(function(){return{}}).then(function(data){if(!r.ok)throw new Error(data.error&&data.error.message||"تعذّر تحديث كلمة المرور.");return data})});
   }).then(function(result){
    session.token=result.token||session.token;session.exp=result.expiresAt||Date.now()+(result.expiresIn||43200)*1000;session.mustChangePassword=false;store.set("auth",session);paintAuth();
    internalPassword.value="";internalConfirm.value="";securityMessage.textContent="تم تغيير كلمة المرور بنجاح.";
   }).catch(function(error){securityMessage.textContent=error.message||"تعذّر تحديث كلمة المرور."}).finally(function(){internalSave.disabled=false});
  },"primary");
  securityContent.push(el("p",{"class":"auth-note",text:"الحساب الداخلي: "+String(session.displayName||session.username||"مستخدم مسجل")+". اختر كلمة مرور جديدة لا تقل عن 10 أحرف."}));
  securityContent.push(field("كلمة المرور الجديدة",internalPassword));
  securityContent.push(field("تأكيد كلمة المرور",internalConfirm));
  securityContent.push(internalSave,securityMessage);
 }else{
  var memberEmail=String(session.email||"").trim().toLowerCase();
  var memberReset=btn("إرسال رابط إعادة تعيين كلمة المرور","mail",function(){
   if(!memberEmail){securityMessage.textContent="تعذّر تحديد بريد الحساب. سجّل الخروج ثم ادخل مجدداً.";return}
   memberReset.disabled=true;securityMessage.textContent="جارٍ إرسال رابط إعادة التعيين إلى "+memberEmail+"...";
   authReady().then(function(auth){return auth.sendPasswordResetEmail(memberEmail)}).then(function(){
    securityMessage.textContent="أُرسل رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني. افتح الرسالة واتبع التعليمات.";
   }).catch(function(error){securityMessage.textContent=authErrorText(error)}).finally(function(){memberReset.disabled=false});
  });
  securityContent.push(el("p",{"class":"auth-note",text:"الحساب: "+(session.displayName||memberEmail||"عضو مسجل")}));
  securityContent.push(el("p",{"class":"auth-note",text:"سنرسل رابطاً آمناً إلى بريدك الإلكتروني لتعيين كلمة مرور جديدة."}));
  securityContent.push(memberReset,securityMessage);
 }
 panel.appendChild(section("الحساب وكلمة المرور","إعادة تعيين كلمة المرور وإدارة الحساب",securityContent,false));
 panel.appendChild(el("p",{"class":"appearance-help",text:"تُحفظ التغييرات تلقائياً في حسابك، وتظهر عند تسجيل الدخول من أي جهاز."}));
 panel.appendChild(section("المظهر العام","الوضع وخلفية الصفحات",[
  field("وضع العرض",mode,"اختر الوضع الذي يناسب الإضاءة المحيطة."),
  field("خلفية الصفحات",background,"يمكنك استخدام التدرج اللوني أو الخلفية السادة.")
 ],true));
 panel.appendChild(section("الثيمات والألوان","ألوان جاهزة أو تخصيص يدوي",[
  el("div",{"class":"appearance-theme-group"},[
   el("b",{text:"معاينة توزيع المساحات: خلفية 60% / بطاقات 30% / إبراز 10%. الألوان الزاهية للأزرار والروابط."}),presets
  ]),
  el("div",{"class":"appearance-colors"},[
   color("color","اللون الأساسي للأزرار والروابط",APPEARANCE_PRESETS[saved.preset||"growth"].primary),
   color("secondaryColor","لون ثانوي للعناصر",APPEARANCE_PRESETS[saved.preset||"growth"].secondary),
   color("warmColor","لون لفت الانتباه (10%)",APPEARANCE_PRESETS[saved.preset||"growth"].warm)
  ])
 ],false));
 panel.appendChild(section("الخطوط والهوية","تخصيص النصوص والعناوين واسم المركز",[
  field("خط النصوص",font,"يطبق على محتوى الصفحات والأدوات."),
  field("خط العناوين",headFont,"يمكنك اختيار خط مستقل أو استخدام خط النصوص."),
  field("خط اسم المركز",logoFont,"يتحكم في الخط المستخدم لاسم المركز أعلى الصفحة.")
 ],false));
 panel.appendChild(section("القراءة والراحة","حجم النص وتباعد الأسطر",[
  field("حجم الخط",el("div",{"class":"appearance-range"},[size,sizeValue]),"اسحب المؤشر لتكبير النص أو تصغيره."),
  field("تباعد الأسطر",line,"زيادة التباعد تساعد على قراءة النصوص الطويلة.")
 ],false));
 panel.appendChild(el("div",{"class":"appearance-actions"},[reset]));
 D.body.appendChild(panel);updatePresets();applyAppearance();return panel;
}
if(appearanceMedia&&appearanceMedia.addEventListener)appearanceMedia.addEventListener("change",function(){if(readAppearancePrefs().mode==="auto")applyAppearance()});
/* ---------- التنقل الجانبي الموحد والهوية الاحترافية ---------- */
var premiumNavRoot=null,premiumNavTrigger=null,premiumNavOverlay=null,premiumNavExpanded=!!store.get('premium-nav-expanded',false),premiumNavBusy=false;
function loadPremiumStyles(){
 if(D.querySelector('link[data-premium-shell]'))return;
 var link=el('link',{rel:'stylesheet',href:'assets/premium-shell.css?v=9'});
 link.setAttribute('data-premium-shell','');D.head.appendChild(link);
}
function premiumNavCloseMobile(){
 D.body.classList.remove('premium-nav-open');
 if(premiumNavTrigger)premiumNavTrigger.setAttribute('aria-expanded',String(premiumNavExpanded));
}
function premiumNavToggle(){
 var mobile=window.matchMedia&&window.matchMedia('(max-width: 900px)').matches;
 if(mobile){
  D.body.classList.toggle('premium-nav-open');
  var open=D.body.classList.contains('premium-nav-open');
  if(premiumNavTrigger)premiumNavTrigger.setAttribute('aria-expanded',String(open));
 }else{
  premiumNavExpanded=!premiumNavExpanded;
  store.set('premium-nav-expanded',premiumNavExpanded);
  D.body.classList.toggle('premium-nav-expanded',premiumNavExpanded);
  if(premiumNavTrigger)premiumNavTrigger.setAttribute('aria-expanded',String(premiumNavExpanded));
 }
}
function premiumNavLink(label,url,ico,active){
 var a=el('a',{'class':'premium-nav-link'+(active?' is-active':''),href:url,title:label,'aria-label':label});
 a.appendChild(icon(ico));a.appendChild(el('span',{'class':'premium-nav-label',text:label}));
 if(active)a.setAttribute('aria-current','page');
 return a;
}
function premiumNavSection(title,ico,items){
 if(!items.length)return null;
 var section=el('section',{'class':'premium-nav-section'});
 section.appendChild(el('h3',{'class':'premium-nav-section-title',text:title}));
 var list=el('div',{'class':'premium-nav-items'});
 items.forEach(function(item){list.appendChild(premiumNavLink(item.t,item.u,item.icon||ico,item.active))});
 section.appendChild(list);return section;
}
function refreshPremiumSidebar(){
 if(!loggedIn()){
  if(premiumNavRoot)premiumNavRoot.remove();if(premiumNavOverlay)premiumNavOverlay.remove();
  if(premiumNavTrigger)premiumNavTrigger.remove();
  premiumNavRoot=null;premiumNavOverlay=null;premiumNavTrigger=null;
  D.body.classList.remove('has-premium-sidebar','premium-nav-expanded','premium-nav-open');
  return;
 }
 if(!premiumNavRoot){
  var triggerHost=$('.head-acts')||$('.admin-hero')||$('.admin-shell');
  if(!triggerHost)return;
  premiumNavTrigger=el('button',{type:'button','class':'btn premium-nav-trigger',id:'premium-nav-trigger',title:'فتح قائمة التنقل','aria-label':'فتح قائمة التنقل','aria-expanded':'false',onclick:premiumNavToggle},[icon('menu'),el('span',{'class':'btn-label',text:'القائمة'})]);
  if(triggerHost.classList.contains('head-acts'))triggerHost.insertBefore(premiumNavTrigger,triggerHost.firstChild);
  else triggerHost.insertBefore(premiumNavTrigger,triggerHost.firstChild);
  premiumNavOverlay=el('button',{type:'button','class':'premium-nav-overlay','aria-label':'إغلاق قائمة التنقل',onclick:premiumNavCloseMobile});
  premiumNavRoot=el('aside',{'class':'premium-sidebar','id':'premium-sidebar','aria-label':'التنقل الرئيسي'},[
   el('div',{'class':'premium-sidebar-head'},[
    el('span',{'class':'premium-sidebar-brand'},[icon('sparkles'),el('span',{text:'مساحة العمل'})]),
    el('button',{type:'button','class':'premium-sidebar-collapse','title':'طي أو توسيع القائمة','aria-label':'طي أو توسيع القائمة',onclick:premiumNavToggle},[icon('panel-right-close')])
   ]),
   el('nav',{'class':'premium-sidebar-nav','id':'premium-sidebar-nav','aria-label':'أقسام مركز الأدوات'}),
   el('div',{'class':'premium-sidebar-foot'},[
    premiumNavLink('مركز التواصل','chat.html','message-square',location.pathname.endsWith('/chat.html')),
    (function(){
     var settingsButton=el('button',{type:'button','class':'premium-nav-link premium-nav-settings',id:'premium-nav-settings','aria-haspopup':'dialog','aria-expanded':'false',onclick:function(){
      var openPanel=function(){var panel=D.getElementById('appearance-panel')||appearancePanel();panel.hidden=!panel.hidden;settingsButton.setAttribute('aria-expanded',String(!panel.hidden))};
      if(!appearancePrefsLoaded)loadAccountAppearance().then(openPanel);else openPanel();
     },title:'إعدادات المظهر'},[icon('settings'),el('span',{'class':'premium-nav-label',text:'إعدادات المظهر'})]);
     return settingsButton;
    })()
   ])
  ]);
  D.body.appendChild(premiumNavOverlay);D.body.appendChild(premiumNavRoot);
  D.body.classList.add('has-premium-sidebar');
  D.body.classList.toggle('premium-nav-expanded',premiumNavExpanded);
  D.addEventListener('keydown',function(e){if(e.key==='Escape')premiumNavCloseMobile()});
  window.addEventListener('resize',function(){
   if(!(window.matchMedia&&window.matchMedia('(max-width: 900px)').matches))premiumNavCloseMobile();
  });
 }
 if(premiumNavBusy)return;
 premiumNavBusy=true;
 var base=workerBase();
 Promise.all([
  allowedIds(),
  getToken().then(function(token){
   if(!token||!base)return{budget:false,admin:false};
   return Promise.all([
    fetch(base+'/api/budgets/access',{headers:{'Authorization':'Bearer '+token},cache:'no-store'}).then(function(r){return r.ok?r.json():null}).catch(function(){return null}),
    fetch(base+'/api/permissions',{headers:{'Authorization':'Bearer '+token},cache:'no-store'}).then(function(r){return r.ok?r.json():null}).catch(function(){return null})
   ]).then(function(results){return{budget:!!(results[0]&&results[0].canUse===true),admin:!!(results[1]&&results[1].isAdmin===true)}})
  })
 ]).then(function(results){
  if(!premiumNavRoot||!loggedIn())return;
  var ids=results[0]||[],extra=results[1]||{},nav=$('#premium-sidebar-nav');
  if(!nav)return;nav.textContent='';
  var current=location.pathname.split('/').pop()||'index.html',query=new URLSearchParams(location.search);
  var home=premiumNavLink('الرئيسية','./','layout-dashboard',current==='index.html'||current==='');
  nav.appendChild(home);
  var catalog=TOOLS.slice();if(extra.budget)catalog.push({id:'budget',t:'إنشاء موازنة تقديرية',u:'budget.html'});
  var placed={};
  TOOL_GROUPS.forEach(function(group){
   var items=catalog.filter(function(tool){
    if(tool.id==='budget'&&!extra.budget)return false;
    if(tool.id!=='budget'&&(ids.indexOf(tool.id)<0||group.ids.indexOf(tool.id)<0))return false;
    return group.ids.indexOf(tool.id)>=0;
   }).map(function(tool){
    placed[tool.id]=true;var url=tool.u;
    var active=current===url.split('?')[0]&&(!url.includes('?')||query.get('tool')===new URLSearchParams(url.split('?')[1]).get('tool'));
    return {t:tool.t,u:url,icon:TOOL_NAV_ICONS[tool.id]||group.icon,active:active};
   });
   var section=premiumNavSection(group.title,group.icon,items);if(section)nav.appendChild(section);
  });
  var remaining=catalog.filter(function(tool){return !placed[tool.id]&&(tool.id==='budget'?extra.budget:ids.indexOf(tool.id)>=0)}).map(function(tool){
   return {t:tool.t,u:tool.u,icon:TOOL_NAV_ICONS[tool.id]||'layout-dashboard',active:current===tool.u.split('?')[0]};
  });
  var more=premiumNavSection('أدوات أخرى','layout-dashboard',remaining);if(more)nav.appendChild(more);
  if(extra.admin){
   nav.appendChild(premiumNavSection('الإدارة', 'shield', [{t:'لوحة الإدارة',u:'admin.html',icon:'shield',active:current==='admin.html'}]));
  }
 }).catch(function(){}).finally(function(){premiumNavBusy=false});
}
function chrome(){
 var here=location.pathname.split('/').pop()||'index.html',host=$('#chrome');if(!host)return;
 var name=C['اسم الموقع']||'مركز أدوات - تطوير الذات',bu=blogUrl();
 var isToolPage=['ai-studio.html','ai-tool.html','ai-chat.html','pdf-to-excel.html','image-to-text.html','reconcile.html','budget.html','budget-reports.html','chat.html','whiteboard.html','certificate-designer.html','account-tree.html','academy.html','transfer-memos.html','overtime.html','overtime-beta.html','forms-center.html','team-tasks.html','custody.html'].indexOf(here)>=0;
 var backTools=isToolPage?el('a',{'class':'btn btn-back-tools',href:'./',title:'العودة إلى قائمة الأدوات'},[icon('arrow-right'),el('span',{'class':'btn-label',text:'العودة إلى الأدوات'})]):null;
 var blog=bu?el('a',{'class':'btn btn-nav-blog',href:bu,target:'_blank',rel:'noopener',title:'المدونة'},[icon('book-open'),el('span',{'class':'btn-label',text:'المدونة'})]):null;
 var settings=loggedIn()?el('button',{type:'button','class':'btn btn-nav-settings',id:'settings-btn',title:'إعدادات الحساب والمظهر','aria-haspopup':'dialog','aria-expanded':'false',onclick:function(){
  var openPanel=function(){var p=D.getElementById('appearance-panel')||appearancePanel();p.hidden=!p.hidden;settings.setAttribute('aria-expanded',String(!p.hidden))};if(!appearancePrefsLoaded)loadAccountAppearance().then(openPanel);else openPanel();
 }},[icon('settings'),el('span',{'class':'btn-label',text:'الإعدادات'})]):null;
 var acct=(loggedIn()||!onLoginPage())?el('button',{type:'button','class':'btn btn-nav-account',id:'acct-btn',title:loggedIn()?'الحساب':'تسجيل الدخول',onclick:function(){
  if(!loggedIn()){goLogin();return}
  var old=$('#account-popover');if(old){old.remove();return}
  var info=el('section',{'class':'account-popover',id:'account-popover','aria-label':'معلومات الحساب'},[
   el('strong',{text:session.displayName||session.username||'حسابي'}),
   el('small',{text:session.jobTitle||session.email||session.username||'حساب داخلي'}),
   el('small',{text:session.jobTitle&&session.email?session.email:''})
  ]);
  info.appendChild(btn('ملفي الشخصي','user-round',function(){info.remove();openAccountProfile()}));
  info.appendChild(btn('تسجيل الخروج','log-out',function(){info.remove();signOut()}));
  acts.appendChild(info);
 }},[icon('user'),el('span',{'class':'btn-label',text:loggedIn()?'الحساب':'دخول'})]):null;
 var acts=el('div',{'class':'head-acts','aria-label':'الحساب والتنقل'},[acct,settings,backTools]);
 var notifications=loggedIn()?el('button',{type:'button','class':'btn btn-nav-notifications',id:'app-notifications-toggle',title:'الإشعارات وطلبات الاعتماد','aria-label':'الإشعارات وطلبات الاعتماد','aria-haspopup':'dialog','aria-expanded':'false'},[
  icon('bell'),el('span',{'class':'btn-label',text:'الإشعارات'}),el('span',{'class':'app-notification-badge',id:'app-notification-badge',hidden:true,text:'0'})
 ]):null;
 var communications=loggedIn()?el('a',{'class':'btn btn-nav-communications',href:'chat.html',title:'مركز التواصل','aria-label':'مركز التواصل'},[icon('message-square'),el('span',{'class':'btn-label',text:'التواصل'}),el('span',{'class':'chat-header-unread',id:'chat-header-unread',hidden:true,text:'0'})]):null;
 var onlineButton=loggedIn()?el('button',{type:'button','class':'btn btn-nav-online',id:'online-users-toggle',title:'المستخدمون المتصلون الآن','aria-label':'المستخدمون المتصلون الآن','aria-haspopup':'dialog','aria-expanded':'false',onclick:function(){toggleOnlineUsersPanel(onlineButton)}},[
  icon('users'),el('span',{'class':'btn-label',text:'المتصلون'}),el('span',{'class':'online-user-badge',id:'online-user-count',hidden:true,text:'0'})
 ]):null;
 var homeSearchToggle=null;
 var reminderSide=el('div',{'class':'head-reminders','id':'head-reminders','aria-label':'البحث والمدونة والمتصلون والتذكيرات والإشعارات'},[homeSearchToggle,blog,communications,onlineButton,notifications]);
 var logoUrl=String((window.TG_SYSTEM_PUBLIC&&window.TG_SYSTEM_PUBLIC.identity&&window.TG_SYSTEM_PUBLIC.identity.logoUrl)||'');
 var siteMark=logoUrl?el('img',{'class':'site-name-logo',src:logoUrl,alt:'',style:'width:2.1rem;height:2.1rem;object-fit:contain;border-radius:10px;flex:none'}):el('span',{'class':'site-name-mark','aria-hidden':'true'},[icon('sparkle')]);
 var siteName=el('a',{'class':'site-name',href:'./'},[el('span',{text:name}),siteMark]);
 if(here==='index.html'||here==='')D.title=name;
 var brand=el(here==='index.html'||here===''?'h1':'div',{'class':'site-brand-heading'},[siteName]);
 var header=el('header',{'class':'site-head'},[
  el('div',{'class':'wrap head-row'},[reminderSide,brand,acts])
 ]);
 if(homeSearchToggle){
  var searchInput=el('input',{id:'tool-search-input',type:'search',placeholder:'ابحث عن أداة: PDF، ترجمة، موازنة…',autocomplete:'off','aria-label':'ابحث عن أداة'});
  var searchStatus=el('p',{id:'tool-search-status',role:'status','aria-live':'polite'});
  var closeSearch=el('button',{type:'button','class':'home-search-close','aria-label':'إغلاق البحث',title:'إغلاق البحث',onclick:function(){
   var panel=$('#home-search-panel');if(panel)panel.hidden=true;
   homeSearchToggle.setAttribute('aria-expanded','false');homeSearchToggle.focus();
  }},[icon('x')]);
  var searchPanel=el('section',{'class':'home-search-panel',id:'home-search-panel',hidden:true,'aria-label':'البحث عن أداة'},[
   el('div',{'class':'home-search-field'},[icon('search'),searchInput,closeSearch]),searchStatus
  ]);
  header.appendChild(searchPanel);
  D.addEventListener('keydown',function(event){
   if(event.key==='Escape'&&!searchPanel.hidden){searchPanel.hidden=true;homeSearchToggle.setAttribute('aria-expanded','false');homeSearchToggle.focus()}
  });
  D.addEventListener('click',function(event){
   if(searchPanel.hidden)return;
   if(searchPanel.contains(event.target)||homeSearchToggle.contains(event.target))return;
   searchPanel.hidden=true;homeSearchToggle.setAttribute('aria-expanded','false');
  });
 }
 host.appendChild(header);
 if(loggedIn())startChatInboxWatch();
 var aboutFooter=el('a',{'class':'footer-about',href:'about.html'},[icon('info'),el('span',{text:'من أنا'})]);
 var copyright=el('span',{'class':'footer-copyright',text:'جميع الحقوق محفوظة © مدونة تطوير الذات وتنمية المهارات'});
 var f=el('footer',{'class':'site-foot'},[el('div',{'class':'wrap site-foot-row'},[aboutFooter,copyright])]);
 D.body.appendChild(f)
}

/* ---------- صفحة تسجيل الدخول ---------- */
function loginPage(){
 var slot=$('#login-slot');if(!slot)return;slot.textContent='';
 var requestedLoginMode='member';
 try{
  var loginQuery=new URLSearchParams(location.search);
  if(loginQuery.get('mode')==='admin')requestedLoginMode='admin';
  if(loginQuery.get('next')==='admin'){
   var adminPath=location.pathname.replace(/login(?:\\.html)?$/,'admin.html');
   if(adminPath!==location.pathname)store.set('next',location.origin+adminPath);
  }
 }catch(e){}
 function api(path,data,token){
  var base=workerBase();if(!base)return Promise.reject(new Error('رابط خادم الحسابات غير مضبوط.'));
  return fetch(base+path,{method:'POST',headers:Object.assign({'Content-Type':'application/json'},token?{'Authorization':'Bearer '+token}:{}),body:JSON.stringify(data||{})}).then(function(r){return r.json().catch(function(){return{}}).then(function(j){if(!r.ok)throw new Error(j.error&&j.error.message||'تعذّر إكمال الطلب ('+r.status+').');return j})}).catch(function(error){if(error&&error.name==='TypeError')throw new Error('تعذّر الاتصال بخادم تسجيل الدخول. تحقق من اتصال الإنترنت أو رابط الخادم ثم أعد المحاولة.');throw error});
 }
 function say(node,message,kind){node.textContent=message||'';node.className='auth-msg'+(kind?' '+kind:'')}
 function field(title,input){return el('label',null,[title,input])}
 function passwordEye(visible){
  var ns='http://www.w3.org/2000/svg',svg=D.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');
  svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.8');
  svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');
  svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
  var eye=D.createElementNS(ns,'path');eye.setAttribute('d','M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z');
  var pupil=D.createElementNS(ns,'circle');pupil.setAttribute('cx','12');pupil.setAttribute('cy','12');pupil.setAttribute('r','3');
  svg.appendChild(eye);svg.appendChild(pupil);
  if(!visible){var slash=D.createElementNS(ns,'path');slash.setAttribute('d','M3 3l18 18');svg.appendChild(slash)}
  return svg;
 }
 function passwordField(title,input){
  var wrap=el('span',{'class':'auth-password-wrap'},[input]),toggle;
  toggle=el('button',{type:'button','class':'auth-password-toggle','aria-label':'إظهار كلمة المرور',title:'إظهار كلمة المرور',onclick:function(){
   var visible=input.type==='password',label=visible?'إخفاء كلمة المرور':'إظهار كلمة المرور';
   input.type=visible?'text':'password';
   toggle.setAttribute('aria-label',label);toggle.setAttribute('title',label);
   toggle.textContent='';toggle.appendChild(passwordEye(!visible));
  }},[passwordEye(true)]);
  wrap.appendChild(toggle);
  return el('label',{'class':'auth-password-field'},[title,wrap]);
 }
 function renderChangePassword(){
  slot.textContent='';
  var msg=el('div',{'class':'auth-msg',role:'status','aria-live':'polite'});
  var password=el('input',{type:'password',required:'required',minlength:'10',maxlength:'128',autocomplete:'new-password',placeholder:'كلمة مرور جديدة',dir:'auto'});
  var confirm=el('input',{type:'password',required:'required',minlength:'10',maxlength:'128',autocomplete:'new-password',placeholder:'تأكيد كلمة المرور',dir:'auto'});
  var form=el('form',{'class':'auth-card',novalidate:true,onsubmit:function(e){
   e.preventDefault();if(password.value.length<10)return say(msg,'استخدم كلمة مرور لا تقل عن 10 أحرف.','err');
   if(password.value!==confirm.value)return say(msg,'كلمتا المرور غير متطابقتين.','err');
   var submit=form.querySelector('button[type=submit]');submit.disabled=true;say(msg,'جارٍ حفظ كلمة المرور الجديدة…');
   getToken().then(function(token){if(!token)throw new Error('انتهت الجلسة. سجّل الدخول مجدداً.');return api('/api/auth/internal/change-password',{newPassword:password.value},token)}).then(function(result){
    session.token=result.token;session.exp=result.expiresAt||Date.now()+(result.expiresIn||43200)*1000;session.mustChangePassword=false;store.set('auth',session);paintAuth();
    say(msg,'تم تغيير كلمة المرور بنجاح. لا يستطيع مدير النظام الاطلاع عليها.','ok');setTimeout(goNext,650);
   }).catch(function(error){say(msg,error.message,'err')}).finally(function(){submit.disabled=false});
  }},[el('h2',{text:'تغيير كلمة المرور مطلوب'}),el('p',{'class':'auth-note',text:'اختر كلمة مرور خاصة بك. تُحفظ بصيغة تجزئة آمنة ولا تُعرض في لوحة الإدارة.'}),passwordField('كلمة المرور الجديدة',password),passwordField('تأكيد كلمة المرور',confirm),msg,el('button',{type:'submit','class':'btn primary',text:'حفظ كلمة المرور والمتابعة'}),btn('تسجيل الخروج',null,signOut)]);
  slot.appendChild(form);
 }
 if(session&&session.internal===true&&session.mustChangePassword===true){renderChangePassword();return}
 if(session&&session.internal===true&&loggedIn()){
  var check=el('div',{'class':'auth-card',role:'status',text:'جارٍ التحقق من الجلسة…'});slot.appendChild(check);
  getToken().then(function(token){if(!token){loginPage();return}return fetch(workerBase()+'/api/permissions',{headers:{'Authorization':'Bearer '+token}})}).then(function(response){
   if(!response){loginPage();return}if(!response.ok){saveSession(null);loginPage();return}
   slot.textContent='';slot.appendChild(el('div',{'class':'auth-card'},[el('h2',{text:'أهلاً بك، '+(session.displayName||session.username||'')}),el('p',{text:'تم تسجيل الدخول باسم المستخدم '+session.username+'.'}),btn('متابعة',null,goNext,'primary'),btn('تسجيل الخروج',null,signOut)]));
  }).catch(function(){slot.textContent='';slot.appendChild(el('div',{'class':'auth-card'},[el('p',{text:'تعذّر التحقق من الجلسة. تحقق من الاتصال ثم أعد المحاولة.'}),btn('إعادة المحاولة',null,loginPage,'primary'),btn('تسجيل الخروج',null,signOut)]))});
  return;
 }
 var mode='login',msg=el('div',{'class':'auth-msg',role:'status','aria-live':'polite'});
  var username=el('input',{type:'text',required:'required',minlength:'3',maxlength:'32',autocomplete:'username',placeholder:'اسم المستخدم',dir:'auto'});
  var password=el('input',{type:'password',required:'required',minlength:'10',maxlength:'128',autocomplete:'current-password',placeholder:'كلمة المرور',dir:'auto'});
  var recoveryUsername=el('input',{type:'text',required:'required',minlength:'3',maxlength:'32',autocomplete:'username',placeholder:'اسم المستخدم',dir:'auto'});
  var resetCode=el('input',{type:'text',required:'required',maxlength:'55',autocomplete:'one-time-code',placeholder:'رمز الاسترداد',dir:'ltr'});
  var newPassword=el('input',{type:'password',required:'required',minlength:'10',maxlength:'128',autocomplete:'new-password',placeholder:'كلمة المرور الجديدة',dir:'auto'});
  var confirmPassword=el('input',{type:'password',required:'required',minlength:'10',maxlength:'128',autocomplete:'new-password',placeholder:'تأكيد كلمة المرور',dir:'auto'});
  var loginFields=el('div',{'class':'auth-login-fields'},[field('اسم المستخدم',username),passwordField('كلمة المرور',password)]);
  var resetPanel=el('div',{'class':'auth-login-fields',hidden:'hidden'},[el('p',{'class':'auth-note',text:'أدخل رمز الاسترداد الذي أصدره مدير النظام، ثم اختر كلمة مرور جديدة بنفسك.'}),field('اسم المستخدم',recoveryUsername),field('رمز الاسترداد',resetCode),passwordField('كلمة المرور الجديدة',newPassword),passwordField('تأكيد كلمة المرور',confirmPassword)]);
  var submit=el('button',{type:'submit','class':'btn primary',text:'دخول'});
  var toggle=btn('نسيت كلمة المرور؟',null,function(){mode=mode==='login'?'reset':'login';loginFields.hidden=mode==='reset';resetPanel.hidden=mode!=='reset';submit.textContent=mode==='login'?'دخول':'تعيين كلمة المرور';toggle.textContent=mode==='login'?'نسيت كلمة المرور؟':'العودة إلى تسجيل الدخول';say(msg,'')});
  var form=el('form',{'class':'auth-login-panel',novalidate:true,onsubmit:function(e){
   e.preventDefault();submit.disabled=true;
   if(mode==='login'){
    if(!username.value.trim()||!password.value){submit.disabled=false;return say(msg,'أدخل اسم المستخدم وكلمة المرور.','err')}
    say(msg,'جارٍ التحقق من بيانات الدخول…');
    api('/api/auth/internal/login',{username:username.value.trim(),password:password.value}).then(function(result){
     session={internal:true,token:result.token,exp:result.expiresAt||Date.now()+(result.expiresIn||43200)*1000,username:result.user.username,displayName:result.user.displayName,jobTitle:result.user.jobTitle||'',role:result.user.role,uid:'internal:'+result.user.username,email:result.user.username+'@internal.tools',mustChangePassword:result.user.mustChangePassword===true};
     store.set('auth',session);paintAuth();password.value='';
     if(session.mustChangePassword)renderChangePassword();else{say(msg,'تم تسجيل الدخول بنجاح ✓','ok');setTimeout(goNext,450)}
    }).catch(function(error){say(msg,error.message,'err')}).finally(function(){submit.disabled=false});
   }else{
    if(!recoveryUsername.value.trim()||!resetCode.value.trim()||newPassword.value.length<10){submit.disabled=false;return say(msg,'أكمل بيانات الاسترداد وكلمة مرور جديدة من 10 أحرف على الأقل.','err')}
    if(newPassword.value!==confirmPassword.value){submit.disabled=false;return say(msg,'كلمتا المرور غير متطابقتين.','err')}
    say(msg,'جارٍ التحقق من رمز الاسترداد…');
    api('/api/auth/internal/reset',{username:recoveryUsername.value.trim(),resetCode:resetCode.value.trim(),newPassword:newPassword.value}).then(function(){
     mode='login';loginFields.hidden=false;resetPanel.hidden=true;username.value=recoveryUsername.value;password.value='';resetCode.value='';newPassword.value='';confirmPassword.value='';
     submit.textContent='دخول';toggle.textContent='نسيت كلمة المرور؟';say(msg,'تم تعيين كلمة المرور. سجّل الدخول بها الآن.','ok');
    }).catch(function(error){say(msg,error.message,'err')}).finally(function(){submit.disabled=false});
   }
  }},[el('p',{'class':'auth-note',text:'هذا المسار مخصص للمستخدمين الداخليين. استخدم اسم المستخدم وكلمة المرور.'}),loginFields,resetPanel,msg,submit,toggle]);

  var memberEmail=el('input',{type:'email',required:'required',autocomplete:'email',placeholder:'name@example.com',dir:'ltr',inputmode:'email'});
  var memberPassword=el('input',{type:'password',required:'required',autocomplete:'current-password',placeholder:'كلمة المرور',dir:'ltr'});
  var memberMsg=el('div',{'class':'auth-msg',role:'status','aria-live':'polite'});
  var memberSubmit=el('button',{type:'submit','class':'btn primary',text:'تسجيل الدخول بالبريد'});
  var memberRegisterName=el('input',{type:'text',required:'required',maxlength:'80',autocomplete:'name',placeholder:'الاسم الكامل',dir:'auto'});
  var memberRegisterEmail=el('input',{type:'email',required:'required',autocomplete:'email',placeholder:'name@example.com',dir:'ltr',inputmode:'email'});
  var memberRegisterPassword=el('input',{type:'password',required:'required',minlength:'6',autocomplete:'new-password',placeholder:'كلمة المرور (6 أحرف على الأقل)',dir:'ltr'});
  var memberRegisterConfirm=el('input',{type:'password',required:'required',minlength:'6',autocomplete:'new-password',placeholder:'تأكيد كلمة المرور',dir:'ltr'});
  var memberRegisterDepartment=el('input',{type:'text',maxlength:'100',autocomplete:'organization-title',placeholder:'القسم (اختياري)',dir:'auto'});
  var memberRegisterJobTitle=el('input',{type:'text',required:'required',maxlength:'100',autocomplete:'organization-title',placeholder:'مثال: محاسب، مهندس إنتاج',dir:'auto'});
  function memberErrorText(error){return error&&error.code?authErrorText(error):(error&&error.message||'تعذّر إكمال تسجيل الدخول.');}
  function completeMemberSignIn(user){
   if(!user||!user.email)throw new Error('لم يرجع حساب الأعضاء بريداً إلكترونياً.');
   if(user.emailVerified!==true){
    return Promise.resolve().then(function(){return user.sendEmailVerification()}).then(function(){return true},function(){return false})
     .then(function(sent){
      return authReady().then(function(a){return a.signOut()}).catch(function(){})
       .then(function(){saveSession(null);throw new Error(sent?'البريد الإلكتروني غير مؤكد. أرسلنا رسالة تأكيد إلى بريدك؛ افتحها ثم ارجع لتسجيل الدخول.':'البريد الإلكتروني غير مؤكد، وتعذّر إرسال رسالة التأكيد. حاول مجدداً أو تواصل مع الإدارة.')});
     });
   }
   return saveSdkSession(user).then(function(token){return recordMember(token)}).then(function(){
    say(memberMsg,'تم تسجيل الدخول بنجاح ✓','ok');setTimeout(goNext,450);
   }).catch(function(error){
    return authReady().then(function(a){return a.signOut()}).catch(function(){}).then(function(){saveSession(null);throw error});
   });
  }
  var memberForm=el('form',{'class':'auth-login-panel',novalidate:true,onsubmit:function(e){
   e.preventDefault();
   var email=memberEmail.value.trim().toLowerCase();
   if(!email||!memberPassword.value){return say(memberMsg,'أدخل البريد الإلكتروني وكلمة المرور.','err')}
   memberSubmit.disabled=true;loginFlowInProgress=true;say(memberMsg,'جارٍ التحقق من حساب العضو…');
   authReady().then(function(a){return a.signInWithEmailAndPassword(email,memberPassword.value)})
    .then(function(result){return completeMemberSignIn(result.user)})
    .catch(function(error){say(memberMsg,memberErrorText(error),'err')})
    .finally(function(){memberSubmit.disabled=false;loginFlowInProgress=false});
  }},[
   field('البريد الإلكتروني',memberEmail),
   passwordField('كلمة المرور',memberPassword),
   memberMsg,memberSubmit
  ]);
  var memberRegisterForm=el('form',{'class':'auth-login-panel',hidden:'hidden',novalidate:true,onsubmit:function(e){
   e.preventDefault();
   var displayName=memberRegisterName.value.trim(),email=memberRegisterEmail.value.trim().toLowerCase();
   if(displayName.length<2||!email||memberRegisterJobTitle.value.trim().length<2||memberRegisterPassword.value.length<6){say(memberMsg,'أدخل الاسم والبريد والمسمى الوظيفي وكلمة مرور من 6 أحرف على الأقل.','err');return}
   if(memberRegisterPassword.value!==memberRegisterConfirm.value){say(memberMsg,'كلمتا المرور غير متطابقتين.','err');return}
   var submit=memberRegisterForm.querySelector('button[type=submit]');
   submit.disabled=true;loginFlowInProgress=true;say(memberMsg,'جارٍ إنشاء الحساب وإرسال طلب العضوية…');
   authReady().then(function(a){return a.createUserWithEmailAndPassword(email,memberRegisterPassword.value)}).then(function(result){
    var user=result.user;
    return Promise.resolve(user.updateProfile({displayName:displayName})).catch(function(){})
     .then(function(){return user.getIdToken()})
     .then(function(token){return memberApiRequest('/api/member/request',token,{displayName:displayName,jobTitle:memberRegisterJobTitle.value.trim(),department:memberRegisterDepartment.value.trim()})})
     .then(function(){
      return Promise.resolve(user.sendEmailVerification()).then(function(){return true},function(){return false});
     }).then(function(emailSent){
      return authReady().then(function(a){return a.signOut()}).catch(function(){})
       .then(function(){saveSession(null);memberRegisterPassword.value='';memberRegisterConfirm.value='';
        say(memberMsg,emailSent?'تم إرسال طلب العضوية. أكد بريدك الإلكتروني، ثم تابع الحالة من صفحة متابعة الطلب.':'تم إرسال طلب العضوية، لكن تعذّر إرسال رسالة التأكيد. تابع الحالة أو اطلب إعادة إرسال رسالة التأكيد.','ok');
       });
     });
   }).catch(function(error){
    return authReady().then(function(a){return a.signOut()}).catch(function(){}).then(function(){saveSession(null);say(memberMsg,memberErrorText(error),'err')});
   }).finally(function(){submit.disabled=false;loginFlowInProgress=false});
  }},[
   field('الاسم الكامل',memberRegisterName),
   field('البريد الإلكتروني',memberRegisterEmail),
   field('المسمى الوظيفي',memberRegisterJobTitle),
   passwordField('كلمة المرور',memberRegisterPassword),
   passwordField('تأكيد كلمة المرور',memberRegisterConfirm),
   field('القسم (اختياري)',memberRegisterDepartment),
   el('p',{'class':'auth-note',text:'سيُنشأ الحساب بعد إرسال طلب العضوية، ويظل الدخول موقوفاً حتى اعتماد الإدارة وتأكيد البريد.'}),
   el('button',{type:'submit','class':'btn primary',text:'إنشاء الحساب وإرسال الطلب'})
  ]);
  var localRequestUsername=el('input',{type:'text',required:'required',minlength:'3',maxlength:'32',autocomplete:'username',placeholder:'اسم دخول فريد (3 إلى 32 حرفاً)',dir:'auto'});
  var localRequestName=el('input',{type:'text',required:'required',minlength:'2',maxlength:'80',autocomplete:'name',placeholder:'الاسم الكامل',dir:'auto'});
  var localRequestJobTitle=el('input',{type:'text',required:'required',minlength:'2',maxlength:'100',autocomplete:'organization-title',placeholder:'مثال: محاسب، مسؤول مخازن',dir:'auto'});
  var localRequestDepartment=el('input',{type:'text',maxlength:'100',placeholder:'القسم أو الإدارة',dir:'auto'});
  var localRequestEmployeeNumber=el('input',{type:'text',maxlength:'50',placeholder:'الرقم الوظيفي (اختياري)',dir:'auto'});
  var localRequestSpecialization=el('input',{type:'text',maxlength:'120',placeholder:'التخصص (اختياري)',dir:'auto'});
  var localRequestPassword=el('input',{type:'password',required:'required',minlength:'10',maxlength:'128',autocomplete:'new-password',placeholder:'كلمة المرور (10 أحرف على الأقل)',dir:'ltr'});
  var localRequestConfirm=el('input',{type:'password',required:'required',minlength:'10',maxlength:'128',autocomplete:'new-password',placeholder:'تأكيد كلمة المرور',dir:'ltr'});
  var localRequestMsg=el('div',{'class':'auth-msg',role:'status','aria-live':'polite'});
  var localRequestForm=el('form',{'class':'auth-login-panel',novalidate:true,onsubmit:function(event){
   event.preventDefault();
   var username=localRequestUsername.value.trim(),displayName=localRequestName.value.trim(),jobTitle=localRequestJobTitle.value.trim();
   if(username.length<3||displayName.length<2||jobTitle.length<2||localRequestPassword.value.length<10){say(localRequestMsg,'أكمل اسم الدخول والاسم الكامل والمسمى الوظيفي وكلمة مرور من 10 أحرف على الأقل.','err');return}
   if(localRequestPassword.value!==localRequestConfirm.value){say(localRequestMsg,'كلمتا المرور غير متطابقتين.','err');return}
   var submit=localRequestForm.querySelector('button[type=submit]');
   submit.disabled=true;loginFlowInProgress=true;say(localRequestMsg,'جارٍ إرسال طلب المستخدم المحلي إلى الإدارة…');
   api('/api/auth/internal/request',{
    username,displayName,jobTitle,department:localRequestDepartment.value.trim(),
    employeeNumber:localRequestEmployeeNumber.value.trim(),specialization:localRequestSpecialization.value.trim(),
    password:localRequestPassword.value
   }).then(function(result){
    localRequestPassword.value='';localRequestConfirm.value='';
    say(localRequestMsg,'تم إرسال طلبك بنجاح. اسم المستخدم: '+result.username+' — انتظر موافقة المدير قبل تسجيل الدخول.','ok');
   }).catch(function(error){say(localRequestMsg,error.message,'err')})
    .finally(function(){submit.disabled=false;loginFlowInProgress=false});
  }},[
   field('اسم المستخدم للدخول',localRequestUsername),field('الاسم الكامل',localRequestName),
   field('المسمى الوظيفي',localRequestJobTitle),field('القسم',localRequestDepartment),
   field('الرقم الوظيفي (اختياري)',localRequestEmployeeNumber),field('التخصص (اختياري)',localRequestSpecialization),
   passwordField('كلمة المرور',localRequestPassword),passwordField('تأكيد كلمة المرور',localRequestConfirm),
   localRequestMsg,
   el('p',{'class':'auth-note',text:'يُخزّن النظام كلمة المرور بصورة مشفّرة، ولا يصبح الحساب قابلاً للدخول إلا بعد موافقة المدير. الحساب المحلي لا يحتاج إلى بريد إلكتروني.'}),
   el('button',{type:'submit','class':'btn primary',text:'إرسال طلب المستخدم المحلي'})
  ]);
  var memberStatusLinkLogin=el('a',{'class':'btn','href':'member-status.html',text:'متابعة حالة طلب العضوية'});
  var memberStatusLinkRequest=el('a',{'class':'btn','href':'member-status.html',text:'متابعة حالة طلب العضوية'});
  var resetMemberPassword=btn('نسيت كلمة مرور العضوية؟',null,function(){
   var email=memberEmail.value.trim().toLowerCase();
   if(!email){say(memberMsg,'أدخل بريدك الإلكتروني أولاً لإرسال رابط الاستعادة.','err');memberEmail.focus();return}
   resetMemberPassword.disabled=true;say(memberMsg,'جارٍ إرسال رابط استعادة كلمة المرور…');
   authReady().then(function(a){return a.sendPasswordResetEmail(email)})
    .then(function(){say(memberMsg,'أرسلنا رابط استعادة كلمة المرور إلى بريدك الإلكتروني.','ok')})
    .catch(function(error){say(memberMsg,authErrorText(error),'err')})
    .finally(function(){resetMemberPassword.disabled=false});
  });
  var googleMembership=btn('طلب عضوية باستخدام Google','user-plus',function(){
   if(memberRegisterJobTitle.value.trim().length<2){say(memberMsg,'أدخل المسمى الوظيفي أولاً.','err');memberRegisterJobTitle.focus();return}
   googleMembership.disabled=true;loginFlowInProgress=true;say(memberMsg,'جارٍ فتح Google لإرسال طلب العضوية…');
   memberProviderLogin().then(function(user){
    return user.getIdToken().then(function(token){return memberApiRequest('/api/member/request',token,{displayName:user.displayName||'',jobTitle:memberRegisterJobTitle.value.trim(),department:memberRegisterDepartment.value.trim()})});
   }).then(function(){
    return authReady().then(function(a){return a.signOut()}).catch(function(){}).then(function(){
     saveSession(null);say(memberMsg,'تم إرسال طلب العضوية عبر Google. تابع حالة الطلب من الصفحة المخصصة.','ok');
    });
   }).catch(function(error){
    return authReady().then(function(a){return a.signOut()}).catch(function(){}).then(function(){saveSession(null);say(memberMsg,memberErrorText(error),'err')});
   }).finally(function(){googleMembership.disabled=false;loginFlowInProgress=false});
  });
  googleMembership.classList.add('auth-social');
  var requestEmailContent=el('div',{'class':'auth-request-method-content'},[memberRegisterForm,googleMembership,memberStatusLinkRequest]);
  var requestLocalContent=el('div',{'class':'auth-request-method-content',hidden:'hidden'},[localRequestForm]);
  var requestEmailTab=btn('التسجيل بالبريد',null,function(){selectRequestMethod('email')});
  var requestLocalTab=btn('طلب مستخدم محلي',null,function(){selectRequestMethod('local')});
  var requestMethodTabs=el('div',{'class':'auth-tabs auth-request-method-tabs','role':'group','aria-label':'طريقة إنشاء الحساب'},[requestEmailTab,requestLocalTab]);
  function selectRequestMethod(which){
   var isEmail=which!=='local';
   requestEmailContent.hidden=!isEmail;requestLocalContent.hidden=isEmail;
   requestEmailTab.setAttribute('aria-pressed',String(isEmail));
   requestLocalTab.setAttribute('aria-pressed',String(!isEmail));
   say(memberMsg,'');
   var first=(isEmail?requestEmailContent:requestLocalContent).querySelector('input');
   if(first)first.focus();
  }
  var googleMember=btn('المتابعة باستخدام حساب Google','user',function(){
   googleMember.disabled=true;loginFlowInProgress=true;say(memberMsg,'جارٍ فتح تسجيل الدخول باستخدام Google…');
   memberProviderLogin().then(function(user){return completeMemberSignIn(user)})
    .catch(function(error){say(memberMsg,authErrorText(error),'err')})
    .finally(function(){googleMember.disabled=false;loginFlowInProgress=false});
  });
  googleMember.classList.add('auth-social');
  var memberIntro=el('p',{'class':'auth-note',text:'سجّل الدخول بالبريد، أو أنشئ حساباً جديداً وأرسل طلب عضوية ينتظر اعتماد الإدارة.'});
  var memberDivider=el('div',{'class':'auth-login-divider',text:'أو'});
  var memberFooter=el('p',{'class':'auth-note auth-entry-note',text:'الحسابات الجديدة لا تحصل على صلاحية الدخول قبل تأكيد البريد وموافقة مدير النظام.'});
  var memberPanel=el('div',{'class':'auth-login-panel'},[
   memberIntro,memberForm,resetMemberPassword,memberStatusLinkLogin,memberDivider,googleMember,memberFooter
  ]);
  var memberRequestPanel=el('div',{'class':'auth-login-panel'},[
   el('p',{'class':'auth-note',text:'اختر طريقة إنشاء حسابك. تصل جميع الطلبات إلى صفحة طلبات الحسابات لدى المدير، ولا يُفعّل الحساب قبل الموافقة.'}),
   requestMethodTabs,requestEmailContent,requestLocalContent
  ]);
  var memberTab=btn('دخول الأعضاء',null,function(){selectLoginMode('member')});
  var requestTab=btn('طلب حساب جديد',null,function(){selectLoginMode('request')});
  var adminTab=btn('دخول المستخدمين المحليين',null,function(){selectLoginMode('admin')});
  var modeTabs=el('div',{'class':'auth-tabs auth-entry-tabs','role':'group','aria-label':'نوع الحساب'},[memberTab,requestTab,adminTab]);
  function selectLoginMode(which){
   var isMember=which==='member',isRequest=which==='request',isAdmin=which==='admin';
   memberPanel.hidden=!isMember;memberRequestPanel.hidden=!isRequest;form.hidden=!isAdmin;
   memberTab.setAttribute('aria-pressed',String(isMember));
   requestTab.setAttribute('aria-pressed',String(isRequest));
   adminTab.setAttribute('aria-pressed',String(isAdmin));
   adminRecoveryLinks.hidden=!isAdmin;
   say(memberMsg,'');
   if(isRequest){memberRegisterForm.hidden=false;selectRequestMethod('email')}
  }
  var authContent=el('div',{'class':'auth-entry-content'},[memberPanel,memberRequestPanel,form]);
  var adminRecoveryLinks=el('div',{'class':'auth-entry-recovery-links',hidden:'hidden'},[
   el('a',{href:'owner-password-recovery.html',text:'نسيت كلمة مرور المدير؟'}),
   el('a',{href:'admin-recovery.html',text:'الاسترداد الطارئ برمز خاص'})
  ]);
  var loginShell=el('section',{'class':'auth-card auth-entry-card'},[
   el('h2',{text:'تسجيل الدخول إلى مركز الأدوات'}),
   el('p',{'class':'auth-note',text:'اختر نوع الحساب للمتابعة.'}),
   modeTabs,authContent,adminRecoveryLinks
  ]);
  selectLoginMode(requestedLoginMode);
  if(session&&session.refresh&&session.refresh!==SDK_SESSION){
   loginShell.insertBefore(el('div',{'class':'auth-legacy-notice'},[el('b',{text:'يوجد حساب قديم مسجل على هذا الجهاز'}),el('p',{'class':'auth-note',text:'يمكنك المتابعة بالحساب القديم أو تسجيل الدخول بحساب العضوية أو الإدارة.'}),btn('متابعة بالحساب القديم',null,goNext),btn('تسجيل الخروج من الحساب القديم',null,function(){saveSession(null);loginPage()})]),modeTabs);
  }else if(session&&session.refresh===SDK_SESSION){
   loginShell.insertBefore(el('div',{'class':'auth-legacy-notice'},[el('b',{text:'يوجد حساب عضو مسجل على هذا الجهاز'}),el('p',{'class':'auth-note',text:'يمكنك المتابعة بالحساب المسجل أو التبديل إلى الدخول الإداري.'}),btn('متابعة بالحساب القديم',null,goNext),btn('استخدام التسجيل المحلي',null,function(){authReady().then(function(a){return a.signOut()}).then(function(){saveSession(null);loginPage()}).catch(function(){saveSession(null);loginPage()})})]),modeTabs);
  }
  var benefits=el('aside',{'class':'auth-entry-benefits','aria-label':'مزايا مركز الأدوات'},[
   el('div',{'class':'auth-entry-kicker',text:'مساحة عملك الرقمية'}),
   el('h3',{text:'كل أدواتك في مكان واحد'}),
   el('p',{text:'بيئة عملية تساعدك على الإنجاز والتنظيم والتطوير المستمر.'}),
   el('div',{'class':'auth-entry-benefit-list'},[
    ['settings','أدوات الأعمال والإنتاجية'],
    ['file-text','إدارة التقارير والبيانات'],
    ['users','أدوات الفرق والتواصل'],
    ['clipboard-check','التخطيط والمتابعة'],
    ['file-spreadsheet','المزيد من الأدوات']
   ].map(function(item){return el('div',{'class':'auth-entry-benefit'},[icon(item[0]),el('span',{text:item[1]})])}))
  ]);
  var visual=el('aside',{'class':'auth-entry-visual','aria-hidden':'true'},[
   el('div',{'class':'auth-entry-orbit auth-entry-orbit-one'}),
   el('div',{'class':'auth-entry-orbit auth-entry-orbit-two'}),
   el('div',{'class':'auth-entry-device'},[
    el('div',{'class':'auth-entry-device-top'},[icon('sparkle'),el('span',{text:'مركز أدوات'})]),
    el('div',{'class':'auth-entry-device-screen'},[icon('settings'),el('strong',{text:'ابدأ إنجازك'})]),
    el('div',{'class':'auth-entry-device-base'})
   ]),
   el('div',{'class':'auth-entry-float auth-entry-float-one'},[icon('clipboard-check')]),
   el('div',{'class':'auth-entry-float auth-entry-float-two'},[icon('users')]),
   el('div',{'class':'auth-entry-float auth-entry-float-three'},[icon('file-text')])
  ]);
  var layout=el('div',{'class':'auth-entry-layout'},[visual,loginShell,benefits]);
  slot.appendChild(layout);
}
/* ---------- استلام تذكرة انتقال آمنة من المدونة ---------- */

function loadPublicSystemSettings(){
 var base=workerBase();if(!base)return Promise.resolve(false);
 return fetch(base+'/api/system/public-settings',{headers:{'Accept':'application/json'},cache:'no-store'})
  .then(function(response){if(!response.ok)throw new Error('Public system settings unavailable');return response.json()})
  .then(function(data){
   window.TG_SYSTEM_PUBLIC=data&&data.settings&&typeof data.settings==='object'?data.settings:{};
   var identity=window.TG_SYSTEM_PUBLIC.identity||{};
   if(identity.siteName)C['اسم الموقع']=String(identity.siteName).slice(0,80);
   return true;
  });
}
function workerBase(){var u=String(C['رابط خادم الذكاء الاصطناعي']||'').trim();return /^https:\/\//i.test(u)?u.replace(/\/$/,''):''}
var presenceHeartbeatTimer=null,presenceRefreshTimer=null,presenceBusy=false,presenceListBusy=false,presenceCountBusy=false,presenceUsers=[],presenceVisibilityBound=false,presenceStopping=false,presenceHeartbeatPromise=null;
function paintOnlineUsersPanel(){
 var summary=$('#online-users-summary');if(summary)summary.textContent=presenceUsers.length+' مستخدم متصل الآن';
 var list=$('#online-users-list');if(!list)return;
 list.textContent='';
 if(!presenceUsers.length){list.appendChild(el('div',{'class':'online-users-empty',text:'لا يوجد مستخدمون متصلون الآن.'}));return}
 presenceUsers.forEach(function(user){
  var row=el('div',{'class':'online-user-row'},[
   el('span',{'class':'online-user-dot','aria-hidden':'true'}),
   el('span',{'class':'online-user-copy'},[
    el('strong',{text:user.displayName||'مستخدم'}),
    el('small',{text:user.kind==='internal'?(user.jobTitle||'موظف داخلي'):'عضو'})
   ]),
   el('span',{'class':'online-user-state',text:'متصل'})
  ]);
  list.appendChild(row);
 });
}
function toggleOnlineUsersPanel(button){
 var old=$('#online-users-popover');
 if(old){old.remove();button.setAttribute('aria-expanded','false');return}
 var panel=el('section',{'class':'online-users-popover',id:'online-users-popover','role':'dialog','aria-label':'المستخدمون المتصلون'});
 var head=el('div',{'class':'online-users-head'},[
  el('div',{},[el('strong',{text:'المستخدمون المتصلون الآن'}),el('small',{id:'online-users-summary',text:'جارٍ تحديث القائمة…'})]),
  el('button',{type:'button','class':'online-users-close','aria-label':'إغلاق القائمة',text:'×',onclick:function(){panel.remove();button.setAttribute('aria-expanded','false')}})
 ]);
 var list=el('div',{'class':'online-users-list',id:'online-users-list'});
 panel.append(head,list);var host=$('#head-reminders');if(host)host.appendChild(panel);
 button.setAttribute('aria-expanded','true');paintOnlineUsersPanel();refreshOnlineUsers();
}
function updateOnlineUserCount(value){
 var badge=$('#online-user-count');if(!badge)return;
 var count=Math.max(0,Number(value)||0);
 badge.textContent=count>99?'99+':String(count);
 badge.hidden=count===0;
 badge.setAttribute('aria-label',count+' مستخدم متصل الآن');
}
function refreshOnlineCount(){
 if(presenceCountBusy||!loggedIn())return;
 var base=workerBase();if(!base)return;
 presenceCountBusy=true;
 getToken().then(function(token){
  if(!token)throw new Error('no token');
  return fetch(base+'/api/presence/count',{headers:{'Authorization':'Bearer '+token,'Accept':'application/json'},cache:'no-store'});
 }).then(function(response){if(!response.ok)throw new Error('presence count unavailable');return response.json()})
 .then(function(data){
  updateOnlineUserCount(data.count);
  if($('#online-users-popover'))refreshOnlineUsers();
 }).catch(function(){})
 .finally(function(){presenceCountBusy=false});
}
function refreshOnlineUsers(){
 if(presenceListBusy||!loggedIn())return;
 var base=workerBase();if(!base)return;
 presenceListBusy=true;
 getToken().then(function(token){
  if(!token)throw new Error('no token');
  return fetch(base+'/api/presence/online',{headers:{'Authorization':'Bearer '+token,'Accept':'application/json'},cache:'no-store'});
 }).then(function(response){if(!response.ok)throw new Error('presence unavailable');return response.json()})
 .then(function(data){
  presenceUsers=Array.isArray(data.users)?data.users:[];
  paintOnlineUsersPanel();
 }).catch(function(){})
 .finally(function(){presenceListBusy=false});
}
function sendPresenceHeartbeat(){
 if(presenceBusy||presenceStopping||!loggedIn())return presenceHeartbeatPromise||Promise.resolve();
 var base=workerBase();if(!base)return Promise.resolve();
 presenceBusy=true;
 presenceHeartbeatPromise=getToken().then(function(token){
  if(!token||presenceStopping)throw new Error('presence stopped');
  return fetch(base+'/api/presence/heartbeat',{method:'POST',headers:{'Authorization':'Bearer '+token,'Accept':'application/json'},cache:'no-store'});
 }).then(function(response){if(!response.ok)throw new Error('presence heartbeat failed')})
 .catch(function(){})
 .finally(function(){presenceBusy=false;presenceHeartbeatPromise=null});
 return presenceHeartbeatPromise;
}
function clearPresence(){
 presenceStopping=true;
 var pending=presenceHeartbeatPromise||Promise.resolve();
 return Promise.resolve(pending).catch(function(){}).then(function(){
  var base=workerBase();if(!base)return;
  return getToken().then(function(token){
   if(!token)return;
   return fetch(base+'/api/presence/heartbeat',{method:'DELETE',headers:{'Authorization':'Bearer '+token,'Accept':'application/json'},cache:'no-store'}).then(function(response){if(!response.ok)throw new Error('presence release failed')});
  });
 }).catch(function(){});
}
function startPresenceMonitor(){
 if(!loggedIn()){stopPresenceMonitor();return}
 presenceStopping=false;
 if(presenceHeartbeatTimer){sendPresenceHeartbeat();refreshOnlineCount();if($('#online-users-popover'))refreshOnlineUsers();return}
 sendPresenceHeartbeat();refreshOnlineCount();
 presenceHeartbeatTimer=setInterval(sendPresenceHeartbeat,30000);
 presenceRefreshTimer=setInterval(refreshOnlineCount,5000);
 if(!presenceVisibilityBound){
  document.addEventListener('visibilitychange',function(){
   if(document.visibilityState==='visible'&&loggedIn()){sendPresenceHeartbeat();refreshOnlineCount();if($('#online-users-popover'))refreshOnlineUsers()}
  });
  presenceVisibilityBound=true;
 }
}
function stopPresenceMonitor(){
 presenceStopping=true;
 if(presenceHeartbeatTimer)clearInterval(presenceHeartbeatTimer);
 if(presenceRefreshTimer)clearInterval(presenceRefreshTimer);
 presenceHeartbeatTimer=null;presenceRefreshTimer=null;presenceUsers=[];
 var panel=$('#online-users-popover');if(panel)panel.remove();
 var button=$('#online-users-toggle');if(button)button.setAttribute('aria-expanded','false');
 updateOnlineUserCount(0)
}
var chatInboxTimer=null,chatInboxBusy=false,chatInboxKnown=false,chatInboxLastSeen=Object.create(null),chatAudioContext=null;
function updateChatHeaderUnread(total){
 var badge=$('#chat-header-unread');if(!badge)return;
 total=Math.max(0,Number(total)||0);badge.textContent=total>99?'99+':String(total);badge.hidden=total<1;
}
function playChatInboxTone(){
 if(!store.get('chatSound',false))return;
 try{
  var AudioCtor=window.AudioContext||window.webkitAudioContext;if(!AudioCtor)return;
  if(!chatAudioContext)chatAudioContext=new AudioCtor();
  if(chatAudioContext.state==='suspended')chatAudioContext.resume().catch(function(){});
  var now=chatAudioContext.currentTime,osc=chatAudioContext.createOscillator(),gain=chatAudioContext.createGain();
  osc.type='sine';osc.frequency.setValueAtTime(880,now);osc.frequency.setValueAtTime(1174,now+.13);
  gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(.16,now+.025);
  gain.gain.exponentialRampToValueAtTime(.0001,now+.32);
  osc.connect(gain);gain.connect(chatAudioContext.destination);osc.start(now);osc.stop(now+.34);
 }catch(e){}
}
function alertChatInbox(fresh){
 if(!fresh.length)return;
 var count=fresh.reduce(function(sum,item){return sum+Math.max(1,Number(item.unreadCount)||0)},0);
 var title='رسالة جديدة في مركز التواصل';
 var body=count+' رسالة جديدة'+(fresh.length===1?' من '+(fresh[0].title||'محادثة'):' في '+fresh.length+' محادثات');
 playChatInboxTone();
 if(document.visibilityState==='visible'){
  toast(body,'فتح التواصل',function(){location.href='chat.html'});
 }else if('Notification' in window&&Notification.permission==='granted'){
  try{
   var notification=new Notification(title,{body:body,tag:'tg-chat-messages',renotify:true});
   notification.onclick=function(){window.focus();location.href='chat.html';notification.close()};
  }catch(e){}
 }
}
function pollChatInbox(){
 if(chatInboxBusy||!loggedIn())return;
 var base=workerBase();if(!base)return;
 chatInboxBusy=true;
 getToken().then(function(token){
  if(!token)throw new Error('no token');
  return fetch(base+'/api/chat/conversations',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
 }).then(function(response){if(!response.ok)throw new Error('chat inbox unavailable');return response.json()})
 .then(function(data){
  var conversations=Array.isArray(data.conversations)?data.conversations:[];
  var total=Number(data.totalUnread);
  if(!Number.isFinite(total))total=conversations.reduce(function(sum,item){return sum+(Number(item.unreadCount)||0)},0);
  updateChatHeaderUnread(total);
  var fresh=[],next=Object.create(null);
  conversations.forEach(function(item){
   var at=String(item.lastMessageAt||'');
   if(at)next[item.id]=at;
   var prior=chatInboxLastSeen[item.id]||'';
   if(chatInboxKnown&&at&&prior&&at>prior&&item.lastMessageSenderKey&&item.lastMessageSenderKey!==data.meKey)fresh.push(item);
  });
  if(chatInboxKnown)alertChatInbox(fresh);
  chatInboxLastSeen=next;chatInboxKnown=true;
 }).catch(function(){})
 .finally(function(){chatInboxBusy=false});
}
function stopChatInboxWatch(){
 if(chatInboxTimer){clearInterval(chatInboxTimer);chatInboxTimer=null}
 chatInboxKnown=false;chatInboxLastSeen=Object.create(null);updateChatHeaderUnread(0);
}
function startChatInboxWatch(){
 if(!loggedIn()){stopChatInboxWatch();return}
 if(chatInboxTimer)return;
 pollChatInbox();chatInboxTimer=setInterval(pollChatInbox,5000);
}
function enableChatAlerts(){
 var permission=Promise.resolve('unsupported');
 if('Notification' in window){
  permission=Notification.permission==='default'?Notification.requestPermission():Promise.resolve(Notification.permission);
 }
 var sound=Promise.resolve(false),AudioCtor=window.AudioContext||window.webkitAudioContext;
 if(AudioCtor){
  try{
   if(!chatAudioContext)chatAudioContext=new AudioCtor();
   sound=(chatAudioContext.state==='suspended'?chatAudioContext.resume():Promise.resolve()).then(function(){store.set('chatSound',true);return true}).catch(function(){return false});
  }catch(e){sound=Promise.resolve(false)}
 }
 return Promise.resolve(permission).catch(function(){return 'denied'}).then(function(value){return sound.then(function(enabled){return{permission:value,soundEnabled:enabled}})});
}
function initTransferReceiver(){
 if(!window.opener)return;
 var blog=blogUrl(),blogOrigin='';try{blogOrigin=new URL(blog).origin}catch(e){return}
 var base=workerBase();if(!base)return;
 var accepted=false,finished=false,tries=0,timer=null;
 function ready(){if(!accepted&&window.opener){try{window.opener.postMessage({type:'TG_TRANSFER_READY'},blogOrigin)}catch(e){}}}
 function stop(){if(timer)clearInterval(timer);removeEventListener('message',receive)}
 function receive(event){
  if(event.origin!==blogOrigin||event.source!==window.opener)return;
  var data=event.data||{};if(data.type!=='TG_TRANSFER_TICKET'||typeof data.ticket!=='string'||data.ticket.length<40||data.ticket.length>50||finished)return;
  finished=true;accepted=true;stop();
  fetch(base+'/api/auth/transfer/redeem',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket:data.ticket})})
   .then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error&&j.error.message||'تعذّر استبدال تذكرة الانتقال.');return j})})
   .then(function(j){if(!j.customToken)throw new Error('لم يرجع الخادم رمز المصادقة.');return authReady().then(function(a){return a.signInWithCustomToken(j.customToken)})})
   .then(function(result){return saveSdkSession(result.user).then(function(token){return recordMember(token)})})
   .then(function(){try{window.opener.postMessage({type:'TG_TRANSFER_ACCEPTED'},blogOrigin)}catch(e){};toast('تم تسجيل الدخول الموحد بنجاح ✓')})
   .catch(function(error){toast(error.message||'تعذّر إكمال تسجيل الدخول الموحد.')});
 }
 addEventListener('message',receive);ready();timer=setInterval(function(){if(++tries>=60){stop();return}ready()},350);
}

/* ---------- المكتبات الخارجية ---------- */
var LIBS={pdf:'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',pdfw:'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',xlsx:'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',tess:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',exc:['https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js','https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js']},libP={};
function lib(k){return libP[k]||(libP[k]=new Promise(function(res,rej){var u=[].concat(LIBS[k]),n=0;(function next(){var s=document.createElement('script');s.src=u[n];s.onload=res;s.onerror=function(){s.remove();if(++n<u.length)next();else{delete libP[k];rej(new Error('تعذّر تحميل مكتبة الأداة، تحقق من الاتصال.'))}};document.head.appendChild(s)})()}))}
/* نماذج tessdata_best أدق من الافتراضية (حجمها أكبر وتُخزَّن بعد أول مرة). إن تعذّر تحميلها نرجع للافتراضية تلقائياً */
var BEST_LANG='https://cdn.jsdelivr.net/gh/naptha/tessdata@gh-pages/4.0.0_best';
function ocrWorker(lang,logger,opt){var lg=function(m){if(logger)logger(m)};
 return lib('tess').then(function(){
  if(opt&&opt.fast)return Tesseract.createWorker(lang,1,{logger:lg});
  return Tesseract.createWorker(lang,1,{logger:lg,langPath:BEST_LANG}).catch(function(){if(logger)logger({status:'loading fallback model'});return Tesseract.createWorker(lang,1,{logger:lg})})})}
function dl(blob,name){var a=D.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;D.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},1500)}

function loadNotificationsWidget(){
 if(D.querySelector('script[data-tg-notification-loader]'))return;
 var s=D.createElement('script');
 var coreScript=D.querySelector('script[src*="assets/core.js"],script[src*="core.js"]');
 var base=CORE_SCRIPT_URL||(coreScript&&coreScript.src)||D.baseURI;
 s.src=new URL('notifications.js?v=3',base).href;s.async=true;
 s.setAttribute('data-worker',String(C['رابط خادم الذكاء الاصطناعي']||C['رابط خادم الأدوات']||''));
 s.setAttribute('data-tg-notification-loader','');D.head.appendChild(s)
}
function loadAssistantWidget(){
 if(!loggedIn()||onLoginPage()||D.querySelector('script[data-tg-assistant-bootstrap]'))return;
 var coreScript=D.querySelector('script[src*="assets/core.js"],script[src*="core.js"]');
 var base=CORE_SCRIPT_URL||(coreScript&&coreScript.src)||D.baseURI;
 var cssUrl=new URL('assistant-widget.css?v=12',base).href;
 if(!D.querySelector('link[data-tg-assistant-style]')){
  var style=el('link',{rel:'stylesheet',href:cssUrl});
  style.setAttribute('data-tg-assistant-style','');D.head.appendChild(style);
 }
 var marker=D.createElement('meta');marker.setAttribute('data-tg-assistant-bootstrap','');D.head.appendChild(marker);
 function mount(){
  if(D.querySelector('script[data-tg-assistant-loader]')||window.TGAssistantWidget)return;
  var widget=D.createElement('script');
  widget.src=new URL('assistant-widget.js?v=12',base).href;
  widget.async=true;widget.setAttribute('data-tg-assistant-loader','');
  D.head.appendChild(widget);
 }
 if(window.AI){mount();return}
 var existing=D.querySelector('script[src*="assets/engine-ai.js"]');
 if(existing){existing.addEventListener('load',mount,{once:true});return}
 var engine=D.createElement('script');
 engine.src=new URL('engine-ai.js?v=7',base).href;
 engine.async=true;engine.onload=mount;
 engine.onerror=function(){if(window.console)console.warn('تعذّر تحميل محرك المساعد الذكي.')};
 D.head.appendChild(engine);
}
function loadSystemInspectorWidget(){
 if(!loggedIn()||onLoginPage()||D.querySelector('script[data-tg-system-inspector-loader]'))return;
 var coreScript=D.querySelector('script[src*="assets/core.js"],script[src*="core.js"]');
 var base=CORE_SCRIPT_URL||(coreScript&&coreScript.src)||D.baseURI;
 var s=D.createElement('script');s.src=new URL('system-inspector.js?v=7',base).href;s.async=true;
 s.setAttribute('data-tg-system-inspector-loader','');D.head.appendChild(s);
}
function loadRemindersWidget(){
 if(!loggedIn()||onLoginPage())return;
 if(D.querySelector('script[data-tg-reminder-loader]'))return;
 var s=D.createElement('script');
 var coreScript=D.querySelector('script[src*="assets/core.js"],script[src*="core.js"]');
 var base=CORE_SCRIPT_URL||(coreScript&&coreScript.src)||D.baseURI;
 s.src=new URL('tasks.js?v=1',base).href;s.async=true;
 s.setAttribute('data-worker',String(C['رابط خادم الذكاء الاصطناعي']||C['رابط خادم الأدوات']||''));
 s.setAttribute('data-tg-reminder-loader','');D.head.appendChild(s)
}
function init(){
 loadPremiumStyles();
 applyAppearance();
 initTransferReceiver();
 if(AUTH_KEY){try{authClient()}catch(e){}}
 if(loggedIn())loadAccountAppearance(true);
 if(loggedIn()&&!onLoginPage()){loadRemindersWidget();loadSystemInspectorWidget();}
 chrome();refreshPremiumSidebar();loadNotificationsWidget();if(loggedIn()&&!onLoginPage())loadAssistantWidget();paintNav();paintCards();authSubs.push(paintNav,paintCards,refreshPremiumSidebar,function(){if(loggedIn()){startChatInboxWatch();startPresenceMonitor()}else{stopChatInboxWatch();stopPresenceMonitor()}});decorateButtons(D.body);if(window.MutationObserver){var buttonObserver=new MutationObserver(function(records){records.forEach(function(record){if(record.target&&record.target.nodeType===1)decorateButton(record.target);record.addedNodes.forEach(function(node){decorateButtons(node)})})});buttonObserver.observe(D.body,{childList:true,subtree:true})}paintAuth();loginPage();if(loggedIn()){trackCurrentMember();startPresenceMonitor();if(!$('.tgt[data-tool]'))verify();else if(session.exp<Date.now())getToken()}
 loadPublicSystemSettings().then(function(){
  if(loggedIn())loadAccountAppearance(true);else resetAppearanceForGuest();
  var siteText=D.querySelector('.site-name > span:first-child');
  if(siteText)siteText.textContent=C['اسم الموقع']||'مركز أدوات - تطوير الذات';
  var logoUrl=String((window.TG_SYSTEM_PUBLIC&&window.TG_SYSTEM_PUBLIC.identity&&window.TG_SYSTEM_PUBLIC.identity.logoUrl)||'');
  var siteMark=D.querySelector('.site-name-mark');
  if(logoUrl&&siteMark){
   var logo=el('img',{'class':'site-name-logo',src:logoUrl,alt:'',style:'width:2.1rem;height:2.1rem;object-fit:contain;border-radius:10px;flex:none'});
   siteMark.replaceWith(logo);
  }
  if(location.pathname.split('/').pop()==='index.html'||location.pathname.endsWith('/'))D.title=C['اسم الموقع']||'مركز أدوات - تطوير الذات';
  refreshPremiumSidebar();paintNav();paintCards();
 }).catch(function(){});
}

installGlobalErrorHandlers();
window.TG={D:D,H:H,B:B,$:$,$$:$$,C:C,el:el,icon:icon,iconForLabel:iconForLabel,decorateButton:decorateButton,decorateButtons:decorateButtons,btn:btn,toast:toast,showError:showError,copy:copy,store:store,dl:dl,gate:gate,verify:verify,allowedIds:allowedIds,deniedCard:deniedCard,loggedIn:loggedIn,getIdToken:getToken,getAccountIdentity:appearanceIdentity,goLogin:goLogin,enableChatAlerts:enableChatAlerts,canResetOwnerAccount:canResetOwnerAccount,lib:lib,LIBS:LIBS,ocrWorker:ocrWorker,init:init};
})();
