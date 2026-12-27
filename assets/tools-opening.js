/* ============================================================
   tools-opening.js — واجهة مطابقة الأرصدة الافتتاحية
   تعمل محلياً داخل المتصفح ولا تستخدم خدمة الذكاء الاصطناعي.
   ============================================================ */
(function(){
'use strict';
var G=window.TG||{},OR=window.OR,toast=(window.TG&&window.TG.toast)||function(message){window.alert(message)};
var legacy=window.TG_RECON;
function el(tag,attrs,kids){
 var n=document.createElement(tag);
 Object.keys(attrs||{}).forEach(function(k){
  var v=attrs[k];if(k==='text')n.textContent=v;
  else if(k==='class')n.className=v;
  else if(k==='checked')n.checked=!!v;
  else if(k==='disabled')n.disabled=!!v;
  else if(k==='hidden')n.hidden=!!v;
  else if(k==='value')n.value=v;
  else if(k==='type'||k==='accept'||k==='multiple'||k==='role'||k==='aria-pressed'||k==='placeholder'||k==='title'||k==='tabindex')n.setAttribute(k,v);
  else if(v!=null)n.setAttribute(k,v);
 });
 (kids||[]).forEach(function(k){if(k!=null)n.appendChild(typeof k==='string'?document.createTextNode(k):k)});
 return n;
}
function button(label,fn,cls){
 var b=el('button',{type:'button',class:cls||'btn',text:label});
 b.addEventListener('click',fn);return b;
}
function panelTable(headers,rows){
 var table=el('table'),head=el('tr');
 headers.forEach(function(h){head.appendChild(el('th',{text:h}))});
 table.appendChild(head);
 (rows||[]).forEach(function(row){
  var tr=el('tr');row.forEach(function(v){tr.appendChild(el('td',{text:v==null?'':String(v)}))});
  table.appendChild(tr);
 });
 return el('div',{class:'rc-prev big'},[table]);
}
function money(cents){
 var n=Number(cents||0)/100;
 return n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
}
function net(r){return r?money(r.net):'—'}
function workbookName(file){return String(file.name||'ملف').replace(/\.[^.]+$/,'')}
function sourceLabel(file,index){
 return workbookName(file)||('ملف مقارنة '+(index+1));
}
function openingTool(node){
 var st={old:null,sources:[],busy:false,result:null,tab:'summary'};
 var card=el('div',{class:'tgt-card'});
 var status=el('p',{class:'tgt-note',role:'status',text:'اختر ملف النظام القديم وملفاً واحداً أو أكثر يحتوي على الحسابات المراد مقارنتها. يمكن أن يكون أي كشف Excel يحتوي على حسابات.'});
 var oldMeta=el('div',{class:'tgt-note',text:'لم يتم اختيار ملف النظام القديم.'});
 var sourceMeta=el('div',{class:'tgt-note',text:'لم يتم اختيار ملفات المقارنة.'});
 var resultBox=el('div',{class:'tgt-res',hidden:true});
 var prog=el('div',{class:'tgt-prog',hidden:true},[
  el('div',{class:'tgt-bar'},[el('i',{style:'width:100%'})]),
  el('small',{text:'جارٍ تجهيز ملفات Excel…'})
 ]);
 var oldInput=el('input',{type:'file',accept:'.xlsx,.xls,.xlsm,.csv'});
 var newInput=el('input',{type:'file',accept:'.xlsx,.xls,.xlsm,.csv',multiple:true});
 var oldSection=el('section',{class:'rc-sec'},[
  el('b',{text:'1. ملف النظام القديم'}),
  el('label',{class:'tgt-drop',tabindex:'0'},[
   el('span',{text:'📁',style:'font-size:2rem'}),
   el('b',{text:'اختر ملف النظام القديم'}),
   el('small',{text:'يدعم Excel وCSV — تتم قراءة جميع الأوراق تلقائياً'}),
   oldInput
  ]),oldMeta
 ]);
 var newSection=el('section',{class:'rc-sec'},[
  el('b',{text:'2. ملفات الحسابات المقارنة'}),
  el('label',{class:'tgt-drop',tabindex:'0'},[
   el('span',{text:'📚',style:'font-size:2rem'}),
   el('b',{text:'اختر ملفاً واحداً أو أكثر للمقارنة'}),
   el('small',{text:'اختر أي ملف Excel أو CSV يحتوي على الحسابات؛ ليس مطلوباً أن يكون الملف تابعاً لإقليم أو نظام بعينه.'}),
   newInput
  ]),sourceMeta
 ]);
 oldInput.addEventListener('change',function(){if(oldInput.files&&oldInput.files[0])loadOld(oldInput.files[0])});
 newInput.addEventListener('change',function(){if(newInput.files&&newInput.files.length)loadSources(Array.from(newInput.files))});
 function setBusy(v,msg){st.busy=v;prog.hidden=!v;if(msg)status.textContent=msg}
 async function readOne(file,role,region){
  var name=file.name||'ملف';
  if(G.lib)await G.lib('xlsx');
  if(!window.XLSX||!window.XLSX.read)throw new Error('تعذر تحميل مكتبة Excel المحلية. تحقق من اتصال المكتبة ثم أعد المحاولة.');
  if(!/\.(xlsx|xls|xlsm|csv)$/i.test(name))throw new Error('صيغة غير مدعومة: '+name);
  if(file.size>80*1024*1024)throw new Error('حجم الملف يتجاوز 80 ميغابايت: '+name);
  var buf=await file.arrayBuffer();
  var wb=window.XLSX.read(buf,{type:'array',cellDates:true,raw:true});
  var parsed=OR.readWorkbook(wb,role,name,region);
  return Object.assign({name:name,region:region},parsed);
 }
 async function loadOld(file){
  setBusy(true,'جارٍ قراءة جميع أوراق ملف النظام القديم…');
  resultBox.hidden=true;st.result=null;
  try{
   var parsed=await readOne(file,'old','النظام القديم');
   if(!parsed.records.length)throw new Error('لم أجد حسابات قابلة للقراءة في ملف النظام القديم. تحقق من وجود أعمدة رقم الحساب واسم الحساب والمدين/الدائن أو الرصيد.');
   st.old=parsed;
   oldMeta.textContent='تم التعرف على '+parsed.records.length+' حساباً في '+parsed.sheets+' ورقة. الحسابات الرقابية المفصولة: '+parsed.controls.length+'.';
   status.textContent='تم تحميل النظام القديم بنجاح.';
  }catch(e){st.old=null;oldMeta.textContent='تعذر تحميل الملف: '+e.message;status.textContent='لم يكتمل استيراد النظام القديم.'}
  setBusy(false);render();
 }
 async function loadSources(files){
  setBusy(true,'جارٍ قراءة ملفات الحسابات المقارنة…');
  resultBox.hidden=true;st.result=null;
  try{
   var parsed=[],sourceCounts=Object.create(null);
   for(var i=0;i<files.length;i++){
    var base=sourceLabel(files[i],i),sourceNo=(sourceCounts[base]||0)+1;
    sourceCounts[base]=sourceNo;
    var source=sourceNo===1?base:(base+' ('+sourceNo+')');
    var item=await readOne(files[i],'new',source);
    if(!item.records.length)throw new Error('لم أجد حسابات قابلة للقراءة في ملف '+files[i].name+'. تحقق من عناوين الأعمدة.');
    parsed.push(item);
   }
   st.sources=parsed;
   var count=parsed.reduce(function(s,x){return s+x.records.length},0);
   var controls=parsed.reduce(function(s,x){return s+x.controls.length},0);
   sourceMeta.textContent='تم تحميل '+parsed.length+' ملف/ملفات، بإجمالي '+count+' حساباً جديداً، وفصل '+controls+' حساباً رقابياً.';
   status.textContent='تم تحميل ملفات المقارنة بنجاح.';
  }catch(e){st.sources=[];sourceMeta.textContent='تعذر تحميل ملفات المقارنة: '+e.message;status.textContent='لم يكتمل استيراد ملفات المقارنة.'}
  setBusy(false);render();
 }
 function allWarnings(){
  var out=[];
  [st.old].concat(st.sources).forEach(function(f){
   if(!f)return;
   (f.warnings||[]).forEach(function(w){out.push([w.file,w.sheet,w.row||'',w.reason])});
   (f.skipped||[]).forEach(function(s){out.push([f.name,s,'','لم تُكتشف بنية حسابات مناسبة في هذه الورقة؛ تم تجاوزها.'])});
  });
  return out;
 }
 function allControls(){
  var out=[];if(st.old)out=out.concat(st.old.controls||[]);
  st.sources.forEach(function(f){out=out.concat(f.controls||[])});
  return out;
 }
 async function run(){
  if(st.busy)return;
  if(!st.old)return toast('اختر ملف النظام القديم أولاً.');
  if(!st.sources.length)return toast('اختر ملفاً واحداً على الأقل للمقارنة.');
  var old=st.old.records,newer=[];
  st.sources.forEach(function(f){newer=newer.concat(f.records)});
  if(!newer.length)return toast('لا توجد حسابات في ملفات المقارنة.');
  /* توحيد معرّفات السجلات بعد جمع جميع الملفات المقارنة. */
  OR.assignUniqueIds(old,newer);
  if(!window.TG_OPENING_PYTHON||typeof window.TG_OPENING_PYTHON.match!=='function'){
   return toast('محرك المطابقة الأصلي Python v6 غير جاهز. حدّث الصفحة ثم أعد المحاولة.');
  }
  setBusy(true,'جارٍ تشغيل خوارزمية المطابقة الأصلية Python v6…');
  try{
   var output=await window.TG_OPENING_PYTHON.match(old,newer);
   if(!output||!output.ok||!Array.isArray(output.matches))throw new Error('لم يرجع محرك Python نتيجة مطابقة صالحة.');
   var oldById=Object.create(null),newById=Object.create(null),usedOld=Object.create(null),usedNew=Object.create(null);
   old.forEach(function(x){oldById[String(x.id)]=x});
   newer.forEach(function(x){newById[String(x.id)]=x});
   var matches=output.matches.map(function(p){
    var ol=(p.oldIds||[]).map(function(id){return oldById[String(id)]}).filter(Boolean);
    var nl=(p.newIds||[]).map(function(id){return newById[String(id)]}).filter(Boolean);
    /* Unmatched and zero-balance rows remain visible in the unmatched panel. */
    if(ol.length&&nl.length){
     ol.forEach(function(x){usedOld[String(x.id)]=true});
     nl.forEach(function(x){usedNew[String(x.id)]=true});
    }
    return{
     old:ol,fresh:nl,status:p.status,note:p.note||'',
     kind:p.kind||'python-v6',confidence:p.confidence||'مرجعي',manual:false
    };
   });
   var result={
    old:old,fresh:newer,matches:matches,review:[],
    usedOld:usedOld,usedNew:usedNew,pendingOld:{},pendingNew:{},
    warnings:allWarnings(),controls:allControls(),
    matcher:'Python v6',matcherSummary:output.summary||{}
   };
   var coverage=OR.auditCoverage(result);
   if(!coverage.ok)throw new Error('فشل تدقيق تغطية محرك Python: قديم '+coverage.oldAccounted+'/'+coverage.oldTotal+'، جديد '+coverage.newAccounted+'/'+coverage.newTotal+'.');
   st.result=result;st.tab='summary';
   setBusy(false);
   var summary=output.summary||{};
   var elapsed=Number(summary.elapsedMs||0);
   status.textContent='اكتملت المطابقة بمحرك Python v6: '+(summary.matched||0)+' من '+(summary.results||matches.length)+' مجموعة ('+(summary.matchRate||0)+'%). زمن المطابقة: '+(elapsed>=1000?(elapsed/1000).toFixed(1)+' ثانية':Math.round(elapsed)+' مللي ثانية')+'.';
   renderResult();
  }catch(error){
   setBusy(false);
   status.textContent='تعذر إكمال المطابقة بمحرك Python v6: '+(error&&error.message||error);
   toast('تعذر إكمال المطابقة الأصلية: '+(error&&error.message||error));
  }
 }
 function fmtPair(p){
  var o=p.old||[],n=p.fresh||[],oldNet=o.reduce(function(s,x){return s+x.net},0),newNet=n.reduce(function(s,x){return s+x.net},0);
  var base=o[0]||n[0]||{};
  return[
   base.category||'',n.map(function(x){return x.region}).filter(Boolean).filter(function(x,i,a){return a.indexOf(x)===i}).join(' + ')||'—',
   base.currency||'—',o.map(function(x){return x.code}).join(' + ')||'—',o.map(function(x){return x.name}).join(' + ')||'—',
   money(oldNet),n.map(function(x){return x.code}).join(' + ')||'—',n.map(function(x){return x.name}).join(' + ')||'—',
   money(newNet),money(oldNet-newNet),p.status,p.note
  ];
 }
 function renderResult(){
  var r=st.result;if(!r)return;
  resultBox.hidden=false;resultBox.textContent='';
  var s=OR.summary(r),u=OR.unmatched(r),controls=r.controls||[],coverage=OR.auditCoverage(r);
  resultBox.appendChild(el('p',{class:'tgt-stat',text:'اكتملت المطابقة باستخدام خوارزمية Python v6 الأصلية. الحسابات الرقابية مستبعدة من المقارنة التفصيلية وتظهر في تقرير تدقيق مستقل.'}));
  resultBox.appendChild(el('div',{class:'rc-stats'},[
   el('div',{},[el('b',{text:String(s.oldCount)}),'حسابات النظام القديم']),
   el('div',{},[el('b',{text:String(s.newCount)}),'حسابات الملفات المقارنة']),
   el('div',{},[el('b',{text:String(s.exact+s.renamed+s.aggregate)}),'حسابات متطابقة']),
   el('div',{},[el('b',{text:String(s.difference)}),'فوارق رصيد']),
   el('div',{},[el('b',{text:String(u.old.length+u.fresh.length)}),'حسابات بلا مقابل']),
   el('div',{},[el('b',{text:String(s.review)}),'تحتاج مراجعة']),
   el('div',{},[el('b',{text:String(controls.filter(function(x){return x.amountValid===false||x.debitDifference!==0||x.creditDifference!==0||x.difference!==0}).length)}),'فوارق رقابية']),
   el('div',{},[el('b',{text:coverage.ok?'100%':'تحقق مطلوب'}),'تغطية السجلات المقروءة'])
  ]));
  var controlDiff=controls.filter(function(x){return x.amountValid===false||x.debitDifference!==0||x.creditDifference!==0||x.difference!==0}).length;
  resultBox.appendChild(el('div',{class:'rc-audit '+(s.review||controlDiff||r.warnings.length||!coverage.ok?'bad':'good')},[
   el('b',{text:(!coverage.ok?'فشل فحص تغطية السجلات؛ لا تعتمد التقرير. ': 'تم احتساب '+coverage.oldAccounted+'/'+coverage.oldTotal+' من القديم و'+coverage.newAccounted+'/'+coverage.newTotal+' من الجديد. ')+(s.review?'هناك '+s.review+' مرشحات تحتاج اعتماداً. ':'')+(controlDiff?'هناك '+controlDiff+' فروق في الحسابات الرقابية. ':'')+(r.warnings.length?'هناك '+r.warnings.length+' ملاحظات قراءة.':'لا توجد ملاحظات استيراد أو فوارق رقابية.')}),
   el('small',{text:'النتيجة المحاسبية لا تعتمد آلياً عند وجود أكثر من مرشح محتمل. راجع المرشحات وفروق الأرصدة قبل اعتماد الأرصدة الافتتاحية.'})
  ]));
  var tabs=[
   ['summary','الملخص'],['matches','الخلاصة ('+r.matches.length+')'],
   ['review','مرشحات المراجعة ('+s.review+')'],['diff','الفوارق'],
   ['controls','الحسابات الرقابية ('+controls.length+')'],['open','غير المقابل ('+(u.old.length+u.fresh.length)+')'],
   ['warnings','ملاحظات القراءة ('+r.warnings.length+')']
  ];
  var nav=el('div',{class:'rc-tabs',role:'tablist'});
  tabs.forEach(function(t){
   var b=button(t[1],function(){st.tab=t[0];renderResult()});
   b.setAttribute('role','tab');b.setAttribute('aria-pressed',String(st.tab===t[0]));nav.appendChild(b);
  });
  resultBox.appendChild(nav);
  var body=el('div',{class:'rc-body'});resultBox.appendChild(body);
  if(st.tab==='summary'){
   var currencyRows={},statusRows={};
   r.matches.forEach(function(p){
    var base=p.old[0]||p.fresh[0]||{},cur=base.currency||'غير محددة';
    if(!currencyRows[cur])currencyRows[cur]={old:0,newer:0};
    currencyRows[cur].old+=p.old.reduce(function(a,x){return a+x.net},0);
    currencyRows[cur].newer+=p.fresh.reduce(function(a,x){return a+x.net},0);
    statusRows[p.status]=(statusRows[p.status]||0)+1;
   });
   body.appendChild(el('h3',{class:'rc-h',text:'ملخص حسب العملة'}));
   body.appendChild(panelTable(['العملة','صافي القديم','صافي الجديد','الفارق'],Object.keys(currencyRows).sort().map(function(c){var x=currencyRows[c];return[c,money(x.old),money(x.newer),money(x.old-x.newer)]})));
   body.appendChild(el('h3',{class:'rc-h',text:'نتائج المطابقة'}));
   body.appendChild(panelTable(['الحالة','عدد الحسابات'],Object.keys(statusRows).map(function(k){return[k,statusRows[k]]})));
   body.appendChild(el('p',{class:'tgt-note',text:'المطابقة تعتمد العملة وصافي الرصيد والاسم والفئة. المطابقات متعددة الأطراف تعرض مجموع الحسابات في الطرفين، والمرشحات الملتبسة لا تُعتمد إلا باختيار المستخدم.'}));
  }else if(st.tab==='matches'){
   body.appendChild(panelTable(['الفئة','المصدر / الملف','العملة','رقم القديم','اسم القديم','صافي القديم','رقم الجديد','اسم الجديد','صافي الجديد','الفارق','الحالة','الملاحظة'],r.matches.map(fmtPair)));
  }else if(st.tab==='review'){
   var pending=r.review.filter(function(x){return !x.resolved});
   if(!pending.length)body.appendChild(el('p',{class:'tgt-stat',text:'لا توجد مرشحات تنتظر الاعتماد.'}));
   pending.forEach(function(item){
    var block=el('div',{class:'rc-rv'});
    block.appendChild(el('b',{text:'مرشح رقم '+item.id+' — '+item.reason}));
    block.appendChild(el('div',{text:'الحساب القديم: '+item.old[0].code+' — '+item.old[0].name+' — '+item.old[0].currency+' — '+net(item.old[0])}));
    item.candidates.forEach(function(c,i){
     var row=el('div',{class:'tgt-row'},[
      el('span',{text:'مرشح '+(i+1)+': '+c.region+' — '+c.code+' — '+c.name+' — '+c.currency+' — '+net(c)}),
      button('اعتماد هذا الحساب',function(){
       if(OR.approve(r,item,i)){renderResult();toast('تم اعتماد المرشح يدوياً.')}
       else toast('تعذر الاعتماد: الحساب مستخدم في مطابقة أخرى أو لم يعد متاحاً.');
      },'btn')
     ]);
     block.appendChild(row);
    });
    body.appendChild(block);
   });
  }else if(st.tab==='diff'){
   var diffs=r.matches.filter(function(p){return p.status==='فرق في الرصيد'||p.status==='لم يرحل'||p.status==='في الجديد فقط'});
   body.appendChild(panelTable(['الفئة','المصدر / الملف','العملة','اسم القديم','صافي القديم','اسم الجديد','صافي الجديد','الفارق','الحالة','الملاحظة'],diffs.map(function(p){
    var o=p.old||[],n=p.fresh||[],on=o.reduce(function(a,x){return a+x.net},0),nn=n.reduce(function(a,x){return a+x.net},0);
    return[(o[0]||n[0]||{}).category||'',n.map(function(x){return x.region}).join(' + '),' '+((o[0]||n[0]||{}).currency||''),o.map(function(x){return x.name}).join(' + '),money(on),n.map(function(x){return x.name}).join(' + '),money(nn),money(on-nn),p.status,p.note];
   })));
  }else if(st.tab==='controls'){
   body.appendChild(panelTable(['المصدر','المصدر / الملف','الورقة','رقم الحساب','اسم الحساب','العملة','مدين الرقابي','مدين التفصيلي','فرق المدين','دائن الرقابي','دائن التفصيلي','فرق الدائن','صافي الرقابي','صافي التفصيلي','فرق الصافي','سلامة القراءة','البيان'],controls.map(function(x){
    return[x.source,x.region,x.sheet,x.code,x.name,x.currency,
     money(x.mainDebit),money(x.detailDebit),money(x.debitDifference),
     money(x.mainCredit),money(x.detailCredit),money(x.creditDifference),
     money(x.mainNet),money(x.detailNet),money(x.difference),
     x.amountValid===false?'غير مكتملة':'مكتملة',x.note];
   })));
  }else if(st.tab==='open'){
   var openRows=[];
   u.old.forEach(function(x){openRows.push(['النظام القديم',x.category,x.code,x.name,x.currency,net(x),x.sheet,x.row])});
   u.fresh.forEach(function(x){openRows.push([x.region,x.category,x.code,x.name,x.currency,net(x),x.sheet,x.row])});
   body.appendChild(panelTable(['المصدر','الفئة','رقم الحساب','اسم الحساب','العملة','صافي الرصيد','الورقة','الصف'],openRows));
  }else{
   body.appendChild(panelTable(['الملف','الورقة','الصف','الملاحظة'],r.warnings));
  }
  resultBox.appendChild(el('div',{class:'tgt-row'},[
   button('تنزيل تقرير Excel شامل',function(){try{Promise.resolve(OR.export(r,controls,[])).catch(function(e){toast('تعذر إنشاء تقرير Excel: '+(e&&e.message||e))})}catch(e){toast('تعذر إنشاء تقرير Excel: '+(e&&e.message||e))}},'btn primary'),
   button('إعادة المطابقة',run,'btn'),
   button('تغيير الملفات',function(){st.old=null;st.sources=[];st.result=null;oldInput.value='';newInput.value='';oldMeta.textContent='لم يتم اختيار ملف النظام القديم.';sourceMeta.textContent='لم يتم اختيار ملفات المقارنة.';resultBox.hidden=true;render();},'btn')
  ]));
 }
 function render(){
  node.textContent='';
  oldSection.hidden=false;newSection.hidden=false;
  card.textContent='';
  card.appendChild(el('div',{class:'tgt-opts'},[
   el('b',{text:'مطابقة الأرصدة الافتتاحية'}),
   el('span',{class:'tgt-note',text:'استيراد جميع الأوراق ومقارنة حسابات النظام القديم مع أي ملف أو ملفات Excel للحسابات.'})
  ]));
  card.appendChild(el('div',{class:'rc-files'},[oldSection,newSection]));
  card.appendChild(el('div',{class:'tgt-row'},[
   button('ابدأ مطابقة الأرصدة',run,'btn primary')
  ]));
  card.appendChild(prog);card.appendChild(status);card.appendChild(resultBox);
  node.appendChild(card);
  node.appendChild(el('p',{class:'tgt-note',text:'الخصوصية: ملفات الحسابات تُقرأ وتعالج داخل المتصفح فقط. لا يتم إرسال محتوى الملفات إلى الذكاء الاصطناعي أو خادم المطابقة. يتم تنزيل التقرير على جهازك.'}));
 }
 render();
}
window.TG_RECON=function(node){
 node.textContent='';
 var modes=el('div',{class:'rc-tabs','role':'tablist'}),content=el('div');
 var movement=button('مطابقة الحركات',function(){select('movement')});
 var opening=button('مطابقة أرصدة الحسابات',function(){select('opening')});
 modes.appendChild(movement);modes.appendChild(opening);node.appendChild(modes);node.appendChild(content);
 function select(mode){
  movement.setAttribute('aria-pressed',String(mode==='movement'));
  opening.setAttribute('aria-pressed',String(mode==='opening'));
  content.textContent='';
  if(mode==='opening')openingTool(content);
  else if(typeof legacy==='function')legacy(content);
 }
 select('movement');
};
})();