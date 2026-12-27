/* Compatibility mapper: smart PDF engine v2.3 -> existing editable PDF-to-Excel preview. */
(function (root) {
  "use strict";
  function text(v){return v==null?"":String(v);}
  function roleForHeader(header){
    var h=text(header).trim().toLowerCase(),aliases={
      date:["التاريخ","تاريخ","date"],doc_type:["نوع المستند","نوع القيد","نوع","type"],
      doc_no:["رقم المستند","رقم القيد","رقم الفاتورة","document no","doc no"],
      description:["البيان","الوصف","التفاصيل","description","particulars","item"],
      ref_no:["رقم المرجع","المرجع","reference"],debit:["مدين","السحب","debit","dr"],
      credit:["دائن","الإيداع","الايداع","credit","cr"],balance:["الرصيد","رصيد","balance"],
      account_no:["رقم الحساب","account no","account number"],account_name:["اسم الحساب","account name"],
      cost_center:["مركز التكلفة","cost center"],item_code:["رقم الصنف","كود الصنف","item code","sku"],
      quantity:["الكمية","quantity","qty"],unit_price:["سعر الوحدة","unit price","price"],
      discount:["الخصم","discount"],tax:["الضريبة","tax"],line_total:["الإجمالي","الاجمالي","line total","total"]
    };
    var keys=Object.keys(aliases);
    for(var i=0;i<keys.length;i++)if(aliases[keys[i]].some(function(a){return h===a||h.indexOf(a)>=0;}))return keys[i];
    return "";
  }
  function genericValue(row,header,index){
    var role=roleForHeader(header);if(role&&row[role]!=null)return row[role];
    var extra=row.extra&&typeof row.extra==="object"?row.extra:{},candidates=["col_"+(index+1),text(header),role];
    for(var i=0;i<candidates.length;i++){var key=candidates[i];if(key&&Object.prototype.hasOwnProperty.call(extra,key))return extra[key];if(key&&Object.prototype.hasOwnProperty.call(row,key))return row[key];}
    var keys=Object.keys(extra);return keys[index]?extra[keys[index]]:"";
  }
  function rowForSection(section,row){
    var adapter=text(section.adapter||"generic"),type=text(section.document_type||"unknown");
    if(row.row_kind==="continuation")return null;
    if(adapter==="onyx"||adapter==="bank"||type==="onyx_ledger"||type==="bank_statement"||type==="account_statement")
      return {"التاريخ":row.date_raw||row.date_value||"","نوع المستند":row.doc_type||"","رقم المستند":row.doc_no||"","البيان":row.description||"","رقم المرجع":row.ref_no||"","مدين":row.debit,"دائن":row.credit,"الرصيد":row.balance};
    if(adapter==="opening_balances"||row.row_kind==="opening_balance")
      return {"رقم الحساب":row.account_no||"","اسم الحساب":row.account_name||row.description||"","الرمز التحليلي":row.analytical_code||"","الاسم التحليلي":row.analytical_name||"","مركز التكلفة":row.cost_center||"","رصيد مدين":row.debit,"رصيد دائن":row.credit,"الرصيد":row.balance};
    if(adapter==="invoice"||row.row_kind==="invoice_line")
      return {"رقم الفاتورة":row.doc_no||section.doc_no||"","رقم الصنف":row.item_code||"","البيان / الصنف":row.description||"","الكمية":row.quantity,"سعر الوحدة":row.unit_price,"الخصم":row.discount,"الضريبة":row.tax,"الإجمالي":row.line_total};
    var headers=Array.isArray(section.headers)&&section.headers.length?section.headers:Object.keys(row.extra||{}),result={};
    headers.forEach(function(h,i){result[text(h)||("عمود "+(i+1))]=genericValue(row,h,i);});
    if(!Object.keys(result).length)result["البيان"]=row.description||"";
    return result;
  }
  function sectionRecords(section){
    var records=(Array.isArray(section.rows)?section.rows:[]).map(function(row){
      var values=rowForSection(section,row);if(!values)return null;
      return {page_number:Number(row.page_number||(row.source&&row.source.page_number))||Number(section.start_page)||1,values:values};
    }).filter(Boolean);
    if((section.adapter==="onyx"||section.document_type==="onyx_ledger"||section.adapter==="bank")&&(section.opening_debit!=null||section.opening_credit!=null))
      records.unshift({page_number:Number(section.start_page)||1,values:{"التاريخ":"","نوع المستند":"","رقم المستند":"","البيان":"الرصيد الافتتاحي","رقم المرجع":"","مدين":section.opening_debit,"دائن":section.opening_credit,"الرصيد":""}});
    records.forEach(function(r){r.values["العملة"]=text(section.currency_code||"");});
    return records;
  }
  function orderedHeaders(records,includePage){
    var priority=["صفحة PDF","التاريخ","نوع المستند","رقم المستند","رقم الفاتورة","رقم الصنف","البيان","البيان / الصنف","رقم المرجع","المرجع","رقم الحساب","اسم الحساب","الرمز التحليلي","الاسم التحليلي","مركز التكلفة","الكمية","سعر الوحدة","الخصم","الضريبة","مدين","دائن","رصيد مدين","رصيد دائن","الرصيد","الإجمالي","العملة"];
    var found=new Set();records.forEach(function(r){Object.keys(r.values).forEach(function(k){found.add(k);});});
    var headers=priority.filter(function(k){return found.has(k)&&(includePage||k!=="صفحة PDF");});
    found.forEach(function(k){if(headers.indexOf(k)<0&&(includePage||k!=="صفحة PDF"))headers.push(k);});
    if(includePage&&headers.indexOf("صفحة PDF")<0)headers.unshift("صفحة PDF");return headers;
  }
  function makeSheet(name,records,options){
    var includePage=options.mark&&options.mark!=="none",headers=orderedHeaders(records,includePage),rows=[headers],previousPage=null;
    records.forEach(function(r){
      var page=r.page_number||"",row=headers.map(function(h){if(h==="صفحة PDF"){if(options.mark==="first"&&previousPage===page)return "";return page;}return r.values[h]==null?"":r.values[h];});
      rows.push(row);previousPage=page;
    });
    var dateIndex=headers.findIndex(function(h){return roleForHeader(h)==="date";});
    return {name:text(name).slice(0,31)||"البيانات",rows:rows,header:0,date_columns:dateIndex>=0?[dateIndex]:[],date_order:"dmy"};
  }
  function toLegacyState(result,options){
    options=options||{};if(!result||result.ok!==true)throw new Error(result&&result.error||"فشل المحرك الذكي في استخراج البيانات.");
    var diagnostic=result.diagnostic||{},validation=diagnostic.validation||{},sections=Array.isArray(result.sections)?result.sections:[],flat=[];
    sections.forEach(function(s){flat=flat.concat(sectionRecords(s));});
    var sheets=[];
    if(options.mode==="page"){
      var pages=new Map();flat.forEach(function(r){var k=String(r.page_number||1);if(!pages.has(k))pages.set(k,[]);pages.get(k).push(r);});
      Array.from(pages.keys()).sort(function(a,b){return Number(a)-Number(b);}).forEach(function(p){sheets.push(makeSheet("صفحة "+p,pages.get(p),options));});
    }else if(flat.length)sheets.push(makeSheet("البيانات",flat,options));
    var notes=[];
    (validation.issues||[]).forEach(function(i){if(i&&(i.severity==="warning"||i.severity==="error"))notes.push((i.page_number?"الصفحة "+i.page_number+": ":"")+text(i.message||i.code));});
    (diagnostic.page_logs||[]).forEach(function(p){(p.warnings||[]).forEach(function(w){var n="الصفحة "+p.page_number+": "+text(w);if(notes.indexOf(n)<0)notes.push(n);});});
    sections.forEach(function(s){if(s.currency_ambiguous)notes.push("العملة غير محسومة في القسم "+(s.currency_code||s.section_id)+"؛ راجع قيم هذا القسم.");});
    var first=sections[0]||{},summary={
      version:"2.3.0",document_type:diagnostic.document_type||first.document_type||"unknown",
      adapter:diagnostic.adapter||first.adapter||"generic",validation_status:validation.status||"needs_review",
      total_pages:Number(validation.total_pages)||(diagnostic.page_logs||[]).length,total_rows:Number(validation.total_rows)||flat.length,
      valid_pages:Number(validation.valid_pages)||0,review_pages:Number(validation.review_pages)||0,
      blank_pages:Number(validation.blank_pages)||0,fallback_pages:Number(validation.fallback_pages)||0,
      currencies:sections.map(function(s){return text(s.currency_code);}).filter(Boolean),
      account_no:first.account_no||"",account_name:first.account_name||"",supplier_no:first.supplier_no||"",
      supplier_name:first.supplier_name||"",title:first.title||"",period:first.period||"",printed_by:first.printed_by||""
    };
    return {pythonEngine:true,smartEngine:true,smartVersion:"2.3.0",name:text(options.fileName||"PDF").replace(/\.pdf$/i,""),
      page_count:summary.total_pages,tables:sections.length,scanned_pages:(validation.ocr_required_pages||[]).length,
      rtl:true,aiUsed:false,pages:diagnostic.page_logs||[],excludedRows:[],review_count:summary.review_pages,
      sheets:sheets,notes:notes,smartSummary:summary};
  }
  var api={toLegacyState:toLegacyState,sectionRecords:sectionRecords,makeSheet:makeSheet};
  root.PDFSmartAdapter=api;if(typeof module!=="undefined"&&module.exports)module.exports=api;
})(typeof window!=="undefined"?window:globalThis);
