/* الميزانية التقديرية — الواجهة الأمامية */
(function(){
'use strict';
const $=s=>document.querySelector(s);
const state={
  access:null, budgets:[], users:[], versions:[], accounts:[], periods:[], headers:[], rows:[],
  rowDepartments:[], importSheetNames:[], periodColumns:[], accountCatalog:null, gridZoom:1, logoData:'',
  varianceReports:[], currentVariance:null, varianceCapabilities:{canEdit:false,canApprove:false},
  theme:{primary:'#173b57',secondary:'#2e7d73',accent:'#d4a857',background:'#f2f5f8'},
  current:null, currentPermission:'', editingBudgetId:null, editingBudgetRecord:null,
  sharingBudget:null, shareOptions:new Map(), importFileName:''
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
    if(!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(data))throw new Error('تعذر التحقق من صورة الشركة بعد تجهيزها.');
    state.logoData=data;setTheme(palette);
    const preview=$('#budget-logo-preview');preview.replaceChildren();
    const logoImage=document.createElement('img');logoImage.alt='';logoImage.src=data;preview.appendChild(logoImage);
    $('#budget-logo-label').textContent='تم رفع صورة الشركة';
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
    '<th>رمز الحساب</th><th>رمز الحساب الرئيسي</th><th>الإدارة</th><th>فئة النفقة</th><th>بند المصروف</th><th>التفصيلي</th><th>الكميات</th>'+
    '<th>المصروف النصف سنوي لعام 2026</th><th>المتوسط الشهري</th><th>الإجمالي اليدوي</th>';
  state.periods.forEach(p=>html+='<th>'+esc(p.label)+'</th>');
  html+='<th>الافتراضات والمبررات</th><th>رمز الربط</th><th>إجراء</th></tr></thead><tbody>';
  accounts.forEach((a,i)=>{
    const departments=DEPARTMENTS.concat((a.department&&!DEPARTMENTS.includes(a.department))?['غير محددة']:[]);
    const categories=EXPENSE_CATEGORIES.concat((a.expenseCategory&&!EXPENSE_CATEGORIES.includes(a.expenseCategory))?[a.expenseCategory]:[]);
    html+='<tr data-index="'+i+'">'+
      '<td><input data-field="code" value="'+esc(a.code||'')+'" '+(editable?'':'disabled')+'></td>'+
      '<td><input data-field="parentCode" value="'+esc(a.parentCode||'')+'" '+(editable?'':'disabled')+'></td>'+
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
const BUDGET_GRID_ZOOM_MIN=0.6,BUDGET_GRID_ZOOM_MAX=1.5,BUDGET_GRID_ZOOM_STEP=0.1;
function setBudgetGridZoom(value){
  state.gridZoom=Math.max(BUDGET_GRID_ZOOM_MIN,Math.min(BUDGET_GRID_ZOOM_MAX,Math.round(value*10)/10));
  const grid=$('#budget-account-grid');
  if(grid)grid.style.setProperty('--budget-grid-zoom',String(state.gridZoom));
  const label=$('#budget-grid-zoom-level');
  if(label)label.textContent=Math.round(state.gridZoom*100)+'%';
  const out=$('#budget-grid-zoom-out'),inc=$('#budget-grid-zoom-in');
  if(out)out.disabled=state.gridZoom<=BUDGET_GRID_ZOOM_MIN;
  if(inc)inc.disabled=state.gridZoom>=BUDGET_GRID_ZOOM_MAX;
}
async function toggleBudgetFullscreen(){
  const section=$('#budget-accounts-section');
  if(!section)return;
  try{
    if(document.fullscreenElement===section)await document.exitFullscreen();
    else if(section.requestFullscreen)await section.requestFullscreen({navigationUI:'hide'});
    else throw new Error('المتصفح الحالي لا يدعم وضع ملء الشاشة.');
  }catch(error){message(error.message||'تعذّر فتح وضع ملء الشاشة.','error')}
}
function syncBudgetFullscreenButton(){
  const button=$('#budget-grid-fullscreen');
  if(!button)return;
  const active=document.fullscreenElement===$('#budget-accounts-section');
  button.textContent=active?'⤢ إنهاء ملء الشاشة':'⛶ ملء الشاشة';
  button.setAttribute('aria-pressed',String(active));
}
function addAccount(){
  state.accounts.push({code:'ITEM-'+Date.now().toString(36)+'-'+(state.accounts.length+1),name:'',parentCode:'',department:'',expenseCategory:'مصروفات أخرى',detail:'',quantity:'',priorHalfYearAmount:null,monthlyAverage:null,totalAmount:null,assumptions:'',linkCode:'',periodAmounts:state.periods.map(()=>null)});
  renderGrid($('#budget-account-grid'),state.accounts,true);
  const inputs=$('#budget-account-grid').querySelectorAll('tbody tr:last-child input');if(inputs[0])inputs[0].focus();
}
function normalizeHeader(v){return String(v||'').toLowerCase().replace(/[أإآٱ]/g,'ا').replace(/[ًٌٍَُِّْـ]/g,'').replace(/[\s_\-./\\]+/g,'').trim()}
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
  if(!workbook.SheetNames.length)throw new Error('لا توجد أوراق عمل في الملف.');
  const headerHints=['فئة النفقة','بند المصروف','التفصيلي','كميات','المتوسط الشهري','يناير','إجمالي المصروف السنوي'];
  const matches=[];
  workbook.SheetNames.forEach(sheetName=>{
    const sheetRows=XLSX.utils.sheet_to_json(workbook.Sheets[sheetName],{header:1,defval:'',raw:true,blankrows:false});
    if(!sheetRows.length)return;
    const headerIndex=sheetRows.findIndex(row=>{
      const normalized=normalizeHeader(row.join(' '));
      return headerHints.reduce((score,hint)=>score+(normalized.includes(normalizeHeader(hint))?1:0),0)>=4;
    });
    if(headerIndex>=0)matches.push({sheetName,sheetRows,headerIndex});
  });
  // Preserve support for a simple one-sheet account workbook with non-standard headings.
  if(!matches.length&&workbook.SheetNames.length===1){
    const sheetName=workbook.SheetNames[0];
    const sheetRows=XLSX.utils.sheet_to_json(workbook.Sheets[sheetName],{header:1,defval:'',raw:true,blankrows:false});
    if(sheetRows.length>=2)matches.push({sheetName,sheetRows,headerIndex:0});
  }
  if(!matches.length)throw new Error('لم نعثر على أوراق ميزانية تحتوي على صف عناوين صالح. استخدم نموذج الإدارات أو راجع عناوين الأعمدة.');
  state.headers=matches[0].sheetRows[matches[0].headerIndex].map((v,i)=>String(v||('عمود '+(i+1))).trim());
  state.rows=[];state.rowDepartments=[];state.importSheetNames=[];
  const normalizedHeaders=state.headers.map(normalizeHeader).join('|');
  matches.forEach(sheet=>{
    const headers=sheet.sheetRows[sheet.headerIndex].map((v,i)=>String(v||('عمود '+(i+1))).trim());
    if(headers.map(normalizeHeader).join('|')!==normalizedHeaders){
      throw new Error('ترتيب الأعمدة مختلف في ورقة «'+sheet.sheetName+'». يجب أن تستخدم أوراق الإدارات نفس عناوين وترتيب نموذج الميزانية.');
    }
    const departmentFromSheet=DEPARTMENTS.includes(sheet.sheetName)?sheet.sheetName:'';
    const rows=sheet.sheetRows.slice(sheet.headerIndex+1).filter(row=>row.some(v=>String(v??'').trim()!==''));
    state.importSheetNames.push(sheet.sheetName);
    rows.forEach(row=>{
      state.rows.push(row);
      state.rowDepartments.push(departmentFromSheet);
    });
  });
  if(!state.rows.length)throw new Error('لم يتم العثور على صفوف بيانات في أوراق الميزانية.');
  state.importFileName=file.name;
  const code=detectColumn(state.headers,['رمز الحساب','رمز البند','رقم الحساب','كود الحساب','accountcode','accountnumber','accno','code']);
  const nm=detectColumn(state.headers,['بند المصروف','اسم الحساب','الحساب','accountname','accounttitle','name','description']);
  const parent=detectColumn(state.headers,['رمز الحساب الرئيسي','رقم الحساب الرئيسي','الحساب الرئيسي','parentcode','parentaccount']);
  const total=detectColumn(state.headers,['إجمالي المصروف السنوي','المخصص السنوي','المبلغ التقديري','إجمالي المبلغ','المبلغ','الميزانية','budgetamount','amount','budget']);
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
  const enteredRows=nm>=0?state.rows.filter(row=>String(row[nm]??'').trim()).length:state.rows.length;
  $('#budget-file-label').textContent=file.name+' — '+state.importSheetNames.length+' أوراق عمل / '+enteredRows+' بند مدخل';
  $('#budget-import-mapping').hidden=false;
  renderPeriodColumnMapping();
  $('#budget-import-feedback').textContent='تمت قراءة '+state.importSheetNames.length+' أوراق عمل. ستُجمع بنود جميع الإدارات المتوفرة في الملف ضمن جدول واحد للمراجعة.';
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
  const seen=new Set();let lastCategory='مصروفات أخرى',lastSheetDepartment='';
  const mapped=(row,id)=>{const index=mapIndex(id);return index<0?'':row[index]};
  state.rows.forEach((row,index)=>{
    const sheetDepartment=state.rowDepartments[index]||'';
    if(sheetDepartment!==lastSheetDepartment){lastCategory='مصروفات أخرى';lastSheetDepartment=sheetDepartment}
    const name=String(row[nameIndex]??'').trim();
    if(!name)return;
    const department=String(mapped(row,'map-department')||sheetDepartment||'').trim();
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
  state.accounts=[];state.rows=[];state.rowDepartments=[];state.importSheetNames=[];state.headers=[];state.periodColumns=[];
  state.logoData='';state.theme={primary:'#173b57',secondary:'#2e7d73',accent:'#d4a857',background:'#f2f5f8'};
  state.editingBudgetId=null;state.editingBudgetRecord=null;
  $('#budget-create-heading').textContent='بيانات الميزانية والشركة';
  $('#submit-budget').textContent='حفظ الميزانية وإرسالها للمراجعة';
  $('#budget-submit-note').textContent='بعد الحفظ تظهر الميزانية العامة بحالة «بانتظار الاعتماد». تجمع الميزانية جميع الإدارات، وتُعرض تفاصيل كل إدارة منفصلة في لوحة التحكم.';
  $('#cancel-budget-revision').hidden=true;
  $('#budget-title').value='';$('#budget-company').value='';$('#budget-type').value='operating';$('#budget-logo-file').value='';$('#budget-logo-preview').textContent='＋';$('#budget-logo-label').textContent='رفع صورة الشركة';
  $('#budget-excel-file').value='';$('#budget-file-label').textContent='اختر ملف Excel أو اسحبه إلى هنا';$('#budget-import-mapping').hidden=true;
  $('#budget-account-grid').innerHTML='<div class="budget-empty-state">ارفع ملف الحسابات أو أضف حساباً جديداً لبدء إعداد الميزانية.</div>';
  function runBudgetSpreadEven(){
  const H=window.BudgetHelpers;if(!H)return;
  if(!state.accounts.length){message('أضف بنوداً أولاً قبل التوزيع.','error');return}
  if(!state.periods.length){message('اختر فترات الميزانية أولاً.','error');return}
  let changed=0;
  state.accounts.forEach(a=>{
    const total=Number(a.totalAmount);
    if(Number.isFinite(total)&&total!==0){a.periodAmounts=H.distributeEvenly(total,state.periods.length);changed++}
  });
  if(changed){renderAccountGrid();message('تم توزيع الإجمالي بالتساوي على الفترات لعدد '+changed+' بنداً.','success')}
  else message('أدخل إجمالياً سنوياً لبند واحد على الأقل لتوزيعه بالتساوي.','error');
}
function runBudgetFillAverage(){
  const H=window.BudgetHelpers;if(!H)return;
  if(!state.accounts.length){message('أضف بنوداً أولاً.','error');return}
  let changed=0;
  state.accounts.forEach(a=>{
    const avg=Number(a.monthlyAverage);
    if(Number.isFinite(avg)&&avg!==0){
      a.periodAmounts=state.periods.map(()=>H.round2(avg));
      a.totalAmount=H.round2(avg*state.periods.length);
      changed++;
    }
  });
  if(changed){renderAccountGrid();message('تمت تعبئة الفترات من المتوسط الشهري لعدد '+changed+' بنداً.','success')}
  else message('أدخل المتوسط الشهري لبند واحد على الأقل أولاً.','error');
}
function runBudgetApplyPercent(){
  const H=window.BudgetHelpers;if(!H)return;
  const pct=Number(($('#budget-bulk-percent')||{}).value);
  if(!Number.isFinite(pct)||pct===0){message('أدخل نسبة مئوية صحيحة (مثلاً 10 أو -5).','error');return}
  if(!state.accounts.length){message('لا توجد بنود لتعديلها.','error');return}
  state.accounts=H.cloneBudgetAccounts(state.accounts,pct);
  renderAccountGrid();
  message('تم تطبيق تعديل بنسبة '+(pct>0?'+':'')+pct+'% على جميع البنود.','success');
}
function runBudgetCopyPrevious(){
  const H=window.BudgetHelpers;if(!H)return;
  if(!state.budgets.length){message('لا توجد موازنات سابقة متاحة للنسخ.','error');return}
  const source=state.budgets[0];
  const srcAccounts=Array.isArray(source.accounts)?source.accounts:(source.data&&Array.isArray(source.data.accounts)?source.data.accounts:[]);
  if(!srcAccounts.length){message('الموازنة السابقة لا تحتوي على بنود قابلة للنسخ.','error');return}
  const pctRaw=window.prompt('نسبة التعديل الاختيارية عن الموازنة السابقة (مثال: 10 للزيادة أو -5 للخفض، أو 0 بدون تغيير):','0');
  if(pctRaw===null)return;
  const pct=Number(pctRaw)||0;
  state.accounts=H.cloneBudgetAccounts(srcAccounts,pct);
  renderAccountGrid();
  message('تم نسخ '+state.accounts.length+' بنداً كمسودة جديدة دون تعديل الموازنة الأصلية.','success');
}
function runBudgetImportTreeAccounts(){
  const H=window.BudgetHelpers;if(!H)return;
  let raw=null;
  try{
    raw=localStorage.getItem('tg:account-tree:v1:accounts')||localStorage.getItem('tg:account-tree:v1');
  }catch(e){}
  const imported=H.extractPostingAccountsFromTree(raw);
  if(!imported.length){message('لا توجد حسابات فرعية محفوظة في صانع شجرة دليل الحسابات على هذا الجهاز.','error');return}
  const existing=new Set(state.accounts.map(a=>String(a.code||'').trim()));
  let added=0;
  imported.forEach(item=>{
    if(existing.has(item.code))return;
    existing.add(item.code);
    state.accounts.push({code:item.code,name:item.name,parentCode:item.parentCode||'',department:'',expenseCategory:'مصروفات أخرى',detail:'',quantity:'',priorHalfYearAmount:null,monthlyAverage:null,totalAmount:null,assumptions:'',linkCode:'',periodAmounts:state.periods.map(()=>null)});
    added++;
  });
  renderAccountGrid();
  message(added?'تم استيراد '+added+' حساباً فرعياً من شجرة الحسابات.':'جميع الحسابات الفرعية في الشجرة موجودة بالفعل.','success');
}
if($('#budget-spread-even'))$('#budget-spread-even').addEventListener('click',runBudgetSpreadEven);
if($('#budget-fill-average'))$('#budget-fill-average').addEventListener('click',runBudgetFillAverage);
if($('#budget-apply-percent'))$('#budget-apply-percent').addEventListener('click',runBudgetApplyPercent);
if($('#budget-copy-previous'))$('#budget-copy-previous').addEventListener('click',runBudgetCopyPrevious);
if($('#budget-import-tree-accounts'))$('#budget-import-tree-accounts').addEventListener('click',runBudgetImportTreeAccounts);
if($('#budget-download-template-quick'))$('#budget-download-template-quick').addEventListener('click',()=>{const b=$('#download-template');if(b)b.click()});
setTheme(state.theme);selectedPeriods();setBudgetGridZoom(1);setBudgetGridZoom(1);$('#budget-title').focus();
}
function currentFormData(){
  const title=$('#budget-title').value.trim(),companyName=$('#budget-company').value.trim();
  if(!title||!companyName)throw new Error('أدخل اسم الميزانية واسم الشركة.');
  if(!state.accounts.length)throw new Error('استورد بنود Excel أو أضف بنداً واحداً على الأقل.');
  const missing=state.accounts.findIndex(a=>!DEPARTMENTS.includes(a.department));
  if(missing>=0)throw new Error('اختر الإدارة للبند رقم '+(missing+1)+' قبل حفظ الميزانية.');
  const unnamed=state.accounts.findIndex(a=>!String(a.name||'').trim());
  if(unnamed>=0)throw new Error('أدخل اسم بند المصروف في الصف '+(unnamed+1)+'.');
  const importFile=$('#budget-excel-file').files&&$('#budget-excel-file').files[0];
  return {title,companyName,budgetType:$('#budget-type').value,periodType:$('#budget-period-type').value,fiscalYear:Number($('#budget-year').value),
    fiscalStartMonth:Number($('#budget-start-month').value),currency:$('#budget-currency').value,
    sourceMethod:importFile?'استيراد ملف Excel: '+importFile.name:
      (state.editingBudgetId&&state.editingBudgetRecord?state.editingBudgetRecord.sourceMethod||'إعادة إعداد عبر نموذج الميزانية':'إدخال يدوي من جدول الميزانية'),
    logoData:state.logoData,theme:state.theme,accounts:state.accounts};
}
async function submitBudget(){
  const button=$('#submit-budget'),originalText=button.textContent,editingId=state.editingBudgetId;
  button.disabled=true;button.textContent='جارٍ حفظ الميزانية…';
  try{
    const budget=currentFormData();
    let result;
    if(editingId){
      const reason=String(window.prompt('اكتب سبب تعديل الميزانية بعد إعادتها من المدير (مطلوب، 5 أحرف على الأقل):')||'').trim();
      if(reason.length<5)throw new Error('يجب كتابة سبب واضح للتعديل لا يقل عن 5 أحرف. لم يتم حفظ الإصدار.');
      result=await api('/api/budgets/'+encodeURIComponent(editingId),'PUT',{budget,reason});
      message(result.message||'تم حفظ إصدار معدل وإرساله إلى مسار الاعتماد من جديد.','good');
    }else{
      result=await api('/api/budgets','POST',{budget});
      message(result.message||'تم إنشاء الميزانية وإرسالها للاعتماد. تظل خاصة حتى يمنحك المسؤول صلاحية الاطلاع.','good');
    }
    resetCreateForm();await loadBudgets();showTab('list');
  }catch(error){message(error.message,'error')}
  finally{button.disabled=false;button.textContent=state.editingBudgetId?originalText:'حفظ الميزانية وإرسالها للمراجعة'}
}
function showTab(tab){
  const create=tab==='create',list=tab==='list',overview=!create&&!list;
  $('#budget-overview-panel').hidden=!overview;
  $('#create-panel').hidden=!create;
  $('#list-panel').hidden=!list;
  [['tab-overview',overview],['tab-create',create],['tab-list',list]].forEach(([id,active])=>{
    const button=$('#'+id);button.classList.toggle('active',active);button.setAttribute('aria-selected',String(active));
  });
}
function renderBudgetOverview(){
  const budgets=Array.isArray(state.budgets)?state.budgets:[];
  const approved=budgets.filter(item=>(item.approvalStatus||'approved')==='approved').length;
  const pending=budgets.filter(item=>!['approved','returned'].includes(item.approvalStatus||'approved')).length;
  const returned=budgets.filter(item=>item.approvalStatus==='returned').length;
  const stats=[
    ['الموازنات المتاحة',budgets.length,'الموازنات التي تملك صلاحية الوصول إليها','▦'],
    ['الموازنات المعتمدة',approved,'موازنات اجتازت مسار الاعتماد','✓'],
    ['بانتظار الاعتماد',pending,'تحتاج إلى مراجعة أو اعتماد','◷'],
    ['المعادة للتعديل',returned,'تحتاج إلى استكمال أو إعادة إعداد','↺']
  ];
  const statsBox=$('#budget-overview-kpis');
  if(statsBox)statsBox.innerHTML=stats.map((item,index)=>'<article class="budget-overview-stat stat-'+index+'"><span class="budget-overview-stat-icon" aria-hidden="true">'+item[3]+'</span><div><small>'+esc(item[0])+'</small><strong>'+esc(item[1])+'</strong><span>'+esc(item[2])+'</span></div></article>').join('');
  const box=$('#budget-overview-recent');
  if(!box)return;
  const recent=budgets.slice().sort((a,b)=>{
    const aDate=Date.parse(a.updatedAt||a.createdAt||'')||0,bDate=Date.parse(b.updatedAt||b.createdAt||'')||0;
    return bDate-aDate;
  }).slice(0,4);
  if(!recent.length){
    box.innerHTML='<div class="budget-overview-empty"><span aria-hidden="true">▦</span><strong>لا توجد موازنات متاحة حالياً</strong><small>ابدأ بإنشاء موازنة، وستظهر هنا الموازنات التي تملك صلاحية الاطلاع عليها بعد اعتمادها ومنحك الوصول.</small><button class="btn primary" type="button" id="budget-overview-empty-create">إنشاء أول موازنة</button></div>';
    const create=$('#budget-overview-empty-create');if(create)create.addEventListener('click',()=>showTab('create'));
    return;
  }
  box.innerHTML=recent.map(record=>{
    const status=record.approvalStatus==='returned'?'معادة للتعديل':(record.approvalStatus||'approved')==='approved'?'معتمدة':'بانتظار الاعتماد';
    const summary=budgetSummary(record);
    const logo=record.logoData?'<img alt="" src="'+record.logoData+'">':esc((record.companyName||'م').slice(0,1));
    return '<button type="button" class="budget-overview-budget" data-open-overview="'+esc(record.id)+'">'+
      '<span class="budget-overview-budget-logo">'+logo+'</span>'+
      '<span class="budget-overview-budget-main"><strong>'+esc(record.title||'موازنة بدون اسم')+'</strong><small>'+esc(record.companyName||'')+' · '+esc(record.fiscalYear||'')+'</small></span>'+
      '<span class="budget-overview-budget-meta"><b>'+esc(money(summary.total,record.currency))+'</b><small>'+summary.accounts+' بند · '+esc(PERIODS[record.periodType]||record.periodType||'')+'</small></span>'+
      '<span class="budget-overview-status '+(record.approvalStatus==='approved'?'approved':record.approvalStatus==='returned'?'returned':'pending')+'">'+status+'</span>'+
      '<span class="budget-overview-budget-arrow" aria-hidden="true">←</span>'+
    '</button>';
  }).join('');
  box.querySelectorAll('[data-open-overview]').forEach(button=>button.addEventListener('click',()=>openBudget(button.dataset.openOverview)));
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
  if(!state.budgets.length){box.innerHTML='<div class="budget-empty-state">لا توجد موازنات متاحة لحسابك حالياً. ستظهر هنا فقط الموازنات التي منحتك الإدارة صلاحية صريحة للاطلاع عليها.</div>';renderBudgetOverview();return}
  state.budgets.forEach(record=>{
    const summary=budgetSummary(record),card=document.createElement('article');card.className='budget-card';
    const logo=record.logoData?'<img alt="" src="'+record.logoData+'">':esc((record.companyName||'ش').slice(0,1));
    const approved=(record.approvalStatus||'approved')==='approved';
    const stages=Array.isArray(record.approvalWorkflow)?record.approvalWorkflow:[];
    const stageLabel=!approved&&stages.length?' — المرحلة '+(Number(record.approvalStep||0)+1)+' من '+stages.length:'';
    const status=!approved?(record.approvalStatus==='returned'?'معادة للتعديل':'بانتظار الاعتماد'+stageLabel):record.pendingSharing?'معتمدة — بانتظار تحديد المصرح لهم':record.permission==='manage'?'معتمدة — إدارة':record.permission==='edit'?'معتمدة — تعديل':'معتمدة';
    const creator=budgetActorLabel(record.createdBy);
    const approver=budgetActorLabel(record.approvedBy);
    const audit='<div class="budget-card-audit"><span>أُعدّت بواسطة: '+esc(creator)+'</span>'+
      (approved?'<span>اعتمدها: '+esc(approver||'اعتماد سابق')+'</span>':'<span>الاعتماد: بانتظار المراجعة الإدارية</span>')+
      '<span>المصدر: '+esc(record.sourceName||'مركز أدوات - تطوير الذات')+'</span></div>';
    card.innerHTML='<div class="budget-card-head"><div class="budget-card-logo">'+logo+'</div><div class="budget-card-title"><strong>'+esc(record.title)+'</strong><small>'+esc(record.companyName)+'</small></div><span class="budget-card-status">'+status+'</span></div>'+
      '<div class="budget-card-meta"><span>'+esc(({operating:'تشغيلية',capital:'رأسمالية',cashflow:'نقدية',revenue:'إيرادات',project:'مشروعات',department:'إدارات'})[record.budgetType||'operating'])+'</span><span>'+esc(PERIODS[record.periodType]||record.periodType)+'</span><span>السنة '+esc(record.fiscalYear)+'</span><span>'+summary.accounts+' حساب</span><span>'+money(summary.total,record.currency)+'</span></div>'+
      audit+
      '<div class="budget-card-actions"><button type="button" class="btn primary" data-open="'+esc(record.id)+'">فتح الميزانية</button>'+
      (record.canApprove&&!approved&&record.approvalStatus!=='returned'?'<button type="button" class="btn primary" data-approve="'+esc(record.id)+'">اعتماد المرحلة</button>':'')+
      (record.canApprove&&!approved&&record.approvalStatus!=='returned'?'<button type="button" class="btn" data-return="'+esc(record.id)+'">إعادة للتعديل</button>':'')+
      (state.access.canManage&&approved?'<button type="button" class="btn" data-reopen="'+esc(record.id)+'">إعادة للموظف للتعديل</button>':'')+
      (state.access.canManage?'<button type="button" class="btn" data-share="'+esc(record.id)+'">إدارة المشاركة</button>':'')+
      (state.access.canDelete?'<button type="button" class="btn danger" data-delete="'+esc(record.id)+'">حذف</button>':'')+
      '</div>';
    box.appendChild(card);
  });
  box.querySelectorAll('[data-open]').forEach(b=>b.addEventListener('click',()=>openBudget(b.dataset.open)));
  box.querySelectorAll('[data-approve]').forEach(b=>b.addEventListener('click',()=>approveBudget(b.dataset.approve)));
  box.querySelectorAll('[data-return]').forEach(b=>b.addEventListener('click',()=>returnBudget(b.dataset.return)));
  box.querySelectorAll('[data-reopen]').forEach(b=>b.addEventListener('click',()=>reopenBudgetForRevision(b.dataset.reopen)));
  box.querySelectorAll('[data-share]').forEach(b=>b.addEventListener('click',()=>openSharing(b.dataset.share)));
  box.querySelectorAll('[data-delete]').forEach(b=>b.addEventListener('click',()=>deleteBudget(b.dataset.delete)));
  renderBudgetOverview();
}
async function loadBudgets(){
  try{
    const data=await api('/api/budgets');state.budgets=data.budgets||[];renderBudgets();
  }catch(error){$('#budget-list').innerHTML='<div class="budget-empty-state">'+esc(error.message)+'</div>';renderBudgetOverview()}
}
async function openBudget(id){
  try{
    const data=await api('/api/budgets/'+encodeURIComponent(id));state.current=data.budget;state.currentPermission=state.current.permission||'view';
    state.varianceReports=[];state.currentVariance=null;state.varianceCapabilities={canEdit:false,canApprove:!!state.current.canApprove};
    showDashboard(state.current);
    await Promise.all([loadVarianceReports(),loadBudgetVersions()]);
  }catch(error){message(error.message,'error');await loadBudgets()}
}
async function loadBudgetVersions(){
  if(!state.current)return;
  const box=$('#budget-version-history');
  box.innerHTML='<div class="budget-empty-state">جارٍ تحميل سجل الإصدارات…</div>';
  try{
    const data=await api('/api/budgets/'+encodeURIComponent(state.current.id)+'/versions');
    state.versions=Array.isArray(data.versions)?data.versions:[];
    renderBudgetVersions();
  }catch(error){box.innerHTML='<div class="budget-empty-state">'+esc(error.message)+'</div>'}
}
function renderBudgetVersions(){
  const box=$('#budget-version-history');if(!box||!state.current)return;
  const current=state.current;
  const currentRow='<div class="budget-version-row current"><strong>الإصدار الحالي V'+esc(current.budgetVersion||1)+'</strong><span>'+esc(current.approvalStatus==='approved'?'معتمد':current.approvalStatus==='returned'?'معاد للتعديل':'قيد المراجعة')+'</span><small>'+esc(current.updatedAt?new Date(current.updatedAt).toLocaleString('ar-YE'):'—')+' · آخر تعديل بواسطة '+esc(budgetActorLabel(current.changeReasonBy||current.updatedByActor))+'</small>'+(current.changeReason?'<p>سبب التعديل: '+esc(current.changeReason)+'</p>':'')+'</div>';
  const rows=(state.versions||[]).map(version=>'<div class="budget-version-row"><strong>الإصدار V'+esc(version.revision)+'</strong><span>'+esc(version.approvalStatus==='approved'?'معتمد':version.approvalStatus==='returned'?'معاد للتعديل':'قيد المراجعة')+'</span><small>بواسطة '+esc(budgetActorLabel(version.versionCreatedBy))+' · '+esc(version.versionCreatedAt?new Date(version.versionCreatedAt).toLocaleString('ar-YE'):'—')+'</small><p>'+esc(version.versionReason||'لم يسجل سبب للتعديل')+'</p></div>').join('');
  box.innerHTML=currentRow+(rows||'<div class="budget-empty-state">لا توجد إصدارات سابقة. سيظهر هنا كل إصدار سابق عند تعديل الميزانية.</div>');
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
  const editable=!record.fiscalClosedAt&&state.access&&state.access.canManage===true;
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
  const returnedForEmployee=record.approvalStatus==='returned'&&state.currentPermission==='edit'&&
    !(state.access&&state.access.canManage)&&!record.fiscalClosedAt;
  $('#budget-permission-label').textContent=(editable?'تعديل المخصصات متاح لمدير النظام فقط. ':
    (returnedForEmployee?'تمت إعادة الميزانية لك؛ استخدم زر إعادة الإعداد الأول لتعديلها وإرسال إصدار جديد. ':'جدول المخصصات للعرض فقط ضمن صلاحياتك. '))+
    (selected==='all'?'يعرض الجدول البنود من جميع الإدارات.':'يعرض الجدول بنود '+selected+' فقط.');
  renderGrid($('#budget-table-scroll'),accounts,editable);
  $('#budget-edit-actions').hidden=!editable;
  $('#budget-returned-actions').hidden=!returnedForEmployee;
  $('#budget-export').textContent=selected==='all'?'تصدير الميزانية العامة Excel':'تصدير ميزانية الإدارة Excel';
}

function varianceAmount(item){
  if(!item||item.actualAmount===null||item.actualAmount===undefined||item.actualAmount==='')return null;
  return Math.round((Number(item.actualAmount)-Number(item.allocationAmount||0))*10000)/10000;
}
function varianceRate(item){
  const value=varianceAmount(item),allocation=Number(item&&item.allocationAmount)||0;
  if(value===null)return null;
  if(allocation===0)return value===0?0:null;
  return value/allocation*100;
}
function varianceStatusLabel(status){
  return ({draft:'مسودة',pending:'بانتظار اعتماد الانحرافات',returned:'أُعيدت للتعديل',approved:'معتمدة',cancelled:'أُلغي بسبب تعديل الميزانية'})[status]||'غير محدد';
}
function varianceDate(value){
  return value?new Date(value).toLocaleString('ar-YE'):'—';
}
async function loadVarianceReports(){
  if(!state.current)return;
  try{
    const data=await api('/api/budgets/'+encodeURIComponent(state.current.id)+'/variances');
    state.varianceReports=Array.isArray(data.reports)?data.reports:[];
    state.varianceCapabilities={canEdit:!!data.canEdit,canApprove:!!data.canApprove};
    state.currentVariance=state.varianceReports.length?state.varianceReports[state.varianceReports.length-1]:null;
    renderVarianceWorkspace();
  }catch(error){
    $('#budget-variance-review').textContent=error.message;
    $('#budget-variance-panel').hidden=false;
  }
}
function varianceReportItems(report){
  return report&&Array.isArray(report.items)?report.items:[];
}
function renderVarianceSummary(){
  const report=state.currentVariance,items=varianceReportItems(report),box=$('#budget-variance-kpis');
  if(!box)return;
  const entered=items.filter(item=>item.actualAmount!==null&&item.actualAmount!==undefined&&item.actualAmount!=='');
  const allocation=items.reduce((sum,item)=>sum+(Number(item.allocationAmount)||0),0);
  const actual=entered.reduce((sum,item)=>sum+(Number(item.actualAmount)||0),0);
  const variance=entered.reduce((sum,item)=>sum+(Number(varianceAmount(item))||0),0);
  const rate=allocation===0?(variance===0?0:null):variance/allocation*100;
  const ready=entered.length===items.length&&items.length>0;
  const rateText=!ready?'بانتظار اكتمال الإدخال':rate===null?'غير قابل للحساب (مخصص صفر)':new Intl.NumberFormat('ar-YE',{maximumFractionDigits:2}).format(rate)+'%';
  box.innerHTML=[
    ['إجمالي المخصصات',money(allocation,state.current.currency)],
    ['المصروف الفعلي المسجل',money(actual,state.current.currency)],
    ['قيمة الانحراف المسجلة',money(variance,state.current.currency),variance>0?'over':variance<0?'saving':''],
    ['نسبة الانحراف الإجمالية',rateText,variance>0?'over':variance<0?'saving':''],
    ['الحسابات المدخلة',entered.length+' من '+items.length,ready?'complete':'']
  ].map(item=>'<div class="budget-kpi"><span>'+esc(item[0])+'</span><strong class="'+esc(item[2]||'')+'">'+esc(item[1])+'</strong></div>').join('');
}
function renderVarianceTable(){
  const box=$('#budget-variance-table'),report=state.currentVariance;
  if(!box)return;
  if(!report){box.innerHTML='<div class="budget-empty-state">لم يبدأ إعداد تقرير انحرافات لهذه الميزانية بعد.</div>';return}
  const selected=$('#budget-department-filter').value||'all';
  const items=varianceReportItems(report).filter(item=>selected==='all'||item.department===selected);
  const canEdit=state.varianceCapabilities.canEdit&&['draft','returned'].includes(report.status);
  if(!items.length){box.innerHTML='<div class="budget-empty-state">لا توجد حسابات في هذا النطاق.</div>';return}
  let html='<table class="budget-table budget-variance-table"><thead><tr><th>رمز الحساب</th><th>بند المصروف</th><th>الإدارة</th><th>المخصص المعتمد</th><th>المصروف الفعلي</th><th>قيمة الانحراف</th><th>نسبة الانحراف</th><th>سبب الزيادة أو النقصان</th></tr></thead><tbody>';
  items.forEach(item=>{
    const amount=varianceAmount(item),rate=varianceRate(item),tone=amount>0?'over':amount<0?'saving':'';
    const rateText=rate===null?(amount===null?'—':'غير قابل للحساب'):new Intl.NumberFormat('ar-YE',{maximumFractionDigits:2}).format(rate)+'%';
    html+='<tr data-variance-row="'+esc(item.accountKey)+'" class="'+tone+'">'+
      '<td>'+esc(item.code)+'</td><td>'+esc(item.name)+'</td><td>'+esc(item.department)+'</td>'+
      '<td>'+esc(money(item.allocationAmount,state.current.currency))+'</td>'+
      '<td><input class="amount-input" type="number" min="0" step="0.0001" data-variance-actual="'+esc(item.accountKey)+'" value="'+(item.actualAmount===null||item.actualAmount===undefined?'':esc(item.actualAmount))+'" '+(canEdit?'':'disabled')+'></td>'+
      '<td data-variance-amount>'+esc(amount===null?'—':money(amount,state.current.currency))+'</td>'+
      '<td data-variance-rate>'+esc(rateText)+'</td>'+
      '<td><textarea data-variance-reason="'+esc(item.accountKey)+'" rows="2" maxlength="1200" placeholder="وضح سبب الزيادة أو النقصان..." '+(canEdit?'':'disabled')+'>'+esc(item.reason||'')+'</textarea></td></tr>';
  });
  html+='</tbody></table>';box.innerHTML=html;
  box.querySelectorAll('[data-variance-actual]').forEach(input=>input.addEventListener('input',()=>{
    const item=items.find(row=>row.accountKey===input.dataset.varianceActual);if(!item)return;
    const actual=numberValue(input.value);
    if(actual!==null&&actual<0){input.setCustomValidity('لا يمكن أن يكون المصروف الفعلي سالباً.');input.reportValidity();input.value=item.actualAmount==null?'':String(item.actualAmount);return}
    input.setCustomValidity('');
    item.actualAmount=actual;
    const amount=varianceAmount(item),rate=varianceRate(item),tr=input.closest('tr');
    tr.classList.toggle('over',amount>0);tr.classList.toggle('saving',amount<0);
    tr.querySelector('[data-variance-amount]').textContent=amount===null?'—':money(amount,state.current.currency);
    tr.querySelector('[data-variance-rate]').textContent=rate===null?(amount===null?'—':'غير قابل للحساب'):new Intl.NumberFormat('ar-YE',{maximumFractionDigits:2}).format(rate)+'%';
    renderVarianceSummary();
  }));
  box.querySelectorAll('[data-variance-reason]').forEach(input=>input.addEventListener('input',()=>{
    const item=items.find(row=>row.accountKey===input.dataset.varianceReason);if(item)item.reason=input.value;
  }));
}
function renderVarianceWorkspace(){
  const panel=$('#budget-variance-panel'),report=state.currentVariance,record=state.current;
  if(!panel||!record)return;
  panel.hidden=false;
  const approved=(record.approvalStatus||'approved')==='approved';
  const newButton=$('#variance-new-report'),saveButton=$('#variance-save-draft'),submitButton=$('#variance-submit');
  const approveButton=$('#variance-approve'),returnButton=$('#variance-return'),exportButton=$('#variance-export');
  const downloadTemplateButton=$('#variance-download-template'),uploadFileLabel=$('#variance-upload-label');
  const canEdit=state.varianceCapabilities.canEdit&&!record.fiscalClosedAt;
  const canReview=state.varianceCapabilities.canApprove;
  if(!approved){
    $('#budget-variance-review').innerHTML='<b>لا يمكن إعداد انحرافات حالياً.</b> يجب اعتماد الميزانية الأصلية أولاً، ثم تبدأ مقارنة المخصصات بالمصروفات الفعلية.';
    [newButton,saveButton,submitButton,approveButton,returnButton,exportButton,downloadTemplateButton,uploadFileLabel].forEach(button=>button.hidden=true);
    $('#budget-variance-table').innerHTML='<div class="budget-empty-state">تقرير الانحرافات مرتبط بنسخة الميزانية المعتمدة فقط.</div>';
    $('#budget-variance-kpis').innerHTML='';
    return;
  }
  const active=report&&['draft','returned'].includes(report.status);
  const periodSelect=$('#variance-period-select');
  if(periodSelect){
    if(report)periodSelect.value=String(report.periodIndex===undefined?-1:report.periodIndex);
    periodSelect.disabled=!!(report&&['draft','returned','pending'].includes(report.status));
  }
  exportButton.hidden=!report;
  newButton.hidden=!(canEdit&&(!report||['approved','cancelled'].includes(report.status)));
  downloadTemplateButton.hidden=!(canEdit&&active);
  uploadFileLabel.hidden=!(canEdit&&active);
  saveButton.hidden=!(canEdit&&active);
  submitButton.hidden=!(canEdit&&active);
  approveButton.hidden=!(canReview&&report&&report.status==='pending');
  returnButton.hidden=!(canReview&&report&&report.status==='pending');
  const details=[];
  if(record.fiscalClosedAt)details.push('<span><b>إقفال السنة المالية:</b> '+esc(budgetActorLabel(record.fiscalClosedBy))+' · '+esc(new Date(record.fiscalClosedAt).toLocaleString('ar-YE'))+'</span>');
  details.push('<span><b>مخصصات الميزانية:</b> للقراءة فقط في شاشة الانحرافات، ولا يستطيع الموظف تعديلها من هنا.</span>');
  if(report){
    details.push('<span><b>رقم التقرير:</b> '+esc(report.reportNumber||'—')+'</span>');
    details.push('<span><b>الحالة:</b> <strong class="budget-variance-status '+esc(report.status||'')+'">'+esc(varianceStatusLabel(report.status))+'</strong></span>');
    details.push('<span><b>الفترة:</b> '+esc(report.periodLabel||'إجمالي السنة المالية')+'</span>');
    details.push('<span><b>أعدّه:</b> '+esc(budgetActorLabel(report.createdBy))+'</span>');
    if(report.submittedAt)details.push('<span><b>أُرسل:</b> '+esc(varianceDate(report.submittedAt))+' بواسطة '+esc(budgetActorLabel(report.submittedBy))+'</span>');
    if(report.approvedAt)details.push('<span><b>اعتمده:</b> '+esc(budgetActorLabel(report.approvedBy))+' · '+esc(varianceDate(report.approvedAt))+'</span>');
    if(report.returnNote)details.push('<span class="budget-variance-return-note"><b>ملاحظة الإعادة:</b> '+esc(report.returnNote)+'</span>');
    if(report.cancelReason)details.push('<span class="budget-variance-return-note"><b>سبب إلغاء التقرير:</b> '+esc(report.cancelReason)+'</span>');
    details.push('<span><b>أساس المقارنة:</b> نسخة الميزانية رقم '+esc(report.baseBudgetRevision||'—')+'</span>');
  }else{
    details.push('<span>لا يوجد تقرير انحرافات حتى الآن. ابدأ تقريراً جديداً بعد تسجيل المصروفات الفعلية.</span>');
  }
  $('#budget-variance-review').innerHTML=details.join('');
  renderVarianceSummary();
  renderVarianceTable();
  const history=$('#budget-variance-history');
  const oldReports=(state.varianceReports||[]).slice(0,-1);
  history.innerHTML=oldReports.length?'<h4>سجل تقارير الانحرافات السابقة</h4><div class="budget-variance-history-list">'+oldReports.map(item=>
    '<div><b>'+esc(item.title||('تقرير '+item.reportNumber))+'</b><span>'+esc(varianceStatusLabel(item.status))+'</span><small>'+esc(varianceDate(item.createdAt))+'</small></div>'
  ).join('')+'</div>':'';
}

async function exportVarianceReport(){
  const report=state.currentVariance,record=state.current;
  if(!report||!record)return;
  const button=$('#variance-export');button.disabled=true;
  try{
    await TG.lib('xlsx');
    const selected=$('#budget-department-filter').value||'all';
    const items=varianceReportItems(report).filter(item=>selected==='all'||item.department===selected);
    const departments=selected==='all'?DEPARTMENTS.concat(items.some(item=>item.department==='غير محددة')?['غير محددة']:[]):[selected];
    const scope=selected==='all'?'جميع الإدارات':selected;
    const entered=items.filter(item=>item.actualAmount!==null&&item.actualAmount!==undefined&&item.actualAmount!=='');
    const sumAllocation=list=>list.reduce((sum,item)=>sum+(Number(item.allocationAmount)||0),0);
    const sumActual=list=>list.reduce((sum,item)=>sum+(Number(item.actualAmount)||0),0);
    const sumVariance=list=>list.reduce((sum,item)=>sum+(item.actualAmount==null?0:Number(varianceAmount(item))||0),0);
    const rateFor=list=>{
      const allocation=sumAllocation(list),variance=sumVariance(list);
      return allocation===0?(variance===0?0:null):variance/allocation*100;
    };
    const summary=[
      ['تقرير انحرافات الميزانية'],
      ['اسم الميزانية',record.title,'الشركة',record.companyName],
      ['السنة المالية',record.fiscalYear,'العملة',record.currency],
      ['رقم التقرير',report.reportNumber,'حالة التقرير',varianceStatusLabel(report.status)],
      ['النطاق',scope,'الفترة',report.periodLabel||'إجمالي السنة المالية'],
      ['أساس المخصصات المعتمدة',report.baselineAt||''],
      ['أعد التقرير',budgetActorLabel(report.createdBy),'تاريخ الإعداد',report.createdAt||''],
      ['أُرسل للاعتماد بواسطة',budgetActorLabel(report.submittedBy),'تاريخ الإرسال',report.submittedAt||''],
      ['اعتمد التقرير بواسطة',budgetActorLabel(report.approvedBy),'تاريخ الاعتماد',report.approvedAt||''],
      [],
      ['الإدارة','إجمالي المخصص المعتمد','المصروف الفعلي المسجل','قيمة الانحراف','نسبة الانحراف','عدد الحسابات','حسابات لم يسجل لها فعلي']
    ];
    departments.forEach(department=>{
      const rows=items.filter(item=>item.department===department);
      if(!rows.length)return;
      const allocation=sumAllocation(rows),actual=sumActual(rows),variance=sumVariance(rows),rate=rateFor(rows);
      summary.push([department,allocation,actual,variance,rate===null?'غير قابل للحساب':rate/100,rows.length,rows.length-rows.filter(item=>item.actualAmount!==null&&item.actualAmount!==undefined&&item.actualAmount!=='').length]);
    });
    const allocation=sumAllocation(items),actual=sumActual(items),variance=sumVariance(items),rate=rateFor(items);
    summary.push(['الإجمالي العام',allocation,actual,variance,rate===null?'غير قابل للحساب':rate,items.length,items.length-entered.length]);
    const headers=['رمز الحساب','رمز الحساب الرئيسي','بند المصروف','الإدارة','المخصص المعتمد','المصروف الفعلي','قيمة الانحراف','نسبة الانحراف (%)','حالة الانحراف','سبب الزيادة أو النقصان'];
    const details=items.map(item=>{
      const amount=item.actualAmount==null?null:varianceAmount(item),rate=amount===null?null:varianceRate(item);
      return [item.code,item.parentCode||'',item.name,item.department,item.allocationAmount,item.actualAmount??'',
        amount??'',rate===null?'غير قابل للحساب':rate,amount===null?'لم يُدخل الفعلي':amount>0?'زيادة':amount<0?'وفر':'مطابق',item.reason||''];
    });
    const wb=XLSX.utils.book_new();
    const summarySheet=XLSX.utils.aoa_to_sheet(summary);
    summarySheet['!cols']=[{wch:31},{wch:22},{wch:22},{wch:22},{wch:20},{wch:16},{wch:22}];
    const detailSheet=XLSX.utils.aoa_to_sheet([headers,...details]);
    detailSheet['!cols']=[{wch:18},{wch:18},{wch:36},{wch:28},{wch:20},{wch:20},{wch:20},{wch:18},{wch:20},{wch:55}];
    detailSheet['!autofilter']={ref:XLSX.utils.encode_range({s:{r:0,c:0},e:{r:Math.max(0,details.length),c:headers.length-1}})};
    XLSX.utils.book_append_sheet(wb,summarySheet,'ملخص الانحرافات');
    XLSX.utils.book_append_sheet(wb,detailSheet,'تفاصيل الانحرافات');
    wb.Workbook=wb.Workbook||{};
    wb.Workbook.CalcPr={calcMode:'auto',fullCalcOnLoad:true,forceFullCalc:true};
    XLSX.writeFile(wb,'تقرير-الانحرافات-'+record.fiscalYear+'-'+(report.reportNumber||'')+'.xlsx');
    message('تم تصدير ملخص الانحرافات وتفاصيل الحسابات والأسباب إلى Excel.','good');
  }catch(error){message(error.message||'تعذّر تصدير تقرير الانحرافات.','error')}
  finally{button.disabled=false}
}

function downloadExcelBuffer(buffer,fileName){
  const blob=new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=fileName;document.body.appendChild(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
}
async function downloadVarianceInputTemplate(){
  const report=state.currentVariance,record=state.current;
  if(!report||!record||!state.varianceCapabilities.canEdit||!['draft','returned'].includes(report.status))return;
  const button=$('#variance-download-template');button.disabled=true;
  try{
    await TG.lib('exc');
    const ExcelJS=window.ExcelJS;
    if(!ExcelJS||!ExcelJS.Workbook)throw new Error('مكتبة Excel المتقدمة غير متاحة. أعد المحاولة بعد تحديث الصفحة.');
    const items=varianceReportItems(report);
    const workbook=new ExcelJS.Workbook();
    workbook.creator='مركز أدوات - تطوير الذات';
    workbook.subject='نموذج إدخال القيم الفعلية لتقرير الانحرافات';
    workbook.title='نموذج القيم الفعلية';
    workbook.created=new Date();
    const sheet=workbook.addWorksheet('تعبئة القيم الفعلية',{views:[{rightToLeft:true,state:'frozen',ySplit:5,showGridLines:false}]});
    sheet.mergeCells('A1:E1');
    sheet.getCell('A1').value='نموذج إدخال القيم الفعلية — تقرير الانحرافات';
    sheet.getCell('A1').font={name:'Arial',size:15,bold:true,color:{argb:'FFFFFFFF'}};
    sheet.getCell('A1').fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF173B57'}};
    sheet.getCell('A1').alignment={horizontal:'center',vertical:'middle'};
    sheet.getRow(1).height=30;
    sheet.mergeCells('A2:E2');
    sheet.getCell('A2').value='تنبيه: جميع الخلايا مقفلة ما عدا عمود «مبلغ القيمة الفعلية». لا تغيّر أسماء الحسابات أو المخصصات أو الأعمدة.';
    sheet.getCell('A2').font={name:'Arial',size:10,bold:true,color:{argb:'FF8A3B16'}};
    sheet.getCell('A2').alignment={horizontal:'right',vertical:'middle',wrapText:true};
    sheet.getRow(2).height=30;
    sheet.getCell('A3').value='الميزانية: '+String(record.title||'');
    sheet.getCell('C3').value='السنة: '+String(record.fiscalYear||'');
    sheet.getCell('D3').value='الفترة: '+String(report.periodLabel||'إجمالي السنة المالية');
    sheet.getCell('E3').value='العملة: '+String(record.currency||'');
    sheet.getRow(4).height=8;
    const headers=['رمز الحساب','بند المصروف','الإدارة','المخصص المعتمد','مبلغ القيمة الفعلية','مفتاح الحساب الداخلي'];
    headers.forEach((value,index)=>{
      const cell=sheet.getCell(5,index+1);cell.value=value;
      cell.font={name:'Arial',bold:true,color:{argb:'FFFFFFFF'}};
      cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF2E7D73'}};
      cell.alignment={horizontal:'center',vertical:'middle',wrapText:true};
      cell.protection={locked:true};
    });
    sheet.getRow(5).height=34;
    items.forEach((item,index)=>{
      const row=index+6;
      const values=[String(item.code||''),String(item.name||''),String(item.department||''),Number(item.allocationAmount)||0,
        item.actualAmount===null||item.actualAmount===undefined||item.actualAmount===''?null:Number(item.actualAmount),String(item.accountKey||'')];
      values.forEach((value,column)=>{
        const cell=sheet.getCell(row,column+1);cell.value=value;
        cell.protection={locked:column!==4};
        cell.alignment={horizontal:column===4||column===3?'right':'left',vertical:'middle'};
        if(column===3||column===4)cell.numFmt='#,##0.0000;[Red]-#,##0.0000;–';
      });
      sheet.getCell(row,5).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFEAF5FF'}};
      sheet.getCell(row,5).font={name:'Arial',bold:true,color:{argb:'FF173B57'}};
      if(index%2===1)for(let column=1;column<=4;column++)sheet.getCell(row,column).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF5F8FA'}};
    });
    sheet.getColumn(1).width=18;sheet.getColumn(2).width=38;sheet.getColumn(3).width=27;
    sheet.getColumn(4).width=22;sheet.getColumn(5).width=24;sheet.getColumn(6).width=4;sheet.getColumn(6).hidden=true;
    sheet.autoFilter={from:{row:5,column:1},to:{row:Math.max(5,items.length+5),column:5}};
    await sheet.protect('TGC-ACTUAL-ONLY',{selectLockedCells:false,selectUnlockedCells:true,formatCells:false,formatColumns:false,
      formatRows:false,insertColumns:false,insertRows:false,insertHyperlinks:false,deleteColumns:false,deleteRows:false,
      sort:false,autoFilter:true,pivotTables:false,objects:true,scenarios:true,spinCount:1000});
    const metadata=workbook.addWorksheet('بيانات داخلية');
    metadata.state='veryHidden';
    const metaRows=[
      ['TGC_VARIANCE_INPUT_V1'],
      ['budgetId',record.id],
      ['reportId',report.id],
      ['baseBudgetRevision',Number(report.baseBudgetRevision)||0],
      ['periodIndex',report.periodIndex===undefined?-1:Number(report.periodIndex)],
      ['reportRevision',Number(report.revision)||1],
      ['itemCount',items.length],
      ['accountKeys'],
      ...items.map(item=>[String(item.accountKey||'')])
    ];
    metaRows.forEach((row,index)=>row.forEach((value,column)=>metadata.getCell(index+1,column+1).value=value));
    await metadata.protect('TGC-METADATA-LOCK',{selectLockedCells:false,selectUnlockedCells:false,formatCells:false,
      formatColumns:false,formatRows:false,insertColumns:false,insertRows:false,deleteColumns:false,deleteRows:false,spinCount:1000});
    const buffer=await workbook.xlsx.writeBuffer();
    const safe=String(record.title||'الميزانية').replace(/[\\/:*?"<>|]/g,'-');
    downloadExcelBuffer(buffer,'نموذج-القيم-الفعلية-'+safe+'-'+(report.reportNumber||'')+'.xlsx');
    message('تم تنزيل نموذج Excel محمي. الخلية الوحيدة المفتوحة للتعديل هي مبلغ القيمة الفعلية لكل حساب.','good');
  }catch(error){message(error.message||'تعذّر إنشاء نموذج Excel.','error')}
  finally{button.disabled=false}
}
async function importVarianceInputTemplate(file){
  const report=state.currentVariance,record=state.current;
  if(!file||!report||!record||!state.varianceCapabilities.canEdit||!['draft','returned'].includes(report.status))return;
  if(file.size>10*1024*1024)throw new Error('حجم ملف Excel يتجاوز 10 ميجابايت.');
  await TG.lib('xlsx');
  const workbook=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:false,cellFormula:true});
  const dataSheet=workbook.Sheets['تعبئة القيم الفعلية'],metaSheet=workbook.Sheets['بيانات داخلية'];
  if(!dataSheet||!metaSheet)throw new Error('هذا الملف ليس نموذج إدخال القيم الفعلية الصادر من تقرير الانحرافات.');
  const metaRows=XLSX.utils.sheet_to_json(metaSheet,{header:1,defval:'',raw:true,blankrows:false});
  if(!metaRows.length||String(metaRows[0][0]||'')!=='TGC_VARIANCE_INPUT_V1')throw new Error('إصدار نموذج Excel غير صحيح.');
  const metadata=new Map(metaRows.slice(1,7).map(row=>[String(row[0]||''),row[1]]));
  if(String(metadata.get('budgetId')||'')!==String(record.id)||
    String(metadata.get('reportId')||'')!==String(report.id))throw new Error('هذا الملف لا يخص الميزانية أو تقرير الانحراف المفتوح حالياً.');
  if(Number(metadata.get('baseBudgetRevision'))!==Number(report.baseBudgetRevision)||
    Number(metadata.get('periodIndex'))!==(report.periodIndex===undefined?-1:Number(report.periodIndex))||
    Number(metadata.get('reportRevision'))!==Number(report.revision||1))throw new Error('هذا النموذج قديم أو تم تعديل التقرير بعد تنزيله. نزّل نموذجاً جديداً قبل الرفع.');
  const items=varianceReportItems(report);
  if(Number(metadata.get('itemCount'))!==items.length)throw new Error('عدد الحسابات في بيانات النموذج لا يطابق التقرير الحالي.');
  const metadataKeys=metaRows.slice(8).map(row=>String(row[0]||''));
  const expectedKeys=items.map(item=>String(item.accountKey||''));
  if(metadataKeys.length!==expectedKeys.length||new Set(metadataKeys).size!==metadataKeys.length||
    expectedKeys.some(key=>!metadataKeys.includes(key)))throw new Error('قائمة الحسابات الداخلية في الملف غير مطابقة للتقرير.');
  const rows=XLSX.utils.sheet_to_json(dataSheet,{header:1,range:4,defval:'',raw:true,blankrows:false});
  const headers=['رمز الحساب','بند المصروف','الإدارة','المخصص المعتمد','مبلغ القيمة الفعلية','مفتاح الحساب الداخلي'];
  if(!rows.length||headers.some((value,index)=>String(rows[0][index]||'').trim()!==value))throw new Error('تم تغيير عناوين أعمدة النموذج. استخدم النموذج كما تم تنزيله.');
  const dataRows=rows.slice(1);
  if(dataRows.length!==items.length)throw new Error('عدد صفوف الحسابات في الملف تغيّر. يجب رفع جميع الصفوف دون حذف أو إضافة.');
  const mapped=new Map();
  dataRows.forEach((row,index)=>{
    const key=String(row[5]||'');
    if(!key||mapped.has(key)||!expectedKeys.includes(key))throw new Error('يوجد حساب مكرر أو مفتاح حساب غير صالح في الصف '+(index+6)+'.');
    const base=items.find(item=>String(item.accountKey)===key);
    const allocation=numberValue(row[3]);
    if(!base||String(row[0]||'').trim()!==String(base.code||'')||
      String(row[1]||'').trim()!==String(base.name||'')||
      String(row[2]||'').trim()!==String(base.department||'')||
      allocation===null||Math.abs(allocation-Number(base.allocationAmount||0))>0.00005){
      throw new Error('تم تعديل خلية مقفلة في بيانات الحساب أو المخصص في الصف '+(index+6)+'. نزّل نموذجاً جديداً ولا تغيّر الأعمدة الثابتة.');
    }
    const address=XLSX.utils.encode_cell({r:index+5,c:4});
    const actualCell=dataSheet[address];
    if(actualCell&&actualCell.f)throw new Error('لا تقبل المعادلات في مبلغ القيمة الفعلية. أدخل رقماً ثابتاً في الصف '+(index+6)+'.');
    const raw=row[4],actual=numberValue(raw);
    if(raw!==''&&raw!==null&&raw!==undefined&&actual===null)throw new Error('قيمة فعلية غير رقمية في الصف '+(index+6)+'.');
    if(actual!==null&&actual<0)throw new Error('لا يمكن أن تكون القيمة الفعلية سالبة في الصف '+(index+6)+'.');
    mapped.set(key,actual);
  });
  const payload=items.map(item=>({
    accountKey:item.accountKey,actualAmount:mapped.get(String(item.accountKey)),
    reason:item.reason||''
  }));
  const result=await api('/api/budgets/'+encodeURIComponent(record.id)+'/variances','POST',{reportId:report.id,items:payload});
  applyVarianceReport(result.report);
  message('تم رفع '+payload.filter(item=>item.actualAmount!==null).length+' قيمة فعلية من Excel وحفظها كمسودة. اكتب أسباب الانحراف في الجدول ثم أرسلها للاعتماد.','good');
}
async function handleVarianceExcelUpload(){
  const input=$('#variance-upload-file'),file=input.files&&input.files[0];
  if(!file)return;
  const label=$('#variance-upload-label');label.textContent='جارٍ قراءة ملف Excel…';label.style.pointerEvents='none';
  try{await importVarianceInputTemplate(file)}
  catch(error){message(error.message||'تعذّر استيراد ملف Excel.','error')}
  finally{input.value='';label.textContent='رفع ملف القيم الفعلية';label.style.pointerEvents=''}
}
async function createVarianceReport(){
  if(!state.current||!state.varianceCapabilities.canEdit)return;
  const button=$('#variance-new-report');button.disabled=true;
  try{
    const periodIndex=Number($('#variance-period-select').value||-1);
    const periodLabel=periodIndex<0?'إجمالي السنة المالية':(state.periods[periodIndex]&&state.periods[periodIndex].label)||('الفترة '+(periodIndex+1));
    const data=await api('/api/budgets/'+encodeURIComponent(state.current.id)+'/variances','POST',{periodIndex,periodLabel});
    state.currentVariance=data.report;state.varianceReports.push(data.report);
    renderVarianceWorkspace();message('تم إنشاء مسودة تقرير الانحرافات. أدخل المصروف الفعلي لكل حساب ثم احفظ التقرير.','good');
  }catch(error){message(error.message,'error')}
  finally{button.disabled=false}
}
function variancePayloadItems(){
  return varianceReportItems(state.currentVariance).map(item=>({
    accountKey:item.accountKey,actualAmount:item.actualAmount,reason:item.reason||''
  }));
}
function applyVarianceReport(report){
  const index=state.varianceReports.findIndex(item=>item.id===report.id);
  if(index<0)state.varianceReports.push(report);else state.varianceReports[index]=report;
  state.currentVariance=report;
  renderVarianceWorkspace();
}
async function saveVarianceDraft(){
  const report=state.currentVariance;if(!report)return;
  const button=$('#variance-save-draft');button.disabled=true;
  try{
    const data=await api('/api/budgets/'+encodeURIComponent(state.current.id)+'/variances','POST',{
      reportId:report.id,items:variancePayloadItems()
    });
    applyVarianceReport(data.report);message('تم حفظ مسودة الانحرافات. لم تُرسل للاعتماد بعد.','good');
  }catch(error){message(error.message,'error')}
  finally{button.disabled=false}
}
async function submitVarianceReport(){
  const report=state.currentVariance;if(!report)return;
  if(!window.confirm('سيتم إرسال مبالغ الانحرافات وأسبابها إلى مسؤول الاعتماد. هل راجعت جميع الحسابات؟'))return;
  const button=$('#variance-submit');button.disabled=true;
  try{
    const data=await api('/api/budgets/'+encodeURIComponent(state.current.id)+'/variances/submit','POST',{
      reportId:report.id,items:variancePayloadItems()
    });
    applyVarianceReport(data.report);message(data.message||'تم إرسال تقرير الانحرافات للاعتماد.','good');
  }catch(error){message(error.message,'error')}
  finally{button.disabled=false}
}
async function reviewVarianceReport(decision){
  const report=state.currentVariance;if(!report||!state.varianceCapabilities.canApprove)return;
  let note='';
  if(decision==='return'){
    note=String(window.prompt('اكتب ملاحظة توضح ما يجب تعديله قبل إعادة التقرير:')||'').trim();
    if(!note)return;
  }else if(!window.confirm('هل تؤكد اعتماد تقرير الانحرافات بعد مراجعة المبالغ والأسباب؟'))return;
  const button=decision==='approve'?$('#variance-approve'):$('#variance-return');button.disabled=true;
  try{
    const data=await api('/api/budgets/'+encodeURIComponent(state.current.id)+'/variances/approval','POST',{
      reportId:report.id,decision,note
    });
    applyVarianceReport(data.report);message(data.message||'تم تحديث حالة تقرير الانحرافات.','good');
  }catch(error){message(error.message,'error')}
  finally{button.disabled=false}
}

function prepareReturnedBudgetRevision(){
  const record=state.current;
  if(!record||state.access&&state.access.canManage||state.currentPermission!=='edit'||
    record.approvalStatus!=='returned'||record.fiscalClosedAt){
    message('إعادة إعداد الميزانية متاحة للموظف بعد أن يعيدها المدير للتعديل.','error');return;
  }
  resetCreateForm();
  state.editingBudgetId=record.id;state.editingBudgetRecord=record;
  $('#budget-title').value=record.title||'';
  $('#budget-company').value=record.companyName||'';
  $('#budget-type').value=record.budgetType||'operating';
  $('#budget-period-type').value=record.periodType||'monthly';
  $('#budget-year').value=record.fiscalYear||new Date().getFullYear();
  $('#budget-start-month').value=String(record.fiscalStartMonth||1);
  $('#budget-currency').value=record.currency||'YER';
  $('#budget-excel-file').value='';
  $('#budget-file-label').textContent='يمكنك رفع ملف Excel بديل أو متابعة تعديل البنود الحالية';
  state.logoData=record.logoData||'';
  state.theme={...state.theme,...(record.theme||{})};
  state.accounts=(record.accounts||[]).map(item=>({...item,periodAmounts:Array.isArray(item.periodAmounts)?item.periodAmounts.slice():[]}));
  selectedPeriods();
  setTheme(state.theme);
  $('#budget-logo-preview').innerHTML=state.logoData?'<img alt="" src="'+state.logoData+'">':'＋';
  $('#budget-logo-label').textContent=state.logoData?'صورة الشركة الحالية':'رفع صورة الشركة';
  renderGrid($('#budget-account-grid'),state.accounts,true);updateGridTotalNote();
  $('#budget-import-feedback').textContent='تم تحميل الإصدار المعاد للتعديل. راجع بيانات الشركة وجميع البنود والفترات ثم أرسل الإصدار الجديد.';
  $('#budget-import-mapping').hidden=true;
  $('#budget-create-heading').textContent='إعادة إعداد الميزانية المعادة للتعديل';
  $('#submit-budget').textContent='حفظ الإصدار المعدل وإرساله للاعتماد';
  $('#budget-submit-note').textContent='سيُحفظ هذا التعديل كإصدار جديد مع حفظ اسم المعدّل وسبب التعديل، ثم يعود إلى مسار الاعتماد من البداية.';
  $('#cancel-budget-revision').hidden=false;
  $('#budget-workspace').hidden=false;$('#budget-dashboard').hidden=true;showTab('create');
  window.scrollTo({top:0,behavior:'smooth'});
}
function cancelReturnedBudgetRevision(){
  const record=state.current;
  resetCreateForm();
  if(record){$('#budget-dashboard').hidden=false;$('#budget-workspace').hidden=true;showDashboard(record)}
  else showTab('list');
}
function showDashboard(record){
  $('#budget-workspace').hidden=true;$('#budget-dashboard').hidden=false;
  (record.accounts||[]).forEach(a=>{if(!a.department)a.department='غير محددة';if(!a.expenseCategory)a.expenseCategory='مصروفات أخرى'});
  const permission=record.permission||state.currentPermission;
  state.periods=periodList(record.periodType,record.fiscalYear,record.fiscalStartMonth);
  const variancePeriod=$('#variance-period-select');
  if(variancePeriod){
    variancePeriod.innerHTML='<option value="-1">إجمالي السنة المالية</option>'+(record.periodType==='annual'?'':state.periods.map((period,index)=>'<option value="'+index+'">'+esc(period.label)+'</option>').join(''));
    variancePeriod.value='-1';
    variancePeriod.disabled=false;
  }
  $('#dashboard-title').textContent=record.title;
  $('#budget-brand-company').textContent=record.companyName;
  const budgetTypes={operating:'تشغيلية',capital:'رأسمالية',cashflow:'نقدية',revenue:'إيرادات',project:'مشروعات',department:'إدارات'};
  $('#budget-brand-meta').textContent='السنة المالية '+record.fiscalYear+' · '+(record.currency||'')+' · ميزانية '+(budgetTypes[record.budgetType||'operating']||'تشغيلية');
  $('#budget-brand-period').textContent=PERIODS[record.periodType]||record.periodType;
  $('#budget-brand-logo').innerHTML=record.logoData?'<img alt="" src="'+record.logoData+'">':esc((record.companyName||'ش').slice(0,1));
  const approved=(record.approvalStatus||'approved')==='approved';
  const creator=budgetActorLabel(record.createdBy),approver=budgetActorLabel(record.approvedBy);
  const audit=[
    '<span><b>أُعدّت بواسطة:</b> '+esc(creator)+'</span>',
    approved?'<span><b>اعتمدها:</b> '+esc(approver||'اعتماد سابق')+(record.approvedAt?' · '+esc(new Date(record.approvedAt).toLocaleString('ar-YE')):'')+'</span>':'<span><b>حالة الاعتماد:</b> '+esc(record.approvalStatus==='returned'?'أعيدت للتعديل':('بانتظار المرحلة '+(Number(record.approvalStep||0)+1)))+'</span>',
    '<span><b>المصدر:</b> '+esc(record.sourceName||'مركز أدوات - تطوير الذات')+'</span>'
  ];
  if(record.updatedByActor||record.changeReasonBy){
    audit.push('<span><b>آخر تعديل للمخصصات بواسطة:</b> '+esc(budgetActorLabel(record.changeReasonBy||record.updatedByActor))+(record.changeReasonAt?' · '+esc(new Date(record.changeReasonAt).toLocaleString('ar-YE')):'')+'</span>');
    if(record.changeReason)audit.push('<span><b>سبب تعديل المخصصات:</b> '+esc(record.changeReason)+'</span>');
  }
  (record.approvalHistory||[]).forEach(item=>audit.push('<span><b>'+esc(item.stage||('مرحلة '+item.step))+':</b> '+esc(item.decision==='approve'?'اعتماد':'إعادة للتعديل')+' — '+esc(budgetActorLabel(item.actor))+(item.at?' · '+esc(new Date(item.at).toLocaleString('ar-YE')):'')+(item.note?' · '+esc(item.note):'')+'</span>'));
  $('#budget-audit-strip').innerHTML=audit.join('');
  setTheme(record.theme||{});
  const select=$('#budget-department-filter');
  select.innerHTML='<option value="all">جميع الإدارات — الميزانية العامة</option>'+DEPARTMENTS.map(d=>'<option value="'+esc(d)+'">'+esc(d)+'</option>').join('');
  if((record.accounts||[]).some(a=>departmentOf(a)==='غير محددة'))select.innerHTML+='<option value="غير محددة">بنود غير مصنفة</option>';
  select.value='all';
  renderDepartmentSummary(record);renderDashboardDetails(record);
  $('#budget-export').hidden=false;
  renderVarianceWorkspace();
}
async function saveBudgetEdits(){
  const record=state.current;if(!record)return;
  if(!state.access||state.access.canManage!==true){message('تعديل المخصصات في لوحة المتابعة متاح لمدير النظام فقط.','error');return}
  const pendingVariance=(state.varianceReports||[]).some(report=>report.status==='pending');
  if(pendingVariance){message('لا يمكن تعديل الميزانية أثناء انتظار اعتماد تقرير الانحرافات. انتظر قرار مسؤول الاعتماد أولاً.','error');return}
  const draftVariance=(state.varianceReports||[]).some(report=>['draft','returned'].includes(report.status));
  if(draftVariance&&!window.confirm('تعديل الموازنة الأساسية سيُلغي مسودة أو تقرير الانحرافات المُعاد للتعديل؛ لأن المخصصات المرجعية ستتغير. هل تريد المتابعة؟'))return;
  const button=$('#budget-save-edits'),selectedDepartment=$('#budget-department-filter').value||'all';
  button.disabled=true;
  try{
    const reason=String(window.prompt('اكتب سبب تعديل الميزانية (مطلوب لحفظ الإصدار السابق):')||'').trim();
    if(reason.length<5){message('يجب كتابة سبب واضح للتعديل لا يقل عن 5 أحرف. لم يتم حفظ التغييرات.','error');return}
    const payload={...record,accounts:record.accounts};
    delete payload.permission;delete payload.canApprove;
    const result=await api('/api/budgets/'+encodeURIComponent(record.id),'PUT',{budget:payload,reason});
    state.current={...record,...payload,revision:result.revision||((Number(record.revision)||1)+1),budgetVersion:result.budgetVersion||((Number(record.budgetVersion)||1)+1),approvalStatus:'pending',approvalStep:0,approvedBy:null,approvedAt:'',permission:record.permission||state.currentPermission,sourceName:'مركز أدوات - تطوير الذات',
      updatedByActor:result.updatedByActor||record.updatedByActor,changeReason:result.changeReason||reason,changeReasonBy:result.changeReasonBy||record.changeReasonBy,changeReasonAt:result.changeReasonAt||new Date().toISOString()};
    message(result.message||'تم حفظ إصدار جديد وإرساله للاعتماد.','good');
    await loadBudgets();
    showDashboard(state.current);
    await loadBudgetVersions();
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
    const record=state.current,selected=$('#budget-department-filter').value||'all';
    const approved=(record.approvalStatus||'approved')==='approved';
    const baseMetadata=[
      ['الميزانية التقديرية',record.title],['الشركة',record.companyName],['نوع الميزانية',({operating:'تشغيلية',capital:'رأسمالية',cashflow:'نقدية',revenue:'إيرادات',project:'مشروعات',department:'إدارات'})[record.budgetType||'operating']],['السنة المالية',record.fiscalYear],
      ['الدورية',PERIODS[record.periodType]],['العملة',record.currency],
      ['أُعدّت بواسطة',budgetActorLabel(record.createdBy)],['حالة الاعتماد',approved?'معتمدة':'بانتظار الاعتماد'],
      ['اعتمدها',approved?(budgetActorLabel(record.approvedBy)||'اعتماد سابق'):''],
      ['تاريخ الاعتماد',approved&&record.approvedAt||''],['المصدر',record.sourceName||'مركز أدوات - تطوير الذات'],
      ['طريقة الإنشاء',record.sourceMethod||'غير محددة'],
      ['آخر من عدّل المخصصات',budgetActorLabel(record.changeReasonBy||record.updatedByActor)],
      ['تاريخ آخر تعديل للمخصصات',record.changeReasonAt||record.updatedAt||''],
      ['سبب تعديل المخصصات',record.changeReason||'لا يوجد تعديل موثق على الإصدار الحالي'],
      ['الإصدار',record.budgetVersion||1],[]
    ];
    const buildRows=accounts=>{
      let headers,rows;
      if(record.periodType==='monthly'){
        headers=['م','رمز الحساب','رمز الحساب الرئيسي','الإدارة','فئة النفقة','بند المصروف','التفصيلي','الكميات',
          'المصروف النصف سنوي لعام 2026','المتوسط الشهري',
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
          return [index+1,a.code||'',a.parentCode||'',departmentOf(a),a.expenseCategory||'مصروفات أخرى',a.name,a.detail||'',a.quantity||'',
            a.priorHalfYearAmount??'',a.monthlyAverage??'',months[0]??'',months[1]??'',months[2]??'',q1,
            months[3]??'',months[4]??'',months[5]??'',q2,months[6]??'',months[7]??'',months[8]??'',q3,
            months[9]??'',months[10]??'',months[11]??'',q4,annual,a.assumptions||'',a.linkCode||''];
        });
      }else{
        headers=['م','رمز الحساب','رمز الحساب الرئيسي','الإدارة','فئة النفقة','بند المصروف','التفصيلي','الكميات',
          'المصروف النصف سنوي لعام 2026','المتوسط الشهري',
          ...state.periods.map(p=>p.label),'إجمالي المصروف السنوي','الافتراضات والمبررات','رمز الربط'];
        rows=accounts.map((a,index)=>[index+1,a.code||'',a.parentCode||'',departmentOf(a),a.expenseCategory||'مصروفات أخرى',
          a.name,a.detail||'',a.quantity||'',a.priorHalfYearAmount??'',a.monthlyAverage??'',
          ...(a.periodAmounts||[]),amountForAccount(a),a.assumptions||'',a.linkCode||'']);
      }
      return {headers,rows};
    };
    const wb=XLSX.utils.book_new();
    const makeSheet=(accounts,department)=>{
      const {headers,rows}=buildRows(accounts);
      const metadata=[...baseMetadata,['النطاق',department],[]];
      const ws=XLSX.utils.aoa_to_sheet([...metadata,headers,...rows]);
      ws['!cols']=headers.map(header=>({wch:
        header==='بند المصروف'||header==='التفصيلي'||header==='الافتراضات والمبررات'?30:
        header==='الإدارة'||header.includes('الحساب')?23:
        header==='فئة النفقة'?27:header.length>12?20:15
      }));
      const headerIndex=metadata.length;
      if(rows.length)ws['!autofilter']={ref:XLSX.utils.encode_range({
        s:{r:headerIndex,c:0},e:{r:headerIndex+rows.length,c:headers.length-1}
      })};
      XLSX.utils.book_append_sheet(wb,ws,department==='غير محددة'?'غير محددة':department);
    };
    if(selected==='all'){
      const all=record.accounts||[];
      DEPARTMENTS.forEach(department=>{
        makeSheet(all.filter(a=>departmentOf(a)===department),department);
      });
      if(all.some(a=>departmentOf(a)==='غير محددة'))makeSheet(all.filter(a=>departmentOf(a)==='غير محددة'),'غير محددة');
      const departments=DEPARTMENTS.concat(all.some(a=>departmentOf(a)==='غير محددة')?['غير محددة']:[]);
      const summaryHeaders=['الإدارة','عدد البنود',...state.periods.map(p=>p.label),'إجمالي المخصصات'];
      const summaryRows=departments.map(department=>{
        const items=all.filter(a=>departmentOf(a)===department);
        const periodTotals=state.periods.map((_,i)=>items.reduce((sum,a)=>sum+(Number((a.periodAmounts||[])[i])||0),0));
        return [department,items.length,...periodTotals,accountTotals(items)];
      });
      const grandPeriods=state.periods.map((_,i)=>all.reduce((sum,a)=>sum+(Number((a.periodAmounts||[])[i])||0),0));
      summaryRows.push(['الإجمالي العام',all.length,...grandPeriods,accountTotals(all)]);
      const summary=XLSX.utils.aoa_to_sheet([
        ['ملخص الميزانية العامة لجميع الإدارات'],
        ['تحتوي كل ورقة إدارة على بنودها ورموز الحسابات والحسابات الرئيسية.'],
        ['الميزانية التقديرية',record.title,'الشركة',record.companyName,'السنة المالية',record.fiscalYear],
        summaryHeaders,...summaryRows
      ]);
      summary['!cols']=[{wch:28},{wch:14},...state.periods.map(()=>({wch:18})),{wch:22}];
      summary['!autofilter']={ref:XLSX.utils.encode_range({
        s:{r:3,c:0},e:{r:3+summaryRows.length,c:summaryHeaders.length-1}
      })};
      XLSX.utils.book_append_sheet(wb,summary,'ملخص الميزانية');
      wb.SheetNames.unshift(wb.SheetNames.pop());
    }else{
      const department=selected==='all'?'جميع الإدارات':selected;
      makeSheet((record.accounts||[]).filter(a=>departmentOf(a)===selected),department==='جميع الإدارات'?'ميزانية الإدارة':department);
    }
    const allAccounts=record.accounts||[];
    const reportAccounts=selected==='all'?allAccounts:allAccounts.filter(account=>departmentOf(account)===selected);
    const approvedReports=(state.varianceReports||[]).filter(item=>item.status==='approved').slice().sort((a,b)=>
      String(a.approvedAt||a.updatedAt||'').localeCompare(String(b.approvedAt||b.updatedAt||'')));
    const latestByPeriod=new Map();
    approvedReports.forEach(report=>{
      const key=report.periodIndex===undefined||report.periodIndex===null||report.periodIndex===''?-1:Number(report.periodIndex);
      const old=latestByPeriod.get(key);
      if(!old||String(report.approvedAt||report.updatedAt||'').localeCompare(String(old.approvedAt||old.updatedAt||''))>=0)latestByPeriod.set(key,report);
    });
    const chosenReports=[...latestByPeriod.values()];
    const scopedReports=chosenReports.some(report=>Number(report.periodIndex)>=0)
      ?chosenReports.filter(report=>Number(report.periodIndex)>=0):chosenReports;
    const periodReports=scopedReports.map(report=>({...report,items:(report.items||[]).filter(item=>selected==='all'||item.department===selected)}))
      .filter(report=>report.items.length>0);
    const executionAllocation=periodReports.reduce((sum,report)=>sum+(report.items||[]).reduce((v,item)=>v+(Number(item.allocationAmount)||0),0),0);
    const executionActual=periodReports.reduce((sum,report)=>sum+(report.items||[]).reduce((v,item)=>v+(item.actualAmount==null?0:Number(item.actualAmount)||0),0),0);
    const executionVariance=executionActual-executionAllocation;
    const latestExecution=periodReports.slice().sort((a,b)=>String(b.approvedAt||b.updatedAt||'').localeCompare(String(a.approvedAt||a.updatedAt||'')))[0];
    const dashboardRows=[
      ['لوحة مؤشرات الميزانية والتقرير التنفيذي'],
      ['الميزانية',record.title,'الشركة',record.companyName],
      ['السنة المالية',record.fiscalYear,'العملة',record.currency,'الدورية',PERIODS[record.periodType]||record.periodType],
      ['نطاق التقرير',selected==='all'?'جميع الإدارات':selected],
      ['إجمالي المخصص السنوي',accountTotals(reportAccounts)],
      ['المخصصات المغطاة بتقارير تنفيذ معتمدة',executionAllocation],
      ['المصروف الفعلي المعتمد',executionActual],
      ['الانحراف في الفترات المعتمدة',executionVariance],
      ['نسبة التنفيذ للفترات المعتمدة',executionAllocation>0?executionActual/executionAllocation:'غير قابلة للحساب'],
      ['عدد تقارير التنفيذ المعتمدة',periodReports.length],
      ['إعداد الميزانية بواسطة',budgetActorLabel(record.createdBy)],
      ['آخر مدخل/محدّث لبيانات التنفيذ',latestExecution?budgetActorLabel(latestExecution.enteredBy||latestExecution.createdBy):'لا يوجد تقرير تنفيذ معتمد'],
      ['تاريخ آخر تحديث للتنفيذ',latestExecution?latestExecution.entryUpdatedAt||latestExecution.approvedAt||'':'—'],
      ['اعتماد آخر تقرير تنفيذ بواسطة',latestExecution?budgetActorLabel(latestExecution.approvedBy):'—'],
      ['اعتماد الميزانية بواسطة',approved?budgetActorLabel(record.approvedBy):'لم تعتمد بعد'],
      ['تاريخ اعتماد الميزانية',record.approvedAt||'—'],
      ['طريقة إنشاء الميزانية',record.sourceMethod||'غير محددة'],
      ['مصدر النظام',record.sourceName||'مركز أدوات - تطوير الذات'],
      ['الإصدار',record.budgetVersion||1,'رقم المراجعة',record.revision||1],
      ['حالة الميزانية',approved?'معتمدة':'قيد المراجعة'],
      [],
      ['الفترة','المخصص المعتمد','المصروف الفعلي','الانحراف','نسبة التنفيذ','مدخل/محدّث التنفيذ','المعتمد']
    ];
    periodReports.forEach(report=>{
      const items=report.items||[],allocation=items.reduce((sum,item)=>sum+(Number(item.allocationAmount)||0),0);
      const actual=items.reduce((sum,item)=>sum+(item.actualAmount==null?0:Number(item.actualAmount)||0),0);
      const variance=actual-allocation;
      dashboardRows.push([report.periodLabel||'إجمالي السنة المالية',allocation,actual,variance,allocation>0?actual/allocation:'غير قابلة للحساب',
        budgetActorLabel(report.updatedByActor||report.createdBy),budgetActorLabel(report.approvedBy)]);
    });
    const dashboardSheet=XLSX.utils.aoa_to_sheet(dashboardRows);
    dashboardSheet['!cols']=[{wch:40},{wch:26},{wch:26},{wch:26},{wch:22},{wch:30},{wch:30}];
    const rateRow=dashboardRows.findIndex(row=>row[0]==='نسبة التنفيذ للفترات المعتمدة');
    if(rateRow>=0&&typeof dashboardRows[rateRow][1]==='number'){
      const cell=dashboardSheet[XLSX.utils.encode_cell({r:rateRow,c:1})];if(cell)cell.z='0.00%';
    }
    const periodHeaderRow=dashboardRows.findIndex(row=>row[0]==='الفترة');
    periodReports.forEach((_,index)=>{const cell=dashboardSheet[XLSX.utils.encode_cell({r:periodHeaderRow+1+index,c:4})];if(cell&&typeof cell.v==='number')cell.z='0.00%'});
    XLSX.utils.book_append_sheet(wb,dashboardSheet,'لوحة المؤشرات');

    const approvalRows=[['نوع السجل','المرحلة / التقرير','القرار','منفذ الإجراء','التاريخ','الملاحظة']];
    (record.approvalHistory||[]).forEach(item=>approvalRows.push(['اعتماد الميزانية',item.stage||('مرحلة '+(item.step||'')),item.decision==='approve'?'اعتماد':'إعادة للتعديل',budgetActorLabel(item.actor),item.at||'',item.note||'']));
    (state.varianceReports||[]).forEach(report=>{
      (report.reviewHistory||[]).forEach(item=>approvalRows.push(['اعتماد تنفيذ',report.title||('تقرير '+report.reportNumber),item.decision==='approve'?'اعتماد':'إعادة للتعديل',budgetActorLabel(item.actor),item.at||'',item.note||'']));
    });
    const approvalSheet=XLSX.utils.aoa_to_sheet(approvalRows);
    approvalSheet['!cols']=[{wch:22},{wch:28},{wch:20},{wch:30},{wch:24},{wch:55}];
    if(approvalRows.length>1)approvalSheet['!autofilter']={ref:XLSX.utils.encode_range({s:{r:0,c:0},e:{r:approvalRows.length-1,c:5}})};
    XLSX.utils.book_append_sheet(wb,approvalSheet,'سجل الاعتمادات');

    const executionRows=[['رقم التقرير','الفترة','الحالة','رمز الحساب','رمز الحساب الرئيسي','الإدارة','بند المصروف','المخصص للفترة','المصروف الفعلي','الانحراف','نسبة الانحراف (%)','سبب الزيادة أو النقصان','أعد التقرير','آخر مدخل/محدّث البيانات','أرسله','اعتمده','تاريخ آخر تحديث','تاريخ الاعتماد']];
    (state.varianceReports||[]).filter(report=>report.status==='approved').forEach(report=>{
      (report.items||[]).filter(item=>selected==='all'||item.department===selected).forEach(item=>{
        const variance=item.actualAmount==null?'':Number(item.actualAmount)-Number(item.allocationAmount||0);
        const rate=variance===''||!Number(item.allocationAmount)?'':variance/Number(item.allocationAmount)*100;
        executionRows.push([report.reportNumber||'',report.periodLabel||'إجمالي السنة المالية',report.status,item.code||'',item.parentCode||'',item.department||'',item.name||'',
          item.allocationAmount??'',item.actualAmount??'',variance,rate,item.reason||'',budgetActorLabel(report.createdBy),budgetActorLabel(report.updatedByActor||report.createdBy),
          budgetActorLabel(report.submittedBy),budgetActorLabel(report.approvedBy),report.entryUpdatedAt||report.createdAt||'',report.approvedAt||'']);
      });
    });
    const executionSheet=XLSX.utils.aoa_to_sheet(executionRows);
    executionSheet['!cols']=[{wch:15},{wch:24},{wch:18},{wch:18},{wch:18},{wch:26},{wch:34},{wch:20},{wch:20},{wch:20},{wch:20},{wch:50},{wch:30},{wch:30},{wch:30},{wch:30},{wch:24},{wch:24}];
    if(executionRows.length>1)executionSheet['!autofilter']={ref:XLSX.utils.encode_range({s:{r:0,c:0},e:{r:executionRows.length-1,c:executionRows[0].length-1}})};
    XLSX.utils.book_append_sheet(wb,executionSheet,'بيانات التنفيذ');
    wb.SheetNames=['لوحة المؤشرات',...wb.SheetNames.filter(name=>name!=='لوحة المؤشرات')];

    const safe=String(selected==='all'?'جميع-الإدارات':selected).replace(/[\\/:*?"<>|]/g,'-');
    XLSX.writeFile(wb,'ميزانية-'+String(record.companyName||'شركة').replace(/[\\/:*?"<>|]/g,'-')+'-'+safe+'-'+record.fiscalYear+'.xlsx');
  }catch(error){message(error.message||'تعذّر تصدير Excel.','error')}
}
async function loadBudgetAccountCatalog(){
  if(Array.isArray(state.accountCatalog))return state.accountCatalog;
  const response=await fetch('assets/budget-accounts.json?v=1',{cache:'no-store'});
  if(!response.ok)throw new Error('تعذّر تحميل دليل الحسابات الأساسي. أعد المحاولة بعد تحديث الصفحة.');
  const payload=await response.json();
  if(!payload||!Array.isArray(payload.accounts)||payload.accounts.length!==94){
    throw new Error('ملف دليل الحسابات غير مكتمل أو غير صالح.');
  }
  const codes=new Set(payload.accounts.map(account=>String(account.code||'')));
  if(codes.size!==payload.accounts.length)throw new Error('يوجد رمز حساب مكرر في دليل الحسابات.');
  state.accountCatalog=payload.accounts;
  return state.accountCatalog;
}
async function downloadTemplate(){
  try{
    await TG.lib('xlsx');
    const accountCatalog=await loadBudgetAccountCatalog();
    const type=$('#budget-period-type').value||'monthly';
    const year=Number($('#budget-year').value)||2027;
    const startMonth=Number($('#budget-start-month').value)||1;
    const periods=periodList(type,year,startMonth);
    const dataRows=150;
    const headerRow=4;
    const firstDataRow=headerRow+1;
    const lastDataRow=firstDataRow+dataRows-1;
    const totalRowNumber=lastDataRow+1;
    const excelCol=index=>XLSX.utils.encode_col(index);
    const excelCell=(column,row)=>excelCol(column)+(row+1);
    const headers=['رمز الحساب','رمز الحساب الرئيسي','الإدارة','فئة النفقة','بند المصروف','التفصيلي','الكميات',
      'المصروف النصف سنوي لعام 2026','المتوسط الشهري'];
    const periodColumns=[];
    const quarterColumns=[];
    if(type==='monthly'){
      periods.forEach((period,index)=>{
        periodColumns.push(headers.length);headers.push(period.label);
        if((index+1)%3===0){
          quarterColumns.push({label:'إجمالي الربع '+((index+1)/3),column:headers.length,months:periodColumns.slice(-3)});
          headers.push('إجمالي الربع '+((index+1)/3));
        }
      });
    }else if(type==='weekly'){
      periods.forEach((period,index)=>{periodColumns.push(headers.length);headers.push('الأسبوع '+(index+1))});
    }else if(type==='quarterly'){
      periods.forEach((period,index)=>{periodColumns.push(headers.length);headers.push('الربع '+(index+1))});
    }else if(type==='semiannual'){
      periods.forEach((period,index)=>{periodColumns.push(headers.length);headers.push('النصف '+(index+1))});
    }else{
      periodColumns.push(headers.length);headers.push('المخصص السنوي');
    }
    const annualColumn=type==='annual'?-1:headers.length;
    if(annualColumn>=0)headers.push('إجمالي المصروف السنوي');
    const assumptionsColumn=headers.length;headers.push('الافتراضات والمبررات');
    headers.push('رمز الربط');

    const wb=XLSX.utils.book_new();
    DEPARTMENTS.forEach(department=>{
      const rows=[
        ['نموذج الميزانية التقديرية — '+department],
        ['أدخل كل بند في صف مستقل في هذه الورقة. الإدارة محددة تلقائياً، ولا تغيّر عناوين الأعمدة.'],
        ['الدورية',PERIODS[type]||type,'السنة المالية',year,'بداية السنة المالية',MONTHS[startMonth-1]],
        headers
      ];
      for(let index=0;index<dataRows;index++){
        const row=Array(headers.length).fill('');
        const account=accountCatalog[index];
        if(account){
          row[0]=account.code;
          row[1]=account.parentCode||'';
          row[4]=account.name;
          row[5]=account.detail||'';
        }
        row[2]=department;
        rows.push(row);
      }
      const totalRow=Array(headers.length).fill('');
      totalRow[0]='إجمالي الإدارة';
      rows.push(totalRow);
      const ws=XLSX.utils.aoa_to_sheet(rows);
      ws['!cols']=headers.map((header,index)=>({
        wch:index===4||index===5?31:
          index===assumptionsColumn?34:
          index===0||index===1||index===2||index===3||index===6||index===7||index===8?22:16
      }));
      ws['!rows']=[{hpt:28},{hpt:30},{hpt:22},{hpt:30}];
      ws['!autofilter']={ref:XLSX.utils.encode_range({s:{r:headerRow-1,c:0},e:{r:lastDataRow-1,c:headers.length-1}})};

      // Monthly quarterly subtotals and annual row totals are formulas, not manual fields.
      for(let offset=0;offset<dataRows;offset++){
        const rowNumber=firstDataRow+offset;
        quarterColumns.forEach(group=>{
          const refs=group.months.map(column=>excelCell(column,rowNumber-1));
          const target=excelCell(group.column,rowNumber-1);
          ws[target]={t:'n',f:'IF(COUNT('+refs.join(',')+')=0,"",SUM('+refs.join(',')+'))'};
        });
        if(annualColumn>=0){
          const totalInputs=type==='monthly'?quarterColumns.map(group=>excelCell(group.column,rowNumber-1)):
            periodColumns.map(column=>excelCell(column,rowNumber-1));
          const target=excelCell(annualColumn,rowNumber-1);
          ws[target]={t:'n',f:'IF(COUNT('+totalInputs.join(',')+')=0,"",SUM('+totalInputs.join(',')+'))'};
        }
      }

      // Department footer: sum every period and subtotal automatically.
      const sumColumns=[...periodColumns,...quarterColumns.map(group=>group.column)];
      if(annualColumn>=0)sumColumns.push(annualColumn);
      sumColumns.forEach(column=>{
        const target=excelCell(column,totalRowNumber-1);
        ws[target]={t:'n',f:'SUM('+excelCell(column,firstDataRow-1)+':'+excelCell(column,lastDataRow-1)+')'};
      });
      // Give every department tab a distinct printable name and keep formula recalculation enabled.
      XLSX.utils.book_append_sheet(wb,ws,department);
    });

    // General summary sheet: each department total is linked to its worksheet footer,
    // and the final line sums all ten departments automatically.
    const financialColumns=[...periodColumns,...quarterColumns.map(group=>group.column),...(annualColumn>=0?[annualColumn]:[])].sort((a,b)=>a-b);
    const summaryHeaders=['الإدارة',...financialColumns.map(column=>headers[column])];
    const summaryRows=[
      ['ملخص الميزانية العامة لجميع الإدارات'],
      ['هذه الورقة تجمع إجماليات أوراق الإدارات تلقائياً. أدخل التفاصيل في ورقة الإدارة المختصة.'],
      ['الدورية',PERIODS[type]||type,'السنة المالية',year,'بداية السنة المالية',MONTHS[startMonth-1]],
      summaryHeaders,
      ...DEPARTMENTS.map(department=>[department,...financialColumns.map(()=> '')]),
      ['الإجمالي العام',...financialColumns.map(()=> '')]
    ];
    const summarySheet=XLSX.utils.aoa_to_sheet(summaryRows);
    summarySheet['!cols']=[{wch:28},...financialColumns.map(()=>({wch:20}))];
    summarySheet['!rows']=[{hpt:28},{hpt:30},{hpt:22},{hpt:30}];
    const summaryFirstRow=5;
    DEPARTMENTS.forEach((department,index)=>{
      financialColumns.forEach((sourceColumn,columnIndex)=>{
        const destination=excelCell(columnIndex+1,summaryFirstRow+index-1);
        const source=excelCell(sourceColumn,totalRowNumber-1);
        summarySheet[destination]={t:'n',f:"'"+department+"'!"+source};
      });
    });
    const summaryTotalRow=summaryFirstRow+DEPARTMENTS.length;
    financialColumns.forEach((_,columnIndex)=>{
      const column=columnIndex+1;
      const destination=excelCell(column,summaryTotalRow-1);
      const first=excelCell(column,summaryFirstRow-1);
      const last=excelCell(column,summaryFirstRow+DEPARTMENTS.length-2);
      summarySheet[destination]={t:'n',f:'SUM('+first+':'+last+')'};
    });
    summarySheet['!autofilter']={ref:XLSX.utils.encode_range({s:{r:3,c:0},e:{r:3+DEPARTMENTS.length,c:summaryHeaders.length-1}})};
    XLSX.utils.book_append_sheet(wb,summarySheet,'ملخص الميزانية');
    // Put the general summary first so it is visible as soon as the workbook opens.
    wb.SheetNames.unshift(wb.SheetNames.pop());

    const guideRows=[
      ['تعليمات تعبئة نموذج الميزانية'],
      ['1. يمكنك وضع ورقة مستقلة لكل إدارة (بأي عدد من الإدارات). عبّئ بنود كل إدارة في ورقتها.'],
      ['2. لا تنقل بنداً إلى ورقة إدارة أخرى؛ الإدارة مكتوبة تلقائياً في عمود الإدارة لكل صف.'],
      ['3. تتضمن كل ورقة الإدارة دليل الحسابات الأساسي: 64 حساباً رئيسياً و30 حساباً فرعياً، مع رمز الحساب ورمز الحساب الرئيسي. اترك البنود غير المستخدمة دون مخصص.'],
      ['4. أدخل المخصص المالي في أعمدة الفترات المحددة في ورقة الإدارة.'],
      ['5. في النموذج الشهري يحسب Excel إجمالي كل ربع تلقائياً ثم إجمالي السنة لكل بند.'],
      ['6. في النماذج الأسبوعية والربع سنوية ونصف السنوية يحسب إجمالي السنة تلقائياً لكل بند.'],
      ['7. في أسفل كل ورقة يظهر إجمالي الإدارة لكل فترة والإجمالي السنوي بمعادلات SUM.'],
      ['8. المعادلات تتحدث عند فتح الملف في Excel أو برنامج متوافق، لذلك اترك أعمدة الإجماليات كما هي.'],
      ['9. بعد التعبئة احفظ الملف بصيغة XLSX ثم ارفعه في «استيراد الحسابات من Excel». سيقرأ النظام أوراق الإدارات ويجمع البنود في معاينة واحدة.'],
      ['10. لا تحذف صف العناوين أو تغيّر أسماء وترتيب الأعمدة. يمكنك إضافة حسابات أخرى في الصفوف الفارغة بعد القائمة.'],
      ['الدورية',PERIODS[type]||type,'السنة المالية',year,'بداية السنة المالية',MONTHS[startMonth-1]],
      ['الإدارات الموجودة في الملف'],
      ...DEPARTMENTS.map(department=>[department]),
      ['فئات النفقة المقترحة'],
      ...EXPENSE_CATEGORIES.map(category=>[category])
    ];
    const guide=XLSX.utils.aoa_to_sheet(guideRows);
    guide['!cols']=[{wch:108}];
    XLSX.utils.book_append_sheet(wb,guide,'تعليمات');
    wb.Workbook=wb.Workbook||{};
    wb.Workbook.CalcPr={calcMode:'auto',fullCalcOnLoad:true,forceFullCalc:true};
    XLSX.writeFile(wb,'نموذج-الميزانية-عشر-إدارات-'+type+'-'+year+'.xlsx');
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
    row.innerHTML='<div><strong>'+esc(user.displayName)+'</strong><small>'+esc(identityLabel)+(isCreator?' · منشئ الميزانية':' · '+esc(user.role))+'</small></div>'+
      '<select data-user="'+esc(userKey)+'"><option value="none">بدون صلاحية</option><option value="view">مشاهدة فقط</option><option value="edit">مشاهدة وتعديل</option></select>';
    box.appendChild(row);
    const select=row.querySelector('select');select.value=role;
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
  const record=state.budgets.find(x=>x.id===id);if(!record||!record.canApprove)return;
  if(!window.confirm('هل راجعت هذه المرحلة وتؤكد اعتمادها؟ ستنتقل الميزانية إلى المرحلة التالية أو تصبح معتمدة نهائياً.'))return;
  try{
    const result=await api('/api/budgets/'+encodeURIComponent(id)+'/approval','POST',{decision:'approve'});
    message(result.message||'تم حفظ قرار الاعتماد.','good');await loadBudgets();
  }catch(error){message(error.message,'error')}
}
async function returnBudget(id){
  const record=state.budgets.find(x=>x.id===id);if(!record||!record.canApprove)return;
  const note=String(window.prompt('اكتب سبب إعادة الميزانية للتعديل (إلزامي):')||'').trim();
  if(note.length<5){message('يجب كتابة سبب واضح لإعادة الميزانية لا يقل عن 5 أحرف.','error');return}
  try{
    const result=await api('/api/budgets/'+encodeURIComponent(id)+'/approval','POST',{decision:'return',note});
    message(result.message||'أعيدت الميزانية للتعديل.','good');await loadBudgets();
  }catch(error){message(error.message,'error')}
}
async function reopenBudgetForRevision(id){
  const record=state.budgets.find(item=>item.id===id);
  if(!record||!state.access||!state.access.canManage)return;
  if(!Array.isArray(record.editors)||!record.editors.length){
    message('امنح الموظف صلاحية «مشاهدة وتعديل» من إدارة المشاركة أولاً، ثم أعد الميزانية إليه.','error');return;
  }
  const note=String(window.prompt('اكتب سبب إعادة الميزانية المعتمدة للموظف لإعادة إعدادها من البداية (إلزامي):')||'').trim();
  if(note.length<5){message('يجب كتابة سبب واضح لا يقل عن 5 أحرف. لم تتم إعادة الميزانية.','error');return}
  try{
    const result=await api('/api/budgets/'+encodeURIComponent(id)+'/reopen','POST',{note});
    message(result.message||'أُعيدت الميزانية للموظف لإعادة إعدادها.','good');await loadBudgets();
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
  const panel=$('#budget-approval-settings'),selects=[1,2,3,4,5].map(i=>$('#budget-approver-select'+(i===1?'':'-'+i)));
  panel.hidden=false;
  const data=await api('/api/budgets/settings');
  const options='<option value="">بدون مرحلة / مالك النظام فقط</option>'+
    (data.approvers||[]).map(user=>'<option value="'+esc(user.username)+'">'+esc(user.displayName)+' ('+esc(user.username)+') — '+(user.role==='owner'?'مالك النظام':'مدير')+'</option>').join('');
  selects.forEach(select=>{select.innerHTML=options});
  const stages=Array.isArray(data.approverUsernames)?data.approverUsernames:(data.approverUsername?[data.approverUsername]:[]);
  selects.forEach((select,index)=>{select.value=stages[index]||''});
  const multiStageEnabled=data.multiStageEnabled===true;
  $('#budget-approval-mode-note').textContent=multiStageEnabled
    ?'الاعتماد متعدد المراحل مفعّل من إعدادات النظام. ستُنفّذ المراحل المحددة بالتتابع، حتى خمس مراحل.'
    :'الاعتماد متعدد المراحل متوقف من إعدادات مركز الأدوات. يمكنك تجهيز أسماء المسؤولين وحفظها الآن، ولن تُنفّذ إلا المرحلة الأولى حتى تفعيل الخيار.';
}
async function saveApprovalSettings(){
  const button=$('#save-budget-approver');button.disabled=true;
  try{
    const selectedStages=[1,2,3,4,5].map(i=>$('#budget-approver-select'+(i===1?'':'-'+i)).value);
    const firstEmpty=selectedStages.indexOf('');
    if(firstEmpty>=0&&selectedStages.slice(firstEmpty+1).some(Boolean))throw new Error('رتّب مراحل الاعتماد بالتتابع دون ترك مرحلة فارغة في الوسط.');
    const approverUsernames=selectedStages.filter(Boolean);
    if(new Set(approverUsernames).size!==approverUsernames.length)throw new Error('لا يمكن اختيار المسؤول نفسه في أكثر من مرحلة.');
    const data=await api('/api/budgets/settings','PUT',{approverUsernames});
    message(data.approverUsernames&&data.approverUsernames.length?'تم حفظ مسار الاعتماد المكوّن من '+data.approverUsernames.length+' مراحل.':'تم إلغاء المراحل؛ يبقى الاعتماد النهائي لمالك النظام فقط.','good');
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
      'أنت مالك النظام: يمكنك حذف الميزانيات وضبط مسار الاعتماد وإدارة المشاركة. لا يحصل منشئ الميزانية على وصول تلقائي.':
      state.access.canApprove?
      'أنت ضمن مسار الاعتماد. يمكنك معالجة المرحلة المسندة إليك فقط، ولا تملك صلاحية حذف الميزانيات.':
      state.access.canManage?
      'لديك صلاحية إدارة الميزانيات ومشاركة الوصول، بينما الاعتماد والحذف محصوران بالصلاحيات المحددة.':
      'يمكنك إنشاء ميزانية وإرسالها للمراجعة، لكن لن تظهر لك أو لأي عضو آخر إلا بعد أن يمنحك المسؤول صلاحية صريحة للاطلاع أو التعديل.';
    $('#budget-reports-link').hidden=!state.access.canUse;
    $('#budget-overview-reports').hidden=!state.access.canUse;
    $('#budget-list-heading').textContent=state.access.canManage?'كل الميزانيات — الإدارة والاعتماد':'الميزانيات التي يمكنك الوصول إليها';
    $('#budget-list-description').textContent=state.access.canManage?'راجع الميزانيات ومراحل اعتمادها، وحدد المشاهدين والمحررين لكل ميزانية.':'تظهر هنا الميزانيات التي منحتك الإدارة صلاحية صريحة للاطلاع عليها؛ لا يحصل منشئ الميزانية على وصول تلقائي.';
    await loadApprovalSettings();
    await loadBudgets();
    const params=new URLSearchParams(window.location.search);
    const requestedBudget=params.get('budgetId');
    if(requestedBudget){
      await openBudget(requestedBudget);
      if(params.get('section')==='variance'){
        const variancePanel=$('#budget-variance-panel');
        if(variancePanel)window.setTimeout(()=>variancePanel.scrollIntoView({behavior:'smooth',block:'start'}),120);
      }
      return;
    }
    showTab('overview');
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
$('#budget-grid-fullscreen').addEventListener('click',toggleBudgetFullscreen);
$('#budget-grid-zoom-in').addEventListener('click',()=>setBudgetGridZoom(state.gridZoom+BUDGET_GRID_ZOOM_STEP));
$('#budget-grid-zoom-out').addEventListener('click',()=>setBudgetGridZoom(state.gridZoom-BUDGET_GRID_ZOOM_STEP));
$('#budget-grid-zoom-reset').addEventListener('click',()=>setBudgetGridZoom(1));
document.addEventListener('fullscreenchange',syncBudgetFullscreenButton);
$('#submit-budget').addEventListener('click',submitBudget);
$('#tab-overview').addEventListener('click',()=>showTab('overview'));
$('#tab-create').addEventListener('click',()=>showTab('create'));
$('#tab-list').addEventListener('click',()=>showTab('list'));
$('#budget-overview-new').addEventListener('click',()=>{showTab('create');window.scrollTo({top:0,behavior:'smooth'})});
$('#budget-overview-list').addEventListener('click',()=>showTab('list'));
$('#budget-overview-see-all').addEventListener('click',()=>showTab('list'));
$('#budget-overview-import').addEventListener('click',()=>{showTab('create');window.setTimeout(()=>$('#budget-import-block').scrollIntoView({behavior:'smooth',block:'start'}),80)});
$('#budget-overview-template').addEventListener('click',()=>{showTab('create');window.setTimeout(()=>$('#download-template').click(),80)});
$('#refresh-budgets').addEventListener('click',loadBudgets);
$('#budget-back-list').addEventListener('click',hideDashboard);
$('#budget-export').addEventListener('click',exportBudget);
$('#budget-department-filter').addEventListener('change',()=>{if(state.current){renderDepartmentSummary(state.current);renderDashboardDetails(state.current);renderVarianceTable()}});
$('#budget-save-edits').addEventListener('click',saveBudgetEdits);
$('#budget-return-to-setup').addEventListener('click',prepareReturnedBudgetRevision);
$('#cancel-budget-revision').addEventListener('click',cancelReturnedBudgetRevision);
$('#variance-download-template').addEventListener('click',downloadVarianceInputTemplate);
$('#variance-upload-file').addEventListener('change',handleVarianceExcelUpload);
$('#save-budget-sharing').addEventListener('click',saveSharing);
$('#save-budget-approver').addEventListener('click',saveApprovalSettings);
$('#budget-version-refresh').addEventListener('click',loadBudgetVersions);
$('#variance-new-report').addEventListener('click',createVarianceReport);
$('#variance-save-draft').addEventListener('click',saveVarianceDraft);
$('#variance-submit').addEventListener('click',submitVarianceReport);
$('#variance-export').addEventListener('click',exportVarianceReport);
$('#variance-approve').addEventListener('click',()=>reviewVarianceReport('approve'));
$('#variance-return').addEventListener('click',()=>reviewVarianceReport('return'));
$('#share-search').addEventListener('input',renderShareUsers);
document.querySelectorAll('[data-close-share]').forEach(el=>el.addEventListener('click',closeSharing));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#budget-share-panel').hidden)closeSharing()});
setTheme(state.theme);selectedPeriods();
window.addEventListener('load',()=>{init().catch(error=>message(error.message,'error'))},{once:true});
})();