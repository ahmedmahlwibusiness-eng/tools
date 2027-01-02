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
  var st={
    mode:'two',f:[null,null],tol:'0',win:'off',skip:true,busy:false,
    same:false,sameTouched:false,inv:'d',conflict:true,combo:'off',cmax:'3',fifo:false,
    splitCur:true,analysisMode:'local',aiConsent:false,pdfHow:'auto',tab:'sum',dateOrder:'auto',
    language:'auto',direction:'auto',documentType:'statement',hint:'',
    aiRes:null,names:[]
  };
  var ROLE={
    two:['الملف الأول','الملف الثاني'],
    mid:['كشف الحساب الوسيط (يحوي المدين والتصفية)','ملف التصفية (اختياري، إذا كانت في ملف آخر)']
  };
  var FIELDS=[
    ['date','التاريخ'],['doc','رقم المستند / الفاتورة'],['ref','رقم المرجع'],
    ['desc','البيان'],['debit','مدين'],['credit','دائن'],
    ['amount','مبلغ واحد بإشارة (+مدين / −دائن)'],['bal','الرصيد (للتحقق فقط)'],['cur','العملة']
  ];
  var bar=el('i'),pmsg=el('small',{role:'status'}),
      prog=el('div',{'class':'tgt-prog',hidden:'hidden'},[el('div',{'class':'tgt-bar'},bar),pmsg]),
      res=el('div',{'class':'tgt-res',hidden:'hidden'});
  function say(t,p){
    prog.hidden=false;pmsg.textContent=t;
    if(p!=null)bar.style.width=Math.round(p*100)+'%';
  }
  function readSettings(){
    return{
      language:st.language,direction:st.direction,documentType:st.documentType,
      dateOrder:st.dateOrder,hint:st.hint
    };
  }
  function effectiveSame(){
    if(st.sameTouched)return st.same;
    return st.mode==='two'&&!!(st.f[0]&&st.f[1]&&
      st.f[0].layout==='customer-balance'&&st.f[1].layout==='customer-balance');
  }
  function setRows(f,rows){
    rows=(rows||[]).map(function(r){return r.slice?r.slice():[]});
    f.rows=rows;
    var d=RC.detect(rows);
    f.start=d.start;f.map=d.map;f.heads=d.heads;f.found=d.found;f.layout=d.layout||'general';
    var w=0;rows.forEach(function(r){w=Math.max(w,r.length)});
    f.ncols=Math.min(40,w);
  }
  async function load(i,file){
    if(!file||st.busy)return;
    var extension=String(file.name||'').toLowerCase().split('.').pop();
    if(['pdf','xlsx','xls','xlsm','csv','tsv'].indexOf(extension)<0)return toast('صيغة الملف غير مدعومة. اختر PDF أو Excel أو CSV أو TSV.');
    if(Number(file.size)>45*1024*1024)return toast('حجم الملف يتجاوز الحد الحالي البالغ 45 ميغابايت.');
    st.f[i]=null;st.sameTouched=false;st.busy=true;res.hidden=true;st.aiRes=null;
    try{
      var f={name:file.name,kind:'',sheets:[],sheet:'',get:null,rows:[],notes:[]};
      if(/\.pdf$/i.test(file.name)||file.type==='application/pdf'){
        var readHow=st.analysisMode==='ai'?'ai-all':'auto';
        if(readHow!=='auto'&&!st.aiConsent)throw new Error('قبل قراءة PDF بالذكاء الاصطناعي، فعّل موافقة إرسال الملف إلى المزوّد الخارجي.');
        if(readHow!=='auto'&&!AI.ready())throw new Error('خدمة الذكاء الاصطناعي غير مهيّأة. راجع إعدادات الخدمة أولاً.');
        f.kind='pdf';
        var r=await RD.readPdf(file,{
          say:say,how:readHow,ocr:true,lang:'ara+eng',maxPages:400,
          hint:st.hint,
          aiSettings:readSettings()
        });
        var b=RD.build(r.pages,{gap:0.9,dir:'auto',fix:'auto',hdr:'once'});
        f.notes=r.notes||[];f.rtl=b.rtl;
        setRows(f,RD.merge(r.pages,b,{clean:true,mark:'none'}));
        if(!f.rows.length)throw new Error('لم تُستخرج صفوف قابلة للمراجعة من ملف PDF.');
      }else{
        say('جارٍ تجهيز ملف Excel وتحليل الحركات وإجراء المطابقة…',0.08);
        var o=await xlsOpen(file),best=o.sheets[0],bn=-1;
        f.kind='xls';f.sheets=o.sheets;f.get=o.get;
        o.sheets.forEach(function(s){
          var rr=o.wb.Sheets[s]['!ref'],n=rr?XLSX.utils.decode_range(rr).e.r:0;
          if(n>bn){bn=n;best=s}
        });
        f.sheet=best;setRows(f,f.get(best));
      }
      st.f[i]=f;
      if(f.notes.length)f.notes.forEach(function(n){toast(n)});
      prog.hidden=true;
    }catch(e){
      prog.hidden=false;pmsg.textContent='تعذّرت قراءة الملف: '+(e&&e.message?e.message:'خطأ غير معروف');
      bar.style.width='0';
    }
    st.busy=false;render();
  }
  function slotEl(i){
    var f=st.f[i],box=el('div',{'class':'rc-sec'}),
        inp=el('input',{type:'file',accept:'.pdf,.xlsx,.xls,.xlsm,.csv,.tsv,application/pdf'}),
        ic=el('span');ic.innerHTML=ICON_PDF;
    var lb=el('label',{'class':'tgt-drop',tabindex:'0'},[
      ic,el('b',{text:f?'تغيير الملف':'اسحب ملف PDF أو Excel هنا أو اضغط للاختيار'}),
      el('small',{text:f?f.name:'PDF، Excel، أو CSV'}),inp
    ]);
    lb.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();inp.click()}});
    ['dragenter','dragover'].forEach(function(ev){lb.addEventListener(ev,function(e){e.preventDefault();lb.classList.add('over')})});
    ['dragleave','drop'].forEach(function(ev){lb.addEventListener(ev,function(){lb.classList.remove('over')})});
    lb.addEventListener('drop',function(e){e.preventDefault();if(e.dataTransfer.files[0])load(i,e.dataTransfer.files[0])});
    inp.addEventListener('change',function(){if(inp.files[0])load(i,inp.files[0])});
    box.appendChild(el('b',{text:ROLE[st.mode][i]}));box.appendChild(lb);
    if(!f)return box;
    if(f.sheets.length>1){
      box.appendChild(el('label',{'class':'tgt-opts'},[
        'ورقة البيانات: ',
        sel(f.sheets.map(function(s){return[s,s]}),f.sheet,function(v){
          f.sheet=v;setRows(f,f.get(v));render();
        })
      ]));
    }
    if(f.notes&&f.notes.length)f.notes.forEach(function(n){box.appendChild(el('p',{'class':'rc-warn',text:n}))});
    if(!f.found)box.appendChild(el('p',{'class':'rc-warn',text:'لم تُكتشف ترويسة مؤكدة تلقائياً. ستتم مراجعة الصفوف الأصلية، ويمكنك تحديد الأعمدة وبداية البيانات أدناه كتلميحات.'}));
    var heads=f.heads||[];
    function colLabel(j){
      var h=heads[j]||'',sm='';
      if(!h){
        for(var r=f.start;r<Math.min(f.rows.length,f.start+15);r++){
          var v=f.rows[r]&&f.rows[r][j];
          if(v!==''&&v!=null){sm=v instanceof Date?'(تاريخ)':String(v);break}
        }
      }
      return RC.colL(j+1)+': '+String(h||sm||'—').slice(0,26);
    }
    var opt=[['-1','— غير محدد —']],j;
    for(j=0;j<f.ncols;j++)opt.push([String(j),colLabel(j)]);
    var pv=el('div',{'class':'rc-ai-source-preview'});
    function prev(){
      pv.textContent='';
      var nonempty=f.rows.slice(Math.max(0,f.start)).filter(function(row){
        return row.some(function(v){return v!==''&&v!=null&&String(v).trim()!==''});
      }).length;
      var mapped=FIELDS.filter(function(fl){return f.map[fl[0]]>=0}).map(function(fl){
        return fl[1]+' ← '+RC.colL(f.map[fl[0]]+1);
      });
      pv.appendChild(el('p',{'class':'tgt-stat',text:
        'تم تجهيز '+nonempty+' صف غير فارغ للمعالجة. لم تُحتسب الحركات محلياً.'
      }));
      pv.appendChild(el('p',{'class':'tgt-note',text:
        f.layout==='customer-balance'
          ?'تم التعرف على كشف أرصدة العملاء: رقم العميل مرجع للمطابقة، اسم العميل بيان، وAc_Y عملة. سيُقارن المدين بالمدين والدائن بالدائن تلقائياً عند مقارنة كشفين من هذا النوع.'
          :(mapped.length?'تلميحات الأعمدة المختارة: '+mapped.join(' · '):'لم تحدد أعمدة يدوياً؛ سيتم تحديد الأعمدة من الترويسات ومحتوى الصفوف.')
      }));
      var sample=f.rows.slice(Math.max(0,f.start>0?f.start-1:0),Math.min(f.rows.length,Math.max(0,f.start>0?f.start-1:0)+7));
      if(sample.length){
        var width=Math.min(f.ncols,16);
        pv.appendChild(el('details',{},[
          el('summary',{text:'معاينة الصفوف الأصلية قبل المعالجة'}),
          table(Array.apply(null,{length:width}).map(function(_,k){return heads[k]||RC.colL(k+1)}),
            sample.map(function(row){return Array.apply(null,{length:width}).map(function(_,k){return fmtV(row[k]).slice(0,80)})}),
            'rc-prev rc-source-preview')
        ]));
      }
    }
    var sr=el('input',{type:'number',min:'1',value:String(f.start+1)});
    sr.addEventListener('change',function(){f.start=Math.max(0,(+sr.value||1)-1);prev()});
    var mapStatus=el('div',{'class':'rc-map-status','role':'status','aria-live':'polite'});
    function updateMapStatus(){
      var mapped=FIELDS.filter(function(fl){return f.map[fl[0]]>=0;});
      var used={};
      mapped.forEach(function(fl){used[f.map[fl[0]]]=(used[f.map[fl[0]]]||0)+1;});
      var unique=Object.keys(used).length;
      var duplicates=Object.keys(used).filter(function(k){return used[k]>1;});
      mapStatus.textContent='تم تحديد '+mapped.length+' من '+FIELDS.length+' حقول باستخدام '+unique+' أعمدة مصدر.';
      mapStatus.className='rc-map-status '+(duplicates.length?'has-warning':mapped.length?'has-selection':'is-empty');
      if(duplicates.length){
        var names=duplicates.map(function(k){return RC.colL(Number(k)+1);});
        mapStatus.appendChild(el('span',{'class':'rc-map-warning',text:' تنبيه: العمود '+names.join('، ')+' مرتبط بأكثر من حقل؛ راجع الاختيارات.'}));
      }else if(!mapped.length){
        mapStatus.appendChild(el('span',{'class':'rc-map-hint',text:' لم يتم ربط أي حقل يدوياً بعد.'}));
      }
    }
    var map=el('div',{'class':'rc-map'},FIELDS.map(function(fl){
      return el('label',{},[
        fl[1],
        sel(opt,String(f.map[fl[0]]==null?-1:f.map[fl[0]]),function(v){f.map[fl[0]]=+v;prev();updateMapStatus();})
      ]);
    }));
    map.appendChild(el('label',{},['أول صف بيانات (رقمه في الملف)',sr]));
    box.appendChild(el('p',{'class':'tgt-note',text:'تُستخدم هذه الاختيارات لتوجيه قراءة الجدول:'}));
    box.appendChild(map);box.appendChild(mapStatus);box.appendChild(pv);prev();updateMapStatus();
    return box;
  }
  function cash(v){
    var n=Number(v);
    return Number.isFinite(n)?n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}):'—';
  }
  function txnAmount(t){
    var d=Number(t.debit)||0,c=Number(t.credit)||0,a=Number(t.amount)||0;
    return d>0?'مدين '+cash(d):c>0?'دائن '+cash(c):a!==0?cash(a):'—';
  }
  function txnText(t){
    return[
      'صف '+t.source_row,
      t.date||'تاريخ غير محدد',
      t.document?'مستند '+t.document:'',
      t.reference?'مرجع '+t.reference:'',
      t.currency||'عملة غير محددة',
      txnAmount(t),
      String(t.description||'').slice(0,100),
      t.issues&&t.issues.length?'ملاحظات: '+t.issues.join('، '):''
    ].filter(Boolean).join(' · ');
  }
  function groupText(items){
    return(items||[]).map(txnText).join(' | ');
  }
  function currentCounts(){
    var all=(st.aiRes&&st.aiRes.matches)||[];
    var live=all.filter(function(m){return !m.rejected});
    return{
      confirmed:live.filter(function(m){return m.status==='confirmed'||m.approved}).length,
      pending:live.filter(function(m){return m.status==='review'&&!m.approved}).length,
      rejected:all.filter(function(m){return m.rejected}).length
    };
  }
  function canApprove(match){
    var live=(st.aiRes.matches||[]).filter(function(m){return !m.rejected&&m!==match&&(m.status==='confirmed'||m.approved)});
    var l=match.left.map(function(t){return t.id}),r=match.right.map(function(t){return t.id});
    return !live.some(function(m){
      return m.left.some(function(t){return l.indexOf(t.id)>=0})||
        m.right.some(function(t){return r.indexOf(t.id)>=0});
    });
  }
  function refreshUnmatched(){
    if(!st.aiRes)return;
    var usedL={},usedR={};
    (st.aiRes.matches||[]).forEach(function(m){
      if(m.rejected)return;
      m.left.forEach(function(t){usedL[t.id]=true});
      m.right.forEach(function(t){usedR[t.id]=true});
    });
    st.aiRes.unmatched_left=st.aiRes.left.filter(function(t){return !usedL[t.id]});
    st.aiRes.unmatched_right=st.aiRes.right.filter(function(t){return !usedR[t.id]});
  }
  function approve(match){
    if(match&&match.validation&&match.validation.distinct_source_rows===false){
      toast('لا يمكن اعتماد الاقتراح لأن الطرفين يعودان إلى الصف نفسه في الكشف الوسيط.');
      return;
    }
    if(!canApprove(match)){
      toast('لا يمكن اعتماد الاقتراح: إحدى الحركات مستخدمة في مطابقة أخرى مؤكدة. ارفض أحد الاقتراحين أولاً.');
      return;
    }
    match.approved=true;match.userApproved=true;refreshUnmatched();showRes();
  }
  function reject(match){
    match.rejected=true;match.approved=false;refreshUnmatched();showRes();
  }
  function matchRows(matches){
    return matches.map(function(m){
      return[
        m.status==='confirmed'?'مطابقة مؤكدة':m.userApproved?'اعتمدها المستخدم':'تحتاج مراجعة',
        m.kind,m.left.map(txnText).join('\n'),m.right.map(txnText).join('\n'),
        cash(m.amount_left),cash(m.amount_right),cash(m.difference),
        m.confidence,m.reason
      ];
    });
  }
  function txRows(items){
    return items.map(function(t){
      return[t.source_row,t.date,t.document,t.reference,t.description,t.currency,t.debit,t.credit,t.amount,t.balance,t.direction,t.row_type,t.confidence,(t.issues||[]).join('؛')];
    });
  }
  function summaryRows(){
    var ai=st.aiRes,counts=currentCounts();
    return[
      ['العنصر','القيمة'],
      ['الملف الأول',st.names[0]||''],
      ['الملف الثاني',st.names[1]||'—'],
      ['طريقة المطابقة',st.mode==='mid'?'حساب وسيط':'مطابقة بين كشفين'],
      
      ['عدد حركات الطرف الأول',ai.left.length],
      ['عدد حركات الطرف الثاني',ai.right.length],
      ['مطابقات مؤكدة/معتمدة',counts.confirmed],
      ['اقتراحات تنتظر الاعتماد',counts.pending],
      ['اقتراحات مرفوضة',counts.rejected],
      ['حركات الطرف الأول بلا اقتراح',ai.unmatched_left.length],
      ['حركات الطرف الثاني بلا اقتراح',ai.unmatched_right.length],
      ['السماحية',st.tol],
      ['مطابقة بالمبلغ دون مرجع',st.win],
      ['المطابقة التجميعية',st.combo],
      ['تفسير التاريخ',st.dateOrder],
      ['تاريخ التقرير',new Date().toISOString().slice(0,10)]
    ];
  }
  function exportAIReport(){
    var ai=st.aiRes||{},matches=ai.matches||[],left=ai.left||[],right=ai.right||[];
    var customerBalanceReport=!!(st.f[0]&&st.f[1]&&
      st.f[0].layout==='customer-balance'&&st.f[1].layout==='customer-balance');
    var usedL={},usedR={},rejectedById={};
    var rows=[],tol=Math.max(0,Number(st.tol)||0),same=!!(st.settings&&st.settings.same);
    function amount(v){var n=Number(v);return Number.isFinite(n)?n:0}
    function totals(items){
      return(items||[]).reduce(function(s,t){
        var d=amount(t.debit),c=amount(t.credit),a=amount(t.amount);
        if(!d&&!c&&a){if(t.direction==='debit')d=Math.abs(a);else if(t.direction==='credit')c=Math.abs(a)}
        s.debit+=d;s.credit+=c;return s;
      },{debit:0,credit:0});
    }
    function text(v){return v==null?'':String(v)}
    function statusOf(m){
      if(m.rejected)return 'مرفوضة — أعيدت الحركات لغير المقابل';
      if(m.status==='confirmed'||m.approved)return m.userApproved?'معتمدة يدوياً':'مطابقة مؤكدة';
      return 'تحتاج مراجعة واعتماد';
    }
    function rowFor(m,lt,rt,index,count,diff,note,status){
      var l=lt||{},r=rt||{};
      if(customerBalanceReport)return[
        index===0?(m?m.id:''):'',
        status||'',
        m?text(m.kind):'غير مقابلة',
        amount(l.source_row)||null,text(l.reference),text(l.description),text(l.currency),
        amount(l.debit)||null,amount(l.credit)||null,
        amount(r.source_row)||null,text(r.reference),text(r.description),text(r.currency),
        amount(r.debit)||null,amount(r.credit)||null,
        index===0&&diff!==null?diff:null,
        index===0?note:''
      ];
      return[
        index===0?(m?m.id:''):'',
        status||'',
        m?text(m.kind):'غير مقابلة',
        text(l.date),text(l.document),text(l.reference),text(l.description),text(l.currency),
        amount(l.debit)||null,amount(l.credit)||null,
        text(r.date),text(r.document),text(r.reference),text(r.description),text(r.currency),
        amount(r.debit)||null,amount(r.credit)||null,
        index===0&&diff!==null?diff:null,
        index===0?note:''
      ];
    }
    function differenceFor(m,ls,rs){
      var a=totals(ls),b=totals(rs);
      var debitDelta=same?a.debit-b.debit:a.debit-b.credit;
      var creditDelta=same?a.credit-b.credit:a.credit-b.debit;
      var delta=Math.max(Math.abs(debitDelta),Math.abs(creditDelta));
      var detail=[];
      if(Math.abs(debitDelta)>tol)detail.push((same?'فرق المدين بين الكشفين: ':'فرق مدين الأول مقابل دائن الثاني: ')+cash(debitDelta));
      if(Math.abs(creditDelta)>tol)detail.push((same?'فرق الدائن بين الكشفين: ':'فرق دائن الأول مقابل مدين الثاني: ')+cash(creditDelta));
      if(!detail.length)detail.push('لا يوجد فرق في المبالغ ضمن السماحية المحددة ('+cash(tol)+').');
      return{value:delta>tol?delta:null,note:detail.join('؛ ')};
    }
    matches.forEach(function(m){
      var ls=m.left||[],rs=m.right||[];
      if(m.rejected){
        ls.concat(rs).forEach(function(t){rejectedById[t.id]=m.reason||'تم رفض اقتراح المطابقة'});
        return;
      }
      ls.forEach(function(t){if(t.id!=null)usedL[t.id]=true});
      rs.forEach(function(t){if(t.id!=null)usedR[t.id]=true});
      var diff=differenceFor(m,ls,rs);
      var note=[text(m.reason),diff.note].filter(Boolean).join(' — ');
      var count=Math.max(ls.length,rs.length,1);
      for(var i=0;i<count;i++){
        rows.push(rowFor(m,ls[i],rs[i],i,count,diff.value,note,statusOf(m)));
      }
    });
    left.forEach(function(t){
      if(t.id!=null&&usedL[t.id])return;
      var note=rejectedById[t.id]?'سبق رفض اقتراح: '+rejectedById[t.id]:'لا توجد حركة مقابلة في الكشف الثاني.';
      rows.push(rowFor(null,t,null,0,1,null,note,'غير مقابل'));
    });
    right.forEach(function(t){
      if(t.id!=null&&usedR[t.id])return;
      var note=rejectedById[t.id]?'سبق رفض اقتراح: '+rejectedById[t.id]:'لا توجد حركة مقابلة في الكشف الأول.';
      rows.push(rowFor(null,null,t,0,1,null,note,'غير مقابل'));
    });
    var leftTotals=totals(left),rightTotals=totals(right);
    var confirmed=matches.filter(function(m){return !m.rejected&&(m.status==='confirmed'||m.approved)}).length;
    var pending=matches.filter(function(m){return !m.rejected&&!(m.status==='confirmed'||m.approved)}).length;
    var rejected=matches.filter(function(m){return m.rejected}).length;
    var unmatchedLeft=left.filter(function(t){return t.id==null||!usedL[t.id]}).length;
    var unmatchedRight=right.filter(function(t){return t.id==null||!usedR[t.id]}).length;
    var sheetRows=[
      [customerBalanceReport?'تقرير مطابقة أرصدة العملاء — الكشفان جنباً إلى جنب':'تقرير مطابقة الحركات — الكشفان جنباً إلى جنب'],
      ['الكشف الأول: '+text(st.names[0]),'الكشف الثاني: '+text(st.names[1]||'—')],
      ['المطابقات المؤكدة/المعتمدة: '+confirmed,'تحتاج مراجعة: '+pending,'مرفوضة: '+rejected,'غير مقابلة: '+(unmatchedLeft+unmatchedRight),'اتجاه المطابقة: '+(same?'مدين مقابل مدين / دائن مقابل دائن':'مدين مقابل دائن'),'تاريخ التقرير: '+new Date().toISOString().slice(0,10)],
      (customerBalanceReport
        ?['رقم المطابقة','الحالة','نوع المطابقة','صف المصدر الأول','رقم العميل الأول','اسم العميل الأول','العملة الأولى','رصيد مدين الأول','رصيد دائن الأول','صف المصدر الثاني','رقم العميل الثاني','اسم العميل الثاني','العملة الثانية','رصيد مدين الثاني','رصيد دائن الثاني','الفارق','الملاحظة / سبب المطابقة']
        :['رقم المطابقة','الحالة','نوع المطابقة','تاريخ الكشف الأول','مستند الكشف الأول','مرجع الكشف الأول','بيان الكشف الأول','عملة الأول','مدين الأول','دائن الأول','تاريخ الكشف الثاني','مستند الكشف الثاني','مرجع الكشف الثاني','بيان الكشف الثاني','عملة الثاني','مدين الثاني','دائن الثاني','الفارق','الملاحظة / سبب المطابقة'])
    ].concat(rows);
    sheetRows.push(customerBalanceReport?[
      'الإجمالي حسب الكشفين','','','','','','',
      leftTotals.debit,leftTotals.credit,'','','','',
      rightTotals.debit,rightTotals.credit,'',
      'إجمالي أرصدة العملاء المقروءة قبل المطابقة'
    ]:[
      'الإجمالي حسب الكشفين','','','','','','','',
      leftTotals.debit,leftTotals.credit,'','','','','',
      rightTotals.debit,rightTotals.credit,'',
      'إجمالي الحركات المقروءة قبل المطابقة'
    ]);
    var warnings=(ai.warnings||[]).concat(ai.notes||[]);
    if(warnings.length){
      sheetRows.push(['ملاحظات القراءة والتحليل']);
      warnings.forEach(function(w){sheetRows.push([text(w)])});
    }
    XL.save([{
      name:'المطابقة الموحدة',
      rows:sheetRows,
      header:3
    }],{
      rtl:true,
      num:true,
      textColumns:customerBalanceReport?[0,4,5,10,11]:[0,4,5,11,12],
      title:customerBalanceReport?'تقرير مطابقة أرصدة العملاء':'تقرير مطابقة الحركات',
      fileName:(customerBalanceReport?'تقرير مطابقة أرصدة العملاء - ':'تقرير مطابقة الحركات - ')+(st.names[0]||'كشف').replace(/\\.[^.]+$/,'').slice(0,36)+'.xlsx'
    }).catch(function(e){toast('تعذّر إنشاء التقرير: '+(e&&e.message||''))});
  }
  function showRes(){
    var ai=st.aiRes;
    res.hidden=false;res.textContent='';
    var counts=currentCounts(),confirmed=ai.matches.filter(function(m){return !m.rejected&&(m.status==='confirmed'||m.approved)}),
        pending=ai.matches.filter(function(m){return !m.rejected&&m.status==='review'&&!m.approved}),
        rejected=ai.matches.filter(function(m){return m.rejected===true}),
        warnings=(ai.warnings||[]).concat(ai.notes||[]);
    res.appendChild(el('p',{'class':'tgt-stat',text:
      'اكتملت قراءة وتحليل البيانات.'
    }));
    res.appendChild(el('div',{'class':'rc-stats'},[
      el('div',{},[el('b',{text:String(ai.left.length)}),'حركات الطرف الأول']),
      el('div',{},[el('b',{text:String(ai.right.length)}),'حركات الطرف الثاني']),
      el('div',{},[el('b',{text:String(counts.confirmed)}),'مطابقات مؤكدة أو معتمدة']),
      el('div',{},[el('b',{text:String(counts.pending)}),'اقتراحات بانتظار المراجعة']),
      el('div',{},[el('b',{text:String(counts.rejected)}),'اقتراحات مرفوضة']),
      el('div',{},[el('b',{text:String(ai.unmatched_left.length+ai.unmatched_right.length)}),'حركات بلا اقتراح'])
    ]));
    res.appendChild(el('div',{'class':'rc-audit '+(warnings.length?'bad':'good')},[
      el('b',{text:warnings.length?'توجد '+warnings.length+' ملاحظات تحتاج مراجعة.':'لا توجد تنبيهات قراءة.'}),
      el('small',{text:'المطابقة المؤكدة لا تعني اعتماد القيود محاسبياً. راجع المستند الأصلي والمبالغ والرصيد قبل اعتماد التقرير.'})
    ]));
    if(pending.length)res.appendChild(el('p',{'class':'rc-warn',text:
      'المطابقات التي لا تستند إلى مرجع مشترك أو لا تتفق فيها العملة/الاتجاه/المبلغ تبقى اقتراحات غير معتمدة، ولا تُحسب مصفّاة حتى تعتمدها يدوياً.'
    }));
    var tabs=[
      ['sum','الخلاصة'],['confirmed','المطابقات المعتمدة ('+confirmed.length+')'],
      ['review','تحتاج اعتماد ('+pending.length+')'],
      ['rejected','المرفوضة ('+rejected.length+')'],
      ['open','غير المقابل ('+(ai.unmatched_left.length+ai.unmatched_right.length)+')'],
      ['tx','الحركات المقروءة'],['warn','تنبيهات القراءة ('+warnings.length+')']
    ];
    var nav=el('div',{'class':'rc-tabs',role:'tablist'},tabs.map(function(t){
      var b=el('button',{type:'button','class':'btn','aria-pressed':String(st.tab===t[0]),role:'tab',text:t[1]});
      b.addEventListener('click',function(){st.tab=t[0];showRes()});return b;
    }));
    res.appendChild(nav);
    var body=el('div',{'class':'rc-body'});res.appendChild(body);
    if(st.tab==='sum'){
      var stats=[
        
        ['نوع المطابقة',st.mode==='mid'?'كشف حساب وسيط':'بين كشفين'],
        ['اتجاه المقابلة',st.mode==='mid'?(st.inv==='c'?'الفواتير دائن والتصفية مدين':'الفواتير مدين والتصفية دائن'):(st.same?'مدين مع مدين، ودائن مع دائن':'مدين مع دائن، ودائن مع مدين')],
        ['السماحية',st.tol],
        ['المطابقة دون مرجع',st.win],
        ['المطابقة التجميعية',st.combo],
        ['فصل العملات',st.splitCur?'مفعل':'غير مفعل']
      ];
      body.appendChild(table(['الإعداد','القيمة'],stats,'rc-prev',false));
      if(ai.controls&&Object.keys(ai.controls).length){
        body.appendChild(el('h3',{'class':'rc-h',text:'ضوابط المجاميع المستخرجة'}));
        var controlRows=[];
        ['left','right'].forEach(function(side){
          var c=ai.controls[side];if(!c)return;
          controlRows.push([side==='left'?'الطرف الأول':'الطرف الثاني',c.debit==null?'—':cash(c.debit),c.credit==null?'—':cash(c.credit),
            c.printed_total==null?'—':cash(c.printed_total),c.computed_total==null?'—':cash(c.computed_total)]);
        });
        body.appendChild(table(['الطرف','إجمالي المدين','إجمالي الدائن','الإجمالي المطبوع','الإجمالي المحسوب'],controlRows,'rc-prev',false));
      }
      body.appendChild(el('p',{'class':'tgt-note',text:
        'تتم معالجة محتوى الصفوف لاستخراج الترويسات والحركات والمبالغ والمراجع ثم إجراء المطابقة. معاينة البيانات الخام متاحة لكل ملف قبل المعالجة.'
      }));
    }else if(st.tab==='confirmed'){
      if(!confirmed.length)body.appendChild(el('p',{'class':'tgt-stat',text:'لا توجد مطابقات مؤكدة أو معتمدة حتى الآن.'}));
      else body.appendChild(table(
        ['الحالة','الطريقة','تفاصيل الطرف الأول','تفاصيل الطرف الثاني','مبلغ الطرف الأول','مبلغ الطرف الثاني','الفارق','الثقة','السبب'],
        matchRows(confirmed),'rc-prev big',true
      ));
    }else if(st.tab==='review'){
      if(!pending.length)body.appendChild(el('p',{'class':'tgt-stat',text:'لا توجد اقتراحات تنتظر الاعتماد.'}));
      pending.forEach(function(m){
        var checks=[
          ['مرجع مشترك',m.validation&&m.validation.shared_reference],
          ['مرجع مقابل لكل حركة',m.validation&&m.validation.every_row_has_reference],
          ['العملة متطابقة',m.validation&&m.validation.currency],
          ['اتجاه الحركة صحيح',m.validation&&m.validation.direction],
          ['المبلغ ضمن السماحية',m.validation&&m.validation.amount],
          ['المبالغ مقروءة وموجبة',m.validation&&m.validation.positive_amounts],
          ['لا يوجد ربط للصف بنفسه',m.validation&&m.validation.distinct_source_rows]
        ];
        var panel=el('div',{'class':'rc-rv rc-review-card'},[
          el('div',{'class':'rc-review-head'},[
            el('b',{text:'اقتراح رقم '+m.id+' — '+m.kind+' — الثقة: '+m.confidence}),
            el('span',{text:'الطرفان: '+m.left.length+' مقابل '+m.right.length})
          ]),
          el('div',{text:'الطرف الأول: '+groupText(m.left)}),
          el('div',{text:'الطرف الثاني: '+groupText(m.right)}),
          el('div',{'class':'rc-review-checks'},checks.map(function(x){
            return el('span',{'class':x[1]?'rc-check-ok':'rc-check-bad',text:(x[1]?'✓ ':'! ')+x[0]});
          })),
          el('small',{text:m.reason}),
          el('div',{'class':'tgt-row'},[
            btn('اعتماد الاقتراح','check',function(){approve(m)},'primary'),
            btn('رفض الاقتراح وإعادة الحركات لغير المقابل','close',function(){reject(m)})
          ])
        ]);
        body.appendChild(panel);
      });
    }else if(st.tab==='rejected'){
      if(!rejected.length)body.appendChild(el('p',{'class':'tgt-stat',text:'لم يتم رفض أي اقتراح.'}));
      else body.appendChild(table(
        ['الحالة','الطريقة','تفاصيل الطرف الأول','تفاصيل الطرف الثاني','مبلغ الطرف الأول','مبلغ الطرف الثاني','الفارق','الثقة','سبب الاقتراح'],
        rejected.map(function(m){var row=matchRows([m])[0];row[0]='مرفوضة من المستخدم';return row}),
        'rc-prev big',true
      ));
    }else if(st.tab==='open'){
      var openRows=[];
      ai.unmatched_left.forEach(function(t){openRows.push(['الطرف الأول'].concat(txRows([t])[0].slice(0,12)))});
      ai.unmatched_right.forEach(function(t){openRows.push(['الطرف الثاني'].concat(txRows([t])[0].slice(0,12)))});
      if(!openRows.length)body.appendChild(el('p',{'class':'tgt-stat',text:'لا توجد حركات بلا اقتراح مطابقة.'}));
      else body.appendChild(table(
        ['المصدر','الصف','التاريخ','المستند','المرجع','البيان','العملة','مدين','دائن','المبلغ','الرصيد','الاتجاه','نوع الصف'],
        openRows,'rc-prev big',true
      ));
    }else if(st.tab==='tx'){
      body.appendChild(el('h3',{'class':'rc-h',text:'حركات الطرف الأول'}));
      body.appendChild(table(
        ['الصف','التاريخ','المستند','المرجع','البيان','العملة','مدين','دائن','المبلغ','الرصيد','الاتجاه','نوع الصف','الثقة','ملاحظات'],
        txRows(ai.left),'rc-prev big',true
      ));
      body.appendChild(el('h3',{'class':'rc-h',text:'حركات الطرف الثاني'}));
      body.appendChild(table(
        ['الصف','التاريخ','المستند','المرجع','البيان','العملة','مدين','دائن','المبلغ','الرصيد','الاتجاه','نوع الصف','الثقة','ملاحظات'],
        txRows(ai.right),'rc-prev big',true
      ));
    }else{
      if(!warnings.length)body.appendChild(el('p',{'class':'tgt-stat',text:'لا توجد تنبيهات.'}));
      else body.appendChild(table(['ملاحظات القراءة والتحليل'],warnings.map(function(w){return[String(w)]}),'rc-prev big',true));
    }
    res.appendChild(el('div',{'class':'tgt-row'},[
      btn('تنزيل تقرير المطابقة (Excel)','down',exportAIReport,'primary'),
      btn('إعادة تحليل البيانات','refresh',run),
      btn('تغيير الملفات',null,function(){st.f=[null,null];st.same=false;st.sameTouched=false;st.aiRes=null;res.hidden=true;render()})
    ]));
  }
  async function run(){
    var a=st.f[0],b=st.f[1];
    if(!a)return toast('اختر الملف الأول أولاً.');
    if(st.mode==='two'&&!b)return toast('اختر الملف الثاني أيضاً.');
    if(st.busy)return;
    var useAI=st.analysisMode==='ai';
    if(useAI&&!st.aiConsent)return toast('لم تتم الموافقة على إرسال بيانات الملفات. فعّل الموافقة الصريحة أو اختر المعالجة المحلية.');
    if(useAI&&!AI.ready())return toast('خدمة المعالجة غير مفعّلة. راجع إعدادات الخدمة أولاً.');
    st.busy=true;res.hidden=true;st.aiRes=null;
    try{
      var leftSource={name:a.name,rows:a.rows,start:a.start,map:a.map,notes:a.notes||[]};
      var singleLedger=st.mode==='mid'&&!b;
      var rightSource=singleLedger?(useAI?{name:a.name+' — تقسيم المدين/الدائن',rows:a.rows,start:a.start,map:a.map,notes:a.notes||[]}:null):
        b?{name:b.name,rows:b.rows,start:b.start,map:b.map,notes:b.notes||[]}:null;
      var settings={
        mode:st.mode,
        same:effectiveSame(),
        invoiceSide:st.inv==='c'?'credit':'debit',
        tolerance:+st.tol,
        amountWindow:st.win,
        comboWindow:st.combo,
        comboMax:+st.cmax,
        splitCur:st.splitCur,
        skipTotals:st.skip,
        dateOrder:st.dateOrder,
        singleLedger:singleLedger
      };
      st.names=[a.name,b?b.name:(singleLedger?'الكشف نفسه — جانب التصفية':'')];
      say(useAI?'جارٍ تجهيز الصفوف وإرسالها إلى خدمة التحليل التي اخترتها…':'جارٍ استخراج الحركات ومطابقتها محلياً داخل المتصفح…',0.12);
      var ai=useAI?await AI.reconcileTables(leftSource,rightSource,settings):RC.reconcileLocal(leftSource,rightSource,settings);
      if(ai.truncated)throw new Error('أشار الرد إلى أن النتيجة غير مكتملة. لم تُعتمد أي نتيجة؛ قسّم الكشف إلى فترة أصغر وأعد المحاولة.');
      st.aiRes=ai;st.settings=settings;st.tab='sum';st.busy=false;prog.hidden=true;showRes();
    }catch(e){
      st.busy=false;prog.hidden=false;bar.style.width='0';
      pmsg.textContent='تعذّرت المطابقة: '+(e&&e.message?e.message:'خطأ غير معروف');
    }
  }
  function render(){
    node.textContent='';
    var mid=st.mode==='mid';
    var top=el('div',{'class':'tgt-opts'},[
      lab('نوع المطابقة',sel([
        ['two','بين كشفين: المدين في ملف يقابله الدائن في الآخر'],
        ['mid','كشف حساب وسيط: الفواتير والتصفية']
      ],st.mode,function(v){st.mode=v;st.same=false;st.sameTouched=false;st.aiRes=null;st.f=[null,null];res.hidden=true;render()})),
      mid?lab('الفواتير هي',sel([
        ['d','المدين (حساب عميل)'],['c','الدائن (حساب مورد)']
      ],st.inv,function(v){st.inv=v})):
      lab('اتجاه المقابلة',sel([
        ['m','مدين ↔ دائن (حسابان متقابلان)'],['s','مدين ↔ مدين (مقارنة نسختين)']
      ],effectiveSame()?'s':'m',function(v){st.same=v==='s';st.sameTouched=true})),
      lab('سماحية فرق المبلغ',sel([
        ['0','تطابق تام'],['0.01','0.01'],['0.05','0.05'],['0.5','0.50'],['1','1.00']
      ],st.tol,function(v){st.tol=v})),
      lab('السماح باقتراح مطابقة دون رقم فاتورة',sel([
        ['off','معطّل — أعلى تحفظاً'],['3','±3 أيام'],['10','±10 أيام'],['30','±30 يوماً'],['any','أي تاريخ']
      ],st.win,function(v){st.win=v})),
      lab('ترتيب التاريخ',sel([
        ['auto','تلقائي حسب أمثلة الكشف'],['dmy','يوم / شهر / سنة'],['mdy','شهر / يوم / سنة']
      ],st.dateOrder,function(v){st.dateOrder=v})),
      lab('لغة المستند',sel([
        ['auto','اكتشاف تلقائي'],['ar','عربي'],['en','إنجليزي'],['mix','عربي وإنجليزي']
      ],st.language,function(v){st.language=v})),
      lab('اتجاه القراءة',sel([
        ['auto','اكتشاف تلقائي'],['rtl','يمين إلى يسار'],['ltr','يسار إلى يمين']
      ],st.direction,function(v){st.direction=v})),
      lab('نوع المستند',sel([
        ['statement','كشف حساب مالي'],['invoice','فواتير وسندات'],['general','جدول عام']
      ],st.documentType,function(v){st.documentType=v}))
    ]);
    var adv=el('details',{'class':'rc-adv'},[
      el('summary',{text:'افتراضات المطابقة وخيارات متقدمة'}),
      el('div',{'class':'tgt-opts'},[
        lab('المطابقة التجميعية دون مرجع',sel([
          ['off','معطّلة — موصى به للدقة'],['7','نافذة ±7 أيام'],['15','نافذة ±15 يوماً'],['30','نافذة ±30 يوماً'],['any','أي تاريخ']
        ],st.combo,function(v){st.combo=v})),
        lab('أقصى عدد حركات في المجموعة',sel([
          ['2','حركتان'],['3','3 حركات'],['4','4 حركات'],['5','5 حركات'],['6','6 حركات']
        ],st.cmax,function(v){st.cmax=v})),
        chk('فصل العملات ومنع المقارنة بين عملتين مختلفتين',st.splitCur,function(v){st.splitCur=v}),
        chk('استبعاد الأرصدة الافتتاحية والمجاميع من الحركات',st.skip,function(v){st.skip=v}),
        lab('ملاحظات إضافية',el('input',{type:'text',value:st.hint,placeholder:'مثال: رقم الفاتورة موجود داخل البيان بعد كلمة INV',onchange:function(){st.hint=this.value}}))
      ])
    ]);
    var analysisMode=lab('طريقة المعالجة',sel([
      ['local','محلية — لا تُرسل الملفات إلى خدمة ذكاء اصطناعي'],
      ['ai','مساعدة ذكاء اصطناعي — إرسال البيانات إلى المزوّد الخارجي']
    ],st.analysisMode,function(v){
      if(v===st.analysisMode)return;
      if(st.f.some(Boolean)&&!window.confirm('سيؤدي تغيير طريقة المعالجة إلى إفراغ معاينة الملفات الحالية. ستحتاج إلى اختيار الملفات من جديد. هل تريد المتابعة؟')){render();return}
      st.analysisMode=v;st.aiConsent=false;st.f=[null,null];st.aiRes=null;res.hidden=true;render();
    }));
    var privacyNote=el('p',{'class':'tgt-note',text:st.analysisMode==='local'
      ?'المعالجة المحلية هي الوضع الافتراضي: قراءة PDF وOCR واستخراج الحركات والمطابقة تتم داخل المتصفح. لا تُرسل ملفاتك أو صفوفها إلى مزوّد AI.'
      :'هذا الوضع يرسل محتوى PDF أو الصفوف المستخرجة من Excel إلى خدمة الذكاء الاصطناعي التي اخترتها. لا تتابع إلا إذا كان مسموحاً لك بمشاركة هذه البيانات مع المزوّد.'
    });
    var aiConsent=chk('أوافق على إرسال محتوى الملفات والبيانات المستخرجة إلى مزوّد الذكاء الاصطناعي لهذا التحليل.',st.aiConsent,function(v){st.aiConsent=v});
    aiConsent.hidden=st.analysisMode!=='ai';
    var aiBox=AI.panel(null,'rec');
    aiBox.hidden=st.analysisMode!=='ai';
    var note=el('p',{'class':'tgt-note',text:
      'لا تُعتمد المطابقة لمجرد تشابه المبلغ؛ المرجع والعملة والاتجاه والمبلغ عناصر التحقق الأساسية. المطابقات غير المؤكدة تبقى للمراجعة اليدوية، والحركات غير المقروءة تظهر في التنبيهات.'
    });
    var fileArea=el('div',{'class':'rc-files rc-files-workspace'},[slotEl(0),slotEl(1)]);
    var expandFiles=btn('توسيع مساحة تحديد الأعمدة','maximize',function(){
      if(document.fullscreenElement===fileArea){
        if(document.exitFullscreen)document.exitFullscreen().catch(function(){});
        return;
      }
      if(fileArea.classList.contains('rc-files-expanded')){
        fileArea.classList.remove('rc-files-expanded');syncExpandLabel();return;
      }
      if(fileArea.requestFullscreen){
        fileArea.requestFullscreen().catch(function(){fileArea.classList.add('rc-files-expanded');syncExpandLabel();});
      }else{
        fileArea.classList.add('rc-files-expanded');syncExpandLabel();
      }
    });
    expandFiles.setAttribute('aria-label','توسيع مساحة تحديد أعمدة الملفين');
    expandFiles.setAttribute('title','عرض الملفين بعرض الشاشة لتسهيل تحديد الأعمدة');
    function syncExpandLabel(){
      var active=document.fullscreenElement===fileArea||fileArea.classList.contains('rc-files-expanded');
      expandFiles.textContent=active?'إنهاء عرض الشاشة الكاملة':'توسيع مساحة تحديد الأعمدة';
      expandFiles.setAttribute('aria-pressed',String(active));
    }
    document.addEventListener('fullscreenchange',syncExpandLabel);
    var mapToolbar=el('div',{'class':'rc-map-toolbar'},[
      el('div',{},[
        el('b',{text:'تحديد أعمدة الملفات'}),
        el('small',{text:'وسّع مساحة العمل عند الحاجة، وتابع عداد الحقول والأعمدة لكل ملف بشكل مستقل.'})
      ]),
      expandFiles
    ]);
    node.appendChild(el('div',{'class':'tgt-card'},[
      top,analysisMode,privacyNote,aiConsent,aiBox,adv,mapToolbar,fileArea,
      el('div',{'class':'tgt-row'},btn('ابدأ التحليل والمطابقة','target',run,'primary')),
      prog,res
    ]));
    node.appendChild(note);
  }
  render();
}

window.TG_RECON=reconTool;
})();
