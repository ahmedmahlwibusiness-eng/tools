/* ============================================================
   tools-recon.js — واجهة «مطابقة الملفات» (كشفان، أو كشف واحد/حساب وسيط)
   ============================================================ */
(function(){
'use strict';
var G=window.TG,$=G.$,el=G.el,btn=G.btn,toast=G.toast,RC=window.RC,RD=window.RD,AI=window.AI,PX=window.PX,ICON=window.TG_ICONS||{pdf:''};
if(!window.TG_ICONS)window.TG_ICONS={};
var ICON_PDF='<svg viewBox="0 0 24 24" width="42" height="42" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>';
function money(c){return(c/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})}
function fmtV(v){if(v===null||v===undefined)return'';if(v&&typeof v==='object'&&!(v instanceof Date)&&v.f!==undefined)v=v.r;if(v instanceof Date)return RC.fmtDate(v);if(typeof v==='number')return Number.isInteger(v)?String(v):v.toFixed(2);return String(v)}
function table(head,rows,cls,search){
  var tb=el('table',{},[el('tr',{},head.map(function(h){return el('th',{text:h})}))]),trs=rows.map(function(r){var tr=el('tr',{},r.map(function(c){return el('td',{text:c})}));tb.appendChild(tr);return tr});
  var wrap=el('div',{'class':cls||'rc-prev'},tb);
  if(!search)return wrap;
  var box=el('div',{'class':'rc-tblbox'}),inp=el('input',{type:'search',placeholder:'بحث في الجدول…','class':'rc-search'});
  inp.addEventListener('input',function(){var q=inp.value.trim().toLowerCase();trs.forEach(function(tr){tr.hidden=!!q&&tr.textContent.toLowerCase().indexOf(q)<0})});
  var shell=el('section',{'class':'rc-table-shell'}),bar=el('div',{'class':'rc-table-tools'}),controls=el('div',{'class':'tgt-grid-controls'}),zoom=1,eye=false;
  var readout=el('span',{'class':'tgt-zoom-readout',text:'100%'});
  function action(label,fn){var b=el('button',{type:'button','class':'btn',text:label});b.addEventListener('click',fn);return b}
  var out=action('− تصغير',function(){zoom=Math.max(.7,Math.round((zoom-.1)*100)/100);syncZoom()});
  var inc=action('+ تكبير',function(){zoom=Math.min(1.6,Math.round((zoom+.1)*100)/100);syncZoom()});
  var reset=action('الحجم الأصلي',function(){zoom=1;syncZoom()});
  var colors=action('ألوان مريحة للعين',function(){eye=!eye;shell.classList.toggle('eye-comfort',eye);colors.textContent=eye?'الألوان الأصلية':'ألوان مريحة للعين';colors.setAttribute('aria-pressed',String(eye))});
  var full=action('ملء الشاشة',function(){
    if(document.fullscreenElement===shell){if(document.exitFullscreen)document.exitFullscreen().catch(function(){});return}
    if(shell.classList.contains('rc-expanded')){shell.classList.remove('rc-expanded');full.textContent='ملء الشاشة';return}
    if(shell.requestFullscreen)shell.requestFullscreen().then(function(){full.textContent='إنهاء ملء الشاشة'}).catch(function(){shell.classList.add('rc-expanded');full.textContent='إنهاء ملء الشاشة'});
    else{shell.classList.add('rc-expanded');full.textContent='إنهاء ملء الشاشة'}
  });
  colors.setAttribute('aria-pressed','false');
  function syncZoom(){wrap.style.setProperty('--rc-table-zoom',String(zoom));readout.textContent=Math.round(zoom*100)+'%';out.disabled=zoom<=.7;inc.disabled=zoom>=1.6}
  [out,readout,inc,reset,colors,full].forEach(function(x){controls.appendChild(x)});
  bar.appendChild(el('b',{text:'عرض الجدول'}));bar.appendChild(controls);
  box.appendChild(inp);box.appendChild(wrap);shell.appendChild(bar);shell.appendChild(box);syncZoom();
  return shell}
function sel(opts,val,fn){var s=el('select',{},opts.map(function(o){return el('option',{value:o[0],text:o[1]})}));s.value=val;s.addEventListener('change',function(){fn(s.value)});return s}
function lab(t,ctl){return el('label',{},[t,ctl])}
function chk(label,val,fn){var c=el('input',{type:'checkbox'});c.checked=!!val;c.addEventListener('change',function(){fn(c.checked)});return el('label',{'class':'tgt-chk'},[c,' '+label])}

async function xlsOpen(file){
  await G.lib('xlsx');var buf=await file.arrayBuffer(),wb;
  if(/\.(csv|tsv|txt)$/i.test(file.name)){
    var u8=new Uint8Array(buf),txt;
    if(u8.length>=2&&u8[0]===0xFF&&u8[1]===0xFE)txt=new TextDecoder('utf-16le').decode(buf);
    else if(u8.length>=2&&u8[0]===0xFE&&u8[1]===0xFF)txt=new TextDecoder('utf-16be').decode(buf);
    else{try{txt=new TextDecoder('utf-8',{fatal:true}).decode(buf)}catch(e){txt=new TextDecoder('windows-1256').decode(buf)}}
    txt=txt.replace(/^\uFEFF/,'');
    var firstLine=(txt.split(/\r?\n/)[0]||''),fs=(firstLine.match(/;/g)||[]).length,fc=(firstLine.match(/,/g)||[]).length,ft=(firstLine.match(/\t/g)||[]).length;
    var opt={type:'string',cellDates:true,raw:true};if(fs>fc&&fs>ft)opt.FS=';';else if(ft>fc&&ft>fs)opt.FS='\t';
    wb=XLSX.read(txt,opt)}
  else wb=XLSX.read(buf,{type:'array',cellDates:true});
  return{wb:wb,sheets:wb.SheetNames,get:function(n){return XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:true,defval:'',blankrows:false})}}}

function reconTool(node){
  var st={mode:'two',f:[null,null],tol:'0',win:'off',skip:true,busy:false,g:null,res:null,same:false,inv:'d',conflict:true,combo:'off',cmax:'3',fifo:false,splitCur:true,pdfHow:'auto',tab:'sum',ex:[null,null]};
  var ROLE={two:['الملف الأول','الملف الثاني'],mid:['كشف الحساب الوسيط (يحوي المدين والتصفية)','ملف التصفية (اختياري، إن كانت التصفية في ملف آخر)']};
  var FIELDS=[['date','التاريخ'],['doc','رقم المستند / الفاتورة'],['ref','رقم المرجع'],['desc','البيان'],['debit','مدين'],['credit','دائن'],['amount','مبلغ واحد بإشارة (+مدين / −دائن)'],['bal','الرصيد (للتحقق فقط)'],['cur','العملة']];
  var bar=el('i'),pmsg=el('small',{role:'status'}),prog=el('div',{'class':'tgt-prog',hidden:'hidden'},[el('div',{'class':'tgt-bar'},bar),pmsg]),res=el('div',{'class':'tgt-res',hidden:'hidden'});
  function say(t,p){prog.hidden=false;pmsg.textContent=t;bar.style.width=Math.round((p==null?1:p)*100)+'%'}
  function setRows(f,rows){
    rows=rows.map(function(r){return r.slice?r.slice():[]});f.rows=rows;
    var d=RC.detect(rows);f.start=d.start;f.map=d.map;f.heads=d.heads;f.found=d.found;
    var w=0;rows.slice(0,300).forEach(function(r){w=Math.max(w,r.length)});f.ncols=Math.min(40,w)}
  async function load(i,file){
    if(!file||st.busy)return;st.busy=true;res.hidden=true;st.g=null;st.res=null;
    try{var f={name:file.name,kind:'',sheets:[],sheet:'',get:null,rows:[],notes:[]};
      if(/\.pdf$/i.test(file.name)||file.type==='application/pdf'){f.kind='pdf';
        var r=await RD.readPdf(file,{say:say,how:st.pdfHow,ocr:true,lang:'ara+eng',maxPages:400});
        var b=RD.build(r.pages,{gap:0.9,dir:'auto',fix:'auto',hdr:'once'});f.notes=r.notes;f.rtl=b.rtl;
        setRows(f,RD.merge(r.pages,b,{clean:true,mark:'none'}))}
      else{say('جارٍ قراءة الملف…');var o=await xlsOpen(file),best=o.sheets[0],bn=-1;f.kind='xls';f.sheets=o.sheets;f.get=o.get;
        o.sheets.forEach(function(s){var rr=o.wb.Sheets[s]['!ref'],n=rr?XLSX.utils.decode_range(rr).e.r:0;if(n>bn){bn=n;best=s}});
        f.sheet=best;setRows(f,f.get(best))}
      st.f[i]=f;prog.hidden=true}
    catch(e){prog.hidden=false;pmsg.textContent='تعذّرت قراءة الملف: '+(e&&e.message?e.message:'خطأ غير معروف');bar.style.width='0'}
    st.busy=false;render()}
  function slotEl(i){
    var f=st.f[i],box=el('div',{'class':'rc-sec'}),inp=el('input',{type:'file',accept:'.pdf,.xlsx,.xls,.xlsm,.csv,.tsv,application/pdf'}),ic=el('span');ic.innerHTML=ICON_PDF;
    var lb=el('label',{'class':'tgt-drop',tabindex:'0'},[ic,el('b',{text:f?'تغيير الملف':'اسحب ملف PDF أو Excel هنا أو اضغط للاختيار'}),el('small',{text:f?f.name:'PDF، Excel، أو CSV'}),inp]);
    lb.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();inp.click()}});
    ['dragenter','dragover'].forEach(function(ev){lb.addEventListener(ev,function(e){e.preventDefault();lb.classList.add('over')})});
    ['dragleave','drop'].forEach(function(ev){lb.addEventListener(ev,function(){lb.classList.remove('over')})});
    lb.addEventListener('drop',function(e){e.preventDefault();load(i,e.dataTransfer.files[0])});
    inp.addEventListener('change',function(){load(i,inp.files[0])});
    box.appendChild(el('b',{text:ROLE[st.mode][i]}));box.appendChild(lb);
    if(!f)return box;
    if(f.sheets.length>1)box.appendChild(el('label',{'class':'tgt-opts'},['الورقة: ',sel(f.sheets.map(function(s){return[s,s]}),f.sheet,function(v){f.sheet=v;setRows(f,f.get(v));render()})]));
    if(f.notes&&f.notes.length)f.notes.forEach(function(n){box.appendChild(el('p',{'class':'rc-warn',text:n}))});
    if(!f.found)box.appendChild(el('p',{'class':'rc-warn',text:'لم يُعثر على صف عناوين واضح. اختر الأعمدة يدوياً أدناه وحدّد أول صف بيانات.'}));
    var heads=f.heads||[];
    function colLabel(j){var h=heads[j]||'',sm='';
      if(!h){for(var r=f.start;r<Math.min(f.rows.length,f.start+15);r++){var v=f.rows[r]&&f.rows[r][j];if(v!==''&&v!=null){sm=v instanceof Date?'(تاريخ)':String(v);break}}}
      return RC.colL(j+1)+': '+String(h||sm||'—').slice(0,26)}
    var opt=[['-1','— غير موجود —']],j;for(j=0;j<f.ncols;j++)opt.push([String(j),colLabel(j)]);
    var pv=el('div',{});
    function prev(){pv.textContent='';
      var ex=RC.extract(f,i,{skip:st.skip});st.ex[i]=ex;var nd=ex.ents.filter(function(e){return e.dir==='d'}).length;
      pv.appendChild(el('p',{'class':'tgt-stat',text:'تم التعرف على '+ex.ents.length+' حركة ('+nd+' مدين، '+(ex.ents.length-nd)+' دائن).'}));
      pv.appendChild(el('p',{'class':'tgt-note',text:'إجمالي المدين: '+money(ex.ctl.d)+' — إجمالي الدائن: '+money(ex.ctl.c)+' (قارنهما بمجاميع الكشف الأصلي للتأكد من سلامة القراءة).'}));
      if(ex.ctl.bal.has&&ex.ctl.bal.checked)pv.appendChild(el('p',{'class':ex.ctl.bal.bad.length?'rc-warn':'tgt-note',text:ex.ctl.bal.bad.length?('⚠ فحص الرصيد التراكمي: '+ex.ctl.bal.bad.length+' صف غير متّسق من '+ex.ctl.bal.checked+' (تفاصيلها في تبويب التحذيرات).'):('✓ الرصيد التراكمي متّسق في كل الصفوف ('+ex.ctl.bal.checked+').')}));
      var bad=ex.warn.filter(function(w){return w.k==='unread'||w.k==='tot'});
      if(bad.length)pv.appendChild(el('p',{'class':'rc-warn',text:'⚠ '+bad.length+' تنبيه قراءة مهم (مبالغ غير مقروءة أو مجاميع غير متطابقة): '+bad.slice(0,3).map(function(w){return'صف '+w.r+': '+w.t}).join(' | ')+(bad.length>3?' …':'')}));
      if(!ex.ents.length)pv.appendChild(el('p',{'class':'rc-warn',text:'لم تُقرأ أي حركة. تأكد من اختيار عمودي «مدين» و«دائن» (أو المبلغ بإشارة) وصف البيانات الأول.'}));
      else pv.appendChild(table(['التاريخ','المستند','البيان','مدين','دائن'],ex.ents.slice(0,6).map(function(e){return[RC.fmtDate(e.date),e.doc||e.ref,String(e.desc).slice(0,48),e.dir==='d'?money(e.c):'',e.dir==='c'?money(e.c):'']})))}
    var sr=el('input',{type:'number',min:'1',value:String(f.start+1)});sr.addEventListener('change',function(){f.start=Math.max(0,(+sr.value||1)-1);prev()});
    var map=el('div',{'class':'rc-map'},FIELDS.map(function(fl){return el('label',{},[fl[1],sel(opt,String(f.map[fl[0]]==null?-1:f.map[fl[0]]),function(v){f.map[fl[0]]=+v;prev()})])}));
    map.appendChild(el('label',{},['أول صف بيانات (رقمه في الملف)',sr]));
    box.appendChild(el('p',{'class':'tgt-note',text:'راجع ربط الأعمدة، وصحّحه إن لزم:'}));box.appendChild(map);box.appendChild(pv);
    var nc=Math.min(f.ncols,14),raw=el('details',{},[el('summary',{text:'عرض الصفوف الأصلية للتأكد'}),table(Array.apply(null,{length:nc}).map(function(_,k){return RC.colL(k+1)}),f.rows.slice(Math.max(0,f.start-2),f.start+8).map(function(r){return Array.apply(null,{length:nc}).map(function(_,k){return fmtV(r[k]).slice(0,30)})}))]);
    box.appendChild(raw);prev();return box}

  function run(){
    var a=st.f[0],b=st.f[1],o={skip:st.skip};
    if(!a)return toast('اختر الملف الأول أولاً');
    if(st.mode==='two'&&!b)return toast('اختر الملف الثاني أيضاً');
    var bad=[a,b].filter(function(f){return f&&f.map.debit<0&&f.map.credit<0&&f.map.amount<0})[0];
    if(bad)return toast('حدد عمود «مدين» و«دائن» في الملف: '+bad.name);
    var x0=RC.extract(a,0,o),x1=b?RC.extract(b,1,o):{ents:[],warn:[],ctl:{}},L,R,mid=st.mode==='mid';
    var e0=x0.ents,e1=x1.ents;
    if(mid&&st.inv==='c'){e0.concat(e1).forEach(function(e){e.dir=e.dir==='d'?'c':'d'})}
    if(!mid){L=e0;R=e1}else{var all=e0.concat(e1);L=all.filter(function(e){return e.dir==='d'});R=all.filter(function(e){return e.dir==='c'})}
    if(!L.length&&!R.length)return toast('لم تُقرأ أي حركة من الملفات');
    var mo={tol:+st.tol,win:st.win,same:!mid&&st.same,splitCur:st.splitCur,conflict:mid&&st.conflict,combo:{on:st.combo!=='off',max:+st.cmax,win:st.combo==='off'?'0':st.combo},resid:true};
    st.names=[a.name,b?b.name:''];st.warn=RC.warnings([x0,b?x1:null],st.names);
    st.res=RC.match(L,R,mo);st.mo=mo;st.x=[x0,x1];st.rejected=0;
    var titles=!mid?{L:'الملف الأول: '+a.name,R:'الملف الثاني: '+b.name}:{L:st.inv==='c'?'الفواتير (دائن)':'الحساب الوسيط (مدين)',R:st.inv==='c'?'التصفية (مدين)':'التصفية (دائن)'};
    st.titles=titles;st.tab='sum';regrid();showRes()}
  function regrid(){st.g=RC.grid(st.res,{mode:st.mode,tol:st.mo.tol,fifo:st.mode==='mid'&&st.fifo,inv:st.inv,same:st.mo.same,titles:st.titles})}
  function showRes(){
    var g=st.g,mid=st.mode==='mid';res.hidden=false;res.textContent='';
    var pendingCandidates=g.review||[],confirmedPairs=st.res.pairs.filter(function(p){return !p.rejected&&(p.conf==='sure'||p.approved)});
    res.appendChild(el('p',{'class':'tgt-stat',text:'اكتملت المقارنة: '+g.items+' بنداً · '+confirmedPairs.length+' مطابقة مؤكدة/معتمدة · '+pendingCandidates.length+' مرشحاً بانتظار مراجعتك.'}));
    if(pendingCandidates.length)res.appendChild(el('p',{'class':'rc-warn',text:'تنبيه دقة: '+pendingCandidates.length+' اقتراحاً لم يُعتمد بعد. لن تُحسب هذه الحركات كتصفية مكتملة ولن تُخصم من المتبقي حتى تعتمد كل اقتراح بنفسك.'}));
    var integrity=st.warn.filter(function(w){return ['unread','tot','bal','dup','date'].indexOf(w.kind)>=0});
    res.appendChild(el('div',{'class':'rc-audit '+(integrity.length?'bad':'good')},[
      el('b',{text:integrity.length?'توجد '+integrity.length+' ملاحظات على قراءة البيانات؛ راجع تبويب تحذيرات القراءة قبل اعتماد التقرير.':'لم تُسجّل ملاحظات قراءة حرجة في الصفوف التي أمكن فحصها.'}),
      el('small',{text:'المطابقة لا تثبت صحة قراءة المستند؛ تحقق من المجاميع والرصيد التراكمي مع المصدر الأصلي.'})
    ]));
    /* بطاقات الإحصاء */
    res.appendChild(el('div',{'class':'rc-stats'},Object.keys(g.stats).filter(function(k){return g.stats[k]>0}).map(function(k){return el('div',{},[el('b',{text:String(g.stats[k])}),k])})));
    /* ملخص العملات: المبلغ الذي لم يُصفَّ */
    var cs=Object.keys(g.cur).map(function(k){return g.cur[k]});
    var lblL=mid?(st.inv==='c'?'فواتير (دائن) بلا تصفية':'فواتير (مدين) بلا تصفية'):'غير موجود في الملف الثاني',lblR=mid?'تصفيات بلا فاتورة':'غير موجود في الملف الأول';
    res.appendChild(el('h3',{'class':'rc-h',text:mid?'المبلغ الذي لم يُصفَّ':'ملخص الفروق'}));
    res.appendChild(table(['العملة',lblL,lblR,'الصافي'].concat(mid&&g.fifoOn?['مغطّى بالأقدم (تقديري)']:[]),cs.map(function(c){return[c.cur,money(c.openL),money(c.openR),money(c.openL-c.openR)].concat(mid&&g.fifoOn?[money(c.fifo)]:[])}),'rc-prev rc-cur'));
    if(st.res.amb&&st.res.amb.length)res.appendChild(el('p',{'class':'rc-warn',text:'ℹ '+st.res.amb.length+' حركة لها أكثر من مطابقة تجميعية محتملة بالمبلغ نفسه، فلم تُربط تلقائياً كي لا نخمّن؛ هي ظاهرة في «غير المصفى» لمراجعتها يدوياً.'}));
    var wn=st.warn.filter(function(w){return w.kind!=='skip'}).length;
    /* تبويبات */
    var tabs=[['sum','الخلاصة'],['pairs','المطابقات المؤكدة ('+confirmedPairs.length+')'],['open','غير المصفى ('+g.open.length+')']];if(mid)tabs.push(['led','حسب الفاتورة ('+g.ledger.length+')']);
    var maybe=st.res.pairs.filter(function(p){return !p.rejected&&p.conf==='maybe'&&!p.approved&&p.L.length+p.R.length>0});
    tabs.push(['rev','تحتاج اعتماد ('+maybe.length+')']);tabs.push(['wrn','تحذيرات القراءة ('+wn+')']);
    var nav=el('div',{'class':'rc-tabs',role:'tablist'},tabs.map(function(t){var b=el('button',{type:'button','class':'btn','aria-pressed':String(st.tab===t[0]),role:'tab',text:t[1]});b.addEventListener('click',function(){st.tab=t[0];showRes()});return b}));
    res.appendChild(nav);
    var body=el('div',{'class':'rc-body'});res.appendChild(body);
    function ents(es){return es.map(function(e){return(e.doc||e.ref||'')+' '+String(e.desc).slice(0,30)+' ('+money(e.c)+')'}).join(' + ')}
    if(st.tab==='sum'){
      var head=g.cols.map(function(c){return(c.g===1?(mid?'م: ':'أ: '):c.g===2?(mid?'ص: ':'ب: '):'')+c.t});
      body.appendChild(table(head,g.rows.slice(0,150).map(function(r){return r.map(fmtV)}),'rc-prev big',true));
      if(g.rows.length>150)body.appendChild(el('p',{'class':'tgt-note',text:'المعاينة تعرض أول 150 صفاً فقط، والملف المنزَّل يحوي كل البنود.'}))}
    else if(st.tab==='pairs'){
      if(!confirmedPairs.length)body.appendChild(el('p',{'class':'tgt-stat',text:'لا توجد مطابقات مؤكدة أو معتمدة بعد.'}));
      else body.appendChild(table(['الطريقة','حركات الطرف الأول','حركات الطرف الثاني','أساس المطابقة'],confirmedPairs.slice(0,500).map(function(p){return[ p.conf==='sure'?'رقم/مرجع موثوق':(p.kind==='amount'?'بالمبلغ بعد اعتمادك':'تجميع بعد اعتمادك'),ents(p.L),ents(p.R),p.basis ]}),'rc-prev big',true));
    }
    else if(st.tab==='open'){
      if(!g.open.length)body.appendChild(el('p',{'class':'tgt-stat',text:'✓ لا يوجد شيء غير مصفّى.'}));
      else body.appendChild(table(['م','العملة','الحالة','التفاصيل','المتبقي'],g.open.slice(0,300).map(function(x){return[String(x.k),x.cur||'—',x.st,ents(x.it.L.concat(x.it.R)),money(x.rem)]}),'rc-prev big',true))}
    else if(st.tab==='led'){
      body.appendChild(table(['رقم الفاتورة','العملة','عدد الحركات','الفواتير','التصفيات','المتبقي','الحالة'],g.ledger.slice(0,300).map(function(r){return[r.key,r.cur||'—',String(r.n),money(r.l),money(r.r),money(r.rem),r.st]}),'rc-prev big',true))}
    else if(st.tab==='rev'){
      body.appendChild(el('p',{'class':'tgt-note',text:'هذه اقتراحات استدلالية لا يوجد فيها تطابق موثوق برقم فاتورة مشترك. لا تُحسب كتصفية حتى تفعّل «اعتماد هذا الاقتراح». يمكنك رفض الاقتراح ليعود كل طرف إلى غير المصفى.'}));
      if(!maybe.length)body.appendChild(el('p',{'class':'tgt-stat',text:'لا توجد اقتراحات تنتظر الاعتماد.'}));
      var KN={amount:'تشابه مبلغ دون رقم فاتورة',combo:'مجموع حركات يساوي حركة أخرى',resid:'استكمال فرق جزئي'};
      maybe.slice(0,300).forEach(function(p){
        var c=el('input',{type:'checkbox'});c.checked=!!p.approved;
        c.addEventListener('change',function(){RC.approve(st.res,p,c.checked);regrid();showRes()});
        var reject=btn('رفض الاقتراح وإعادة الحركات لغير المصفى','close',function(){RC.reject(st.res,p);st.rejected++;regrid();showRes()});
        body.appendChild(el('div',{'class':'rc-rv rc-review-card'},[
          el('div',{'class':'rc-review-head'},[el('b',{text:'اقتراح رقم '+p.id+' — '+(KN[p.kind]||p.kind)}),el('label',{'class':'tgt-chk'},[c,' اعتماد هذا الاقتراح'])]),
          el('div',{text:'الطرف الأول: '+ents(p.L)}),el('div',{text:'الطرف الثاني: '+ents(p.R)}),
          el('small',{text:p.basis}),reject
        ]));
      });
      if(st.rejected)body.appendChild(el('p',{'class':'tgt-note',text:'رُفض '+st.rejected+' اقتراحاً وأُعيدت حركاتها إلى غير المصفى.'}))}
    else{
      if(!wn)body.appendChild(el('p',{'class':'tgt-stat',text:'✓ لا توجد تحذيرات قراءة.'}));
      else body.appendChild(table(['الملف','الصف','النوع','التفصيل'],st.warn.slice(0,400).map(function(w){return[w.file,String(w.row),RC.KIND[w.kind]||w.kind,w.text]}),'rc-prev big',true))}
    var dlb=btn('تنزيل التقرير (Excel)','down',function(){dlb.disabled=true;RC.write(g,{warn:st.warn,names:st.names,fileName:'مطابقة - '+(st.names[0]||'').replace(/\.[^.]+$/,'').slice(0,40)+'.xlsx'}).then(function(){dlb.disabled=false},function(e){dlb.disabled=false;toast('تعذّر إنشاء الملف: '+(e&&e.message?e.message:''))})},'primary');
    res.appendChild(el('div',{'class':'tgt-row'},dlb))}

  function render(){
    node.textContent='';
    var mid=st.mode==='mid';
    var top=el('div',{'class':'tgt-opts'},[
      lab('نوع المطابقة',sel([['two','بين كشفين: مدين في ملف يقابله دائن في الآخر'],['mid','كشف واحد (حساب وسيط): المدين يقابله دائن التصفية']],st.mode,function(v){st.mode=v;st.g=null;res.hidden=true;render()})),
      mid?lab('الفواتير هي',sel([['d','المدين (حساب عميل)'],['c','الدائن (حساب مورد)']],st.inv,function(v){st.inv=v})):lab('اتجاه المقابلة',sel([['m','مدين ⟷ دائن (حسابان متقابلان)'],['s','مدين ⟷ مدين (مقارنة نسختين)']],st.same?'s':'m',function(v){st.same=v==='s'})),
      lab('دقة المبلغ',sel([['0','تامة (بالفلس)'],['0.01','سماحية 0.01'],['0.05','سماحية 0.05'],['0.5','سماحية 0.50'],['1','سماحية 1.00']],st.tol,function(v){st.tol=v})),
      lab('المطابقة بالمبلغ فقط (دون رقم فاتورة)',sel([['off','معطّلة — موصى به للدقة'],['3','±3 أيام'],['10','±10 أيام'],['30','±30 يوماً'],['any','أي تاريخ']],st.win,function(v){st.win=v}))]);
    var adv=el('details',{'class':'rc-adv'},[el('summary',{text:'خيارات متقدمة'}),el('div',{'class':'tgt-opts'},[
      lab('المطابقة التجميعية دون رقم فاتورة',sel([['off','معطّلة — موصى به للدقة'],['7','نافذة ±7 أيام'],['15','نافذة ±15 يوماً'],['30','نافذة ±30 يوماً'],['any','أي تاريخ']],st.combo,function(v){st.combo=v})),
      lab('أقصى عدد حركات في المجموعة',sel([['2','2'],['3','3'],['4','4'],['5','5'],['6','6']],st.cmax,function(v){st.cmax=v})),
      chk('فصل العملات (لا تُطابق حركتان بعملتين مختلفتين)',st.splitCur,function(v){st.splitCur=v}),
      mid?chk('لا تطابق بالمبلغ فاتورتين مختلفتي الرقم',st.conflict,function(v){st.conflict=v}):null,
      mid?chk('تقدير التصفية بالأقدم للتصفيات بلا رقم فاتورة',st.fifo,function(v){st.fifo=v}):null,
      chk('تجاهل الأرصدة الافتتاحية والمجاميع',st.skip,function(v){st.skip=v;render()}),
      lab('قراءة ملفات PDF الممسوحة',sel([['auto','OCR محلي'],['ai-scan','ذكاء اصطناعي (يتطلب تفعيل الخدمة أو مفتاحاً خاصاً)']],st.pdfHow,function(v){st.pdfHow=v}))])]);
    var go=btn('ابدأ المطابقة','target',run,'primary');
    var aiBox=AI.panel(null,'rec');
    node.appendChild(el('div',{'class':'tgt-card'},[top,adv,aiBox,el('div',{'class':'rc-files'},[slotEl(0),slotEl(1)]),el('div',{'class':'tgt-row'},go),prog,res]));
    node.appendChild(el('p',{'class':'tgt-note',text:'تتم المعالجة داخل متصفحك. تبدأ المطابقة برقم الفاتورة/المرجع والمبلغ، مع فحص المجاميع والرصيد والتكرارات. المطابقة بالمبلغ فقط أو بالتجميع دون رقم فاتورة معطّلة افتراضياً لتقليل المطابقات الخاطئة؛ عند تفعيلها تظهر كاقتراحات غير معتمدة، ولا تُحتسب مصفّاة حتى تعتمدها يدوياً. راجع تحذيرات القراءة والكشف الأصلي قبل اعتماد التقرير.'}));
    if(st.g)showRes()}
  render()}
window.TG_RECON=reconTool;
})();
