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
 '$':'USD','$$':'USD','USD':'USD','US$':'USD','دولار':'USD','دولار امريكي':'USD',
 '$-OLD':'USD-OLD','$$-OLD':'USD-OLD','USN':'USD-OLD','USD-OLD':'USD-OLD',
 'USD OLD':'USD-OLD','USD_OLD':'USD-OLD','دولار قديم':'USD-OLD',
 'درهم':'AED','درهم اماراتي':'AED','AED':'AED','رس':'SAR','ر.س':'SAR','SAR':'SAR','ريال سعودي':'SAR',
 'ري':'YER','ر.ي':'YER','YER':'YER','ريال يمني':'YER','رع':'OMR','ر.ع':'OMR','OMR':'OMR','ريال عماني':'OMR',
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
 var raw=String(v==null?'':v).trim().toUpperCase();
 if(CURRENCY[raw])return CURRENCY[raw];
 var s=O.norm(v).replace(/\s/g,'').toUpperCase();
 if(!s)return'';
 if(CURRENCY[s])return CURRENCY[s];
 if(/دولار.*قديم|قديم.*دولار|USD.?OLD|USN/.test(raw))return'USD-OLD';
 if(/دولار|\$/.test(s))return'USD';
 if(/درهم/.test(s))return'AED';
 if(/ريال.*يمن|يمني|^ري$/.test(s))return'YER';
 if(/ريال.*سعود|سعودي|^رس$/.test(s))return'SAR';
 if(/ريال.*عمان|عماني|^رع$/.test(s))return'OMR';
 return raw.replace(/\s+/g,' ').trim();
};
var KNOWN_CURRENCY={USD:1,'USD-OLD':1,AED:1,SAR:1,YER:1,OMR:1,EUR:1};
O.isKnownCurrency=function(v){return !!KNOWN_CURRENCY[O.currency(v)]};
O.parseCents=function(v){
 if(v==null||v==='')return{value:0,raw:0,valid:true,empty:true};
 if(typeof v==='number')return isFinite(v)?{value:Math.round(Math.abs(v)*100+1e-7)*(v<0?-1:1),raw:v,valid:true,empty:false}:{value:0,raw:0,valid:false,empty:false};
 var s=digits(v).replace(/[\u066B]/g,'.').replace(/[\u066C]/g,',')
  .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').trim();
 if(!s||/^[-—–]$/.test(s))return{value:0,raw:0,valid:true,empty:true};
 var neg=false,wrapped=/^\(.*\)$/.test(s);
 if((s.indexOf('(')>=0||s.indexOf(')')>=0)&&!wrapped)return{value:0,raw:0,valid:false,empty:false};
 if(wrapped){neg=true;s=s.slice(1,-1).trim()}
 var lead=/^[+\-−]/.test(s),trail=/[+\-−]$/.test(s);
 if(lead&&trail)return{value:0,raw:0,valid:false,empty:false};
 if(lead||trail){
  var sign=lead?s.charAt(0):s.charAt(s.length-1);
  if(sign==='-'||sign==='−')neg=!neg;
  s=lead?s.slice(1):s.slice(0,-1);
 }
 s=s.replace(/(?:USD-OLD|USD|USN|AED|SAR|YER|OMR|EUR|دولار(?:\s*امريكي)?(?:\s*قديم)?|درهم(?:\s*اماراتي)?|ريال(?:\s*(?:يمني|سعودي|عماني))?|ر\.ي|ر\.س|ر\.ع)/gi,'');
 s=s.replace(/[$€£]/g,'').replace(/[\s\u00a0'’]/g,'');
 if(!s||!/^[0-9.,]+$/.test(s))return{value:0,raw:0,valid:false,empty:false};
 if(s.indexOf('.')>=0&&s.indexOf(',')>=0){
  if(/^\d{1,3}(?:\.\d{3})+,\d+$/.test(s))s=s.replace(/\./g,'').replace(',','.');
  else if(/^\d{1,3}(?:,\d{3})+\.\d+$/.test(s))s=s.replace(/,/g,'');
  else return{value:0,raw:0,valid:false,empty:false};
 }else if(s.indexOf(',')>=0){
  if(/^\d{1,3}(?:,\d{3})+$/.test(s))s=s.replace(/,/g,'');
  else if(/^\d+,\d+$/.test(s))s=s.replace(',','.');
  else return{value:0,raw:0,valid:false,empty:false};
 }else if(s.indexOf('.')>=0){
  if(/^\d{1,3}(?:\.\d{3}){2,}$/.test(s))s=s.replace(/\./g,'');
  else if(!/^\d+(?:\.\d+)?$/.test(s))return{value:0,raw:0,valid:false,empty:false};
 }else if(!/^\d+$/.test(s))return{value:0,raw:0,valid:false,empty:false};
 var n=Number(s);
 if(!isFinite(n))return{value:0,raw:0,valid:false,empty:false};
 return{value:Math.round(Math.abs(n)*100+1e-7)*(neg?-1:1),raw:n*(neg?-1:1),valid:true,empty:false};
};
O.cents=function(v){return O.parseCents(v).value;};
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
O.lastNameCompatible=function(a,b){
 var x=O.core(a),y=O.core(b);
 if(x.length<2||y.length<2)return true;
 var lx=x[x.length-1],ly=y[y.length-1];
 if(lx===ly||O.levRatio(lx,ly)>=.72)return true;
 if(x.indexOf(ly)>=0||y.indexOf(lx)>=0)return true;
 for(var i=Math.max(0,x.length-2);i<x.length;i++){
  for(var j=Math.max(0,y.length-2);j<y.length;j++){
   if(x[i]===y[j]&&x[i].length>=4)return true;
  }
 }
 return false;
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
 if(/دائن|داين|credit|\bcr\b/.test(s))return'credit';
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
function rawMoney(ws,row,roles,side,warnings,workbookName,sheetName){
 var c=roles[side];
 if(c==null)return{value:0,valid:true};
 var parsed=O.parseCents(getCell(ws,row,c));
 if(!parsed.valid)warnings.push({file:workbookName,sheet:sheetName,row:row+1,reason:'مبلغ غير مقروء في عمود '+(side==='debit'?'مدين':'دائن')+'؛ لم يدخل في المطابقة الآلية.'});
 return parsed;
}
function sheetRecords(ws,sheetName,workbookName,role,region,warnings){
 var info=detectSheet(ws);if(!info)return{main:[],detail:[],ignored:true};
 var roles=info.roles,hasAnalytic=role==='new'&&roles.analyticCode!=null&&roles.analyticName!=null;
 var codeCol=hasAnalytic?roles.analyticCode:(roles.glCode!=null?roles.glCode:roles.code);
 var nameCol=hasAnalytic?roles.analyticName:roles.name;
 if(codeCol==null||nameCol==null){warnings.push({file:workbookName,sheet:sheetName,reason:'تعذر تحديد رقم الحساب أو اسم الحساب'});return{main:[],detail:[],ignored:true}}
 var out=[],r,range=info.range;
 for(r=info.row+1;r<=range.e.r;r++){
  var name=String(getCell(ws,r,nameCol)==null?'':getCell(ws,r,nameCol)).trim();
  var code=getCodeCell(ws,r,codeCol);
  /* Match the Python v6 loader fallback for rows without an analytical value. */
  if(hasAnalytic&&!code&&roles.glCode!=null)code=getCodeCell(ws,r,roles.glCode);
  if(hasAnalytic&&!name&&roles.name!=null)name=String(getCell(ws,r,roles.name)||'').trim();
  if(!code&&!name)continue;
  if(!name||!code){warnings.push({file:workbookName,sheet:sheetName,row:r+1,reason:'صف ناقص: رقم الحساب أو الاسم غير موجود'});continue}
  var normalizedName=O.norm(name);
  if(['الاجمالي','المجموع','اجمالي','total','subtotal','الاجمالي العام'].indexOf(normalizedName)>=0)continue;
  var currencyValue=roles.currency!=null?getCell(ws,r,roles.currency):'';
  if(currencyValue==null||String(currencyValue).trim()==='')continue;
  var dr=rawMoney(ws,r,roles,'debit',warnings,workbookName,sheetName);
  var cr=rawMoney(ws,r,roles,'credit',warnings,workbookName,sheetName);
  var debit=dr.value,credit=cr.value,net=0,amountValid=dr.valid&&cr.valid;
  var debitRaw=dr.raw===undefined?debit/100:dr.raw;
  var creditRaw=cr.raw===undefined?credit/100:cr.raw;
  var netRaw=0;
  if(roles.debit!=null||roles.credit!=null){
   netRaw=debitRaw-creditRaw;
   net=O.parseCents(netRaw).value;
  }else if(roles.net!=null||roles.balance!=null){
   var netCol=roles.net!=null?roles.net:roles.balance,netParsed=O.parseCents(getCell(ws,r,netCol));
   if(!netParsed.valid){
    amountValid=false;
    warnings.push({file:workbookName,sheet:sheetName,row:r+1,reason:'صافي الرصيد أو الرصيد غير مقروء؛ لم يدخل في المطابقة الآلية.'});
   }
   net=netParsed.value;netRaw=netParsed.raw===undefined?net/100:netParsed.raw;
   debit=Math.max(net,0);credit=Math.max(-net,0);
   debitRaw=Math.max(netRaw,0);creditRaw=Math.max(-netRaw,0);
  }else if(roles.amount!=null){
   var amountParsed=O.parseCents(getCell(ws,r,roles.amount));
   amountValid=false;
   warnings.push({file:workbookName,sheet:sheetName,row:r+1,reason:amountParsed.valid?'عمود المبلغ لا يحدد هل القيمة مدين أم دائن؛ لم يدخل في المطابقة الآلية.':'مبلغ غير مقروء؛ لم يدخل في المطابقة الآلية.'});
   net=amountParsed.value;netRaw=amountParsed.raw===undefined?net/100:amountParsed.raw;
   debit=Math.max(net,0);credit=Math.max(-net,0);
   debitRaw=Math.max(netRaw,0);creditRaw=Math.max(-netRaw,0);
  }
  var currencyRaw=currencyValue;
  var ccy=O.currency(currencyRaw),currencyKnown=!!ccy&&O.isKnownCurrency(currencyRaw);
  if(!ccy)warnings.push({file:workbookName,sheet:sheetName,row:r+1,reason:'العملة غير محددة؛ لم يدخل الحساب في المطابقة الآلية.'});
  else if(!currencyKnown)warnings.push({file:workbookName,sheet:sheetName,row:r+1,reason:'رمز العملة غير معروف ('+ccy+')؛ راجعه قبل المطابقة.'});
  var rec={
   id:0,side:role,region:region||'',source:workbookName,sheet:sheetName,row:r+1,
   category:O.category(sheetName),code:code,name:name,currency:ccy,
   debit:debit,credit:credit,net:net,debitRaw:debitRaw,creditRaw:creditRaw,netRaw:netRaw,
   amountValid:amountValid,currencyKnown:currencyKnown,
   glCode:roles.glCode!=null?getCodeCell(ws,r,roles.glCode):code,
   glName:roles.name!=null?String(getCell(ws,r,roles.name)||'').trim():name,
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
  allDetail.forEach(function(r){
   var k=normKey(r.glCode,r.currency),sum=detailSums[k]||(detailSums[k]={debit:0,credit:0,net:0,valid:true});
   detailKeys[k]=true;sum.debit+=r.debit;sum.credit+=r.credit;sum.net+=r.net;sum.valid=sum.valid&&r.amountValid!==false;
  });
  allMain.forEach(function(r){
   var k=normKey(r.code,r.currency),sum=detailSums[k];
   if(detailKeys[k]){
    sum=sum||{debit:0,credit:0,net:0,valid:true};
    controls.push({
     source:r.source,region:r.region,sheet:r.sheet,code:r.code,name:r.name,currency:r.currency,
     mainDebit:r.debit,mainCredit:r.credit,detailDebit:sum.debit,detailCredit:sum.credit,
     debitDifference:r.debit-sum.debit,creditDifference:r.credit-sum.credit,
     mainNet:r.net,detailNet:sum.net,difference:r.net-sum.net,
     amountValid:r.amountValid!==false&&sum.valid,
     note:'حساب رقابي مستبعد من المطابقة التفصيلية لمنع الازدواجية'
    });
   }
  });
  /* Python v6 ordering: independent main-ledger accounts first, then analytical detail rows. */
  var independentMain=[];
  allMain.forEach(function(r){if(!detailKeys[normKey(r.code,r.currency)])independentMain.push(r)});
  allDetail=independentMain.concat(allDetail);
  allMain=[];
 }else{
  var detailsByCatCur={};
  var oldDetailRecords=allDetail.concat(allMain.filter(function(r){return r.category!=='الصناديق والبنوك والمخازن'}));
  oldDetailRecords.forEach(function(r){
   var k=r.category+'|'+r.currency,sum=detailsByCatCur[k]||(detailsByCatCur[k]={debit:0,credit:0,net:0,valid:true});
   sum.debit+=r.debit;sum.credit+=r.credit;sum.net+=r.net;sum.valid=sum.valid&&r.amountValid!==false;
  });
  var controlGroups={};
  allMain.forEach(function(r){
   var found=null;
   for(var i=0;i<OLD_CONTROL.length;i++)if(r.code.indexOf(OLD_CONTROL[i].p)===0){found=OLD_CONTROL[i];break}
   if(!found){allDetail.push(r);return}
   var key=found.c+'|'+r.currency;
   if(!controlGroups[key])controlGroups[key]={cat:found.c,currency:r.currency,items:[],debit:0,credit:0,net:0,valid:true};
   controlGroups[key].items.push(r);controlGroups[key].debit+=r.debit;controlGroups[key].credit+=r.credit;
   controlGroups[key].net+=r.net;controlGroups[key].valid=controlGroups[key].valid&&r.amountValid!==false;
  });
  Object.keys(controlGroups).forEach(function(k){
   var grp=controlGroups[k],detail=detailsByCatCur[k]||{debit:0,credit:0,net:0,valid:true};
   controls.push({
    source:name,region:'النظام القديم',sheet:'الصناديق والبنوك والذمم',
    code:grp.items.map(function(x){return x.code}).join('، '),name:'حسابات رقابية — '+grp.cat,currency:grp.currency,
    mainDebit:grp.debit,mainCredit:grp.credit,detailDebit:detail.debit,detailCredit:detail.credit,
    debitDifference:grp.debit-detail.debit,creditDifference:grp.credit-detail.credit,
    mainNet:grp.net,detailNet:detail.net,difference:grp.net-detail.net,
    amountValid:grp.valid&&detail.valid,
    note:'استُبعد من المطابقة التفصيلية لمنع ازدواجية الحسابات الرقابية'
   });
  });
 }
 var records=allDetail;
 records.forEach(function(r,i){r.id=(role==='old'?'O':'N')+i});
 return{records:records,controls:controls,warnings:warnings,skipped:skipped,sheets:sheetNames.length};
};
function setIds(a,prefix){a.forEach(function(r,i){r.id=prefix+i})}
function sameCurrency(a,b){return a.currency===b.currency}
function isPersonCategory(cat){return cat==='سلف وعهد الموظفين'||cat==='العملاء'}
function personNameCompatible(a,b){
 if(!isPersonCategory(a.category)&&!isPersonCategory(b.category))return true;
 return O.firstNameCompatible(a.name,b.name)&&O.lastNameCompatible(a.name,b.name);
}
function sumNet(a){return a.reduce(function(s,r){return s+r.net},0)}
function balanceTotals(a){
 return{debit:a.reduce(function(s,r){return s+r.debit},0),credit:a.reduce(function(s,r){return s+r.credit},0)};
}
function sameSides(a,b){return a.debit===b.debit&&a.credit===b.credit}
function sidesWithin(a,b,tol){return Math.abs(a.debit-b.debit)<=tol&&Math.abs(a.credit-b.credit)<=tol}
function isZeroOpening(r){return r.debit===0&&r.credit===0&&r.net===0}
function makePair(oldList,newList,status,note,kind,confidence){
 return{old:oldList.slice(),fresh:newList.slice(),status:status,note:note||'',kind:kind||'one-to-one',confidence:confidence||'عالية',manual:false};
}
function combinations(pool,k,target,tol){
 var count=0,found=null,chosen=[];
 function walk(from,left,totalDebit,totalCredit){
  if(found||count>50000)return;
  count++;
  if(left===0){
   if(Math.abs(totalDebit-target.debit)<=tol&&Math.abs(totalCredit-target.credit)<=tol)found=chosen.slice();
   return;
  }
  for(var i=from;i<=pool.length-left;i++){
   chosen.push(pool[i]);walk(i+1,left-1,totalDebit+pool[i].debit,totalCredit+pool[i].credit);
   chosen.pop();if(found)return;
  }
 }
 walk(0,k,0,0);return found;
}
/* Give IDs a single namespace across the old ledger and every selected region file. */
O.assignUniqueIds=function(oldRecords,newRecords){
 (oldRecords||[]).forEach(function(record,index){record.id='O'+index});
 (newRecords||[]).forEach(function(record,index){record.id='N'+index});
 return{old:oldRecords||[],fresh:newRecords||[]};
};
O.match=function(oldRecords,newRecords,options){
 options=options||{};
 var old=oldRecords.map(function(r){return Object.assign({},r)}),fresh=newRecords.map(function(r){return Object.assign({},r)});
 setIds(old,'O');setIds(fresh,'N');
 var usedO={},usedN={},pendingO={},pendingN={},matches=[],review=[],learned={};
 function eligible(r){return r.amountValid!==false&&r.currencyKnown!==false&&!!r.currency}
 function availableO(r){return eligible(r)&&!usedO[r.id]&&!pendingO[r.id]}
 function availableN(r){return eligible(r)&&!usedN[r.id]&&!pendingN[r.id]}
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
 /* تجميع السلف المجزأة أولاً حتى لا تُستهلك إحدى القطع كمطابقة مستقلة قبل تجميعها. */
 var splitAdvanceIds={},splitAdvanceGroups={};
 fresh.forEach(function(n){
  if(!eligible(n)||n.category!=='سلف وعهد الموظفين'||!n.code)return;
  var key=[n.region,n.code,n.currency].join('|');
  (splitAdvanceGroups[key]||(splitAdvanceGroups[key]=[])).push(n);
 });
 Object.keys(splitAdvanceGroups).forEach(function(k){
  var group=splitAdvanceGroups[k];
  if(group.length<2)return;
  var first=group[0];
  var samePerson=group.every(function(n){
   return personNameCompatible(first,n)&&O.nameScore(first.name,n.name)>=.78;
  });
  if(samePerson)group.forEach(function(n){splitAdvanceIds[n.id]=true});
 });
 function oneToOne(oldItem,items,label,why){
  var exact=items.filter(function(n){return sameSides(oldItem,n)});
  if(exact.length===1){add([oldItem],[exact[0]],label,why,'one-to-one','عالية');return true}
  if(exact.length>1){queue(oldItem,exact,'تعدد المرشحين المتطابقين في المدين والدائن؛ يجب اختيار الحساب الصحيح يدوياً.');return true}
  if(items.length===1){
   add([oldItem],[items[0]],'فرق في الرصيد',why+' — صافي الرصيد متساوٍ لكن توزيع المدين والدائن مختلف.','side-difference','مراجعة');
   return true;
  }
  if(items.length>1){queue(oldItem,items,'أكثر من مرشح يحمل شروط '+why+'؛ يجب اختيار الحساب الصحيح يدوياً.');return true}
  return false;
 }
 /* تصنيف الأرصدة الصفرية يتم بعد البحث عن الحساب المقابل. */
 /* المرحلة 1: الاسم المطابق والرصيد المطابق، الفئة نفسها أولاً ثم إعادة التصنيف */
 [true,false].forEach(function(sameCat){
  old.forEach(function(o){
   if(!availableO(o))return;
   var c=candidates(o,function(a,b){return !splitAdvanceIds[b.id]&&a.net===b.net&&O.norm(a.name)===O.norm(b.name)&&(!sameCat||a.category===b.category)});
   if(c.length)oneToOne(o,c,'مطابق تماماً',sameCat?'تطابق الاسم والعملة وصافي الرصيد.':'تطابق تام مع إعادة تصنيف من '+o.category+' إلى '+c[0].category);
  });
 });
 /* المرحلة 2: تطابق الجوهر الاسمي والرصيد */
 [true,false].forEach(function(sameCat){
  old.forEach(function(o){
   if(!availableO(o))return;
   var core=O.core(o.name).join(' ');
   if(!core)return;
   var c=candidates(o,function(a,b){return !splitAdvanceIds[b.id]&&a.net===b.net&&O.core(b.name).join(' ')===core&&(!sameCat||a.category===b.category)&&personNameCompatible(a,b)});
   if(c.length)oneToOne(o,c,'مطابق باختلاف الاسم',sameCat?'تطابق الجوهر الاسمي وصافي الرصيد.':'تطابق الجوهر مع إعادة تصنيف حساب.');
  });
 });
 /* المرحلة 3: تجميع السلف/العهد المجزأة للموظف الواحد */
 var empGroups={};
 fresh.forEach(function(n){
  if(!availableN(n)||!splitAdvanceIds[n.id]||n.category!=='سلف وعهد الموظفين'||!n.code)return;
  var key=[n.region,n.code,n.currency].join('|');
  (empGroups[key]||(empGroups[key]=[])).push(n);
 });
 Object.keys(empGroups).forEach(function(k){
  var group=empGroups[k];if(group.length<2)return;
  var name=group[0].name,total=balanceTotals(group);
  var c=old.filter(function(o){
   return availableO(o)&&o.category==='سلف وعهد الموظفين'&&sameCurrency(o,group[0])&&
    sidesWithin({debit:o.debit,credit:o.credit},total,100)&&O.nameScore(o.name,name)>=.6&&personNameCompatible(o,group[0]);
  });
  if(c.length===1){
   var exactGroup=sidesWithin(balanceTotals([c[0]]),total,0);
   add(c,group,exactGroup?'مطابق إجمالاً':'فرق في الرصيد',
    'مجموع '+group.length+' أسطر للموظف (سلفة مؤقتة + دائمة) مقابل حساب واحد في القديم.'+
    (exactGroup?'':' مع اختلاف في توزيع أو قيمة المدين والدائن.'),
    'group',exactGroup?'عالية':'مراجعة');
  }else if(c.length>1)queue(c[0],group,'توجد أكثر من ذمة قديمة محتملة لمجموعة السلف المجزأة؛ يلزم التحقق.');
 });
 /* عكس الإشارة لمجموعة سلف: لا نربط تلقائياً إلا عند انعكاس مجموع المدين والدائن فعلياً
    وتوافق هوية الموظف، ومع وجود مرشح قديم واحد فقط. */
 Object.keys(empGroups).forEach(function(k){
  var group=empGroups[k];
  if(group.length<2||!group.every(availableN))return;
  var total=balanceTotals(group),groupName=group[0].name;
  var candidatesOld=old.filter(function(o){
   if(!availableO(o)||o.category!=='سلف وعهد الموظفين'||!sameCurrency(o,group[0]))return false;
   if(!group.every(function(n){return personNameCompatible(o,n)}))return false;
   return Math.abs(o.debit-total.credit)<=5&&Math.abs(o.credit-total.debit)<=5&&
    O.nameScore(o.name,groupName)>=.68;
  });
  if(candidatesOld.length===1){
   add([candidatesOld[0]],group,'فرق في الرصيد',
    'عكس إشارة المدين والدائن لمجموع '+group.length+' أسطر سلف؛ تم ربطه للمراجعة وليس كمطابقة سليمة.',
    'reverse-group','مراجعة');
  }
 });
 /* المرحلة 4ب: إعادة استخدام الربط المتعلم لرقم الحساب مع التحقق من العملة والرصيد */
 old.forEach(function(o){
  if(!availableO(o))return;
  var hits=fresh.filter(function(n){return availableN(n)&&n.currency===o.currency&&n.net===o.net&&sameSides(o,n)&&learned[o.code+'|'+n.region+'|'+n.code]});
  if(hits.length===1)add([o],hits,'مطابق باختلاف الاسم','رقم الحساب المقابل سبق التحقق منه في ربط سابق بالإقليم، والعملة والرصيد متطابقان.','learned-code','عالية');
  else if(hits.length>1)queue(o,hits,'تعدد الحسابات المرتبطة برقم الحساب في عملات أخرى.');
 });
 /* المرحلة 4: تشابه الاسم مع تطابق الرصيد */
 old.forEach(function(o){
  if(!availableO(o))return;
  var threshold=Math.abs(o.net)>=10000?.50:.65;
  var c=candidates(o,function(a,b){
   if(Math.abs(a.net-b.net)>1)return false;
   if(!personNameCompatible(a,b))return false;
   return O.nameScore(a.name,b.name)>=threshold;
  }).map(function(n){
   return{r:n,s:O.nameScore(o.name,n.name)+(o.category===n.category?.04:0)+(sameSides(o,n)?.08:0)};
  }).sort(function(a,b){return b.s-a.s});
  if(c.length===1){
   var sideOk=sameSides(o,c[0].r);
   add([o],[c[0].r],sideOk?'مطابق باختلاف الاسم':'فرق في الرصيد',
    'تطابق اسمي بدرجة مرتفعة ('+Math.round(c[0].s*100)+'%).'+(sideOk?'':' صافي الرصيد متساوٍ أو قريب لكن توزيع المدين والدائن مختلف.'),
    sideOk?'fuzzy':'side-difference',sideOk?'مرتفعة':'مراجعة');
  }else if(c.length>1){
   if(c[0].s-c[1].s>=.1){
    var sideOk=sameSides(o,c[0].r);
    add([o],[c[0].r],sideOk?'مطابق باختلاف الاسم':'فرق في الرصيد',
     'تطابق مع أفضل مرشح اسمي واضح ('+Math.round(c[0].s*100)+'%).'+(sideOk?'':' يوجد اختلاف في طرفي المدين والدائن.'),
     sideOk?'fuzzy':'side-difference',sideOk?'مرتفعة':'مراجعة');
   }else queue(o,c.slice(0,5).map(function(x){return x.r}),'تشابه الرصيد والاسم جيد، لكن توجد مرشحات متقاربة؛ يلزم اعتماد يدوي.');
  }
 });
 /* المرحلة 5: المطابقة متعددة الأطراف بالاسم والعملة وصافي مجموع الأرصدة */
 old.forEach(function(o){
  if(!availableO(o))return;
  var pool=fresh.filter(function(n){return availableN(n)&&sameCurrency(o,n)&&personNameCompatible(o,n)&&O.nameScore(o.name,n.name)>=.68});
  if(pool.length<2||pool.length>10)return;
  for(var k=2;k<=Math.min(6,pool.length);k++){
   var group=combinations(pool,k,{debit:o.debit,credit:o.credit},0);
   if(group){add([o],group,'مطابق إجمالاً','مجموع '+k+' حسابات في الجديد يساوي المدين والدائن للحساب الواحد في القديم.','many-to-one','متوسطة');break}
  }
 });
 fresh.forEach(function(n){
  if(!availableN(n))return;
  var pool=old.filter(function(o){return availableO(o)&&sameCurrency(o,n)&&personNameCompatible(o,n)&&O.nameScore(o.name,n.name)>=.68});
  if(pool.length<2||pool.length>10)return;
  for(var k=2;k<=Math.min(6,pool.length);k++){
   var group=combinations(pool,k,{debit:n.debit,credit:n.credit},0);
   if(group){add(group,[n],'مطابق إجمالاً','مجموع '+k+' حسابات في القديم يساوي المدين والدائن للحساب الواحد في الجديد.','one-to-many','متوسطة');break}
  }
 });
 /* المرحلة 6: كشف عكس الإشارة */
 old.forEach(function(o){
  if(!availableO(o)||Math.abs(o.net)<100)return;
  var c=candidates(o,function(a,b){return Math.abs(a.net+b.net)<=5&&O.nameScore(a.name,b.name)>=.68&&personNameCompatible(a,b)});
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
   if(!personNameCompatible(o,n))return false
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
 old.forEach(function(o){
  if(!usedO[o.id]&&!pendingO[o.id]){
   var zero=isZeroOpening(o);
   rows.push(makePair([o],[],zero?'رصيد صفري لم يرحل':'لم يرحل',
    zero?'رصيد مدين ودائن يساوي صفراً، ولم يظهر حساب مقابل مطابق.':'رصيد النظام القديم لم يظهر له مقابل في النظام الجديد.',
    zero?'zero':'old-only','—'));
  }
 });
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
 var oldTotals=balanceTotals(oldList),exact=oldTotals.debit===candidate.debit&&oldTotals.credit===candidate.credit;
 result.matches.push(makePair(oldList,[candidate],exact?'مطابق باختلاف الاسم':'فرق في الرصيد',
  'اعتماد يدوي بعد مراجعة المرشح.'+(exact?'':' مع اختلاف في طرفي المدين والدائن.'),'manual',exact?'اعتماد المستخدم':'مراجعة بعد الاعتماد'));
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

O.addDashboardDropdownNames=function(workbook,ranges){
 if(!workbook||!workbook.definedNames||typeof workbook.definedNames.add!=='function')return false;
 Object.keys(ranges||{}).forEach(function(name){
  workbook.definedNames.add(ranges[name],name);
 });
 return true;
};
O.auditCoverage=function(result){
 result=result||{};
 var oldIds={},newIds={},seenOld={},seenNew={},duplicateOld=[],duplicateNew=[];
 (result.old||[]).forEach(function(r){oldIds[r.id]=true});
 (result.fresh||[]).forEach(function(r){newIds[r.id]=true});
 (result.matches||[]).forEach(function(p){
  (p.old||[]).forEach(function(r){
   if(seenOld[r.id])duplicateOld.push(r.id);
   seenOld[r.id]=true;
  });
  (p.fresh||[]).forEach(function(r){
   if(seenNew[r.id])duplicateNew.push(r.id);
   seenNew[r.id]=true;
  });
 });
 var pendingOld=Object.keys(result.pendingOld||{}),pendingNew=Object.keys(result.pendingNew||{});
 var unmatched=O.unmatched?O.unmatched(result):{old:[],fresh:[]};
 var accountedOld={},accountedNew={};
 Object.keys(seenOld).forEach(function(id){accountedOld[id]=true});
 Object.keys(seenNew).forEach(function(id){accountedNew[id]=true});
 pendingOld.forEach(function(id){accountedOld[id]=true});
 pendingNew.forEach(function(id){accountedNew[id]=true});
 (unmatched.old||[]).forEach(function(r){accountedOld[r.id]=true});
 (unmatched.fresh||[]).forEach(function(r){accountedNew[r.id]=true});
 var missingOld=Object.keys(oldIds).filter(function(id){return !accountedOld[id]});
 var missingNew=Object.keys(newIds).filter(function(id){return !accountedNew[id]});
 var extraOld=Object.keys(seenOld).filter(function(id){return !oldIds[id]}).concat(pendingOld.filter(function(id){return !oldIds[id]}));
 var extraNew=Object.keys(seenNew).filter(function(id){return !newIds[id]}).concat(pendingNew.filter(function(id){return !newIds[id]}));
 var ok=!duplicateOld.length&&!duplicateNew.length&&!missingOld.length&&!missingNew.length&&!extraOld.length&&!extraNew.length;
 return{
  ok:ok,oldTotal:Object.keys(oldIds).length,newTotal:Object.keys(newIds).length,
  oldAccounted:Object.keys(accountedOld).filter(function(id){return oldIds[id]}).length,
  newAccounted:Object.keys(accountedNew).filter(function(id){return newIds[id]}).length,
  pendingOld:pendingOld.length,pendingNew:pendingNew.length,
  duplicateOld:duplicateOld,duplicateNew:duplicateNew,
  missingOld:missingOld,missingNew:missingNew,extraOld:extraOld,extraNew:extraNew
 };
};
O.dashboardModel=function(result){
 var statuses=['مطابق تماماً','مطابق باختلاف الاسم','مطابق إجمالاً','رصيد صفري لم يرحل','فرق في الرصيد','لم يرحل','في الجديد فقط'];
 var categories={},regions={},currencies={},statusCounts={};
 function total(list,key){return list.reduce(function(sum,x){return sum+Number(x[key]||0)},0)}
 var rows=(result.matches||[]).map(function(p){
  var old=p.old||[],fresh=p.fresh||[],base=old[0]||fresh[0]||{};
  var regs=fresh.map(function(x){return x.region}).filter(Boolean).filter(function(x,i,a){return a.indexOf(x)===i});
  var row={
   category:base.category||'أخرى',region:regs.join(' + ')||'لم يرحل',currency:base.currency||'غير محددة',
   status:p.status,oldDebit:total(old,'debit')/100,oldCredit:total(old,'credit')/100,
   newDebit:total(fresh,'debit')/100,newCredit:total(fresh,'credit')/100,
   oldNet:sumNet(old)/100,newNet:sumNet(fresh)/100,
   difference:(sumNet(old)-sumNet(fresh))/100,
   oldCode:old.map(function(x){return x.code}).join(' + '),
   oldName:old.map(function(x){return x.name}).join(' + '),
   newCode:fresh.map(function(x){return x.code}).join(' + '),
   newName:fresh.map(function(x){return x.name}).join(' + '),note:p.note||'',kind:p.kind||''
  };
  categories[row.category]=true;regions[row.region]=true;currencies[row.currency]=true;
  statusCounts[row.status]=(statusCounts[row.status]||0)+1;
  return row;
 });
 (result.old||[]).concat(result.fresh||[]).forEach(function(r){
  if(r.category)categories[r.category]=true;
  if(r.currency)currencies[r.currency]=true;
 });
 (result.fresh||[]).forEach(function(r){if(r.region)regions[r.region]=true});
 (result.review||[]).filter(function(x){return !x.resolved}).forEach(function(item){
  (item.candidates||[]).forEach(function(n){if(n.region)regions[n.region]=true});
 });
 return{
  rows:rows,statuses:statuses,
  categories:Object.keys(categories).sort(),regions:Object.keys(regions).sort(),
  currencies:Object.keys(currencies).sort(),statusCounts:statusCounts,
  oldCount:(result.old||[]).length,newCount:(result.fresh||[]).length
 };
};
O.export=async function(result,controls,names){
 var model=O.dashboardModel(result),rows=model.rows,coverage=O.auditCoverage(result);
 if(!coverage.ok)throw new Error('توقف التصدير: فشل فحص تغطية السجلات أو اكتُشف تكرار/إسقاط في المطابقة. راجع نتائج المطابقة قبل التصدير.');
 var un=O.unmatched(result),controlList=controls||result.controls||[];
 var reviewRows=[];
 (result.review||[]).filter(function(x){return !x.resolved}).forEach(function(x){
  (x.candidates||[]).forEach(function(n){
   var o=(x.old||[])[0]||{};
   reviewRows.push([x.id,o.code||'',o.name||'',o.currency||'',(o.net||0)/100,n.region||'',n.code||'',n.name||'',(n.net||0)/100,x.reason||'']);
  });
 });
 var allRows=rows.map(function(r){
  return[r.category,r.region,r.currency,r.oldCode,r.oldName,r.oldDebit,r.oldCredit,
   r.newCode,r.newName,r.newDebit,r.newCredit,
   r.oldDebit-r.newDebit,r.oldCredit-r.newCredit,r.difference,r.status,r.kind,r.note];
 });
 var diffRows=allRows.filter(function(r){return r[14]==='فرق في الرصيد'||r[14]==='لم يرحل'||r[14]==='في الجديد فقط'});
 var controlRows=controlList.map(function(x){
  return[x.source||'',x.region||'',x.sheet||'',x.code||'',x.name||'',x.currency||'',
   (x.mainDebit||0)/100,(x.detailDebit||0)/100,(x.debitDifference||0)/100,
   (x.mainCredit||0)/100,(x.detailCredit||0)/100,(x.creditDifference||0)/100,
   (x.mainNet||0)/100,(x.detailNet||0)/100,(x.difference||0)/100,
   x.amountValid===false?'غير مكتملة':'مكتملة',x.note||''];
 });
 var oldRows=(result.old||[]).map(function(x){return[x.category,x.code,x.name,x.currency,x.debit/100,x.credit/100,x.net/100,x.sheet,x.row]});
 var newRows=(result.fresh||[]).map(function(x){return[x.region,x.category,x.code,x.name,x.currency,x.debit/100,x.credit/100,x.net/100,x.sheet,x.row]});
 var sourceRegions=[];(result.fresh||[]).forEach(function(x){if(x.region&&sourceRegions.indexOf(x.region)<0)sourceRegions.push(x.region)});sourceRegions.sort();
 function regionSheetName(region,used){
  var base=('اقليم '+String(region||'غير محدد')).replace(/[\\\/\?\*\[\]:]/g,' ').slice(0,31).trim()||'اقليم';
  var name=base,n=2;while(used[name]){var suffix=' '+n++;name=base.slice(0,31-suffix.length)+suffix}used[name]=true;return name;
 }
 var regionNameRegistry={},sourceRegionSheetNames=sourceRegions.map(function(region){return regionSheetName(region,regionNameRegistry)});
 var unmatchedRows=[];
 un.old.forEach(function(x){unmatchedRows.push(['قديم',x.category,x.code,x.name,x.currency,x.net/100,x.sheet,x.row])});
 un.fresh.forEach(function(x){unmatchedRows.push(['جديد — '+x.region,x.category,x.code,x.name,x.currency,x.net/100,x.sheet,x.row])});
 var warningRows=(result.warnings||[]).map(function(w){
  if(Array.isArray(w))return[w[0]||'',w[1]||'',w[2]||'',w[3]||''];
  return[w.file||'',w.sheet||'',w.row||'',w.reason||String(w)];
 });
 var currencyAudit={},allSource=[].concat(result.old||[],result.fresh||[]);
 allSource.forEach(function(r){
  var cur=r.currency||'غير محددة';
  if(!currencyAudit[cur])currencyAudit[cur]={
   oldCount:0,oldDebit:0,oldCredit:0,newCount:0,newDebit:0,newCredit:0,
   invalid:0,unknown:0
  };
  var x=currencyAudit[cur];
  if(r.amountValid===false)x.invalid++;
  if(r.currencyKnown===false)x.unknown++;
  var validAmounts=r.amountValid!==false&&r.currencyKnown!==false;
  if(r.id&&String(r.id).charAt(0)==='O'){
   x.oldCount++;
   if(validAmounts){x.oldDebit+=r.debit||0;x.oldCredit+=r.credit||0;}
  }else{
   x.newCount++;
   if(validAmounts){x.newDebit+=r.debit||0;x.newCredit+=r.credit||0;}
  }
 });
 var balanceAuditRows=Object.keys(currencyAudit).sort().map(function(cur){
  var x=currencyAudit[cur],oldNet=x.oldDebit-x.oldCredit,newNet=x.newDebit-x.newCredit;
  return[cur,x.oldCount,x.oldDebit/100,x.oldCredit/100,oldNet/100,
   x.newCount,x.newDebit/100,x.newCredit/100,newNet/100,
   (x.oldDebit-x.newDebit)/100,(x.oldCredit-x.newCredit)/100,(oldNet-newNet)/100,
   x.invalid,x.unknown];
 });
 var invalidAmounts=allSource.filter(function(x){return x.amountValid===false}).length;
 var unknownCurrencies=allSource.filter(function(x){return x.currencyKnown===false}).length;
 var qualityRows=[
  ['البند','القيمة','التوضيح'],
  ['سلامة تغطية السجلات',coverage.ok?'ناجح':'فشل','كل سجل قديم/جديد موجود مرة واحدة أو قيد المراجعة اليدوية.'],
  ['سجلات النظام القديم',coverage.oldTotal,'إجمالي السجلات التي قرأها المحرك.'],
  ['سجلات النظام الجديد',coverage.newTotal,'إجمالي السجلات التي قرأها المحرك.'],
  ['السجلات القديمة المحسوبة',coverage.oldAccounted,'تشمل المطابقات والحسابات غير المقابلة والمرشحات المعلقة.'],
  ['السجلات الجديدة المحسوبة',coverage.newAccounted,'تشمل المطابقات والحسابات غير المقابلة والمرشحات المعلقة.'],
  ['مرشحات قديمة معلقة',coverage.pendingOld,'لا تُعتمد آلياً قبل اختيار المستخدم.'],
  ['مرشحات جديدة معلقة',coverage.pendingNew,'مرشحات محجوزة للمراجعة اليدوية.'],
  ['مبالغ غير مقروءة',invalidAmounts,'تُستبعد من المطابقة الآلية ولا تُحوّل إلى صفر صحيح.'],
  ['عملات غير معروفة',unknownCurrencies,'تُستبعد من المطابقة الآلية حتى تصحيح العملة.'],
  ['ملاحظات القراءة والتجاوز',warningRows.length,'راجع ورقة ملاحظات القراءة قبل الاعتماد.'],
  ['فروقات الحسابات الرقابية',(controlList||[]).filter(function(x){return x.amountValid===false||x.debitDifference!==0||x.creditDifference!==0||x.difference!==0}).length,'تُعرض المدين والدائن والصافي كلٌ على حدة.']
 ];

 var currencies=model.currencies,categories=model.categories,regions=model.regions;
 var statusList=model.statuses;
 var countStatus=function(st){return rows.filter(function(r){return r.status===st}).length};
 async function makeExcelJS(){
  var wb=new g.ExcelJS.Workbook();
  wb.creator='مركز الأدوات';wb.subject='مطابقة الأرصدة الافتتاحية';
  wb.title='تقرير مطابقة الأرصدة الافتتاحية';
  wb.calcProperties={calcMode:'auto',fullCalcOnLoad:true,forceFullCalc:true};
  var navy='FF143577',blue='FF1D4799',dark='FF1F4E78',sky='FF6F93D6',red='FFE3202A';
  var paleBlue='FFDCE5F5',paleGreen='FFE2EFDA',paleYellow='FFFFF2CC',paleRed='FFFCE4D6',zebra='FFF7F9FC',border='FFD0D7E2';
  var thin={style:'thin',color:{argb:border}};
  var tableBorder={top:thin,left:thin,bottom:thin,right:thin};
  function formatHeader(ws,row,from,to){
   for(var c=from;c<=to;c++){
    var cell=ws.getCell(row,c);cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:dark}};
    cell.font={name:'Arial',size:10,bold:true,color:{argb:'FFFFFFFF'}};
    cell.alignment={horizontal:'center',vertical:'middle',wrapText:true};cell.border=tableBorder;
   }
   ws.getRow(row).height=28;
  }
  function addSheet(name,headers,data,widths){
   var ws=wb.addWorksheet(name,{views:[{rightToLeft:true,state:'frozen',ySplit:1}]});
   ws.addRow(headers);
   (data||[]).forEach(function(r){ws.addRow(r)});
   formatHeader(ws,1,1,headers.length);
   ws.autoFilter={from:{row:1,column:1},to:{row:Math.max(1,(data||[]).length+1),column:headers.length}};
   widths.forEach(function(w,i){ws.getColumn(i+1).width=w});
   for(var ri=2;ri<=(data||[]).length+1;ri++){
    var row=ws.getRow(ri);
    row.eachCell({includeEmpty:true},function(cell){
     cell.font={name:'Arial',size:10,color:{argb:'FF1F2937'}};
     cell.border=tableBorder;
     cell.alignment={vertical:'center',wrapText:false};
     if(ri%2===1)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:zebra}};
    });
   }
   return ws;
  }
  var ws=wb.addWorksheet('لوحة المعلومات',{views:[{rightToLeft:true,showGridLines:false}]});
  ws.mergeCells('A1:L2');ws.getCell('A1').value='لوحة مطابقة الأرصدة الافتتاحية';
  ws.getCell('A1').font={name:'Arial',size:22,bold:true,color:{argb:'FFFFFFFF'}};
  ws.getCell('A1').alignment={horizontal:'right',vertical:'middle'};
  for(var rr=1;rr<=2;rr++)for(var cc=1;cc<=12;cc++)ws.getCell(rr,cc).fill={type:'pattern',pattern:'solid',fgColor:{argb:navy}};
  ws.mergeCells('A3:L3');ws.getCell('A3').value='النظام القديم مقابل الأقاليم الجديدة — المرشحات تحدّث المؤشرات والتفاصيل؛ الرسوم صور ملخصة وقت التصدير.';
  ws.getCell('A3').font={name:'Arial',size:11,color:{argb:'FFFFFFFF'}};
  ws.getCell('A3').alignment={horizontal:'right'};
  for(var cc2=1;cc2<=12;cc2++)ws.getCell(3,cc2).fill={type:'pattern',pattern:'solid',fgColor:{argb:navy}};
  ws.getRow(1).height=27;ws.getRow(2).height=20;ws.getRow(3).height=24;
  var filters=[
   {label:'الفئة',cell:'B6',name:'OpeningCategories',list:categories},
   {label:'الإقليم',cell:'D6',name:'OpeningRegions',list:regions},
   {label:'العملة',cell:'F6',name:'OpeningCurrencies',list:currencies},
   {label:'الحالة',cell:'H6',name:'OpeningStatuses',list:statusList}
  ];
  filters.forEach(function(f,i){
   var col=1+i*2;ws.getCell(5,col).value=f.label;
   ws.getCell(5,col).font={name:'Arial',size:10,bold:true,color:{argb:navy}};
   ws.getCell(5,col).alignment={horizontal:'center'};
   ws.getCell(f.cell).value='الكل';
   ws.getCell(f.cell).fill={type:'pattern',pattern:'solid',fgColor:{argb:paleBlue}};
   ws.getCell(f.cell).font={name:'Arial',size:10,bold:true,color:{argb:blue}};
   ws.getCell(f.cell).alignment={horizontal:'center'};
   ws.getCell(f.cell).border=tableBorder;
  });
  function colLetter(n){var s='';while(n>0){var r=(n-1)%26;s=String.fromCharCode(65+r)+s;n=Math.floor((n-1)/26)}return s}
  var helper=wb.addWorksheet('حسابات_اللوحة',{views:[{rightToLeft:true}]});
  var helperHeaders=['الفئة','الإقليم','العملة','الحالة','مدين القديم','دائن القديم','مدين الجديد','دائن الجديد','صافي القديم','صافي الجديد','صافي الفارق','رقم القديم','اسم القديم','رقم الجديد','اسم الجديد','ملاحظة','داخل التصفية','بدون تصفية الحالة'];
  helper.addRow(helperHeaders);
  var helperData=rows.map(function(r){return[r.category,r.region,r.currency,r.status,r.oldDebit,r.oldCredit,r.newDebit,r.newCredit,r.oldNet,r.newNet,r.difference,r.oldCode,r.oldName,r.newCode,r.newName,r.note]});
  helperData.forEach(function(r){helper.addRow(r)});
  var helperEnd=Math.max(2,helperData.length+1);
  var catOptions=['الكل'].concat(categories),regOptions=['الكل'].concat(regions),curOptions=['الكل'].concat(currencies),stOptions=['الكل'].concat(statusList);
  function optionColumn(col,values){
   values.forEach(function(v,i){helper.getCell(i+2,col).value=v});
   var letter=colLetter(col);
   return letter+'$2:$'+letter+'$'+(values.length+1);
  }
  var catRange=optionColumn(19,catOptions),regRange=optionColumn(20,regOptions),curRange=optionColumn(21,curOptions),statusRange=optionColumn(22,stOptions);
  O.addDashboardDropdownNames(wb,{
   OpeningCategories:"'حسابات_اللوحة'!$S$2:$S$"+(catOptions.length+1),
   OpeningRegions:"'حسابات_اللوحة'!$T$2:$T$"+(regOptions.length+1),
   OpeningCurrencies:"'حسابات_اللوحة'!$U$2:$U$"+(curOptions.length+1),
   OpeningStatuses:"'حسابات_اللوحة'!$V$2:$V$"+(stOptions.length+1)
  });
  filters.forEach(function(f){
   ws.getCell(f.cell).dataValidation={
    type:'list',allowBlank:false,formulae:['='+f.name],
    showErrorMessage:true,errorStyle:'stop',errorTitle:'قيمة غير مسموحة',
    error:'اختر قيمة من القائمة.'
   };
  });
  var baseRange="'حسابات_اللوحة'!$R$2:$R$"+helperEnd;
  var keepRange="'حسابات_اللوحة'!$Q$2:$Q$"+helperEnd;
  var aRange="'حسابات_اللوحة'!$A$2:$A$"+helperEnd;
  var bRange="'حسابات_اللوحة'!$B$2:$B$"+helperEnd;
  var cRange="'حسابات_اللوحة'!$C$2:$C$"+helperEnd;
  var dRange="'حسابات_اللوحة'!$D$2:$D$"+helperEnd;
  var eRange="'حسابات_اللوحة'!$E$2:$E$"+helperEnd;
  var fRange="'حسابات_اللوحة'!$F$2:$F$"+helperEnd;
  var gRange="'حسابات_اللوحة'!$G$2:$G$"+helperEnd;
  var hRange="'حسابات_اللوحة'!$H$2:$H$"+helperEnd;
  var iRange="'حسابات_اللوحة'!$I$2:$I$"+helperEnd;
  var jRange="'حسابات_اللوحة'!$J$2:$J$"+helperEnd;
  var criteria=[
   [aRange,'IF($B$6="الكل","*",$B$6)'],
   [bRange,'IF($D$6="الكل","*",$D$6)'],
   [cRange,'IF($F$6="الكل","*",$F$6)'],
   [dRange,'IF($H$6="الكل","*",$H$6)']
  ];
  function countFormula(status){
   var f='COUNTIFS('+keepRange+',1';
   if(status)f+=','+dRange+',"'+status.replace(/"/g,'""')+'"';
   return f+')';
  }
  function countWithBase(status){
   var f='COUNTIFS('+baseRange+',1';
   if(status)f+=','+dRange+',"'+status.replace(/"/g,'""')+'"';
   return f+')';
  }
  function countFiltered(extraRange,extraValue){
   var f='COUNTIFS('+keepRange+',1';
   if(extraRange)f+=','+extraRange+',"'+String(extraValue).replace(/"/g,'""')+'"';
   return f+')';
  }
  var totalF=countFormula(null),exactF=countFormula('مطابق تماماً');
  var renamedF=countFormula('مطابق باختلاف الاسم'),aggregateF=countFormula('مطابق إجمالاً');
  var zeroF=countFormula('رصيد صفري لم يرحل'),diffF=countFormula('فرق في الرصيد');
  var oldOnlyF=countFormula('لم يرحل'),newOnlyF=countFormula('في الجديد فقط');
  var kpis=[
   ['A8:B8','A9:B10','إجمالي أسطر التصفية',totalF,blue,'#,##0'],
   ['C8:D8','C9:D10','مطابق تماماً',exactF,'FF1D4799','#,##0'],
   ['E8:F8','E9:F10','مطابق بالاسم / إجمالاً','('+renamedF+'+'+aggregateF+')',sky,'#,##0'],
   ['G8:H8','G9:H10','الفوارق وغير المرحل','('+diffF+'+'+oldOnlyF+'+'+newOnlyF+')',red,'#,##0'],
   ['I8:J8','I9:J10','أرصدة صفرية',zeroF,'FF7C838E','#,##0'],
   ['K8:L8','K9:L10','نسبة المطابقة','IFERROR(('+exactF+'+'+renamedF+'+'+aggregateF+')/('+totalF+'),0)',navy,'0.0%']
  ];
  kpis.forEach(function(k){
   ws.mergeCells(k[0]);ws.mergeCells(k[1]);
   var hc=ws.getCell(k[0].split(':')[0]),vc=ws.getCell(k[1].split(':')[0]);
   hc.value=k[2];hc.font={name:'Arial',size:10,bold:true,color:{argb:'FFFFFFFF'}};
   hc.alignment={horizontal:'center',vertical:'middle',wrapText:true};
   vc.value={formula:k[3]};vc.font={name:'Arial',size:21,bold:true,color:{argb:k[4]}};
   vc.alignment={horizontal:'center',vertical:'middle'};vc.numFmt=k[5];
   
   var m=k[0].split(':')[0],m2=k[1].split(':')[0];
   [hc,vc].forEach(function(cell){cell.border=tableBorder});
   hc.fill={type:'pattern',pattern:'solid',fgColor:{argb:blue}};
   vc.fill={type:'pattern',pattern:'solid',fgColor:{argb:paleBlue}};
  });
  ws.getRow(8).height=24;ws.getRow(9).height=28;ws.getRow(10).height=24;
  ws.mergeCells('A12:D12');ws.getCell('A12').value='توزيع الحالات حسب التصفية';
  ws.mergeCells('F12:J12');ws.getCell('F12').value='صافي الأرصدة حسب العملة';
  ws.getCell('A12').font={name:'Arial',size:12,bold:true,color:{argb:navy}};
  ws.getCell('F12').font={name:'Arial',size:12,bold:true,color:{argb:navy}};
  var statusHeaders=['الحالة','العدد','النسبة','المؤشر'];
  statusHeaders.forEach(function(v,i){ws.getCell(13,i+1).value=v});
  formatHeader(ws,13,1,4);
  statusList.forEach(function(st,i){
   var rr=14+i;ws.getCell(rr,1).value=st;ws.getCell(rr,2).value={formula:countWithBase(st)};
   ws.getCell(rr,3).value={formula:'IFERROR(B'+rr+'/SUM(B$14:B$20),0)'};
   ws.getCell(rr,3).numFmt='0.0%';ws.getCell(rr,4).value={formula:'REPT("■",MIN(30,ROUND(B'+rr+'/MAX(1,MAX(B$14:B$20))*30,0)))'};
   ws.getCell(rr,1).fill={type:'pattern',pattern:'solid',fgColor:{argb:st==='فرق في الرصيد'||st==='لم يرحل'||st==='في الجديد فقط'?paleRed:paleGreen}};
   for(var cc=1;cc<=4;cc++){ws.getCell(rr,cc).border=tableBorder;ws.getCell(rr,cc).alignment={vertical:'center',wrapText:true}}
  });
  try{ws.addConditionalFormatting({ref:'B14:B20',rules:[{type:'dataBar',priority:1,color:'FF1D4799',gradient:true}]})}catch(e){}
  ['العملة','صافي القديم','صافي الجديد','الفارق'].forEach(function(v,i){ws.getCell(13,6+i).value=v});
  formatHeader(ws,13,6,9);
  currencies.forEach(function(cur,i){
   var rr=14+i;ws.getCell(rr,6).value=cur;
   ws.getCell(rr,7).value={formula:'SUMIFS('+iRange+','+keepRange+',1,'+cRange+',$F'+rr+')'};
   ws.getCell(rr,8).value={formula:'SUMIFS('+jRange+','+keepRange+',1,'+cRange+',$F'+rr+')'};
   ws.getCell(rr,9).value={formula:'G'+rr+'-H'+rr};
   for(var cc2=6;cc2<=9;cc2++){ws.getCell(rr,cc2).border=tableBorder;ws.getCell(rr,cc2).numFmt='#,##0.00;[Red]-#,##0.00;-'}
  });
  var catStart=23;
  ws.mergeCells('A22:J22');ws.getCell('A22').value='نتائج المطابقة حسب الفئة';
  ws.getCell('A22').font={name:'Arial',size:12,bold:true,color:{argb:navy}};
  var catStatusHeaders=['الفئة'].concat(statusList).concat(['الإجمالي','نسبة المطابقة']);
  catStatusHeaders.forEach(function(v,i){ws.getCell(catStart,i+1).value=v});
  formatHeader(ws,catStart,1,catStatusHeaders.length);
  categories.forEach(function(cat,i){
   var rr=catStart+1+i;ws.getCell(rr,1).value=cat;
   statusList.forEach(function(st,jj){
    var col=2+jj,cl=colLetter(col);
    ws.getCell(rr,col).value={formula:'COUNTIFS('+keepRange+',1,'+aRange+',$A'+rr+','+dRange+','+cl+'$'+catStart+')'};
    ws.getCell(rr,col).numFmt='#,##0';
   });
   var totalCol=2+statusList.length,rateCol=totalCol+1;
   ws.getCell(rr,totalCol).value={formula:'SUM(B'+rr+':H'+rr+')'};
   ws.getCell(rr,rateCol).value={formula:'IFERROR((B'+rr+'+C'+rr+'+D'+rr+')/'+colLetter(totalCol)+rr+',0)'};
   ws.getCell(rr,rateCol).numFmt='0.0%';
   for(var cc3=1;cc3<=rateCol;cc3++)ws.getCell(rr,cc3).border=tableBorder;
  });
  ws.getRow(22).height=22;
  var regionStart=catStart+categories.length+3;
  ws.mergeCells('A'+regionStart+':D'+regionStart);ws.getCell('A'+regionStart).value='توزيع النتائج حسب الإقليم';
  ws.getCell('A'+regionStart).font={name:'Arial',size:12,bold:true,color:{argb:navy}};
  var regHdr=regionStart+1;
  ['الإقليم','إجمالي الأسطر','مطابق','غير مطابق'].forEach(function(v,i){ws.getCell(regHdr,i+1).value=v});
  formatHeader(ws,regHdr,1,4);
  regions.forEach(function(reg,i){
   var rr=regHdr+1+i;ws.getCell(rr,1).value=reg;
   ws.getCell(rr,2).value={formula:'COUNTIFS('+keepRange+',1,'+bRange+',$A'+rr+')'};
   ws.getCell(rr,3).value={formula:'COUNTIFS('+keepRange+',1,'+bRange+',$A'+rr+','+dRange+', "مطابق تماماً")+COUNTIFS('+keepRange+',1,'+bRange+',$A'+rr+','+dRange+', "مطابق باختلاف الاسم")+COUNTIFS('+keepRange+',1,'+bRange+',$A'+rr+','+dRange+', "مطابق إجمالاً")'};
   ws.getCell(rr,4).value={formula:'B'+rr+'-C'+rr};
   for(var cc4=1;cc4<=4;cc4++)ws.getCell(rr,cc4).border=tableBorder;
  });
  try{ws.addConditionalFormatting({ref:'B'+(regHdr+1)+':B'+(regHdr+regions.length),rules:[{type:'dataBar',priority:1,color:'FF6F93D6',gradient:true}]})}catch(e){}
  ws.mergeCells('F'+regionStart+':L'+regionStart);ws.getCell('F'+regionStart).value='تفاصيل الحسابات: ورقة «تفاصيل اللوحة» تعرض أول 300 سطر وتستجيب لعوامل التصفية.';
  ws.getCell('F'+regionStart).font={name:'Arial',size:10,bold:true,color:{argb:navy}};
  for(var ci=1;ci<=12;ci++)ws.getColumn(ci).width=ci===1?26:(ci===5?3:ci===6?13:15);
  ws.getColumn(4).width=22;ws.getColumn(10).width=18;ws.getColumn(11).width=18;ws.getColumn(12).width=18;

  /* صور رسوم توضيحية ثابتة عند التصدير؛ الجداول والمؤشرات أسفلها تبقى مرتبطة بالمرشحات. */
  function chartCanvas(title){
   if(!g.document||!g.document.createElement)return null;
   var canvas=g.document.createElement('canvas');
   canvas.width=1200;canvas.height=500;
   var ctx=canvas.getContext&&canvas.getContext('2d');
   if(!ctx)return null;
   ctx.fillStyle='#FFFFFF';ctx.fillRect(0,0,canvas.width,canvas.height);
   ctx.direction='rtl';ctx.textAlign='right';ctx.textBaseline='middle';
   ctx.fillStyle='#143577';ctx.font='bold 30px Arial';ctx.fillText(title,1145,42);
   ctx.strokeStyle='#D0D7E2';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(40,82);ctx.lineTo(1160,82);ctx.stroke();
   return{canvas:canvas,ctx:ctx};
  }
  function doughnutPng(title,items){
   var box=chartCanvas(title);if(!box)return null;
   var ctx=box.ctx,total=items.reduce(function(s,x){return s+Math.max(0,x.value||0)},0);
   var palette=['#1D4799','#6F93D6','#8BB6A0','#E3B341','#E3202A','#8A3033','#7C838E'];
   var cx=320,cy=285,r=150,start=-Math.PI/2;
   if(total>0)items.forEach(function(item,i){
    var value=Math.max(0,item.value||0);if(!value)return;
    var end=start+(value/total)*Math.PI*2;
    ctx.beginPath();ctx.arc(cx,cy,r,start,end);ctx.strokeStyle=palette[i%palette.length];
    ctx.lineWidth=68;ctx.lineCap='butt';ctx.stroke();start=end;
   });
   ctx.textAlign='center';ctx.fillStyle='#143577';ctx.font='bold 34px Arial';
   ctx.fillText(String(total),cx,cy-8);ctx.font='20px Arial';ctx.fillStyle='#64748B';
   ctx.fillText('إجمالي النتائج',cx,cy+32);
   ctx.textAlign='right';ctx.direction='rtl';
   items.forEach(function(item,i){
    var y=135+i*48;
    ctx.fillStyle=palette[i%palette.length];ctx.fillRect(690,y-12,24,24);
    ctx.fillStyle='#1F2937';ctx.font='20px Arial';ctx.fillText(item.label,1125,y);
    ctx.fillStyle='#143577';ctx.font='bold 20px Arial';ctx.textAlign='left';
    ctx.fillText(String(item.value||0),640,y);ctx.textAlign='right';
   });
   return box.canvas.toDataURL('image/png');
  }
  function stackedPng(title,items){
   var box=chartCanvas(title);if(!box)return null;
   var ctx=box.ctx,palette=['#1D4799','#E3202A'];
   var max=1;items.forEach(function(x){max=Math.max(max,(x.good||0)+(x.other||0))});
   ctx.font='18px Arial';ctx.textAlign='right';ctx.direction='rtl';
   ctx.fillStyle=palette[0];ctx.fillRect(740,105,22,22);ctx.fillStyle='#334155';ctx.fillText('مطابق',710,117);
   ctx.fillStyle=palette[1];ctx.fillRect(560,105,22,22);ctx.fillStyle='#334155';ctx.fillText('فروقات / غير مطابق',530,117);
   var visible=items.slice(0,7);
   visible.forEach(function(item,i){
    var y=170+i*45,good=Math.max(0,item.good||0),other=Math.max(0,item.other||0);
    var barX=330,barWidth=640,goodWidth=barWidth*(good/max),otherWidth=barWidth*(other/max);
    ctx.fillStyle='#F1F5F9';ctx.fillRect(barX,y-13,barWidth,26);
    ctx.fillStyle=palette[0];ctx.fillRect(barX,y-13,goodWidth,26);
    ctx.fillStyle=palette[1];ctx.fillRect(barX+goodWidth,y-13,otherWidth,26);
    ctx.fillStyle='#1F2937';ctx.textAlign='right';ctx.font='18px Arial';
    var label=String(item.label||'');if(label.length>25)label=label.slice(0,24)+'…';
    ctx.fillText(label,285,y);
    ctx.textAlign='left';ctx.fillStyle='#475569';ctx.font='16px Arial';
    ctx.fillText(String(good)+' / '+String(other),barX+barWidth+12,y);
   });
   return box.canvas.toDataURL('image/png');
  }
  function addSnapshot(png,range){
   if(!png||typeof wb.addImage!=='function'||typeof ws.addImage!=='function')return false;
   var id=wb.addImage({base64:png,extension:'png'});ws.addImage(id,range);return true;
  }
  var acceptedStatuses={'مطابق تماماً':1,'مطابق باختلاف الاسم':1,'مطابق إجمالاً':1};
  var categoryChart=categories.map(function(cat){
   var list=rows.filter(function(r){return r.category===cat});
   return{label:cat,good:list.filter(function(r){return acceptedStatuses[r.status]}).length,
    other:list.filter(function(r){return !acceptedStatuses[r.status]}).length};
  }).filter(function(x){return x.good+x.other>0});
  var regionChart=regions.map(function(reg){
   var list=rows.filter(function(r){return r.region===reg});
   return{label:reg,good:list.filter(function(r){return acceptedStatuses[r.status]}).length,
    other:list.filter(function(r){return !acceptedStatuses[r.status]}).length};
  }).filter(function(x){return x.good+x.other>0});
  var statusChart=statusList.map(function(st){return{label:st,value:rows.filter(function(r){return r.status===st}).length}});
  var chartStart=regHdr+Math.max(regions.length,1)+4;
  try{
   addSnapshot(doughnutPng('توزيع حالات المطابقة',statusChart),'A'+chartStart+':F'+(chartStart+16));
   addSnapshot(stackedPng('المطابقة حسب الفئة',categoryChart),'G'+chartStart+':L'+(chartStart+16));
   addSnapshot(stackedPng('المطابقة حسب الإقليم',regionChart),'A'+(chartStart+18)+':L'+(chartStart+35));
   ws.mergeCells('A'+(chartStart+36)+':L'+(chartStart+36));
   ws.getCell('A'+(chartStart+36)).value='ملاحظة: الرسوم صور ملخصة للحظة إنشاء التقرير؛ القوائم المنسدلة والجداول والمؤشرات والصافي حسب العملة تتحدث داخل Excel.';
   ws.getCell('A'+(chartStart+36)).font={name:'Arial',size:10,italic:true,color:{argb:'FF64748B'}};
   ws.getCell('A'+(chartStart+36)).alignment={horizontal:'right'};
  }catch(chartError){
   if(g.console&&g.console.warn)g.console.warn('تعذر إدراج الرسوم التوضيحية؛ تبقى جداول التحليل متاحة:',chartError);
  }
  var last=helperEnd;
  helperData.forEach(function(r,i){
   var hr=i+2;
   var base='AND(OR(\'لوحة المعلومات\'!$B$6="الكل",A'+hr+'=\'لوحة المعلومات\'!$B$6),OR(\'لوحة المعلومات\'!$D$6="الكل",B'+hr+'=\'لوحة المعلومات\'!$D$6),OR(\'لوحة المعلومات\'!$F$6="الكل",C'+hr+'=\'لوحة المعلومات\'!$F$6))';
   helper.getCell(hr,18).value={formula:'--('+base+')'};
   helper.getCell(hr,17).value={formula:'--('+base+'*OR(\'لوحة المعلومات\'!$H$6="الكل",D'+hr+'=\'لوحة المعلومات\'!$H$6))'};
  });
  helper.state='veryHidden';
  var details=wb.addWorksheet('تفاصيل اللوحة',{views:[{rightToLeft:true,state:'frozen',ySplit:1}]});
  var detailHeaders=['الفئة','الإقليم','العملة','رقم القديم','اسم القديم','صافي القديم','رقم الجديد','اسم الجديد','صافي الجديد','الفارق','الحالة','ملاحظة'];
  details.addRow(detailHeaders);formatHeader(details,1,1,detailHeaders.length);
  var sourceCols=[1,2,3,12,13,9,14,15,10,11,4,16];
  for(var di=1;di<=300;di++){
   var targetRow=di+1;
   var idxFormula='AGGREGATE(15,6,(ROW(\'حسابات_اللوحة\'!$Q$2:$Q$'+last+')-ROW(\'حسابات_اللوحة\'!$Q$2)+1)/(\'حسابات_اللوحة\'!$Q$2:$Q$'+last+'=1),ROWS($A$2:A'+targetRow+'))';
   sourceCols.forEach(function(sourceCol,j){
    var letter=colLetter(sourceCol);
    details.getCell(targetRow,j+1).value={formula:'IFERROR(INDEX(\'حسابات_اللوحة\'!$'+letter+'$2:$'+letter+'$'+last+','+idxFormula+'),"")'};
   });
  }
  details.autoFilter={from:{row:1,column:1},to:{row:301,column:detailHeaders.length}};
  [24,15,10,18,40,16,18,40,16,16,22,44].forEach(function(w,i){details.getColumn(i+1).width=w});
  details.getRow(1).height=28;
  addSheet('الخلاصة',['الفئة','الإقليم','العملة','رقم القديم','اسم القديم','مدين القديم','دائن القديم','رقم الجديد','اسم الجديد','مدين الجديد','دائن الجديد','فارق المدين','فارق الدائن','صافي الفارق','الحالة','نوع المطابقة','ملاحظة'],allRows,[26,18,12,18,42,16,16,18,42,16,16,16,16,16,22,20,52]);
  addSheet('الفوارق',['الفئة','الإقليم','العملة','رقم القديم','اسم الحساب القديم','مدين القديم','دائن القديم','رقم الجديد','اسم الحساب الجديد','مدين الجديد','دائن الجديد','فارق المدين','فارق الدائن','صافي الفارق','الحالة','ملاحظة'],diffRows.map(function(r){return[r[0],r[1],r[2],r[3],r[4],r[5],r[6],r[7],r[8],r[9],r[10],r[11],r[12],r[13],r[14],r[16]]}),[26,18,12,18,42,16,16,18,42,16,16,16,16,16,22,52]);
  addSheet('مطابقة الرقابية',['المصدر','الإقليم','الورقة','رقم الحساب','اسم الحساب','العملة','مدين الرقابي','مدين التفصيلي','فرق المدين','دائن الرقابي','دائن التفصيلي','فرق الدائن','صافي الرقابي','صافي التفصيلي','فرق الصافي','سلامة القراءة','البيان'],controlRows,[22,16,28,22,38,12,16,16,14,16,16,14,16,16,14,16,52]);
  addSheet('مرشحات للمراجعة',['رقم المرشح','رقم القديم','اسم القديم','العملة','رصيد القديم','الإقليم','رقم الجديد','اسم الجديد','رصيد الجديد','سبب المراجعة'],reviewRows,[12,18,38,12,16,18,18,38,16,56]);
  addSheet('النظام القديم',['الفئة','رقم الحساب','اسم الحساب','العملة','مدين','دائن','صافي الرصيد','الورقة','الصف'],oldRows,[26,18,42,12,16,16,16,28,10]);
  addSheet('النظام الجديد',['الإقليم','الفئة','رقم الحساب','اسم الحساب','العملة','مدين','دائن','صافي الرصيد','الورقة','الصف'],newRows,[18,26,18,42,12,16,16,16,28,10]);
  sourceRegionSheetNames.forEach(function(sheetName,i){var region=sourceRegions[i];
   addSheet(sheetName,['الإقليم','الفئة','رقم الحساب','اسم الحساب','العملة','مدين','دائن','صافي الرصيد','الورقة','الصف'],newRows.filter(function(r){return r[0]===region}),[18,26,18,42,12,16,16,16,28,10]);
  });
  addSheet('غير المقابل',['المصدر','الفئة','رقم الحساب','اسم الحساب','العملة','صافي الرصيد','الورقة','الصف'],unmatchedRows,[22,26,18,42,12,16,28,10]);
  addSheet('تدقيق التوازن',['العملة','عدد القديم','مدين القديم','دائن القديم','صافي القديم','عدد الجديد','مدين الجديد','دائن الجديد','صافي الجديد','فارق المدين','فارق الدائن','فارق الصافي','مبالغ غير مقروءة','عملات مجهولة'],balanceAuditRows,[14,12,17,17,17,12,17,17,17,17,17,17,18,16]);
  addSheet('تقرير السلامة',qualityRows[0],qualityRows.slice(1),[32,20,78]);
  addSheet('ملاحظات القراءة',['الملف','الورقة','الصف','الملاحظة'],warningRows.length?warningRows:[['لا توجد ملاحظات','','','']], [28,28,10,80]);
  var buf=await wb.xlsx.writeBuffer();
  /* نعيد فتح الملف بالمكتبة نفسها قبل تنزيله للتأكد من سلامة ZIP/XML والأوراق والمرشحات. */
  var checkedWb=new g.ExcelJS.Workbook();
  await checkedWb.xlsx.load(buf);
  var checkedDash=checkedWb.getWorksheet('لوحة المعلومات');
  var checkedSummary=checkedWb.getWorksheet('الخلاصة');
  var checkedHelper=checkedWb.getWorksheet('حسابات_اللوحة');
  if(!checkedDash||!checkedSummary||!checkedHelper)throw new Error('فشل فحص بنية المصنف بعد الحفظ.');
  sourceRegionSheetNames.forEach(function(name){if(!checkedWb.getWorksheet(name))throw new Error('ورقة الإقليم غير موجودة بعد إعادة الفتح: '+name)});
  if(checkedSummary.rowCount<allRows.length+1)throw new Error('فشل فحص الخلاصة: عدد الصفوف أقل من عدد النتائج.');
  ['B6','D6','F6','H6'].forEach(function(address){
   var validation=checkedDash.getCell(address).dataValidation;
   if(!validation||validation.type!=='list')throw new Error('فشل فحص القائمة المنسدلة '+address+'.');
  });
  if(checkedHelper.state!=='veryHidden')throw new Error('ورقة الحسابات المساعدة ليست مخفية بالكامل.');
  var formulaCell=checkedDash.getCell('A9').value;
  if(!formulaCell||!formulaCell.formula)throw new Error('فشل فحص معادلات لوحة المعلومات.');
  if(g.TG&&g.TG.dl)g.TG.dl(new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'تقرير_مطابقة_الأرصدة_لوحة_تفاعلية.xlsx');
  else throw new Error('تعذر تنزيل التقرير من المتصفح.');
  return true;
 }
 async function makeSheetJS(){
  if(!g.XLSX&&g.TG&&g.TG.lib)await g.TG.lib('xlsx');
  if(!g.XLSX)throw new Error('مكتبة Excel غير متاحة.');
  var wb=g.XLSX.utils.book_new();
  function add(name,head,data,widths){
   var ws=g.XLSX.utils.aoa_to_sheet([head].concat(data||[]));
   ws['!cols']=widths.map(function(w){return{wch:w}});
   ws['!views']=[{rightToLeft:true}];
   g.XLSX.utils.book_append_sheet(wb,ws,name);
  }
  var statusRows=statusList.map(function(st){return[st,rows.filter(function(r){return r.status===st}).length]});
  var currencyRows=currencies.map(function(cur){
   var rr=rows.filter(function(r){return r.currency===cur});
   return[cur,rr.reduce(function(s,x){return s+x.oldNet,0}),rr.reduce(function(s,x){return s+x.newNet,0})];
  });
  var dash=[
   ['لوحة مطابقة الأرصدة الافتتاحية'],
   ['إجمالي الحسابات القديمة',model.oldCount],['إجمالي الحسابات الجديدة',model.newCount],
   ['إجمالي أسطر النتائج',rows.length],
   ['مطابق تماماً',countStatus('مطابق تماماً')],
   ['مطابق باختلاف الاسم',countStatus('مطابق باختلاف الاسم')],
   ['مطابق إجمالاً',countStatus('مطابق إجمالاً')],
   ['فرق في الرصيد',countStatus('فرق في الرصيد')],
   ['لم يرحل',countStatus('لم يرحل')],
   ['في الجديد فقط',countStatus('في الجديد فقط')],
   ['رصيد صفري لم يرحل',countStatus('رصيد صفري لم يرحل')],
   ['مرشحات للمراجعة',(result.review||[]).filter(function(x){return !x.resolved}).length],
   ['سلامة تغطية السجلات',coverage.ok?'ناجح':'فشل'],
   ['مبالغ غير مقروءة',invalidAmounts],
   ['عملات غير معروفة',unknownCurrencies],
   ['ملاحظات القراءة',warningRows.length],
   ['تنبيه','نسخة التوافق: التقرير شامل، لكن القوائم والرسوم التفاعلية تتطلب مكتبة ExcelJS.']
  ];
  add('لوحة المعلومات',['المؤشر','القيمة'],dash, [38,24]);
  add('توزيع الحالات',['الحالة','العدد'],statusRows,[32,18]);
  add('صافي حسب العملة',['العملة','صافي القديم','صافي الجديد','الفارق'],currencyRows.map(function(r){return[r[0],r[1],r[2],r[1]-r[2]]}),[14,20,20,20]);
  add('الخلاصة',['الفئة','الإقليم','العملة','رقم القديم','اسم القديم','مدين القديم','دائن القديم','رقم الجديد','اسم الجديد','مدين الجديد','دائن الجديد','فارق المدين','فارق الدائن','صافي الفارق','الحالة','نوع المطابقة','ملاحظة'],allRows,[26,18,12,18,42,16,16,18,42,16,16,16,16,16,22,20,52]);
  add('الفوارق',['الفئة','الإقليم','العملة','رقم القديم','اسم الحساب القديم','مدين القديم','دائن القديم','رقم الجديد','اسم الحساب الجديد','مدين الجديد','دائن الجديد','فارق المدين','فارق الدائن','صافي الفارق','الحالة','ملاحظة'],diffRows.map(function(r){return[r[0],r[1],r[2],r[3],r[4],r[5],r[6],r[7],r[8],r[9],r[10],r[11],r[12],r[13],r[14],r[16]]}),[26,18,12,18,42,16,16,18,42,16,16,16,16,16,22,52]);
  add('مطابقة الرقابية',['المصدر','الإقليم','الورقة','رقم الحساب','اسم الحساب','العملة','مدين الرقابي','مدين التفصيلي','فرق المدين','دائن الرقابي','دائن التفصيلي','فرق الدائن','صافي الرقابي','صافي التفصيلي','فرق الصافي','سلامة القراءة','البيان'],controlRows,[22,16,28,22,38,12,16,16,14,16,16,14,16,16,14,16,52]);
  add('مرشحات للمراجعة',['رقم المرشح','رقم القديم','اسم القديم','العملة','رصيد القديم','الإقليم','رقم الجديد','اسم الجديد','رصيد الجديد','سبب المراجعة'],reviewRows,[12,18,38,12,16,18,18,38,16,56]);
  add('النظام القديم',['الفئة','رقم الحساب','اسم الحساب','العملة','مدين','دائن','صافي الرصيد','الورقة','الصف'],oldRows,[26,18,42,12,16,16,16,28,10]);
  add('النظام الجديد',['الإقليم','الفئة','رقم الحساب','اسم الحساب','العملة','مدين','دائن','صافي الرصيد','الورقة','الصف'],newRows,[18,26,18,42,12,16,16,16,28,10]);
  sourceRegionSheetNames.forEach(function(sheetName,i){var region=sourceRegions[i];
   add(sheetName,['الإقليم','الفئة','رقم الحساب','اسم الحساب','العملة','مدين','دائن','صافي الرصيد','الورقة','الصف'],newRows.filter(function(r){return r[0]===region}),[18,26,18,42,12,16,16,16,28,10]);
  });
  add('غير المقابل',['المصدر','الفئة','رقم الحساب','اسم الحساب','العملة','صافي الرصيد','الورقة','الصف'],unmatchedRows,[22,26,18,42,12,16,28,10]);
  add('تدقيق التوازن',['العملة','عدد القديم','مدين القديم','دائن القديم','صافي القديم','عدد الجديد','مدين الجديد','دائن الجديد','صافي الجديد','فارق المدين','فارق الدائن','فارق الصافي','مبالغ غير مقروءة','عملات مجهولة'],balanceAuditRows,[14,12,17,17,17,12,17,17,17,17,17,17,18,16]);
  add('تقرير السلامة',qualityRows[0],qualityRows.slice(1),[32,20,78]);
  add('ملاحظات القراءة',['الملف','الورقة','الصف','الملاحظة'],warningRows.length?warningRows:[['لا توجد ملاحظات','','','']],[28,28,10,80]);
  wb.Workbook={Views:[{RTL:true}]};
  g.XLSX.writeFile(wb,'تقرير_مطابقة_الأرصدة_لوحة_تفاعلية.xlsx');
  return true;
 }
 try{
  if(g.TG&&g.TG.lib)await g.TG.lib('exc');
  if(g.ExcelJS&&g.TG&&g.TG.dl)return await makeExcelJS();
 }catch(e){
  if(g.console&&g.console.warn)g.console.warn('ExcelJS dashboard export fallback:',e);
 }
 return makeSheetJS();
};

g.OR=O;
if(typeof module!=='undefined'&&module.exports)module.exports=O;
})(typeof window!=='undefined'?window:globalThis);
