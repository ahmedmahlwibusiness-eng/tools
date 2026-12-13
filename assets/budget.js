/* الميزانية التقديرية — الواجهة الأمامية */
(function(){
'use strict';
const $=s=>document.querySelector(s);
const state={
  access:null, budgets:[], users:[], accounts:[], periods:[], headers:[], rows:[],
  periodColumns:[], logoData:'', theme:{primary:'#173b57',secondary:'#2e7d73',accent:'#d4a857',background:'#f2f5f8'},
  current:null, currentPermission:'', sharingBudget:null, shareOptions:new Map(), importFileName:''
};
const PERIODS={
  weekly:'أسبوعية',monthly:'شهرية',quarterly:'ربع سنوية',semiannual:'نصف سنوية',annual:'سنوية'
};
const MONTHS=['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
const EN_MONTHS=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const DEPARTMENTS=['مكتب المدير العام','إدارة الشؤون المالية','الإدارة الفنية','إدارة الإنتاج','الشؤون الإدارية','الشؤون التجارية','الصيانة','مخازن التام','المشاريع','مخازن الحوش'];
const EXPENSE_CATEGORIES=['المرتبات والأجور','مصاريف التشغيل والمجال الفني المباشر','العلاج ومصاريف الزكاه','المصاريف الإدارية والعمومية','مصاريف التسويق والمبيعات','مصاريف أخرى'];
function workerBase(){return String(window.TGC&&TGC['رابط خادم الذكاء الاصطناعي']||'').replace(/\/$/,'')}
async function api(path,method='GET',body){
  const token=await TG.getIdToken();
  if(!token)throw new Error('انتهت جلسة الدخول. سجّل الدخول مرة أخرى.');
  const response=await fetch(workerBase()+path,{
    method,headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},
    body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error&&data.error.message||'تعذّر تنفيذ الطلب ('+response.status+').');
  return data;
}
function message(text,kind){
  const box=$('#budget-message');box.textContent=text||'';box.className='budget-message'+(kind?' '+kind:'');box.hidden=!text;
  if(text)box.scrollIntoView({behavior:'smooth',block:'nearest'});
}
function money(value,currency){
  const n=Number(value)||0;
  try{return new Intl.NumberFormat('ar-YE',{maximumFractionDigits:2}).format(n)+' '+(currency||'')}catch{return n.toFixed(2)+' '+(currency||'')}
}
function esc(value){
  return String(value==null?'':value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}
function numberValue(value){
  if(value===null||value===undefined||value==='')return null;
  let s=String(value).trim().replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  s=s.replace(/[٬,\s]/g,'').replace(/٫/g,'.').replace(/[^0-9.+-]/g,'');
  if(!s||s==='-'||s==='+')return null;
  const n=Number(s);return Number.isFinite(n)?n:null;
}
function periodList(type,year,startMonth){
  const start=Number(startMonth)||1,base=new Date(Date.UTC(year,start-1,1));
  if(type==='annual')return [{key:'year',label:String(year)+' / '+String(year+1),start:base.toISOString().slice(0,10)}];
  if(type==='semiannual')return [0,1].map(i=>({key:'h'+(i+1),label:'النصف '+(i+1),start:new Date(Date.UTC(year,start-1+i*6,1)).toISOString().slice(0,10)}));
  if(type==='quarterly')return [0,1,2,3].map(i=>({key:'q'+(i+1),label:'الربع '+(i+1),start:new Date(Date.UTC(year,start-1+i*3,1)).toISOString().slice(0,10)}));
  if(type==='monthly')return Array.from({length:12},(_,i)=>{
    const date=new Date(Date.UTC(year,start-1+i,1));return {key:'m'+(i+1),label:MONTHS[date.getUTCMonth()],start:date.toISOString().slice(0,10)};
  });
  const end=new Date(Date.UTC(year+1,start-1,0)),out=[];
  for(let i=0,d=new Date(base);d<=end;i++,d=new Date(Date.UTC(year,start-1,1+i*7))){
    out.push({key:'w'+(i+1),label:'الأسبوع '+(i+1),start:d.toISOString().slice(0,10)});
    if(i>=52)break;
  }
  return out;
}
function periodNumber(value){return Array.isArray(value)?value.length:state.periods.length}
function setTheme(theme){
  state.theme={...state.theme,...(theme||{})};
  const root=document.documentElement;
  root.style.setProperty('--budget-primary',state.theme.primary);
  root.style.setProperty('--budget-secondary',state.theme.secondary);
  root.style.setProperty('--budget-accent',state.theme.accent);
  root.style.setProperty('--budget-surface',state.theme.background);
  const palette=$('#budget-palette');
  if(palette){const swatches=palette.querySelectorAll('i');['primary','secondary','accent'].forEach((key,i)=>swatches[i].style.setProperty('--swatch',state.theme[key]));}
}
function colorHex(r,g,b){return '#'+[r,g,b].map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('')}
function rgbToHsl(r,g,b){
  r/=255;g/=255;b/=255;const max=Math.max(r,g,b),min=Math.min(r,g,b);let h=0,s=0,l=(max+min)/2;
  if(max!==min){const d=max-min;s=l>.5?d/(2-max-min):d/(max+min);switch(max){case r:h=(g-b)/d+(g<b?6:0);break;case g:h=(b-r)/d+2;break;default:h=(r-g)/d+4;}h/=6;}
  return [h*360,s,l];
}
function hslToRgb(h,s,l){
  h=((h%360)+360)%360/360;
  if(!s){const v=l*255;return [v,v,v]}
  const q=l<.5?l*(1+s):l+s-l*s,p=2*l-q;
  const hue=t=>{if(t<0)t+=1;if(t>1)t-=1;if(t<1/6)return p+(q-p)*6*t;if(t<1/2)return q;if(t<2/3)return p+(q-p)*(2/3-t)*6;return p};
  return [hue(h+1/3)*255,hue(h)*255,hue(h-1/3)*255];
}
function createPalette(image){
  const canvas=document.createElement('canvas'),size=96;canvas.width=size;canvas.height=size;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,size,size);
  const data=ctx.getImageData(0,0,size,size).data,bins=new Map();
  for(let i=0;i<data.length;i+=16){
    if(data[i+3]<90)continue;
    const r=data[i],g=data[i+1],b=data[i+2],brightness=(r+g+b)/3;
    if(brightness<24||brightness>247)continue;
    const key=[r,g,b].map(v=>Math.round(v/32)*32).join(',');
    bins.set(key,(bins.get(key)||0)+1);
  }
  const top=[...bins.entries()].sort((a,b)=>b[1]-a[1])[0];
  let rgb=top?top[0].split(',').map(Number):[23,59,87];
  let [h,s,l]=rgbToHsl(...rgb);if(s<.18)s=.48;if(l<.22)l=.34;if(l>.72)l=.48;
  const primary=colorHex(...hslToRgb(h,Math.min(.82,Math.max(.38,s)),Math.min(.48,Math.max(.30,l))));
  const secondary=colorHex(...hslToRgb(h+145,Math.min(.68,Math.max(.38,s)),.39));
  const accent=colorHex(...hslToRgb(h+38,.66,.66));
  return {primary,secondary,accent,background:colorHex(...hslToRgb(h,.24,.965))};
}
async function handleLogo(file){
  if(!file)return;
  if(!/^image\/(png|jpeg|webp)$/.test(file.type))throw new Error('اختر صورة PNG أو JPG أو WEBP.');
  if(file.size>8*1024*1024)throw new Error('حجم الصورة الأصلية أكبر من 8 ميجابايت.');
  const image=new Image(),url=URL.createObjectURL(file);
  try{
    await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error('تعذّر قراءة صورة الشركة.'));image.src=url});
    const palette=createPalette(image),canvas=document.createElement('canvas'),scale=Math.min(1,520/Math.max(image.naturalWidth,image.naturalHeight));
    canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    let data=canvas.toDataURL('image/webp',.82);
    if(data.length>250000){const scale2=.66;canvas.width=Math.max(1,Math.round(canvas.width*scale2));canvas.height=Math.max(1,Math.round(canvas.height*scale2));canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);data=canvas.toDataURL('image/jpeg',.72)}
    if(data.length>280000)throw new Error('صورة الشركة كبيرة بعد الضغط. اختر صورة أصغر.');
    state.logoData=data;setTheme(palette);
    $('#budget-logo-preview').innerHTML='<img alt="" src="'+data+'">';$('#budget-logo-label').textContent='تم رفع صورة الشركة';
    message('تم استخراج ألوان الهوية من صورة الشركة وتطبيقها على معاينة الميزانية.','good');
  }finally{URL.revokeObjectURL(url)}
}
function selectedPeriods(){
  state.periods=periodList($('#budget-period-type').value,Number($('#budget-year').value)||2027,Number($('#budget-start-month').value)||1);
  $('#period-count-label').textContent=state.periods.length+' فترة';
  if(state.accounts.length)state.accounts.forEach(a=>{const old=Array.isArray(a.periodAmounts)?a.periodAmounts:[];a.periodAmounts=state.periods.map((_,i)=>old[i]===undefined?null:old[i])});
}
function amountForAccount(account){
  const values=Array.isArray(account.periodAmounts)?account.periodAmounts:[];
  const numbers=values.filter(x=>x!==null&&x!==undefined&&x!=='').map(Number).filter(Number.isFinite);
  return numbers.length?numbers.reduce((a,b)=>a+b,0):Number(account.totalAmount)||0;
}
function accountTotals(accounts){
  return accounts.reduce((sum,a)=>sum+amountForAccount(a),0);
}
function selectOptions(items, selected, placeholder){
  let html=placeholder?'<option value="">'+esc(placeholder)+'</option>':'';
  items.forEach(item=>{html+='<option value="'+esc(item)+'" '+(item===selected?'selected':'')+'>'+esc(item)+'</option>'});
  return html;
}
function renderGrid(target,accounts,editable){
  if(!accounts.length){target.innerHTML='<div class="budget-empty-state">لا توجد بنود في هذه الإدارة أو الميزانية.</div>';return}
  let html='<table class="budget-table"><thead><tr>'+
    '<th>الإدارة</th><th>فئة النفقة</th><th>بند المصروف</th><th>التفصيلي</th><th>الكميات</th>'+
    '<th>المصروف النصف سنوي لعام 2026</th><th>المتوسط الشهري</th><th>الإجمالي اليدوي</th>';
  state.periods.forEach(p=>html+='<th>'+esc(p.label)+'</th>');
  html+='<th>الافتراضات والمبررات</th><th>رمز الربط</th><th>إجراء</th></tr></thead><tbody>';
  accounts.forEach((a,i)=>{
    const departments=DEPARTMENTS.concat((a.department&&!DEPARTMENTS.includes(a.department))?['غير محددة']:[]);
    const categories=EXPENSE_CATEGORIES.concat((a.expenseCategory&&!EXPENSE_CATEGORIES.includes(a.expenseCategory))?[a.expenseCategory]:[]);
    html+='<tr data-index="'+i+'">'+
      '<td><select data-field="department" '+(editable?'':'disabled')+'>'+selectOptions(departments,a.department||'','اختر الإدارة')+'</select></td>'+
      '<td><select data-field="expenseCategory" '+(editable?'':'disabled')+'>'+selectOptions(categories,a.expenseCategory||'مصروفات أخرى','اختر الفئة')+'</select></td>'+
      '<td><input data-field="name" value="'+esc(a.name)+'" '+(editable?'':'disabled')+'></td>'+
      '<td><input data-field="detail" value="'+esc(a.detail||'')+'" '+(editable?'':'disabled')+'></td>'+
      '<td><input data-field="quantity" value="'+esc(a.quantity||'')+'" '+(editable?'':'disabled')+'></td>'+
      '<td><input class="amount-input" data-field="priorHalfYearAmount" type="number" step="0.0001" value="'+(a.priorHalfYearAmount==null?'':esc(a.priorHalfYearAmount))+'" '+(editable?'':'disabled')+'></td>'+
      '<td><input class="amount-input" data-field="monthlyAverage" type="number" step="0.0001" value="'+(a.monthlyAverage==null?'':esc(a.monthlyAverage))+'" '+(editable?'':'disabled')+'></td>'+
      '<td><input class="amount-input" data-field="totalAmount" type="number" step="0.0001" value="'+(a.totalAmount==null?'':esc(a.totalAmount))+'" '+(editable?'':'disabled')+'></td>';
    state.periods.forEach((p,j)=>{
      const v=Array.isArray(a.periodAmounts)?a.periodAmounts[j]:null;
      html+='<td><input class="amount-input" data-period="'+j+'" type="number" step="0.0001" value="'+(v==null?'':esc(v))+'" '+(editable?'':'disabled')+'></td>';
    });
    html+='<td><input data-field="assumptions" value="'+esc(a.assumptions||'')+'" '+(editable?'':'disabled')+'></td>'+
      '<td><input data-field="linkCode" value="'+esc(a.linkCode||'')+'" '+(editable?'':'disabled')+'></td>'+
      '<td class="budget-actions-cell">'+(editable?'<button class="budget-remove-row" type="button" data-remove="'+i+'" aria-label="حذف البند">حذف</button>':'—')+'</td></tr>';
  });
  html+='</tbody></table>';target.innerHTML=html;
  target.querySelectorAll('input[data-field],select[data-field],input[data-period]').forEach(input=>{
    input.addEventListener('change',()=>{
      const tr=input.closest('tr'),index=Number(tr.dataset.index),a=accounts[index];
      if(input.hasAttribute('data-period')){const j=Number(input.dataset.period);a.periodAmounts[j]=numberValue(input.value)}
      else if(input.dataset.field==='priorHalfYearAmount'||input.dataset.field==='monthlyAverage'||input.dataset.field==='totalAmount')a[input.dataset.field]=numberValue(input.value);
      else a[input.dataset.field]=input.value.trim();
      if(target.id==='budget-account-grid')updateGridTotalNote();
      else if(target.id==='budget-table-scroll'&&input.dataset.field==='department'&&state.current){
        renderDepartmentSummary(state.current);renderDashboardDetails(state.current);
      }
    });
  });
  target.querySelectorAll('[data-remove]').forEach(button=>button.addEventListener('click',()=>{
    const index=Number(button.dataset.remove);
    if(target.id==='budget-table-scroll'&&state.current){
      const selectedAccount=accounts[index];
      const originalIndex=(state.current.accounts||[]).indexOf(selectedAccount);
      if(originalIndex>=0)state.current.accounts.splice(originalIndex,1);
      renderDashboardDetails(state.current);
      return;
    }
    accounts.splice(index,1);renderGrid(target,accounts,editable);
  }));
}
function updateGridTotalNote(){
  const label=$('#period-count-label');if(label)label.textContent=state.periods.length+' فترة — '+state.accounts.length+' حساب';
}
function addAccount(){
  state.accounts.push({code:'ITEM-'+Date.now().toString(36)+'-'+(state.accounts.length+1),name:'',parentCode:'',department:'',expenseCategory:'مصروفات أخرى',detail:'',quantity:'',priorHalfYearAmount:null,monthlyAverage:null,totalAmount:null,assumptions:'',linkCode:'',periodAmounts:state.periods.map(()=>null)});
  renderGrid($('#budget-account-grid'),state.accounts,true);
  const inputs=$('#budget-account-grid').querySelectorAll('tbody tr:last-child input');if(inputs[0])inputs[0].focus();
}
function normalizeHeader(v){return String(v||'').toLowerCase().replace(/[ًٌٍَُِّْـ]/g,'').replace(/[\s_\-./\\]+/g,'').trim()}
function detectColumn(headers,terms){
  const normalized=headers.map(normalizeHeader);
  for(const term of terms){const ix=normalized.findIndex(h=>h.includes(normalizeHeader(term)));if(ix>=0)return ix}
  return -1;
}
function periodHeaderIndex(header,type,index){
  const h=normalizeHeader(header);
  if(type==='weekly'){
    const m=/(?:week|wk|اسبوع)(\d{1,2})/.exec(h);return m&&Number(m[1])===index+1?index:-1;
  }
  if(type==='monthly'){
    const month=state.periods[index];if(!month)return -1;
    const d=month.start.split('-'),m=Number(d[1])-1;
    const aliases=[normalizeHeader(MONTHS[m]),EN_MONTHS[m],String(m+1),String(m+1).padStart(2,'0')];
    return aliases.some(x=>h===x||h.includes(x)&&x.length>2)?index:-1;
  }
  if(type==='quarterly')return new RegExp('(?:q|quarter|ربع)'+(index+1)+'|الربع'+['الاول','الثاني','الثالث','الرابع'][index]).test(h)?index:-1;
  if(type==='semiannual')return new RegExp('(?:h|half|نصف)'+(index+1)+'|النصف'+(index===0?'الاول':'الثاني')).test(h)?index:-1;
  if(type==='annual')return (h.includes('annual')||h.includes('سنوي')||h==='year'||h==='اجمالي')?index:-1;
  return -1;
}
function fillSelect(select,headers,chosen,allowBlank){
  select.innerHTML='';
  if(allowBlank){const opt=document.createElement('option');opt.value='';opt.textContent='— لا يوجد —';select.appendChild(opt)}
  headers.forEach((h,i)=>{const opt=document.createElement('option');opt.value=String(i);opt.textContent=(i+1)+'. '+String(h||('عمود '+(i+1)));if(i===chosen)opt.selected=true;select.appendChild(opt)});
}
async function readExcel(file){
  if(!file)return;
  if(file.size>10*1024*1024)throw new Error('حجم ملف Excel يتجاوز 10 ميجابايت.');
  await TG.lib('xlsx');
  const buffer=await file.arrayBuffer(),workbook=XLSX.read(buffer,{type:'array',cellDates:false});
  const name=workbook.SheetNames[0];if(!name)throw new Error('لا توجد ورقة عمل في الملف.');
  const rows=XLSX.utils.sheet_to_json(workbook.Sheets[name],{header:1,defval:'',raw:true,blankrows:false});
  if(rows.length<2)throw new Error('الملف لا يحتوي على صفوف بيانات بعد العناوين.');
  const headerHints=['فئة النفقة','بند المصروف','التفصيلي','كميات','المتوسط الشهري','يناير','إجمالي المصروف السنوي'];
  const headerIndex=rows.findIndex(row=>{
    const normalized=normalizeHeader(row.join(' '));
    return headerHints.reduce((score,hint)=>score+(normalized.includes(normalizeHeader(hint))?1:0),0)>=4;
  });
  const actualHeaderIndex=headerIndex>=0?headerIndex:0;
  state.headers=rows[actualHeaderIndex].map((v,i)=>String(v||('عمود '+(i+1))).trim());
  state.rows=rows.slice(actualHeaderIndex+1).filter(row=>row.some(v=>String(v??'').trim()!==''));
  if(!state.rows.length)throw new Error('لم يتم العثور على حسابات في الملف.');
  state.importFileName=file.name;
  const code=detectColumn(state.headers,['رمز البند','رقم الحساب','كود الحساب','accountcode','accountnumber','accno','code']);
  const nm=detectColumn(state.headers,['بند المصروف','اسم الحساب','الحساب','accountname','accounttitle','name','description']);
  const parent=detectColumn(state.headers,['الحساب الرئيسي','رقم الحساب الرئيسي','parentcode','parentaccount']);
  const total=detectColumn(state.headers,['إجمالي المصروف السنوي','المبلغ التقديري','إجمالي المبلغ','المبلغ','الميزانية','budgetamount','amount','budget']);
  const department=detectColumn(state.headers,['الإدارة','القسم','department','division']);
  const category=detectColumn(state.headers,['فئة النفقة','expensecategory','expensecategory']);
  const detail=detectColumn(state.headers,['التفصيلي','النفصيلي','التفصيل','detail']);
  const quantity=detectColumn(state.headers,['كميات','الكميات','كمية','quantity']);
  const prior=detectColumn(state.headers,['المصروف النصف سنوي لعام 2026','المصروف النصف سنوي','priorhalfyearamount']);
  const average=detectColumn(state.headers,['المتوسط الشهري','monthlyaverage']);
  const assumptions=detectColumn(state.headers,['الافتراضات والمبررات','المبررات','assumptions']);
  const link=detectColumn(state.headers,['رمز الربط','linkcode']);
  fillSelect($('#map-code'),state.headers,code,true);
  fillSelect($('#map-name'),state.headers,nm>=0?nm:Math.min(1,state.headers.length-1),false);
  fillSelect($('#map-parent'),state.headers,parent,true);
  fillSelect($('#map-total'),state.headers,total,true);
  fillSelect($('#map-department'),state.headers,department,true);
  fillSelect($('#map-category'),state.headers,category,true);
  fillSelect($('#map-detail'),state.headers,detail,true);
  fillSelect($('#map-quantity'),state.headers,quantity,true);
  fillSelect($('#map-prior'),state.headers,prior,true);
  fillSelect($('#map-average'),state.headers,average,true);
  fillSelect($('#map-assumptions'),state.headers,assumptions,true);
  fillSelect($('#map-link'),state.headers,link,true);
  $('#budget-file-label').textContent=file.name+' — '+state.rows.length+' صف';
  $('#budget-import-mapping').hidden=false;
  renderPeriodColumnMapping();
  $('#budget-import-feedback').textContent='تمت قراءة الملف. راجع مطابقة الأعمدة ثم اعرض المعاينة.';
}
function renderPeriodColumnMapping(){
  const box=$('#budget-period-mapping');box.innerHTML='';
  const found=[];
  state.periods.forEach((period,i)=>{
    const matches=state.headers.map((header,index)=>({header,index,match:periodHeaderIndex(header,$('#budget-period-type').value,i)})).filter(x=>x.match>=0);
    if(matches.length)found.push({period,i,match:matches[0].index});
  });
  state.periodColumns=found;
  if(!found.length){box.innerHTML='<span class="budget-hint">لم تُكتشف أعمدة توزيع حسب الفترات. يمكن إدخال التوزيع يدوياً في الجدول.</span>';return}
  box.appendChild(Object.assign(document.createElement('span'),{className:'budget-hint',textContent:'الأعمدة التي تعرّف عليها النظام كفترات:'}));
  found.forEach(item=>{
    const label=document.createElement('label'),select=document.createElement('select');
    fillSelect(select,state.headers,item.match,true);
    label.append(document.createTextNode(item.period.label),select);item.select=select;box.appendChild(label);
  });
}
function applyImport(){
  const codeIndex=$('#map-code').value===''?-1:Number($('#map-code').value);
  const nameIndex=Number($('#map-name').value);
  const parentIndex=$('#map-parent').value===''?-1:Number($('#map-parent').value);
  const totalIndex=$('#map-total').value===''?-1:Number($('#map-total').value);
  const mapIndex=id=>$('#'+id)&&$('#'+id).value!==''?Number($('#'+id).value):-1;
  const importAmounts=$('#import-amounts').checked;
  const periods=state.periods,accounts=[];
  const seen=new Set();let lastCategory='مصروفات أخرى';
  const mapped=(row,id)=>{const index=mapIndex(id);return index<0?'':row[index]};
  state.rows.forEach((row,index)=>{
    const name=String(row[nameIndex]??'').trim();
    if(!name)return;
    const department=String(mapped(row,'map-department')||'').trim();
    const suppliedCode=codeIndex>=0?String(row[codeIndex]??'').trim():'';
    const code=suppliedCode||('IMP-'+Date.now().toString(36)+'-'+(index+1));
    const identity=(department||'')+'::'+code;
    if(seen.has(identity))throw new Error('رمز البند مكرر داخل الإدارة في السطر '+(index+2)+': '+code);
    seen.add(identity);
    const periodAmounts=periods.map(()=>null);
    if(importAmounts)state.periodColumns.forEach(item=>{
      if(item.select&&item.select.value!=='')periodAmounts[item.i]=numberValue(row[Number(item.select.value)]);
    });
    const categoryValue=String(mapped(row,'map-category')||'').trim();
    if(categoryValue)lastCategory=categoryValue;
    const category=lastCategory;
    accounts.push({
      code,name,parentCode:parentIndex>=0?String(row[parentIndex]??'').trim():'',
      department,expenseCategory:category,detail:String(mapped(row,'map-detail')||'').trim(),
      quantity:String(mapped(row,'map-quantity')||'').trim(),
      priorHalfYearAmount:importAmounts?numberValue(mapped(row,'map-prior')):null,
      monthlyAverage:importAmounts?numberValue(mapped(row,'map-average')):null,
      totalAmount:importAmounts&&totalIndex>=0?numberValue(row[totalIndex]):null,
      assumptions:String(mapped(row,'map-assumptions')||'').trim(),
      linkCode:String(mapped(row,'map-link')||'').trim(),
      periodAmounts
    });
  });
  if(!accounts.length)throw new Error('لم يتم استيراد بنود. تحقق من عمود «بند المصروف».');
  state.accounts=accounts;renderGrid($('#budget-account-grid'),state.accounts,true);updateGridTotalNote();
  const missing=accounts.filter(a=>!DEPARTMENTS.includes(a.department)).length;
  $('#budget-import-feedback').textContent='تمت معاينة '+accounts.length+' بنداً.'+(missing?' عيّن الإدارة لكل بند قبل الحفظ.':'');
  message('تم استيراد '+accounts.length+' بنداً بنجاح. راجع الإدارة وفئة النفقة والتوزيع الشهري قبل الإرسال.','good');
}
function resetCreateForm(){
  state.accounts=[];state.logoData='';state.theme={primary:'#173b57',secondary:'#2e7d73',accent:'#d4a857',background:'#f2f5f8'};
  $('#budget-title').value='';$('#budget-company').value='';$('#budget-logo-file').value='';$('#budget-logo-preview').textContent='＋';$('#budget-logo-label').textContent='رفع صورة الشركة';
  $('#budget-excel-file').value='';$('#budget-file-label').textContent='اختر ملف Excel أو اسحبه إلى هنا';$('#budget-import-mapping').hidden=true;
  $('#budget-account-grid').innerHTML='<div class="budget-empty-state">ارفع ملف الحسابات أو أضف حساباً جديداً لبدء إعداد الميزانية.</div>';
  setTheme(state.theme);selectedPeriods();$('#budget-title').focus();
}
function currentFormData(){
  const title=$('#budget-title').value.trim(),companyName=$('#budget-company').value.trim();
  if(!title||!companyName)throw new Error('أدخل اسم الميزانية واسم الشركة.');
  if(!state.accounts.length)throw new Error('استورد بنود Excel أو أضف بنداً واحداً على الأقل.');
  const missing=state.accounts.findIndex(a=>!DEPARTMENTS.includes(a.department));
  if(missing>=0)throw new Error('اختر الإدارة للبند رقم '+(missing+1)+' قبل حفظ الميزانية.');
  const unnamed=state.accounts.findIndex(a=>!String(a.name||'').trim());
  if(unnamed>=0)throw new Error('أدخل اسم بند المصروف في الصف '+(unnamed+1)+'.');
  return {title,companyName,periodType:$('#budget-period-type').value,fiscalYear:Number($('#budget-year').value),
    fiscalStartMonth:Number($('#budget-start-month').value),currency:$('#budget-currency').value,
    logoData:state.logoData,theme:state.theme,accounts:state.accounts};
}
async function submitBudget(){
  const button=$('#submit-budget');button.disabled=true;button.textContent='جارٍ حفظ الميزانية…';
  try{
    const result=await api('/api/budgets','POST',{budget:currentFormData()});
    resetCreateForm();message(result.message||'تم حفظ الميزانية وإرسالها للمراجعة.', 'good');
    await loadBudgets();showTab('list');
  }catch(error){message(error.message,'error')}
  finally{button.disabled=false;button.textContent='حفظ الميزانية وإرسالها للمراجعة'}
}
function showTab(tab){
  const create=tab==='create';$('#create-panel').hidden=!create;$('#list-panel').hidden=create;
  $('#tab-create').classList.toggle('active',create);$('#tab-list').classList.toggle('active',!create);
  $('#tab-create').setAttribute('aria-selected',String(create));$('#tab-list').setAttribute('aria-selected',String(!create));
}
function budgetSummary(record){
  const total=accountTotals(record.accounts||[]);
  return {total,accounts:(record.accounts||[]).length};
}
function budgetActorLabel(actor){
  if(!actor)return 'غير مسجل';
  const name=String(actor.displayName||actor.username||actor.email||'غير مسجل');
  const identifier=String(actor.username||actor.email||'');
  return identifier&&identifier!==name?name+' ('+identifier+')':name;
}
function renderBudgets(){
  const box=$('#budget-list');box.innerHTML='';
  $('#budget-count').textContent=String(state.budgets.length);
  if(!state.budgets.length){box.innerHTML='<div class="budget-empty-state">لا توجد ميزانيات متاحة لحسابك حالياً. ستظهر هنا الميزانيات التي أنشأتها أو التي اعتمدت وشاركتها الإدارة معك.</div>';return}
  state.budgets.forEach(record=>{
    const summary=budgetSummary(record),card=document.createElement('article');card.className='budget-card';
    const logo=record.logoData?'<img alt="" src="'+record.logoData+'">':esc((record.companyName||'ش').slice(0,1));
    const approved=(record.approvalStatus||'approved')==='approved';
    const status=!approved?'بانتظار الاعتماد':record.pendingSharing?'معتمدة — بانتظار المشاركة':record.permission==='manage'?'معتمدة — إدارة':record.permission==='edit'?'معتمدة — تعديل':'معتمدة';
    const creator=budgetActorLabel(record.createdBy);
    const approver=budgetActorLabel(record.approvedBy);
    const audit='<div class="budget-card-audit"><span>أُعدّت بواسطة: '+esc(creator)+'</span>'+
      (approved?'<span>اعتمدها: '+esc(approver||'اعتماد سابق')+'</span>':'<span>الاعتماد: بانتظار المراجعة الإدارية</span>')+
      '<span>المصدر: '+esc(record.sourceName||'مركز أدوات - تطوير الذات')+'</span></div>';
    card.innerHTML='<div class="budget-card-head"><div class="budget-card-logo">'+logo+'</div><div class="budget-card-title"><strong>'+esc(record.title)+'</strong><small>'+esc(record.companyName)+'</small></div><span class="budget-card-status">'+status+'</span></div>'+
      '<div class="budget-card-meta"><span>'+esc(PERIODS[record.periodType]||record.periodType)+'</span><span>السنة '+esc(record.fiscalYear)+'</span><span>'+summary.accounts+' حساب</span><span>'+money(summary.total,record.currency)+'</span></div>'+
      audit+
      '<div class="budget-card-actions"><button type="button" class="btn primary" data-open="'+esc(record.id)+'">فتح الميزانية</button>'+
      (state.access.canApprove&&!approved?'<button type="button" class="btn primary" data-approve="'+esc(record.id)+'">اعتماد سلامة الميزانية</button>':'')+
      (state.access.canManage&&approved?'<button type="button" class="btn" data-share="'+esc(record.id)+'">إدارة المشاركة</button>':'')+
      (state.access.canDelete?'<button type="button" class="btn danger" data-delete="'+esc(record.id)+'">حذف</button>':'')+
      '</div>';
    box.appendChild(card);
  });
  box.querySelectorAll('[data-open]').forEach(b=>b.addEventListener('click',()=>openBudget(b.dataset.open)));
  box.querySelectorAll('[data-approve]').forEach(b=>b.addEventListener('click',()=>approveBudget(b.dataset.approve)));
  box.querySelectorAll('[data-share]').forEach(b=>b.addEventListener('click',()=>openSharing(b.dataset.share)));
  box.querySelectorAll('[data-delete]').forEach(b=>b.addEventListener('click',()=>deleteBudget(b.dataset.delete)));
}
async function loadBudgets(){
  try{
    const data=await api('/api/budgets');state.budgets=data.budgets||[];renderBudgets();
  }catch(error){$('#budget-list').innerHTML='<div class="budget-empty-state">'+esc(error.message)+'</div>'}
}
async function openBudget(id){
  try{
    const data=await api('/api/budgets/'+encodeURIComponent(id));state.current=data.budget;state.currentPermission=state.current.permission||'view';
    showDashboard(state.current);
  }catch(error){message(error.message,'error');await loadBudgets()}
}
function departmentOf(account){
  return DEPARTMENTS.includes(account.department)?account.department:'غير محددة';
}
function renderDepartmentSummary(record){
  const box=$('#budget-department-summary');
  if(!box)return;
  const all=record.accounts||[];
  const totals=DEPARTMENTS.map(department=>{
    const accounts=all.filter(a=>departmentOf(a)===department);
    return {department,total:accountTotals(accounts),count:accounts.length};
  });
  const unassigned=all.filter(a=>departmentOf(a)==='غير محددة');
  if(unassigned.length)totals.push({department:'غير محددة',total:accountTotals(unassigned),count:unassigned.length});
  const grand=accountTotals(all);
  const selected=$('#budget-department-filter').value||'all';
  box.innerHTML='<button type="button" class="budget-dept-card '+(selected==='all'?'active':'')+'" data-department="all"><span>الميزانية العامة · جميع الإدارات</span><strong>'+esc(money(grand,record.currency))+'</strong><small>'+all.length+' بند</small></button>'+
    totals.map(item=>'<button type="button" class="budget-dept-card '+(selected===item.department?'active':'')+'" data-department="'+esc(item.department)+'"><span>'+esc(item.department)+'</span><strong>'+esc(money(item.total,record.currency))+'</strong><small>'+item.count+' بند</small></button>').join('');
  box.querySelectorAll('[data-department]').forEach(button=>button.addEventListener('click',()=>{
    $('#budget-department-filter').value=button.dataset.department;
    renderDepartmentSummary(record);renderDashboardDetails(record);
  }));
}
function renderDashboardDetails(record){
  const selected=$('#budget-department-filter').value||'all';
  const all=record.accounts||[];
  const accounts=selected==='all'?all:all.filter(a=>departmentOf(a)===selected);
  const total=accountTotals(accounts);
  const totals=state.periods.map((_,i)=>accounts.reduce((sum,a)=>sum+(Number((a.periodAmounts||[])[i])||0),0));
  const editable=record.permission==='edit'||record.permission==='manage'||state.currentPermission==='edit'||state.currentPermission==='manage';
  $('#budget-kpis').innerHTML=[
    ['إجمالي المخصصات',money(total,record.currency)],
    ['عدد البنود',String(accounts.length)],
    ['عدد الفترات',String(state.periods.length)],
    ['النطاق',selected==='all'?'جميع الإدارات':selected]
  ].map(x=>'<div class="budget-kpi"><span>'+esc(x[0])+'</span><strong>'+esc(x[1])+'</strong></div>').join('');
  const chart=$('#budget-period-chart'),maximum=Math.max(1,...totals);chart.innerHTML='';
  if(!totals.some(x=>x!==0))chart.innerHTML='<div class="budget-empty-state">لا توجد مخصصات موزعة على فترات هذا النطاق بعد.</div>';
  else state.periods.forEach((period,i)=>{
    const value=totals[i],bar=document.createElement('div');bar.className='budget-period-bar';
    bar.innerHTML='<b>'+esc(money(value,record.currency))+'</b><i style="--bar-height:'+Math.max(4,Math.round(value/maximum*110))+'px"></i><small>'+esc(period.label)+'</small>';
    chart.appendChild(bar);
  });
  $('#budget-permission-label').textContent=(editable?'لديك صلاحية تعديل هذه الميزانية. ':'هذه الميزانية للعرض فقط. ')+(selected==='all'?'يعرض الجدول البنود من جميع الإدارات.':'يعرض الجدول بنود '+selected+' فقط.');
  renderGrid($('#budget-table-scroll'),accounts,editable);
  $('#budget-edit-actions').hidden=!editable;
  $('#budget-export').textContent=selected==='all'?'تصدير الميزانية العامة Excel':'تصدير ميزانية الإدارة Excel';
}
function showDashboard(record){
  $('#budget-workspace').hidden=true;$('#budget-dashboard').hidden=false;
  (record.accounts||[]).forEach(a=>{if(!a.department)a.department='غير محددة';if(!a.expenseCategory)a.expenseCategory='مصروفات أخرى'});
  const permission=record.permission||state.currentPermission;
  state.periods=periodList(record.periodType,record.fiscalYear,record.fiscalStartMonth);
  $('#dashboard-title').textContent=record.title;
  $('#budget-brand-company').textContent=record.companyName;
  $('#budget-brand-meta').textContent='السنة المالية '+record.fiscalYear+' · '+(record.currency||'');
  $('#budget-brand-period').textContent=PERIODS[record.periodType]||record.periodType;
  $('#budget-brand-logo').innerHTML=record.logoData?'<img alt="" src="'+record.logoData+'">':esc((record.companyName||'ش').slice(0,1));
  const approved=(record.approvalStatus||'approved')==='approved';
  const creator=budgetActorLabel(record.createdBy),approver=budgetActorLabel(record.approvedBy);
  const audit=[
    '<span><b>أُعدّت بواسطة:</b> '+esc(creator)+'</span>',
    approved?'<span><b>اعتمدها:</b> '+esc(approver||'اعتماد سابق')+(record.approvedAt?' · '+esc(new Date(record.approvedAt).toLocaleString('ar-YE')):'')+'</span>':'<span><b>حالة الاعتماد:</b> بانتظار اعتماد المسؤول الإداري</span>',
    '<span><b>المصدر:</b> '+esc(record.sourceName||'مركز أدوات - تطوير الذات')+'</span>'
  ];
  $('#budget-audit-strip').innerHTML=audit.join('');
  setTheme(record.theme||{});
  const select=$('#budget-department-filter');
  select.innerHTML='<option value="all">جميع الإدارات — الميزانية العامة</option>'+DEPARTMENTS.map(d=>'<option value="'+esc(d)+'">'+esc(d)+'</option>').join('');
  if((record.accounts||[]).some(a=>departmentOf(a)==='غير محددة'))select.innerHTML+='<option value="غير محددة">بنود غير مصنفة</option>';
  select.value='all';
  renderDepartmentSummary(record);renderDashboardDetails(record);
  $('#budget-export').hidden=false;
}
async function saveBudgetEdits(){
  const record=state.current;if(!record)return;
  const button=$('#budget-save-edits'),selectedDepartment=$('#budget-department-filter').value||'all';
  button.disabled=true;
  try{
    const payload={...record,accounts:record.accounts};
    delete payload.permission;
    await api('/api/budgets/'+encodeURIComponent(record.id),'PUT',{budget:payload});
    state.current={...record,...payload,approvalStatus:'pending',approvedBy:null,approvedAt:'',sourceName:'مركز أدوات - تطوير الذات'};
    message('تم حفظ تعديلات الميزانية بنجاح. عادت الميزانية إلى انتظار الاعتماد بعد التعديل.','good');
    await loadBudgets();
    showDashboard(state.current);
    $('#budget-department-filter').value=selectedDepartment;
    renderDepartmentSummary(state.current);renderDashboardDetails(state.current);
  }catch(error){message(error.message,'error')}
  finally{button.disabled=false}
}
function hideDashboard(){
  $('#budget-dashboard').hidden=true;$('#budget-workspace').hidden=false;state.current=null;showTab('list');
  setTheme({primary:'#173b57',secondary:'#2e7d73',accent:'#d4a857',background:'#f2f5f8'});
}
async function exportBudget(){
  if(!state.current)return;
  try{
    await TG.lib('xlsx');
    const r=state.current,selected=$('#budget-department-filter').value||'all';
    const accounts=(r.accounts||[]).filter(a=>selected==='all'||departmentOf(a)===selected);
    const approved=(r.approvalStatus||'approved')==='approved';
    const departmentLabel=selected==='all'?'جميع الإدارات':selected;
    let headers,rows;
    if(r.periodType==='monthly'){
      headers=['م','الإدارة','فئة النفقة','بند المصروف','التفصيلي','كميات','المصروف النصف سنوي لعام 2026','المتوسط الشهري',
        'يناير','فبراير','مارس','إجمالي Q1','أبريل','مايو','يونيو','إجمالي Q2',
        'يوليو','أغسطس','سبتمبر','إجمالي Q3','أكتوبر','نوفمبر','ديسمبر','إجمالي Q4',
        'إجمالي المصروف السنوي','الافتراضات والمبررات','رمز الربط'];
      rows=accounts.map((a,index)=>{
        const months=Array(12).fill(null);
        state.periods.forEach((period,i)=>{
          const monthIndex=new Date(period.start+'T00:00:00Z').getUTCMonth();
          months[monthIndex]=(a.periodAmounts||[])[i]??null;
        });
        const amount=m=>Number(months[m])||0;
        const q1=amount(0)+amount(1)+amount(2),q2=amount(3)+amount(4)+amount(5);
        const q3=amount(6)+amount(7)+amount(8),q4=amount(9)+amount(10)+amount(11);
        const annual=months.some(v=>v!==null&&v!==undefined)?months.reduce((sum,v)=>sum+(Number(v)||0),0):Number(a.totalAmount)||0;
        return [index+1,departmentOf(a),a.expenseCategory||'مصروفات أخرى',a.name,a.detail||'',a.quantity||'',
          a.priorHalfYearAmount??'',a.monthlyAverage??'',months[0]??'',months[1]??'',months[2]??'',q1,
          months[3]??'',months[4]??'',months[5]??'',q2,months[6]??'',months[7]??'',months[8]??'',q3,
          months[9]??'',months[10]??'',months[11]??'',q4,annual,a.assumptions||'',a.linkCode||''];
      });
    }else{
      headers=['م','الإدارة','فئة النفقة','بند المصروف','التفصيلي','كميات','المصروف النصف سنوي لعام 2026','المتوسط الشهري',
        ...state.periods.map(p=>p.label),'إجمالي المصروف السنوي','الافتراضات والمبررات','رمز الربط'];
      rows=accounts.map((a,index)=>[index+1,departmentOf(a),a.expenseCategory||'مصروفات أخرى',a.name,a.detail||'',a.quantity||'',
        a.priorHalfYearAmount??'',a.monthlyAverage??'',
        ...(a.periodAmounts||[]),amountForAccount(a),a.assumptions||'',a.linkCode||'']);
    }
    const metadata=[
      ['الميزانية التقديرية',r.title],['الشركة',r.companyName],['السنة المالية',r.fiscalYear],
      ['النطاق',departmentLabel],['الدورية',PERIODS[r.periodType]],['العملة',r.currency],
      ['أُعدّت بواسطة',budgetActorLabel(r.createdBy)],['حالة الاعتماد',approved?'معتمدة':'بانتظار الاعتماد'],
      ['اعتمدها',approved?(budgetActorLabel(r.approvedBy)||'اعتماد سابق'):''],
      ['تاريخ الاعتماد',approved&&r.approvedAt||''],['المصدر',r.sourceName||'مركز أدوات - تطوير الذات'],[]
    ];
    const ws=XLSX.utils.aoa_to_sheet([...metadata,headers,...rows]);
    ws['!cols']=headers.map((_,i)=>({wch:i===3||i===4||i===25?28:(i<8?20:15)}));
    const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,selected==='all'?'الميزانية العامة':'ميزانية الإدارة');
    const safe=String(selected==='all'?'جميع-الإدارات':selected).replace(/[\\/:*?"<>|]/g,'-');
    XLSX.writeFile(wb,'ميزانية-'+String(r.companyName||'شركة').replace(/[\\/:*?"<>|]/g,'-')+'-'+safe+'-'+r.fiscalYear+'.xlsx');
  }catch(error){message(error.message||'تعذّر تصدير Excel.','error')}
}
async function downloadTemplate(){
  try{
    await TG.lib('xlsx');
    const type=$('#budget-period-type').value||'monthly';
    const year=Number($('#budget-year').value)||2027;
    const startMonth=Number($('#budget-start-month').value)||1;
    const periods=periodList(type,year,startMonth);
    const periodHeaders=type==='weekly'?periods.map((_,i)=>'Week '+(i+1)):
      type==='quarterly'?periods.map((_,i)=>'Q'+(i+1)):
      type==='semiannual'?periods.map((_,i)=>'H'+(i+1)):
      type==='annual'?['Annual']:periods.map(p=>p.label);
    const headers=['رمز البند','الإدارة','فئة النفقة','بند المصروف','التفصيلي','الكميات',
      'المصروف النصف سنوي لعام 2026','المتوسط الشهري',...periodHeaders,
      'الافتراضات والمبررات','رمز الربط'];
    const rows=[
      ['نموذج إدخال بيانات الميزانية التقديرية'],
      ['أدخل كل بند في صف مستقل أسفل العناوين. لا تحذف صف العناوين أو تغيّر أسماء الأعمدة.'],
      ['الدورية',PERIODS[type]||type,'السنة المالية',year,'بداية السنة المالية',MONTHS[startMonth-1]],
      headers
    ];
    const ws=XLSX.utils.aoa_to_sheet(rows);
    ws['!cols']=headers.map((header,i)=>({wch:
      i===3||i===4?28:
      header==='الافتراضات والمبررات'?32:
      i===0||i===1||i===2||i===5||i===6||i===7?21:16
    }));
    ws['!autofilter']={ref:XLSX.utils.encode_range({s:{r:3,c:0},e:{r:3,c:headers.length-1}})};

    const guideRows=[
      ['تعليمات تعبئة نموذج الميزانية'],
      ['1. أدخل كل بند مصروف في صف مستقل أسفل صف العناوين في ورقة «نموذج الميزانية».'],
      ['2. اختر إحدى الإدارات العشر لكل بند، ولا تترك خانة الإدارة فارغة.'],
      ['3. اكتب فئة النفقة وبند المصروف والتفصيلي والكميات حسب الحاجة.'],
      ['4. أدخل المخصصات في أعمدة الفترات الظاهرة في النموذج؛ فهي تتغير حسب دورية الميزانية المختارة.'],
      ['5. رمز البند اختياري؛ اتركه فارغاً ليُنشئ النظام رمزاً تلقائياً، أو أدخل رمزاً فريداً لكل بند داخل إدارته.'],
      ['6. الأعمدة الخاصة بالافتراضات والمبررات ورمز الربط اختيارية ويمكن تركها فارغة.'],
      ['7. بعد التعبئة احفظ الملف بصيغة XLSX، ثم ارفعه من قسم «استيراد الحسابات من Excel».'],
      ['مهم: لا تغيّر أسماء الأعمدة ولا تحذف صف العناوين.'],
      ['الإدارات المعتمدة'],
      ...DEPARTMENTS.map(department=>[department]),
      ['فئات النفقة المعتمدة'],
      ...EXPENSE_CATEGORIES.map(category=>[category])
    ];
    const guide=XLSX.utils.aoa_to_sheet(guideRows);
    guide['!cols']=[{wch:92}];

    const wb=XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb,ws,'نموذج الميزانية');
    XLSX.utils.book_append_sheet(wb,guide,'تعليمات');
    XLSX.writeFile(wb,'نموذج-الميزانية-'+type+'-'+year+'.xlsx');
  }catch(error){message(error.message||'تعذّر تنزيل نموذج Excel.','error')}
}
async function openSharing(id){
  if(!state.access.canManage)return;
  const record=state.budgets.find(x=>x.id===id);if(!record)return;
  state.sharingBudget=record;state.shareOptions=new Map();
  (record.viewers||[]).forEach(name=>state.shareOptions.set(name,'view'));
  (record.editors||[]).forEach(name=>state.shareOptions.set(name,'edit'));
  $('#share-budget-name').textContent=record.title+' — '+record.companyName;
  $('#share-search').value='';
  $('#budget-share-panel').hidden=false;document.body.style.overflow='hidden';
  try{
    const data=await api('/api/budgets/users');state.users=data.users||[];renderShareUsers();
  }catch(error){$('#share-users').textContent=error.message}
}
function renderShareUsers(){
  const box=$('#share-users'),query=normalizeHeader($('#share-search').value);
  const list=state.users.filter(user=>normalizeHeader((user.displayName||'')+' '+(user.username||'')+' '+(user.email||'')).includes(query));
  $('#share-user-count').textContent=list.length+' عضو';
  box.innerHTML='';
  if(!list.length){box.innerHTML='<div class="budget-empty-state">لا يوجد أعضاء مطابقون للبحث.</div>';return}
  list.forEach(user=>{
    const row=document.createElement('div');row.className='budget-share-user';
    const userKey=String(user.key||'');
    const isCreator=state.sharingBudget&&state.sharingBudget.createdBy&&state.sharingBudget.createdBy.key===userKey;
    const role=state.shareOptions.get(userKey)||'none';
    const identityLabel=user.username||user.email||'';
    row.innerHTML='<div><strong>'+esc(user.displayName)+'</strong><small>'+esc(identityLabel)+(isCreator?' · منشئ الميزانية (تظهر له تلقائياً)':' · '+esc(user.role))+'</small></div>'+
      '<select data-user="'+esc(userKey)+'" '+(isCreator?'disabled':'')+'><option value="none">بدون صلاحية</option><option value="view">مشاهدة فقط</option><option value="edit">مشاهدة وتعديل</option></select>';
    box.appendChild(row);
    const select=row.querySelector('select');select.value=isCreator?'none':role;
    select.addEventListener('change',()=>state.shareOptions.set(userKey,select.value));
  });
}
async function saveSharing(){
  if(!state.sharingBudget)return;
  const button=$('#save-budget-sharing');button.disabled=true;
  try{
    const viewers=[],editors=[];
    state.shareOptions.forEach((mode,username)=>{if(mode==='view')viewers.push(username);if(mode==='edit')editors.push(username)});
    await api('/api/budgets/'+encodeURIComponent(state.sharingBudget.id)+'/sharing','POST',{viewers,editors});
    closeSharing();message('تم حفظ صلاحيات المشاركة. سيظهر لكل عضو ما تسمح به صلاحيته فقط.','good');await loadBudgets();
  }catch(error){message(error.message,'error')}
  finally{button.disabled=false}
}
function closeSharing(){ $('#budget-share-panel').hidden=true;document.body.style.overflow='';state.sharingBudget=null; }
async function approveBudget(id){
  const record=state.budgets.find(x=>x.id===id);if(!record||!state.access.canApprove)return;
  if(!window.confirm('هل راجعت الميزانية وتؤكد سلامة بياناتها واعتمادها؟'))return;
  try{
    await api('/api/budgets/'+encodeURIComponent(id)+'/approval','POST',{});
    message('تم اعتماد الميزانية وتسجيل اسم المعتمد.','good');await loadBudgets();
  }catch(error){message(error.message,'error')}
}
async function deleteBudget(id){
  const record=state.budgets.find(x=>x.id===id);if(!record||!state.access.canDelete)return;
  if(!window.confirm('هل تريد حذف الميزانية «'+record.title+'» نهائياً؟'))return;
  try{await api('/api/budgets/'+encodeURIComponent(id),'DELETE');message('تم حذف الميزانية.','good');await loadBudgets()}
  catch(error){message(error.message,'error')}
}
async function loadApprovalSettings(){
  if(!state.access||!state.access.isOwner)return;
  const panel=$('#budget-approval-settings'),select=$('#budget-approver-select');
  panel.hidden=false;
  const data=await api('/api/budgets/settings');
  select.innerHTML='<option value="">لا يوجد مسؤول اعتماد محدد</option>';
  (data.approvers||[]).forEach(user=>{
    const option=document.createElement('option');option.value=user.username;
    option.textContent=user.displayName+' ('+user.username+') — '+(user.role==='owner'?'مالك النظام':'مدير');
    select.appendChild(option);
  });
  select.value=data.approverUsername||'';
}
async function saveApprovalSettings(){
  const button=$('#save-budget-approver');button.disabled=true;
  try{
    const data=await api('/api/budgets/settings','PUT',{approverUsername:$('#budget-approver-select').value});
    message(data.approverUsername?'تم تعيين '+data.approverDisplayName+' مسؤولاً لاعتماد الميزانيات.':'تم إلغاء تعيين مسؤول الاعتماد.','good');
  }catch(error){message(error.message,'error')}
  finally{button.disabled=false}
}
async function init(){
  try{
    const token=await TG.getIdToken();
    if(!token){TG.goLogin();return}
    state.access=await api('/api/budgets/access');
    $('#budget-access-note').hidden=false;
    $('#budget-access-note').textContent=state.access.isOwner?
      'أنت مالك النظام: يمكنك حذف الميزانيات وتعيين مسؤول الاعتماد وإدارة المشاركات.':
      state.access.canApprove?
      'لديك صلاحية اعتماد الميزانيات بصفتك المدير الذي عيّنه مالك النظام. لا تملك صلاحية حذفها.':
      state.access.canManage?
      'لديك صلاحية إدارة الميزانيات ومشاركتها، لكن الاعتماد والحذف محصوران بالصلاحيات المحددة.':
      'يمكنك إعداد الميزانية وإرسالها للمراجعة. ستظهر لك بحالة انتظار الاعتماد، ولا تظهر لبقية الأعضاء حتى يعتمدها المسؤول الإداري.';
    $('#budget-list-heading').textContent=state.access.canManage?'كل الميزانيات — الإدارة والاعتماد':'الميزانيات التي يمكنك الوصول إليها';
    $('#budget-list-description').textContent=state.access.canManage?'راجع الميزانيات المرسلة، واعتمدها إذا كنت مسؤول الاعتماد، ثم أدر المشاركة.':'تظهر هنا الميزانيات التي أنشأتها أو التي اعتمدتها الإدارة وشاركتها معك.';
    await loadApprovalSettings();
    await loadBudgets();
    showTab('create');
  }catch(error){
    message(error.message,'error');
    if(/سجّل الدخول|انتهت جلسة|حساب عضوية/.test(error.message))TG.goLogin();
  }
}
$('#budget-period-type').addEventListener('change',()=>{selectedPeriods();renderPeriodColumnMapping();if(state.accounts.length)renderGrid($('#budget-account-grid'),state.accounts,true)});
$('#budget-year').addEventListener('change',()=>{selectedPeriods();renderPeriodColumnMapping();if(state.accounts.length)renderGrid($('#budget-account-grid'),state.accounts,true)});
$('#budget-start-month').addEventListener('change',()=>{selectedPeriods();renderPeriodColumnMapping();if(state.accounts.length)renderGrid($('#budget-account-grid'),state.accounts,true)});
$('#budget-logo-file').addEventListener('change',e=>handleLogo(e.target.files[0]).catch(err=>message(err.message,'error')));
$('#budget-excel-file').addEventListener('change',e=>readExcel(e.target.files[0]).catch(err=>message(err.message,'error')));
$('#apply-import').addEventListener('click',()=>{try{applyImport()}catch(error){$('#budget-import-feedback').textContent=error.message;message(error.message,'error')}});
$('#download-template').addEventListener('click',downloadTemplate);
$('#add-budget-account').addEventListener('click',addAccount);
$('#submit-budget').addEventListener('click',submitBudget);
$('#tab-create').addEventListener('click',()=>showTab('create'));
$('#tab-list').addEventListener('click',()=>showTab('list'));
$('#refresh-budgets').addEventListener('click',loadBudgets);
$('#budget-back-list').addEventListener('click',hideDashboard);
$('#budget-export').addEventListener('click',exportBudget);
$('#budget-department-filter').addEventListener('change',()=>{if(state.current){renderDepartmentSummary(state.current);renderDashboardDetails(state.current)}});
$('#budget-save-edits').addEventListener('click',saveBudgetEdits);
$('#save-budget-sharing').addEventListener('click',saveSharing);
$('#save-budget-approver').addEventListener('click',saveApprovalSettings);
$('#share-search').addEventListener('input',renderShareUsers);
document.querySelectorAll('[data-close-share]').forEach(el=>el.addEventListener('click',closeSharing));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#budget-share-panel').hidden)closeSharing()});
setTheme(state.theme);selectedPeriods();
window.addEventListener('load',()=>{init().catch(error=>message(error.message,'error'))},{once:true});
})();