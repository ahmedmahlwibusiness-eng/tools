/* ============================================================
   engine-opening.js — محرك مطابقة الأرصدة الافتتاحية (محلي)
   - قراءة كل أوراق Excel تلقائياً
   - منع ازدواج الحسابات الرقابية
   - تطبيع عربي وعملات وتقريب محاسبي إلى منزلتين
   - مطابقة قطعية/تجميعية/تشابهية مع مراجعة المرشحات الملتبسة
   ============================================================ */
(function(g){
'use strict';
var O={};
var CURRENCY={
  '$$':'USD','USD':'USD','US$':'USD','دولار':'USD','دولار امريكي':'USD',
  '$$-OLD':'USD-OLD','USN':'USD-OLD','USD-OLD':'USD-OLD',
  'درهم':'AED','AED':'AED','رس':'SAR','ر.س':'SAR','SAR':'SAR',
  'ري':'YER','ر.ي':'YER','YER':'YER','رع':'OMR','ر.ع':'OMR','OMR':'OMR',
  'EUR':'EUR','يورو':'EUR'
};
var CAT=[
 'الصناديق والبنوك والمخازن','العملاء','الموردين المحليين','سلف وعهد الموظفين',
 'المشاريع','المقاولين ومنفذي الاتفاقيات','ذمم مدينة أخرى','جهات ومصالح حكومية'
];
var STOP={
 'سلفه':1,'سلف':1,'عهده':1,'عهد':1,'الموظف':1,'الموظفين':1,'مشتريات':1,'نقديه':1,
 'المهندس':1,'الدكتور':1,'الاستاذ':1,'الشيخ':1,'الاخ':1,'محلات':1,'محل':1,
 'موسسه':1,'شركه':1,'ورشه':1,'مركز':1,'مجمع':1,'مستودع':1,'مستودعات':1,
 'معرض':1,'مكتب':1,'مصنع':1,'مجموعه':1,'المقاول':1,'للتجاره':1,'التجاريه':1,
 'المحدوده':1,'العامه':1,'للمقاولات':1,'للحديد':1,'والصلب':1,'فرع':1,
 'صندوق':1,'صناديق':1,'المبيعات':1,'مخزون':1,'بضاعه':1,'لغرض':1,'البيع':1,
 'مشروع':1,'قيد':1,'التنفيذ':1,'بناء':1,'انشاء':1,'اعمال':1,'شراء':1,
 'بنك':1,'مصرف':1,'للصرافه':1,'للتمويل':1,'الاصغر':1,'الاسلامي':1,
 'وسيط':1,'امانات':1,'جاري':1,'معاملات':1,'ماليه':1,'مفوض':1,
 'حساب':1,'الحساب':1,'الذمم':1,'ذمم':1,'رصيد':1,'افتتاحي':1
};
var OLD_CONTROL=[
 {p:'12021001',c:'العملاء'},{p:'12021002',c:'العملاء'},{p:'12021005',c:'العملاء'},
 {p:'12025',c:'سلف وعهد الموظفين'},{p:'12026',c:'سلف وعهد الموظفين'},
 {p:'12029009',c:'ذمم مدينة أخرى'}
];
var INVENTORY_PAIRS=[
 ['مصنع الخاوي','مخزون المصنع'],['فرع المكلا','مخزون جول مسحه'],
 ['فرع الدرين','مخزون الدرين'],['فرع المشروع','مخزون المشروع'],
 ['فرع المهره','مخزون المهره'],['فرع سقطري','مخزون سقطري'],['فرع فوه','مخزون فوه']
];
function digits(s){return String(s==null?'':s).replace(/[٠-٩]/g,function(d){return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))}).replace(/[۰-۹]/g,function(d){return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))})}
O.norm=function(s){
 s=digits(s);if(s.normalize)s=s.normalize('NFKC');
 s=String(s==null?'':s).replace(/[\u064B-\u065F\u0670\u0640]/g,'').trim();
 s=s.replace(/[أإآٱ]/g,'ا').replace(/ة/g,'ه').replace(/[ىئ]/g,'ي').replace(/ؤ/g,'و');
 s=s.replace(/[ـ]/g,'').replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/g,' ').trim();
 return s.toLowerCase();
};
O.code=function(v,cell){
 var s='';
 if(cell&&typeof cell.v==='number'&&cell.z&&/^0+$/.test(cell.z))s=String(Math.round(cell.v)).padStart(cell.z.length,'0');
 else if(cell&&cell.v!=null)s=String(cell.v);
 else s=String(v==null?'':v);
 return digits(s).replace(/[\s،,]/g,'').trim();
};
O.currency=function(v){
 var s=O.norm(v).replace(/\s/g,'').toUpperCase();
 if(!s)return'';
 var raw=String(v==null?'':v).trim().toUpperCase();
 if(CURRENCY[raw])return CURRENCY[raw];
 if(CURRENCY[s])return CURRENCY[s];
 if(/دولار|\$/.test(s))return/USD-OLD|USN/.test(raw)?'USD-OLD':'USD';
 if(/درهم/.test(s))return'AED';
 if(/ريال.*يمن|يمني|^ري$/.test(s))return'YER';
 if(/ريال.*سعود|سعودي|^رس$/.test(s))return'SAR';
 if(/ريال.*عمان|عماني|^رع$/.test(s))return'OMR';
 return raw.replace(/\s+/g,' ').trim();
};
O.cents=function(v){
 if(v==null||v==='')return 0;
 if(typeof v==='number'&&isFinite(v))return Math.round(Math.abs(v)*100+1e-7)*(v<0?-1:1);
 var s=digits(v).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').trim(),neg=false;
 if(!s)return 0;
 if(/^\(.*\)$/.test(s)){neg=true;s=s.slice(1,-1)}
 if(/^\s*[-−]/.test(s)||/[-−]\s*$/.test(s))neg=!neg;
 s=s.replace(/^[+\-−]|[+\-−]$/g,'');
 s=s.replace(/[^\d.,']/g,'');
 if(!s)return 0;
 if(/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(s))s=s.replace(/\./g,'').replace(',','.');
 else if(/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s))s=s.replace(/,/g,'');
 else if(/^\d+,\d{1,2}$/.test(s))s=s.replace(',','.');
 else s=s.replace(/[,' ]/g,'');
 var n=Number(s);
 if(!isFinite(n))return 0;
 return Math.round(Math.abs(n)*100+1e-7)*(neg?-1:1);
};
O.category=function(sheet){
 var s=O.norm(sheet).replace(/\s/g,'');
 if(/عميل/.test(s))return'العملاء';
 if(/مورد/.test(s))return'الموردين المحليين';
 if(/موظف|سلف|عهده/.test(s))return'سلف وعهد الموظفين';
 if(/مشروع/.test(s))return'المشاريع';
 if(/مقاول|اتفاق/.test(s))return'المقاولين ومنفذي الاتفاقيات';
 if(/جهات|حكوم|مصالح/.test(s))return'جهات ومصالح حكومية';
 if(/ذمممدينه|ارصدهمدينه|ارصدةمدينة/.test(s))return'ذمم مدينة أخرى';
 if(/صندوق|صناديق|بنك|بنوك|صراف|مخزن|مخازن/.test(s))return'الصناديق والبنوك والمخازن';
 return String(sheet||'أخرى').trim()||'أخرى';
};
O.core=function(name){
 var a=O.norm(name).split(/\s+/).filter(function(t){return t.length>1&&!STOP[t]});
 return a.length?a:O.norm(name).split(/\s+/).filter(function(t){return t.length>1});
};
O.firstNameCompatible=function(a,b){
 var x=O.core(a),y=O.core(b);
 if(!x.length||!y.length)return false;
 if(x[0]===y[0])return true;
 if(Math.abs(x[0].length-y[0].length)<=1&&O.levRatio(x[0],y[0])>=.78)return true;
 return (x.length>1&&x[0]+x[1]===y[0])||(y.length>1&&y[0]+y[1]===x[0]);
};
O.levRatio=function(a,b){
 a=String(a);b=String(b);if(a===b)return 1;
 if(!a.length||!b.length)return 0;
 var prev=Array.from({length:b.length+1},function(_,i){return i}),cur=[],i,j;
 for(i=1;i<=a.length;i++){cur=[i];for(j=1;j<=b.length;j++)cur[j]=Math.min(cur[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));prev=cur}
 return 1-prev[b.length]/Math.max(a.length,b.length);
};
O.nameScore=function(a,b){
 var na=O.norm(a),nb=O.norm(b);if(!na||!nb)return 0;if(na===nb)return 1;
 var ta=O.core(a),tb=O.core(b),sa={},sb={},i,shared=0;
 ta.forEach(function(t){sa[t]=1});tb.forEach(function(t){sb[t]=1});
 Object.keys(sa).forEach(function(t){if(sb[t])shared++});
 var min=Math.max(1,Math.min(Object.keys(sa).length,Object.keys(sb).length));
 var union=Math.max(1,Object.keys(sa).length+Object.keys(sb).length-shared);
 var token=.5*shared/min+.5*shared/union;
 var ordered=O.levRatio(ta.join(' '),tb.join(' '));
 var sorted=O.levRatio(ta.slice().sort().join(' '),tb.slice().sort().join(' '));
 var merged=O.levRatio(ta.join(''),tb.join(''));
 return Math.max(O.levRatio(na,nb),ordered,sorted,merged,token);
};
function normKey(code,cur){return String(code||'')+'|'+String(cur||'')}
function headerRole(h){
 var s=O.norm(h),compact=s.replace(/\s/g,'');
 if(/رقمالتحليلي|الرقمالتحليلي|analytic(account)?(no|number|code)/i.test(compact))return'analyticCode';
 if(/اسمالتحليلي|الاسمالتحليلي|analyticname/i.test(compact))return'analyticName';
 if(/رقمالحساب|account(no|number|code)|glcode|رقمالحسابالعام/.test(compact))return'glCode';
 if(/اسم\/?الحساب|اسمالحساب|accountname|اسم الحساب/.test(s))return'name';
 if(/الاسم\/الحساب|الاسم|^اسم$|^name$/.test(s))return'name';
 if(/مدين|debit|\bdr\b/.test(s))return'debit';
 if(/دائن|credit|\bcr\b/.test(s))return'credit';
 if(/العملة|عمله|currency|\bccy\b/.test(s))return'currency';
 if(/صافيالرصيد|الرصيدالصافي|netbalance/.test(compact))return'net';
 if(/رصيدمدين/.test(compact))return'debit';
 if(/رصيددائن/.test(compact))return'credit';
 if(/الرصيد|balance/.test(s))return'balance';
 if(/مبلغ|amount/.test(s))return'amount';
 if(/^الرقم$|^رقم$|^كود$|accountcode/.test(s))return'code';
 return'';
}
function getCell(ws,row,col){
 if(col==null||col<0)return'';
 var a=g.XLSX.utils.encode_cell({r:row,c:col}),cell=ws[a];
 return cell?cell.v:'';
}
function getCodeCell(ws,row,col){
 if(col==null||col<0)return'';
 var a=g.XLSX.utils.encode_cell({r:row,c:col}),cell=ws[a];
 return O.code(cell?cell.v:'',cell);
}
function detectSheet(ws){
 if(!ws||!ws['!ref'])return null;
 var range=g.XLSX.utils.decode_range(ws['!ref']),best=null,limit=Math.min(range.e.r,30),r,c;
 for(r=range.s.r;r<=limit;r++){
  var roles={},scores=0;
  for(c=range.s.c;c<=range.e.c;c++){
   var cell=ws[g.XLSX.utils.encode_cell({r:r,c:c})],role=headerRole(cell?cell.v:'');
   if(role&&!Object.prototype.hasOwnProperty.call(roles,role)){roles[role]=c;scores++}
  }
  var code=roles.analyticCode!=null||roles.glCode!=null||roles.code!=null||roles.name!=null;
  var amount=roles.debit!=null||roles.credit!=null||roles.balance!=null||roles.net!=null||roles.amount!=null;
  if(code&&roles.name!=null&&amount&&(!best||scores>best.scores))best={row:r,roles:roles,scores:scores,range:range};
 }
 return best;
}
function rawMoney(ws,row,roles,side){
 var c=roles[side];if(c!=null)return O.cents(getCell(ws,row,c));
 if(side==='debit'||side==='credit')return 0;
 return 0;
}
function sheetRecords(ws,sheetName,workbookName,role,region,warnings){
 var info=detectSheet(ws);if(!info)return{main:[],detail:[],ignored:true};
 var roles=info.roles,hasAnalytic=roles.analyticCode!=null&&roles.analyticName!=null;
 var codeCol=hasAnalytic?roles.analyticCode:(roles.glCode!=null?roles.glCode:roles.code);
 var nameCol=hasAnalytic?roles.analyticName:roles.name;
 if(codeCol==null||nameCol==null){warnings.push({file:workbookName,sheet:sheetName,reason:'تعذر تحديد رقم الحساب أو اسم الحساب'});return{main:[],detail:[],ignored:true}}
 var out=[],r,range=info.range;
 for(r=info.row+1;r<=range.e.r;r++){
  var name=String(getCell(ws,r,nameCol)==null?'':getCell(ws,r,nameCol)).trim();
  var code=getCodeCell(ws,r,codeCol);
  if(!code&&!name)continue;
  if(!name||!code){warnings.push({file:workbookName,sheet:sheetName,row:r+1,reason:'صف ناقص: رقم الحساب أو الاسم غير موجود'});continue}
  var debit=rawMoney(ws,r,roles,'debit'),credit=rawMoney(ws,r,roles,'credit'),net=0;
  if(roles.debit!=null||roles.credit!=null)net=debit-credit;
  else if(roles.net!=null)net=O.cents(getCell(ws,r,roles.net));
  else if(roles.balance!=null)net=O.cents(getCell(ws,r,roles.balance));
  else if(roles.amount!=null)net=O.cents(getCell(ws,r,roles.amount));
  var ccy=roles.currency!=null?O.currency(getCell(ws,r,roles.currency)):'';
  if(!ccy)ccy='';
  var rec={
   id:0,side:role,region:region||'',source:workbookName,sheet:sheetName,row:r+1,
   category:O.category(sheetName),code:code,name:name,currency:ccy,
   debit:debit,credit:credit,net:net,glCode:hasAnalytic?getCodeCell(ws,r,roles.glCode):'',
   analytic:hasAnalytic
  };
  out.push(rec);
 }
 return hasAnalytic?{main:[],detail:out,ignored:false}:{main:out,detail:[],ignored:false};
}
O.readWorkbook=function(wb,role,name,region){
 var warnings=[],allMain=[],allDetail=[],skipped=[],sheetNames=wb.SheetNames||[];
 sheetNames.forEach(function(sn){
  var parsed=sheetRecords(wb.Sheets[sn],sn,name,role,region,warnings);
  if(parsed.ignored)skipped.push(sn);
  allMain=allMain.concat(parsed.main);allDetail=allDetail.concat(parsed.detail);
 });
 var controls=[];
 if(role==='new'){
  var detailKeys={},detailSums={};
  allDetail.forEach(function(r){var k=normKey(r.glCode,r.currency);detailKeys[k]=true;detailSums[k]=(detailSums[k]||0)+r.net});
  allMain.forEach(function(r){
   var k=normKey(r.code,r.currency);
   if(detailKeys[k]){
    controls.push({source:r.source,region:r.region,sheet:r.sheet,code:r.code,name:r.name,currency:r.currency,mainNet:r.net,detailNet:detailSums[k]||0,difference:r.net-(detailSums[k]||0),note:'حساب رقابي مستبعد من المطابقة التفصيلية لمنع الازدواجية'});
   }
  });
  /* السجلات التحليلية هي أساس المطابقة؛ أضف الحسابات المستقلة فقط من الميزان الرئيسي */
  allMain.forEach(function(r){if(!detailKeys[normKey(r.code,r.currency)])allDetail.push(r)});
  allMain=[];
 }else{
  var detailsByCatCur={};
  var oldDetailRecords=allDetail.concat(allMain.filter(function(r){return r.category!=='الصناديق والبنوك والمخازن'}));
  oldDetailRecords.forEach(function(r){var k=r.category+'|'+r.currency;detailsByCatCur[k]=(detailsByCatCur[k]||0)+r.net});
  var controlGroups={};
  allMain.forEach(function(r){
   var found=null;
   for(var i=0;i<OLD_CONTROL.length;i++)if(r.code.indexOf(OLD_CONTROL[i].p)===0){found=OLD_CONTROL[i];break}
   if(!found){allDetail.push(r);return}
   var key=found.c+'|'+r.currency;
   if(!controlGroups[key])controlGroups[key]={cat:found.c,currency:r.currency,items:[],net:0};
   controlGroups[key].items.push(r);controlGroups[key].net+=r.net;
  });
  Object.keys(controlGroups).forEach(function(k){
   var grp=controlGroups[k],detail=detailsByCatCur[k]||0;
   controls.push({source:name,region:'النظام القديم',sheet:'الصناديق والبنوك والذمم',code:grp.items.map(function(x){return x.code}).join('، '),name:'حسابات رقابية — '+grp.cat,currency:grp.currency,mainNet:grp.net,detailNet:detail,difference:grp.net-detail,note:'استُبعد من المطابقة التفصيلية لمنع ازدواجية الحسابات الرقابية'});
  });
 }
 var records=allDetail;
 records.forEach(function(r,i){r.id=(role==='old'?'O':'N')+i});
 return{records:records,controls:controls,warnings:warnings,skipped:skipped,sheets:sheetNames.length};
};
function setIds(a,prefix){a.forEach(function(r,i){r.id=prefix+i})}
function sameCurrency(a,b){return a.currency===b.currency}
function isPersonCategory(cat){return cat==='سلف وعهد الموظفين'||cat==='العملاء'}
function sumNet(a){return a.reduce(function(s,r){return s+r.net},0)}
function makePair(oldList,newList,status,note,kind,confidence){
 return{old:oldList.slice(),fresh:newList.slice(),status:status,note:note||'',kind:kind||'one-to-one',confidence:confidence||'عالية',manual:false};
}
function combinations(pool,k,target,tol,visit){
 var count=0,found=null,chosen=[];
 function walk(from,left,total){
  if(found||count>50000)return;
  count++;
  if(left===0){if(Math.abs(total-target)<=tol)found=chosen.slice();return}
  for(var i=from;i<=pool.length-left;i++){
   chosen.push(pool[i]);walk(i+1,left-1,total+pool[i].net);chosen.pop();if(found)return;
  }
 }
 walk(0,k,0);return found;
}
O.match=function(oldRecords,newRecords,options){
 options=options||{};
 var old=oldRecords.map(function(r){return Object.assign({},r)}),fresh=newRecords.map(function(r){return Object.assign({},r)});
 setIds(old,'O');setIds(fresh,'N');
 var usedO={},usedN={},pendingO={},pendingN={},matches=[],review=[],learned={};
 function availableO(r){return !usedO[r.id]&&!pendingO[r.id]}
 function availableN(r){return !usedN[r.id]&&!pendingN[r.id]}
 function add(ol,nl,status,note,kind,confidence){
  ol.forEach(function(r){usedO[r.id]=true;delete pendingO[r.id]});
  nl.forEach(function(r){usedN[r.id]=true;delete pendingN[r.id]});
  var p=makePair(ol,nl,status,note,kind,confidence);matches.push(p);
  if(ol.length===1&&nl.length===1&&ol[0].code&&nl[0].code&&sameCurrency(ol[0],nl[0])){
   learned[ol[0].code+'|'+nl[0].region+'|'+nl[0].code]=true;
  }
  return p;
 }
 function queue(o,candidates,reason){
  if(!candidates.length||pendingO[o.id]||usedO[o.id])return;
  pendingO[o.id]=true;candidates.forEach(function(n){pendingN[n.id]=pendingN[n.id]||true});
  review.push({id:review.length+1,old:[o],candidates:candidates.slice(),reason:reason,resolved:false});
 }
 function candidates(o,predicate){
  return fresh.filter(function(n){return availableN(n)&&sameCurrency(o,n)&&o.currency!==''&&predicate(o,n)});
 }
 function oneToOne(oldItem,items,label,why){
  if(items.length===1){add([oldItem],[items[0]],label,why,'one-to-one','عالية');return true}
  if(items.length>1){queue(oldItem,items,'أكثر من مرشح يحمل شروط '+why+'؛ يجب اختيار الحساب الصحيح يدوياً.');return true}
  return false;
 }
 /* المرحلة 0: الأرصدة الصفرية */
 old.forEach(function(o){if(availableO(o)&&o.net===0)add([o],[],'رصيد صفري لم يرحل','صافي الرصيد صفر؛ لا يؤثر على إجمالي المطابقة.','zero','عالية')});
 /* المرحلة 1: الاسم المطابق والرصيد المطابق، الفئة نفسها أولاً ثم إعادة التصنيف */
 [true,false].forEach(function(sameCat){
  old.forEach(function(o){
   if(!availableO(o))return;
   var c=candidates(o,function(a,b){return a.net===b.net&&O.norm(a.name)===O.norm(b.name)&&(!sameCat||a.category===b.category)});
   if(c.length)oneToOne(o,c,'مطابق تماماً',sameCat?'تطابق الاسم والعملة وصافي الرصيد.':'تطابق تام مع إعادة تصنيف من '+o.category+' إلى '+c[0].category);
  });
 });
 /* المرحلة 2: تطابق الجوهر الاسمي والرصيد */
 [true,false].forEach(function(sameCat){
  old.forEach(function(o){
   if(!availableO(o))return;
   var core=O.core(o.name).join(' ');
   if(!core)return;
   var c=candidates(o,function(a,b){return a.net===b.net&&O.core(a.name).join(' ')===core&&(!sameCat||a.category===b.category)});
   if(c.length)oneToOne(o,c,'مطابق باختلاف الاسم',sameCat?'تطابق الجوهر الاسمي وصافي الرصيد.':'تطابق الجوهر مع إعادة تصنيف حساب.');
  });
 });
 /* المرحلة 3: تجميع السلف/العهد المجزأة للموظف الواحد */
 var empGroups={};
 fresh.forEach(function(n){
  if(!availableN(n)||n.category!=='سلف وعهد الموظفين'||!n.code)return;
  var key=[n.region,n.code,n.currency].join('|');
  (empGroups[key]||(empGroups[key]=[])).push(n);
 });
 Object.keys(empGroups).forEach(function(k){
  var group=empGroups[k];if(group.length<2)return;
  var name=group[0].name,total=sumNet(group);
  var c=old.filter(function(o){return availableO(o)&&o.category==='سلف وعهد الموظفين'&&sameCurrency(o,group[0])&&Math.abs(o.net-total)<=100&&O.nameScore(o.name,name)>=.6&&O.firstNameCompatible(o.name,name)});
  if(c.length===1)add(c,group,Math.abs(c[0].net-total)<=1?'مطابق إجمالاً':'فرق في الرصيد','مجموع '+group.length+' أسطر للموظف (سلفة مؤقتة/دائمة) مقابل حساب واحد في القديم.','group','عالية');
  else if(c.length>1)queue(c[0],group,'توجد أكثر من ذمة قديمة محتملة لمجموعة السلف المجزأة؛ يلزم التحقق.');
 });
 /* المرحلة 4ب: التعلم عبر العملات من الربط الثابت الذي ثبت في مرحلة سابقة */
 old.forEach(function(o){
  if(!availableO(o))return;
  var hits=fresh.filter(function(n){return availableN(n)&&n.currency===o.currency&&n.net===o.net&&learned[o.code+'|'+n.region+'|'+n.code]});
  if(hits.length===1)add([o],hits,'مطابق باختلاف الاسم','رقم الحساب المقابل سبق التحقق منه بعملة أخرى، والرصيد مطابق.','cross-currency','عالية');
  else if(hits.length>1)queue(o,hits,'تعدد الحسابات المرتبطة برقم الحساب في عملات أخرى.');
 });
 /* المرحلة 4: تشابه الاسم مع تطابق الرصيد */
 old.forEach(function(o){
  if(!availableO(o))return;
  var threshold=Math.abs(o.net)>=10000?.50:.65;
  var c=candidates(o,function(a,b){
   if(Math.abs(a.net-b.net)>1)return false;
   if(isPersonCategory(a.category)&&isPersonCategory(b.category)&&!O.firstNameCompatible(a.name,b.name))return false;
   return O.nameScore(a.name,b.name)>=threshold;
  }).map(function(n){return{r:n,s:O.nameScore(o.name,n.name)+(o.category===n.category?.04:0)}}).sort(function(a,b){return b.s-a.s});
  if(c.length===1)add([o],[c[0].r],'مطابق باختلاف الاسم','تطابق الرصيد مع تشابه اسمي مرتفع ('+Math.round(c[0].s*100)+'%).','fuzzy','مرتفعة');
  else if(c.length>1){
   if(c[0].s-c[1].s>=.1)add([o],[c[0].r],'مطابق باختلاف الاسم','تطابق الرصيد مع أفضل مرشح اسمي واضح ('+Math.round(c[0].s*100)+'%).','fuzzy','مرتفعة');
   else queue(o,c.slice(0,5).map(function(x){return x.r}),'تشابه الرصيد والاسم جيد، لكن توجد مرشحات متقاربة؛ يلزم اعتماد يدوي.');
  }
 });
 /* المرحلة 5: المطابقة متعددة الأطراف بالاسم والعملة وصافي مجموع الأرصدة */
 old.forEach(function(o){
  if(!availableO(o))return;
  var pool=fresh.filter(function(n){return availableN(n)&&sameCurrency(o,n)&&O.nameScore(o.name,n.name)>=.68&&(!isPersonCategory(o.category)||O.firstNameCompatible(o.name,n.name))});
  if(pool.length<2||pool.length>10)return;
  for(var k=2;k<=Math.min(6,pool.length);k++){
   var group=combinations(pool,k,o.net,5);if(group){add([o],group,'مطابق إجمالاً','مجموع '+k+' حسابات في الجديد يقابل حساباً واحداً في القديم.','many-to-one','متوسطة');break}
  }
 });
 fresh.forEach(function(n){
  if(!availableN(n))return;
  var pool=old.filter(function(o){return availableO(o)&&sameCurrency(o,n)&&O.nameScore(o.name,n.name)>=.68&&(!isPersonCategory(o.category)||O.firstNameCompatible(o.name,n.name))});
  if(pool.length<2||pool.length>10)return;
  for(var k=2;k<=Math.min(6,pool.length);k++){
   var group=combinations(pool,k,n.net,5);if(group){add(group,[n],'مطابق إجمالاً','مجموع '+k+' حسابات في القديم يقابل حساباً واحداً في الجديد.','one-to-many','متوسطة');break}
  }
 });
 /* المرحلة 6: كشف عكس الإشارة */
 old.forEach(function(o){
  if(!availableO(o)||Math.abs(o.net)<100)return;
  var c=candidates(o,function(a,b){return Math.abs(a.net+b.net)<=5&&O.nameScore(a.name,b.name)>=.68&&(!isPersonCategory(a.category)||O.firstNameCompatible(a.name,b.name))});
  if(c.length===1)add([o],[c[0]],'فرق في الرصيد','عكس إشارة المدين/الدائن: القيمة متقاربة والاسم متشابه؛ راجع القيد.','reverse','مرتفعة');
  else if(c.length>1)queue(o,c,'احتمال عكس إشارة مع أكثر من مرشح.');
 });
 /* المرحلة 7: فروق تقييم المخزون وفق أزواج المواقع الواردة في سياسة المطابقة */
 INVENTORY_PAIRS.forEach(function(pair){
  var left=old.filter(function(o){return availableO(o)&&o.currency==='SAR'&&O.norm(o.name).indexOf('مخزون')>=0&&O.norm(o.name).indexOf(O.norm(pair[0]))>=0});
  var right=fresh.filter(function(n){return availableN(n)&&n.currency==='SAR'&&O.norm(n.name).indexOf('مخزون')>=0&&O.norm(n.name).indexOf(O.norm(pair[1]))>=0});
  if(left.length===1&&right.length===1)add(left,right,'فرق في الرصيد','فرق تقييم مخزون بين النظامين وفق ربط الموقع المعتمد: '+pair[0]+' ↔ '+pair[1]+'.','inventory-difference','مراجعة');
 });
 /* بعض المشاريع تتغير صياغتها بين النظامين؛ نثبت الربط ونظهر فرق الرصيد */
 old.forEach(function(o){
  if(!availableO(o)||o.category!=='المشاريع')return;
  var no=O.norm(o.name);
  var candidates=fresh.filter(function(n){
   if(!availableN(n)||!sameCurrency(o,n)||n.category!=='المشاريع')return false;
   var nn=O.norm(n.name);
   return (no.indexOf('بيت المصنع')>=0&&nn.indexOf('بيت المصنع')>=0)||
    (no.indexOf('استراحه')>=0&&no.indexOf('خلف')>=0&&nn.indexOf('استراحه')>=0&&nn.indexOf('خلف')>=0);
  });
  if(candidates.length===1)add([o],candidates,'فرق في الرصيد','فرق في رصيد المشروع بين النظامين.','project-difference','مراجعة');
  else if(candidates.length>1)queue(o,candidates.slice(0,5),'يوجد أكثر من حساب مشروع محتمل؛ يلزم تحديد الحساب الصحيح.');
 });
 /* المرحلة 7: الحسابات عالية التشابه ذات الفارق — تبقى معلّمة للمراجعة */
 old.forEach(function(o){
  if(!availableO(o))return;
  var c=fresh.filter(function(n){
   if(!availableN(n)||!sameCurrency(o,n))return false;
   var oi=/مخزون/.test(O.norm(o.name)),ni=/مخزون/.test(O.norm(n.name));
   if(oi!==ni)return false;
   if((o.category==='سلف وعهد الموظفين'||o.category==='العملاء')&&!O.firstNameCompatible(o.name,n.name))return false;
   return O.nameScore(o.name,n.name)>=.78;
  }).sort(function(a,b){return O.nameScore(o.name,b.name)-O.nameScore(o.name,a.name)});
  if(c.length===1)add([o],[c[0]],'فرق في الرصيد','الاسم متشابه بدرجة مرتفعة لكن صافي الرصيد مختلف؛ يلزم فحص سبب الفرق.','difference','مراجعة');
  else if(c.length>1)queue(o,c.slice(0,5),'أسماء متشابهة مع فروق في الرصيد؛ اختر المرشح الصحيح.');
 });
 /* المرحلة 8: كشف احتمال ازدواجية الحسابات في الجديد */
 fresh.forEach(function(n){
  if(usedN[n.id]||pendingN[n.id])return;
  var dup=matches.filter(function(p){return p.fresh.some(function(x){return x.currency===n.currency&&x.net===n.net&&O.nameScore(x.name,n.name)>=.55})});
  if(dup.length) {
   /* لا نستهلك السطر: سيظهر في الجديد فقط مع تنبيه واضح */
   n.duplicateNote='ازدواج ترحيل محتمل — نفس الاسم والرصيد موجودان في حساب تمت مطابقته مسبقاً.';
  }
 });
 var rows=matches.slice();
 fresh.forEach(function(n){if(!usedN[n.id]&&!pendingN[n.id])rows.push(makePair([],[n],'في الجديد فقط',n.duplicateNote||'موجود في النظام الجديد دون مقابل في القديم.','new-only',n.duplicateNote?'تنبيه':'—'))});
 old.forEach(function(o){if(!usedO[o.id]&&!pendingO[o.id])rows.push(makePair([o],[],'لم يرحل','رصيد النظام القديم لم يظهر له مقابل في النظام الجديد.','old-only','—'))});
 rows.sort(function(a,b){
  var ca=(a.old[0]||a.fresh[0]||{}).category||'',cb=(b.old[0]||b.fresh[0]||{}).category||'';
  var ia=CAT.indexOf(ca),ib=CAT.indexOf(cb);if(ia<0)ia=99;if(ib<0)ib=99;
  if(ia!==ib)return ia-ib;
  var ua=(a.old[0]||a.fresh[0]||{}).currency||'',ub=(b.old[0]||b.fresh[0]||{}).currency||'';
  return ua.localeCompare(ub,'en');
 });
 return{old:old,fresh:fresh,matches:rows,review:review,controls:[],warnings:[],usedOld:usedO,usedNew:usedN,pendingOld:pendingO,pendingNew:pendingN,summary:null};
};
O.approve=function(result,item,index){
 if(!result||!item||item.resolved)return false;
 var candidate=item.candidates[index],oldList=item.old||[];
 if(!candidate||oldList.some(function(x){return result.usedOld[x.id]})||result.usedNew[candidate.id])return false;
 oldList.forEach(function(x){result.usedOld[x.id]=true;delete result.pendingOld[x.id]});
 (item.candidates||[]).forEach(function(x){delete result.pendingNew[x.id]});
 result.usedNew[candidate.id]=true;
 var exact=oldList.reduce(function(s,x){return s+x.net},0)===candidate.net;
 result.matches.push(makePair(oldList,[candidate],exact?'مطابق باختلاف الاسم':'فرق في الرصيد','اعتماد يدوي بعد مراجعة المرشح.','manual','اعتماد المستخدم'));
 item.resolved=true;item.approved=candidate;return true;
};
O.unmatched=function(result){
 return{
  old:result.old.filter(function(x){return !result.usedOld[x.id]&&!result.pendingOld[x.id]}),
  fresh:result.fresh.filter(function(x){return !result.usedNew[x.id]&&!result.pendingNew[x.id]})
 };
};
O.summary=function(result){
 var counts={};result.matches.forEach(function(p){counts[p.status]=(counts[p.status]||0)+1});
 return{oldCount:result.old.length,newCount:result.fresh.length,matches:result.matches.length,review:result.review.filter(function(x){return !x.resolved}).length,
  exact:counts['مطابق تماماً']||0,renamed:counts['مطابق باختلاف الاسم']||0,aggregate:counts['مطابق إجمالاً']||0,
  difference:counts['فرق في الرصيد']||0,zero:counts['رصيد صفري لم يرحل']||0,oldOnly:counts['لم يرحل']||0,newOnly:counts['في الجديد فقط']||0};
};
O.export=function(result,controls,names){
 var un=O.unmatched(result),pairs=result.matches,all=[];
 pairs.forEach(function(p){
  var o=p.old,n=p.fresh,ol=sumNet(o),nl=sumNet(n),base=o[0]||n[0]||{};
  all.push([base.category||'',n.map(function(x){return x.region}).filter(Boolean).filter(function(x,i,a){return a.indexOf(x)===i}).join(' + ')||'لم يرحل',base.currency||'',
   o.map(function(x){return x.code}).join(' + '),o.map(function(x){return x.name}).join(' + '),
   o.reduce(function(s,x){return s+x.debit},0)/100,o.reduce(function(s,x){return s+x.credit},0)/100,
   n.map(function(x){return x.code}).join(' + '),n.map(function(x){return x.name}).join(' + '),
   n.reduce(function(s,x){return s+x.debit},0)/100,n.reduce(function(s,x){return s+x.credit},0)/100,
   (ol-nl)/100,p.status,p.kind,p.note]);
 });
 var reviewRows=[];
 result.review.filter(function(x){return !x.resolved}).forEach(function(x){x.candidates.forEach(function(n){reviewRows.push([x.id,x.old[0].code,x.old[0].name,x.old[0].currency,x.old[0].net/100,n.region,n.code,n.name,n.net/100,x.reason])})});
 var controlRows=(controls||[]).map(function(x){return[x.source,x.region||'',x.sheet||'',x.code,x.name,x.currency,x.mainNet/100,x.detailNet/100,x.difference/100,x.note]});
 var wb=g.XLSX.utils.book_new();
 function sheet(name,rows,widths){
  var ws=g.XLSX.utils.aoa_to_sheet(rows);ws['!cols']=(widths||[]).map(function(w){return{wch:w}});
  ws['!views']=[{rightToLeft:true}];g.XLSX.utils.book_append_sheet(wb,ws,name);
 }
 var s=O.summary(result),dash=[
  ['تقرير مطابقة الأرصدة الافتتاحية'],
  ['عدد حسابات النظام القديم',s.oldCount],['عدد حسابات النظام الجديد',s.newCount],
  ['مطابق تماماً',s.exact],['مطابق باختلاف الاسم',s.renamed],['مطابق إجمالاً',s.aggregate],
  ['فرق في الرصيد',s.difference],['رصيد صفري لم يرحل',s.zero],['لم يرحل',s.oldOnly],['في الجديد فقط',s.newOnly],
  ['مرشحات تنتظر المراجعة',s.review],['تاريخ التقرير',new Date().toISOString().slice(0,10)]
 ];
 sheet('لوحة المعلومات',dash,[38,24]);
 sheet('الخلاصة',[['الفئة','الإقليم','العملة','رقم القديم','اسم القديم','مدين القديم','دائن القديم','رقم الجديد','اسم الجديد','مدين الجديد','دائن الجديد','صافي الفارق','الحالة','نوع المطابقة','ملاحظة']].concat(all),[26,18,12,18,42,16,16,18,42,16,16,16,22,20,52]);
 var diff=all.filter(function(r){return r[12]==='فرق في الرصيد'||r[12]==='لم يرحل'||r[12]==='في الجديد فقط'});
 sheet('الفوارق',[['الفئة','الإقليم','العملة','اسم الحساب','صافي القديم','صافي الجديد','الفارق','الحالة','ملاحظة']].concat(diff.map(function(r){return[r[0],r[1],r[2],r[4]||r[8],r[5]-r[6],r[9]-r[10],r[11],r[12],r[14]]})),[26,18,12,42,16,16,16,22,52]);
 sheet('مطابقة الرقابية',[['المصدر','الإقليم','الورقة','رقم الحساب','اسم الحساب','العملة','صافي الرقابي','مجموع التفصيلي','الفارق','البيان']].concat(controlRows),[22,16,28,22,38,12,18,18,16,52]);
 sheet('مرشحات للمراجعة',[['رقم المرشح','رقم القديم','اسم القديم','العملة','رصيد القديم','الإقليم','رقم الجديد','اسم الجديد','رصيد الجديد','سبب المراجعة']].concat(reviewRows),[12,18,38,12,16,18,18,38,16,56]);
 sheet('النظام القديم',[['الفئة','رقم الحساب','اسم الحساب','العملة','مدين','دائن','صافي الرصيد','الورقة','الصف']].concat(result.old.map(function(x){return[x.category,x.code,x.name,x.currency,x.debit/100,x.credit/100,x.net/100,x.sheet,x.row]})),[26,18,42,12,16,16,16,28,10]);
 sheet('النظام الجديد',[['الإقليم','الفئة','رقم الحساب','اسم الحساب','العملة','مدين','دائن','صافي الرصيد','الورقة','الصف']].concat(result.fresh.map(function(x){return[x.region,x.category,x.code,x.name,x.currency,x.debit/100,x.credit/100,x.net/100,x.sheet,x.row]})),[18,26,18,42,12,16,16,16,28,10]);
 var uRows=[['المصدر','رقم الحساب','اسم الحساب','العملة','صافي الرصيد','الورقة','الصف']];
 un.old.forEach(function(x){uRows.push(['قديم',x.code,x.name,x.currency,x.net/100,x.sheet,x.row])});
 un.fresh.forEach(function(x){uRows.push(['جديد — '+x.region,x.code,x.name,x.currency,x.net/100,x.sheet,x.row])});
 sheet('غير المقابل',uRows,[22,18,42,12,16,28,10]);
 try{g.XLSX.writeFile(wb,'تقرير_مطابقة_الأرصدة.xlsx')}catch(e){throw new Error('تعذر إنشاء ملف Excel: '+e.message)}
};
g.OR=O;
if(typeof module!=='undefined'&&module.exports)module.exports=O;
})(typeof window!=='undefined'?window:globalThis);
