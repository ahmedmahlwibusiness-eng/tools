const READ_PERMISSIONS = ["employees.view","items.view","documents.view","reports.view"];
const ALL_PERMISSIONS = [
  ...READ_PERMISSIONS,
  "employees.add","employees.edit","employees.delete","employees.import",
  "items.add","items.edit","items.delete","items.import",
  "documents.add","documents.edit","documents.delete","documents.approve","documents.cancel",
  "audit.view","permissions.manage"
];
const LABELS = {
  employees:"الموظفون", items:"الأصناف", documents:"مستندات العهد",
  created:"إنشاء", updated:"تعديل", deleted:"حذف منطقي", restored:"استعادة",
  approved:"اعتماد", cancelled:"إلغاء", permissions:"تغيير الصلاحيات"
};

function cleanText(value, max=180) {
  return String(value == null ? "" : value).trim().slice(0,max);
}
function parseJson(value, fallback={}) {
  try { return JSON.parse(String(value || "")); } catch { return fallback; }
}
function fail(message,status=400) {
  const error=new Error(message); error.status=status; throw error;
}
function nowIso(){ return new Date().toISOString(); }
function isValidCustodyDate(value){
  if(typeof value!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date=new Date(value+"T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===value;
}
function newId(prefix){ return prefix + "-" + crypto.randomUUID(); }

// Aggregate custody report print markup is deployed with this store release to keep report assets and settings in sync.
// Final print layout metadata: portrait A4, currency totals, printer identity and per-page rights imprint.
// Portrait report currency cells use compact numeric amounts under their own currency headings.
// Test asset reference is aligned with custody.js v42 for the portrait aggregate print release.
// Aggregate custody report now keeps its letterhead on page one and exports a two-sheet Excel workbook.
// Print isolation release: render from a body-level clone, eliminate the blank cover page, and preserve the vertical copyright on every sheet.
// Approval correction release: approved vouchers can be safely unapproved, returned to the creator, audited, and resubmitted after edits.
// Unified printing release: voucher, draft, approval, edit and employee statement print through isolated body-level sessions.
// Analytical statement visual QA: merge notices are conditional, document numbers stack clearly, totals stay with currency details, and copyright repeats per printed page.
// Analytical statement layout release: compact data strip, unified item/voucher/type/narration/quantity/amount table, stacked voucher numbers, and retained per-page rights.
// Regression assertions updated for the unified analytical table and narration column.
// Final test assertions now verify stacked voucher nodes and joined narration in merged rows.
// Merged voucher count label is rendered below stacked voucher numbers rather than appended to a joined text label.
// Final regression checks now reference custody.js v49 and custody.css v23, including merged-note selector coverage.
// Regression assertion aligned to the returned-document editor state and submitAfterUpdate flow.
export class CustodyStore {
  constructor(ctx, env) {
    this.ctx=ctx; this.env=env; this.sql=ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS custody_records (
      record_id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      is_deleted INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      created_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      updated_by_name TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_by TEXT,
      deleted_by_name TEXT,
      deleted_at TEXT,
      delete_reason TEXT,
      revision INTEGER NOT NULL DEFAULT 1
    )`);
    this.sql.exec("CREATE INDEX IF NOT EXISTS ix_custody_records_type ON custody_records(entity_type,is_deleted,created_at)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS ix_custody_records_status ON custody_records(entity_type,status,is_deleted)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS ix_custody_records_page ON custody_records(entity_type,is_deleted,created_at DESC,record_id DESC)");
    this.sql.exec(`CREATE TABLE IF NOT EXISTS custody_permissions (
      actor_key TEXT PRIMARY KEY,
      actor_name TEXT NOT NULL,
      permissions_json TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS custody_audit (
      audit_id TEXT PRIMARY KEY,
      record_id TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      action TEXT NOT NULL,
      actor_key TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      occurred_at TEXT NOT NULL,
      reason TEXT,
      before_json TEXT,
      after_json TEXT
    )`);
    this.sql.exec("CREATE INDEX IF NOT EXISTS ix_custody_audit_record ON custody_audit(record_id,occurred_at)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS ix_custody_audit_time ON custody_audit(occurred_at)");
    this.sql.exec(`CREATE TABLE IF NOT EXISTS custody_sequences (
      sequence_year INTEGER PRIMARY KEY,
      last_number INTEGER NOT NULL DEFAULT 0
    )`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS custody_system_sequence (
      sequence_key TEXT PRIMARY KEY,
      last_number INTEGER NOT NULL DEFAULT 0
    )`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS custody_settings (
      setting_key TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      updated_by_name TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`);
    this.sql.exec("INSERT INTO custody_system_sequence(sequence_key,last_number) VALUES('custody',0) ON CONFLICT(sequence_key) DO NOTHING");
    this.backfillSystemSerials();
  }
  response(data,status=200){
    return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
  }
  actor(input){
    const actor=input && input.actor || {};
    const key=cleanText(actor.key,180);
    if(!key || !/^(i:|f:)[^\s]{1,170}$/.test(key)) fail("تعذّر تحديد هوية المستخدم.",401);
    return {key,name:cleanText(actor.name || key,120),isAdmin:actor.isAdmin===true,isOwner:actor.isOwner===true};
  }
  permissionsFor(actor){
    if(actor.isAdmin) return ALL_PERMISSIONS.slice();
    const rows=this.sql.exec("SELECT permissions_json FROM custody_permissions WHERE actor_key = ?",actor.key).toArray();
    if(!rows.length) return READ_PERMISSIONS.slice();
    const saved=parseJson(rows[0].permissions_json,[]);
    if (!Array.isArray(saved)) return READ_PERMISSIONS.slice();
    const granted = new Set(saved.filter(p=>ALL_PERMISSIONS.includes(p) && p!=="permissions.manage"));
    if (["employees.add","employees.edit","employees.delete","employees.import"].some(p=>granted.has(p))) granted.add("employees.view");
    if (["items.add","items.edit","items.delete","items.import"].some(p=>granted.has(p))) granted.add("items.view");
    if (["documents.add","documents.edit","documents.approve","documents.cancel","documents.delete"].some(p=>granted.has(p))) {
      granted.add("documents.view"); granted.add("employees.view"); granted.add("items.view");
    }
    if (granted.has("documents.add")) granted.add("documents.edit");
    if (granted.has("reports.view")) granted.add("employees.view");
    return [...granted];
  }
  require(actor,permissions,permission){
    if(actor.isAdmin || permissions.includes(permission)) return;
    fail("ليس لديك صلاحية تنفيذ هذه العملية: "+permission,403);
  }
  rowToRecord(row){
    const payload=parseJson(row.payload_json,{});
    return {
      ...payload,id:row.record_id,entityType:row.entity_type,status:row.status,
      createdBy:row.created_by,createdByName:row.created_by_name,createdAt:row.created_at,
      updatedBy:row.updated_by,updatedByName:row.updated_by_name,updatedAt:row.updated_at,
      deletedBy:row.deleted_by || "",deletedByName:row.deleted_by_name || "",
      deletedAt:row.deleted_at || "",deleteReason:row.delete_reason || "",
      isDeleted:Number(row.is_deleted)===1,revision:Number(row.revision||1)
    };
  }
  getRecord(id,kind,includeDeleted=false){
    const rows=this.sql.exec("SELECT * FROM custody_records WHERE record_id = ? AND entity_type = ?",id,kind).toArray();
    const labels={employees:"الموظف",items:"الصنف",documents:"السند"};
    const label=labels[kind]||"السجل";
    if(!id) fail("تعذّر تحديد "+label+" المطلوب. يرجى إغلاق النموذج وتحديث القائمة ثم اختيار السجل من جديد.",404);
    if(!rows.length) fail("لم يتم العثور على "+label+" المطلوب. ربما تم حذفه أو أن نافذة التعديل قديمة؛ يرجى تحديث القائمة وفتح السجل من جديد.",404);
    if(!includeDeleted && Number(rows[0].is_deleted)===1){
      if(kind==="documents") fail("هذا السند موجود في السجلات المحذوفة. يرجى إغلاق نافذة التعديل، ثم استعادته من «عرض السجلات المحذوفة» قبل تعديله.",410);
      fail("هذا "+label+" موجود في السجلات المحذوفة. يرجى استعادته من قائمة السجلات المحذوفة قبل استخدامه في سند جديد.",410);
    }
    return this.rowToRecord(rows[0]);
  }
  listRecords(kind,includeDeleted=false){
    const rows=includeDeleted
      ? this.sql.exec("SELECT * FROM custody_records WHERE entity_type = ? ORDER BY created_at DESC,record_id DESC LIMIT 1000",kind).toArray()
      : this.sql.exec("SELECT * FROM custody_records WHERE entity_type = ? AND is_deleted = 0 ORDER BY created_at DESC,record_id DESC LIMIT 1000",kind).toArray();
    return rows.map(row=>this.rowToRecord(row));
  }
  listAllRecords(kind,includeDeleted=false){
    const rows=includeDeleted
      ? this.sql.exec("SELECT * FROM custody_records WHERE entity_type = ? ORDER BY created_at DESC,record_id DESC",kind).toArray()
      : this.sql.exec("SELECT * FROM custody_records WHERE entity_type = ? AND is_deleted = 0 ORDER BY created_at DESC,record_id DESC",kind).toArray();
    return rows.map(row=>this.rowToRecord(row));
  }
  recordSummary(){
    const rows=this.sql.exec("SELECT entity_type,status,COUNT(*) AS total FROM custody_records WHERE is_deleted=0 GROUP BY entity_type,status").toArray();
    const summary={employees:0,items:0,documents:0,draftDocuments:0,submittedDocuments:0,returnedDocuments:0,approvedDocuments:0,cancelledDocuments:0};
    for(const row of rows){
      const total=Number(row.total)||0;
      if(row.entity_type==="employees") summary.employees+=total;
      else if(row.entity_type==="items") summary.items+=total;
      else if(row.entity_type==="documents"){
        summary.documents+=total;
        if(row.status==="draft") summary.draftDocuments+=total;
        else if(row.status==="submitted") summary.submittedDocuments+=total;
        else if(row.status==="returned") summary.returnedDocuments+=total;
        else if(row.status==="approved") summary.approvedDocuments+=total;
        else if(row.status==="cancelled") summary.cancelledDocuments+=total;
      }
    }
    return summary;
  }
  listRecordsPage(kind,input,actor,permissions){
    const includeDeleted=input.includeDeleted===true&&actor.isAdmin;
    const rawLimit=Number(input.limit);
    const limit=Number.isFinite(rawLimit)&&rawLimit>0?Math.min(200,Math.max(20,Math.floor(rawLimit))):100;
    const conditions=["entity_type = ?"],params=[kind];
    if(!includeDeleted) conditions.push("is_deleted = 0");
    if(kind==="documents"&&!actor.isAdmin&&!permissions.includes("documents.approve")){conditions.push("created_by = ?");params.push(actor.key);}
    const status=cleanText(input.status,20);
    if(status){
      if(kind!=="documents"||!["draft","submitted","returned","approved","cancelled"].includes(status)) fail("حالة التصفية غير صالحة.");
      conditions.push("status = ?");params.push(status);
    }
    const search=cleanText(input.search,80).replace(/[%_]/g,"");
    if(search){
      const pattern="%"+search+"%";
      conditions.push("(record_id LIKE ? OR payload_json LIKE ?)");
      params.push(pattern,pattern);
    }
    const baseWhere=" WHERE "+conditions.join(" AND ");
    const countRow=this.sql.exec("SELECT COUNT(*) AS total FROM custody_records"+baseWhere,...params).toArray()[0];
    const pageConditions=conditions.slice(),pageParams=params.slice();
    if(input.cursor!==undefined&&input.cursor!==null){
      if(typeof input.cursor!=="object"||Array.isArray(input.cursor)) fail("مؤشر الصفحة غير صالح.");
      const cursorCreatedAt=cleanText(input.cursor.createdAt,40),cursorId=cleanText(input.cursor.id,100);
      if(!cursorCreatedAt||!cursorId) fail("مؤشر الصفحة غير مكتمل.");
      pageConditions.push("(created_at < ? OR (created_at = ? AND record_id < ?))");
      pageParams.push(cursorCreatedAt,cursorCreatedAt,cursorId);
    }
    const rows=this.sql.exec("SELECT * FROM custody_records WHERE "+pageConditions.join(" AND ")+" ORDER BY created_at DESC,record_id DESC LIMIT ?",...pageParams,limit+1).toArray();
    const hasMore=rows.length>limit;
    if(hasMore) rows.pop();
    const records=rows.map(row=>this.rowToRecord(row));
    const last=rows[rows.length-1];
    return {records,total:Number(countRow&&countRow.total||0),limit,hasMore,
      nextCursor:hasMore&&last?{createdAt:last.created_at,id:last.record_id}:null};
  }
  backfillSystemSerials(){
    const rows=this.sql.exec("SELECT record_id,payload_json FROM custody_records WHERE entity_type='documents' ORDER BY created_at ASC,record_id ASC").toArray();
    const maxByYear=new Map();
    const entries=rows.map(row=>{
      const payload=parseJson(row.payload_json,{});
      const documentMatch=/^CUS-([0-9]{4})-([0-9]{6})$/.exec(String(payload.documentNo||""));
      const serialMatch=/^([0-9]{6}) - ([0-9]{4})$/.exec(String(payload.systemSerial||""));
      const fallbackYear=Number(String(payload.date||row.created_at||"").slice(0,4))||new Date().getFullYear();
      const year=documentMatch?Number(documentMatch[1]):serialMatch?Number(serialMatch[2]):fallbackYear;
      const number=documentMatch?Number(documentMatch[2]):serialMatch?Number(serialMatch[1]):null;
      if(number!==null&&Number.isFinite(number)) maxByYear.set(year,Math.max(maxByYear.get(year)||0,number));
      return {row,payload,year,number};
    });
    const counters=this.sql.exec("SELECT sequence_year,last_number FROM custody_sequences").toArray();
    for(const counter of counters){
      const year=Number(counter.sequence_year),last=Number(counter.last_number)||0;
      if(Number.isFinite(year))maxByYear.set(year,Math.max(maxByYear.get(year)||0,last));
    }
    for(const entry of entries){
      if(entry.number===null){
        entry.number=(maxByYear.get(entry.year)||0)+1;
        maxByYear.set(entry.year,entry.number);
      }
      entry.payload.systemSerial=String(entry.number).padStart(6,"0")+" - "+String(entry.year);
    }
    this.ctx.storage.transactionSync(()=>{
      for(const entry of entries){
        this.sql.exec("UPDATE custody_records SET payload_json=? WHERE record_id=? AND entity_type='documents'",
          JSON.stringify(entry.payload),entry.row.record_id);
      }
      for(const [year,last] of maxByYear){
        this.sql.exec("INSERT INTO custody_sequences(sequence_year,last_number) VALUES(?,?) ON CONFLICT(sequence_year) DO UPDATE SET last_number=MAX(last_number,excluded.last_number)",
          year,last);
      }
      this.sql.exec("UPDATE custody_system_sequence SET last_number=0 WHERE sequence_key='custody'");
    });
  }
  documentSequenceParts(record){
    const match=/^CUS-([0-9]{4})-([0-9]{6})$/.exec(String(record&&record.documentNo||""));
    return match?{year:Number(match[1]),number:Number(match[2])}:null;
  }
  compareDocumentSequence(a,b){
    const serialA=/^([0-9]{6}) - ([0-9]{4})$/.exec(String(a&&a.systemSerial||""));
    const serialB=/^([0-9]{6}) - ([0-9]{4})$/.exec(String(b&&b.systemSerial||""));
    if(serialA&&serialB) return Number(serialA[2])-Number(serialB[2]) || Number(serialA[1])-Number(serialB[1]);
    const left=this.documentSequenceParts(a),right=this.documentSequenceParts(b);
    if(left&&right) return left.year-right.year || left.number-right.number;
    return String(a&&(a.createdAt||a.date)||"").localeCompare(String(b&&(b.createdAt||b.date)||""));
  }
  documentSharesMovement(a,b){
    const aEmployees=new Set([a.employeeId,a.fromEmployeeId,a.toEmployeeId].filter(Boolean).map(String));
    const bEmployees=new Set([b.employeeId,b.fromEmployeeId,b.toEmployeeId].filter(Boolean).map(String));
    const aItems=new Set((Array.isArray(a.items)?a.items:[]).map(line=>String(line&&line.itemId||"")).filter(Boolean));
    const bItems=new Set((Array.isArray(b.items)?b.items:[]).map(line=>String(line&&line.itemId||"")).filter(Boolean));
    return [...aEmployees].some(id=>bEmployees.has(id)) && [...aItems].some(id=>bItems.has(id));
  }
  relatedDocuments(kind,id,includeDeleted=false){
    const rows=includeDeleted
      ? this.sql.exec("SELECT * FROM custody_records WHERE entity_type='documents'").toArray()
      : this.sql.exec("SELECT * FROM custody_records WHERE entity_type='documents' AND is_deleted=0").toArray();
    const documents=rows.map(row=>this.rowToRecord(row));
    const seeds=documents.filter(doc=>{
      if(kind==="documents") return doc.id===id;
      if(kind==="employees") return doc.employeeId===id || doc.fromEmployeeId===id || doc.toEmployeeId===id;
      if(kind==="items") return Array.isArray(doc.items)&&doc.items.some(line=>line.itemId===id);
      return false;
    });
    const included=new Map(seeds.map(doc=>[doc.id,doc]));
    const queue=seeds.slice();
    for(let index=0;index<queue.length;index++){
      const current=queue[index];
      for(const candidate of documents){
        if(included.has(candidate.id)) continue;
        if(this.documentSharesMovement(current,candidate)){
          included.set(candidate.id,candidate);
          queue.push(candidate);
        }
      }
    }
    return [...included.values()].sort((a,b)=>this.compareDocumentSequence(b,a));
  }
  cascadeMarker(reason){
    const value=String(reason||""),prefix="[custody-cascade:";
    const start=value.indexOf(prefix);
    if(start<0)return "";
    const end=value.indexOf("]",start+prefix.length);
    return end<0?"":value.slice(start+prefix.length,end);
  }
  audit(recordId,kind,action,actor,before,after,reason=""){
    this.sql.exec(
      "INSERT INTO custody_audit(audit_id,record_id,entity_type,action,actor_key,actor_name,occurred_at,reason,before_json,after_json) VALUES(?,?,?,?,?,?,?,?,?,?)",
      newId("audit"),recordId,kind,action,actor.key,actor.name,nowIso(),cleanText(reason,500),
      before==null?null:JSON.stringify(before),after==null?null:JSON.stringify(after)
    );
  }
  // Print branding is centrally shared by custody users and intentionally survives operational record resets.
  getPrintHeader(){
    const row=this.sql.exec("SELECT payload_json,updated_by_name,updated_at FROM custody_settings WHERE setting_key='print_header'").toArray()[0];
    const payload=row?parseJson(row.payload_json,{}):{};
    return {...payload,updatedByName:row?row.updated_by_name:"",updatedAt:row?row.updated_at:""};
  }
  savePrintHeader(input,actor){
    const source=input&&typeof input==="object"?input:{};
    const clean={
      companyName:cleanText(source.companyName,160),
      subtitle:cleanText(source.subtitle,180),
      address:cleanText(source.address,240),
      phone:cleanText(source.phone,80),
      email:cleanText(source.email,120),
      registration:cleanText(source.registration,120),
      footerNote:cleanText(source.footerNote,240)
    };
    const logo=String(source.logoDataUrl||"");
    if(logo){
      const match=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(logo);
      if(!match)fail("صيغة الشعار غير مدعومة. استخدم PNG أو JPG أو WEBP.");
      if(logo.length>900000)fail("حجم الشعار كبير. الحد الأقصى 650 كيلوبايت تقريباً.");
      clean.logoDataUrl=logo;
    }else clean.logoDataUrl="";
    const now=nowIso();
    const before=this.getPrintHeader();
    this.ctx.storage.transactionSync(()=>{
      this.sql.exec("INSERT INTO custody_settings(setting_key,payload_json,updated_by,updated_by_name,updated_at) VALUES('print_header',?,?,?,?) ON CONFLICT(setting_key) DO UPDATE SET payload_json=excluded.payload_json,updated_by=excluded.updated_by,updated_by_name=excluded.updated_by_name,updated_at=excluded.updated_at",
        JSON.stringify(clean),actor.key,actor.name,now);
      const auditPayload=value=>({
        companyName:value.companyName||"",subtitle:value.subtitle||"",address:value.address||"",
        phone:value.phone||"",email:value.email||"",registration:value.registration||"",
        footerNote:value.footerNote||"",hasLogo:!!value.logoDataUrl
      });
      this.audit("PRINT_HEADER","settings","updated",actor,auditPayload(before),auditPayload(clean),"تحديث بيانات ترويسة طباعة تقارير العهد");
    });
    return {...clean,updatedByName:actor.name,updatedAt:now};
  }
  purgeSummary(){
    const records={employees:{active:0,deleted:0,total:0},items:{active:0,deleted:0,total:0},documents:{active:0,deleted:0,total:0}};
    const rows=this.sql.exec("SELECT entity_type,is_deleted,COUNT(*) AS total FROM custody_records GROUP BY entity_type,is_deleted").toArray();
    for(const row of rows){
      const kind=String(row.entity_type||"");
      if(!records[kind])continue;
      const count=Number(row.total)||0;
      if(Number(row.is_deleted)===1)records[kind].deleted+=count;
      else records[kind].active+=count;
      records[kind].total+=count;
    }
    const auditEvents=Number((this.sql.exec("SELECT COUNT(*) AS total FROM custody_audit").toArray()[0]||{}).total)||0;
    const permissionGrants=Number((this.sql.exec("SELECT COUNT(*) AS total FROM custody_permissions").toArray()[0]||{}).total)||0;
    return {records,auditEvents,permissionGrants,totalRecords:Object.values(records).reduce((sum,item)=>sum+item.total,0)};
  }
  cleanEmployee(raw){
    const d=raw && typeof raw==="object"?raw:{};
    const employeeNo=cleanText(d.employeeNo,40), employeeName=cleanText(d.employeeName,180);
    if(!employeeNo || !employeeName) fail("رقم الموظف واسم الموظف مطلوبان.");
    const employmentStatus=cleanText(d.employmentStatus || "على رأس العمل",30);
    if(!["على رأس العمل","منقول","منتهي الخدمة","موقوف"].includes(employmentStatus)) fail("الحالة الوظيفية غير معتمدة.");
    const hireDate=cleanText(d.hireDate,10);
    if(hireDate && !isValidCustodyDate(hireDate)) fail("تاريخ التعيين يجب أن يكون بصيغة YYYY-MM-DD.");
    return {employeeNo,employeeName,department:cleanText(d.department,120),jobTitle:cleanText(d.jobTitle,120),
      branch:cleanText(d.branch,120),employmentStatus,hireDate,phone:cleanText(d.phone,40),notes:cleanText(d.notes,800)};
  }
  cleanItem(raw){
    const d=raw && typeof raw==="object"?raw:{};
    const itemCode=cleanText(d.itemCode,50), itemName=cleanText(d.itemName,180), unit=cleanText(d.unit,40);
    if(!itemCode || !itemName || !unit) fail("كود الصنف واسم الصنف ووحدة القياس مطلوبة.");
    const value=d.referenceValue==="" || d.referenceValue==null ? null : Number(d.referenceValue);
    if(value!==null && (!Number.isFinite(value) || value<0)) fail("يرجى إدخال سعر الوحدة المرجعي رقماً صفرياً أو موجباً، أو تركه فارغاً.");
    const currency=cleanText(d.currency,3).toUpperCase();
    if(currency && !["YER","SAR"].includes(currency)) fail("يرجى اختيار العملة YER أو SAR، أو تركها فارغة.");
    return {itemCode,itemName,category:cleanText(d.category,100),unit,referenceValue:value,currency,
      requiresSerial:d.requiresSerial===true,description:cleanText(d.description,600),notes:cleanText(d.notes,500)};
  }
  prepareImport(kind,rawRows){
    if(!["employees","items"].includes(kind)) fail("الاستيراد متاح للموظفين والأصناف فقط.");
    if(!Array.isArray(rawRows) || rawRows.length<1) fail("ملف الاستيراد لا يحتوي على صفوف بيانات.");
    if(rawRows.length>1000) fail("الحد الأقصى للاستيراد في الدفعة الواحدة 1000 سجل.");
    const keyField=kind==="employees"?"employeeNo":"itemCode";
    const clean=kind==="employees"?d=>this.cleanEmployee(d):d=>this.cleanItem(d);
    const existingRows=this.sql.exec("SELECT * FROM custody_records WHERE entity_type=? ORDER BY created_at",kind).toArray();
    const existing=new Map();
    for(const row of existingRows){
      const payload=parseJson(row.payload_json,{});
      const key=String(payload[keyField]||"").trim().toLocaleLowerCase();
      if(key) existing.set(key,row);
    }
    const seen=new Set(),records=[],errors=[];
    rawRows.forEach((raw,index)=>{
      const rowNumber=index+2;
      try{
        const payload=clean(raw);
        const key=String(payload[keyField]||"").trim().toLocaleLowerCase();
        if(seen.has(key)){errors.push({row:rowNumber,key:payload[keyField],message:"مفتاح مكرر داخل ملف Excel."});return;}
        seen.add(key);
        const old=existing.get(key);
        if(old && Number(old.is_deleted)===1){errors.push({row:rowNumber,key:payload[keyField],message:"السجل موجود لكنه محذوف؛ اطلب من مدير النظام استعادته قبل الاستيراد."});return;}
        records.push({row:rowNumber,key:payload[keyField],action:old?"update":"create",recordId:old?old.record_id:null,
          payload,raw:raw&&typeof raw==="object"?raw:{}});
      }catch(error){errors.push({row:rowNumber,key:raw&&raw[keyField]||"",message:error.message||"بيانات الصف غير صحيحة."});}
    });
    return {kind,records,errors,total:rawRows.length,created:records.filter(x=>x.action==="create").length,
      updated:records.filter(x=>x.action==="update").length};
  }
  mergeImportedPayload(kind,entry,oldPayload){
    const merged={...entry.payload};
    for(const key of Object.keys(merged)){
      const isBlank=merged[key]==="" || merged[key]===null ||
        (kind==="items" && key==="requiresSerial" && !Object.prototype.hasOwnProperty.call(entry.raw,"requiresSerial")) ||
        (kind==="employees" && key==="employmentStatus" && !String(entry.raw.employmentStatus||"").trim());
      if(isBlank && Object.prototype.hasOwnProperty.call(oldPayload,key)) merged[key]=oldPayload[key];
    }
    return merged;
  }
  cleanDocument(raw){
    const d=raw && typeof raw==="object"?raw:{};
    const type=String(d.docType||"");
    if(!["issue","return","transfer","disposal"].includes(type)) fail("نوع مستند العهد غير صحيح.");
    const date=cleanText(d.date,10);
    if(!isValidCustodyDate(date)) fail("تاريخ المستند غير صحيح.");
    const referenceNo=cleanText(d.referenceNo,100);
    if(!referenceNo) fail("رقم المرجع إلزامي.");
    const items=Array.isArray(d.items)?d.items:[];
    if(!items.length || items.length>200) fail("يجب إدخال صنف واحد على الأقل وبحد أقصى 200 صنف.");
    const lines=items.map((line,index)=>{
      const itemId=cleanText(line && line.itemId,80), quantity=Number(line && line.quantity);
      if(!itemId || !Number.isFinite(quantity) || quantity<=0) fail("راجع الصنف والكمية في السطر "+(index+1)+".");
      const itemRecord=this.getRecord(itemId,"items");
      const serialNo=cleanText(line && line.serialNo,100);
      if(itemRecord.requiresSerial && !serialNo) fail("الرقم التسلسلي مطلوب للصنف "+itemRecord.itemName+" في السطر "+(index+1)+".");
      const enteredValue=line && line.unitValue!=null && line.unitValue!=="" ? Number(line.unitValue) : null;
      const unitValue=enteredValue!==null?enteredValue:
        (itemRecord.referenceValue!==null && itemRecord.referenceValue!==undefined && itemRecord.referenceValue!=="" ? Number(itemRecord.referenceValue) : null);
      if(unitValue===null || !Number.isFinite(unitValue) || unitValue<0) fail("قيمة الوحدة إلزامية ويجب أن تكون رقماً صحيحاً في السطر "+(index+1)+".");
      const enteredCurrency=cleanText(line && line.currency,3).toUpperCase();
      const currency=enteredCurrency || cleanText(itemRecord.currency,3).toUpperCase();
      if(!["YER","SAR"].includes(currency)) fail("حدد عملة صحيحة (YER أو SAR) في السطر "+(index+1)+".");
      return {
        itemId, itemCode:itemRecord.itemCode||"", itemName:itemRecord.itemName||"", unit:itemRecord.unit||"",
        quantity,unitValue,currency:currency||"",
        valuationSource:enteredValue!==null?"document":unitValue!==null?"item_reference":"unpriced",
        serialNo,condition:cleanText(line && line.condition,40),
        notes:cleanText(line && line.notes,300)
      };
    });
    const employeeId=cleanText(d.employeeId,80),fromEmployeeId=cleanText(d.fromEmployeeId,80),toEmployeeId=cleanText(d.toEmployeeId,80);
    let employee=null,fromEmployee=null,toEmployee=null;
    if(type==="issue" || type==="return" || type==="disposal"){
      if(!employeeId) fail("حدد الموظف في المستند.");
      employee=this.getRecord(employeeId,"employees");
    }
    if(type==="transfer" && (!fromEmployeeId || !toEmployeeId || fromEmployeeId===toEmployeeId)) fail("حدد الموظف السابق والجديد بشكل صحيح.");
    if(type==="transfer"){
      fromEmployee=this.getRecord(fromEmployeeId,"employees");
      toEmployee=this.getRecord(toEmployeeId,"employees");
    }
    const referenceSuffix=" - رقم المرجع: "+referenceNo;
    let notes="";
    if(type==="issue") notes="عليكم مقابل صرف عهدة عينية"+referenceSuffix;
    else if(type==="return") notes="لكم مقابل توريد عهدة عينية"+referenceSuffix;
    else if(type==="transfer") notes="لكم مقابل نقل العهدة إلى "+toEmployee.employeeName+referenceSuffix;
    else if(type==="disposal") notes="لكم مقابل محضر إتلاف عهدة"+referenceSuffix;
    return {docType:type,date,referenceNo,employeeId,fromEmployeeId,toEmployeeId,items:lines,notes,narration:notes,reason:cleanText(d.reason,500)};
  }
  assertUnique(kind,payload,ignoreId=""){
    const field=kind==="employees"?"employeeNo":kind==="items"?"itemCode":"";
    if(!field) return;
    const rows=this.sql.exec("SELECT record_id,payload_json FROM custody_records WHERE entity_type=? AND is_deleted=0",kind).toArray();
    const wanted=String(payload[field]||"").toLocaleLowerCase();
    if(rows.some(row=>row.record_id!==ignoreId && String(parseJson(row.payload_json,{})[field]||"").toLocaleLowerCase()===wanted)){
      fail(kind==="employees"?"رقم الموظف مسجل مسبقاً.":"كود الصنف مسجل مسبقاً.",409);
    }
  }
  balances(excludeRecordId=""){
    const rows=this.sql.exec("SELECT record_id,payload_json FROM custody_records WHERE entity_type='documents' AND status='approved' AND is_deleted=0").toArray();
    const map=new Map();
    const add=(employeeId,itemId,qty)=>{const key=employeeId+"|"+itemId;map.set(key,(map.get(key)||0)+qty);};
    for(const row of rows){
      if(excludeRecordId && row.record_id===excludeRecordId) continue;
      const d=parseJson(row.payload_json,{});
      for(const line of Array.isArray(d.items)?d.items:[]){
        const qty=Number(line.quantity||0), id=String(line.itemId||"");
        if(d.docType==="issue") add(String(d.employeeId||""),id,qty);
        else if(d.docType==="return" || d.docType==="disposal") add(String(d.employeeId||""),id,-qty);
        else if(d.docType==="transfer"){add(String(d.fromEmployeeId||""),id,-qty);add(String(d.toEmployeeId||""),id,qty);}
      }
    }
    return map;
  }
  checkBalance(doc){
    if(doc.docType==="issue") return; // الصرف لا يشترط رصيداً سابقاً في هذا النظام المساعد.
    if(doc.docType!=="return" && doc.docType!=="disposal" && doc.docType!=="transfer") return;
    const balances=this.balances();
    const employeeId=(doc.docType==="return" || doc.docType==="disposal")?doc.employeeId:doc.fromEmployeeId;
    const employee=this.getRecord(employeeId,"employees");
    const requested=new Map();
    for(const line of doc.items) requested.set(line.itemId,(requested.get(line.itemId)||0)+line.quantity);
    for(const [itemId,quantity] of requested){
      const item=this.getRecord(itemId,"items");
      const available=Number(balances.get(employeeId+"|"+itemId)||0);
      if(available<=0.000001){
        fail("الصنف «"+item.itemName+"» غير موجود في عهدة الموظف "+employee.employeeName+". لا يمكن إتمام الحركة.",409);
      }
      if(quantity>available+0.000001){
        fail("الكمية المطلوبة للصنف «"+item.itemName+"» أكبر من رصيد الموظف "+employee.employeeName+". المتاح: "+available+"، المطلوب: "+quantity,409);
      }
    }
  }
  employeeStatement(employeeId,fromDate="",toDate=""){
    const employee=this.getRecord(employeeId,"employees");
    if(fromDate && !isValidCustodyDate(fromDate)) fail("تاريخ بداية الكشف غير صحيح.");
    if(toDate && !isValidCustodyDate(toDate)) fail("تاريخ نهاية الكشف غير صحيح.");
    if(fromDate && toDate && fromDate>toDate) fail("تاريخ بداية الكشف يجب ألا يتجاوز تاريخ النهاية.");
    const itemRows=this.sql.exec("SELECT record_id,payload_json FROM custody_records WHERE entity_type='items'").toArray();
    const itemMap=new Map(itemRows.map(row=>[row.record_id,parseJson(row.payload_json,{})]));
    const docs=this.sql.exec("SELECT record_id,payload_json,created_at FROM custody_records WHERE entity_type='documents' AND status='approved' AND is_deleted=0").toArray()
      .map(row=>({id:row.record_id,createdAt:row.created_at,doc:parseJson(row.payload_json,{})}))
      .filter(x=>x.doc.date && (!toDate || x.doc.date<=toDate))
      .sort((a,b)=>String(a.doc.date).localeCompare(String(b.doc.date)) ||
        String(a.createdAt).localeCompare(String(b.createdAt)) || a.id.localeCompare(b.id));
    const CURRENCIES=["YER","SAR","UNSPECIFIED"];
    const currencyLabels={YER:"الريال اليمني",SAR:"الريال السعودي",UNSPECIFIED:"غير محددة العملة"};
    const makeState=()=>({quantity:0,quantityByCurrency:{YER:0,SAR:0,UNSPECIFIED:0},values:{YER:0,SAR:0,UNSPECIFIED:0},unpricedQuantity:{YER:0,SAR:0,UNSPECIFIED:0}});
    const balances=new Map();
    const totals={};
    for(const currency of CURRENCIES) totals[currency]={
      incomingQuantity:0,outgoingQuantity:0,incomingValue:0,outgoingValue:0,
      incomingUnpricedQuantity:0,outgoingUnpricedQuantity:0
    };
    const movements=[];
    const getState=(itemId,line,item)=>{
      if(!balances.has(itemId)) balances.set(itemId,{
        itemId,itemCode:line.itemCode||item.itemCode||itemId,
        itemName:line.itemName||item.itemName||"صنف محذوف",
        unit:line.unit||item.unit||"",...makeState()
      });
      return balances.get(itemId);
    };
    const snapshot=()=>{
      const copy=new Map();
      for(const [id,item] of balances.entries()) copy.set(id,{...item,quantityByCurrency:{...item.quantityByCurrency},values:{...item.values},unpricedQuantity:{...item.unpricedQuantity}});
      return copy;
    };
    let opening=fromDate?null:new Map();
    for(const entry of docs){
      const d=entry.doc;
      const inPeriod=(!fromDate || d.date>=fromDate) && (!toDate || d.date<=toDate);
      if(fromDate && !opening && d.date>=fromDate) opening=snapshot();
      for(const line of Array.isArray(d.items)?d.items:[]){
        let direction=0,movementType="";
        if(d.docType==="issue" && d.employeeId===employeeId){direction=1;movementType="صرف عهدة";}
        else if(d.docType==="return" && d.employeeId===employeeId){direction=-1;movementType="توريد عهدة";}
        else if(d.docType==="disposal" && d.employeeId===employeeId){direction=-1;movementType="إتلاف عهدة";}
        else if(d.docType==="transfer" && d.fromEmployeeId===employeeId){direction=-1;movementType="نقل عهدة صادر";}
        else if(d.docType==="transfer" && d.toEmployeeId===employeeId){direction=1;movementType="نقل عهدة وارد";}
        if(!direction) continue;
        const item=itemMap.get(line.itemId)||{};
        const itemId=String(line.itemId||"");
        const state=this.getStatementItemState(balances,itemId,line,item,makeState);
        const quantity=Math.abs(Number(line.quantity||0));
        const rawValue=line.unitValue!==null && line.unitValue!==undefined && line.unitValue!=="" ? Number(line.unitValue) :
          (item.referenceValue!==null && item.referenceValue!==undefined && item.referenceValue!=="" ? Number(item.referenceValue) : null);
        const currencyText=String(line.currency||item.currency||"UNSPECIFIED").toUpperCase();
        const currency=CURRENCIES.includes(currencyText)?currencyText:"UNSPECIFIED";
        const amountKnown=rawValue!==null && Number.isFinite(rawValue);
        const valueSource=line.valuationSource || (line.unitValue!==null && line.unitValue!==undefined && line.unitValue!==""?"document":amountKnown?"item_reference":"unpriced");
        const signedQuantity=direction*quantity;
        const signedValue=amountKnown?signedQuantity*rawValue:null;
        state.quantity+=signedQuantity;
        state.quantityByCurrency[currency]+=signedQuantity;
        if(amountKnown) state.values[currency]+=signedValue;
        else state.unpricedQuantity[currency]+=signedQuantity;
        if(inPeriod){
          if(direction>0){
            totals[currency].incomingQuantity+=quantity;
            if(amountKnown)totals[currency].incomingValue+=quantity*rawValue;
            else totals[currency].incomingUnpricedQuantity+=quantity;
          }else{
            totals[currency].outgoingQuantity+=quantity;
            if(amountKnown)totals[currency].outgoingValue+=quantity*rawValue;
            else totals[currency].outgoingUnpricedQuantity+=quantity;
          }
          let narration=d.notes||"";
          if(d.docType==="transfer"){
            const otherId=direction>0?d.fromEmployeeId:d.toEmployeeId;
            const other=this.getRecord(otherId,"employees");
            narration=(direction>0?"عليكم مقابل نقل العهدة من ":"لكم مقابل نقل العهدة إلى ")+other.employeeName+" - رقم المرجع: "+(d.referenceNo||"—");
          }else if(d.docType==="issue") narration="عليكم مقابل صرف عهدة عينية - رقم المرجع: "+(d.referenceNo||"—");
          else if(d.docType==="return") narration="لكم مقابل توريد عهدة عينية - رقم المرجع: "+(d.referenceNo||"—");
          else if(d.docType==="disposal") narration="لكم مقابل محضر إتلاف عهدة - رقم المرجع: "+(d.referenceNo||"—");
          movements.push({
            date:d.date,documentNo:d.documentNo||entry.id.slice(0,14),referenceNo:d.referenceNo||"",narration,documentId:entry.id,
            movementType,itemId,itemCode:state.itemCode,itemName:state.itemName,unit:state.unit,
            direction:direction>0?"in":"out",quantity,signedQuantity,unitValue:amountKnown?rawValue:null,
            currency,currencyLabel:currencyLabels[currency],movementValue:signedValue,valueSource,
            balanceQuantity:state.quantityByCurrency[currency],balanceValue:state.values[currency],
            valueKnown:amountKnown,notes:d.notes||""
          });
        }
      }
    }
    if(!opening) opening=snapshot();
    const summarize=(map,currency)=>{
      const items=[];
      let quantity=0,totalValue=0,unpricedQuantity=0;
      for(const item of map.values()){
        const qty=Number(item.quantityByCurrency[currency]||0);
        if(qty<=0.000001) continue;
        const value=Number(item.values[currency]||0);
        const unpriced=Math.max(0,Number(item.unpricedQuantity[currency]||0));
        quantity+=qty;totalValue+=value;unpricedQuantity+=unpriced;
        items.push({
          itemId:item.itemId,itemCode:item.itemCode,itemName:item.itemName,unit:item.unit,
          quantity:qty,value,unitValue:qty>0?value/qty:null,unpricedQuantity:unpriced
        });
      }
      items.sort((a,b)=>String(a.itemCode).localeCompare(String(b.itemCode),"ar"));
      return {quantity,distinctItems:items.length,totalValue,unpricedQuantity,items};
    };
    const pages=CURRENCIES.map(currency=>{
      const openingSummary=summarize(opening,currency);
      const closingSummary=summarize(balances,currency);
      return {
        currency,currencyLabel:currencyLabels[currency],
        opening:openingSummary,
        totals:{...totals[currency]},
        closing:closingSummary,
        movements:movements.filter(x=>x.currency===currency),
        period:{fromDate:fromDate||"",toDate:toDate||""}
      };
    }).filter(page=>page.opening.quantity>0.000001 || page.closing.quantity>0.000001 ||
      page.movements.length>0 || page.opening.items.length>0);
    return {
      employee:{id:employeeId,employeeNo:employee.employeeNo,employeeName:employee.employeeName,
        department:employee.department||"",jobTitle:employee.jobTitle||""},
      period:{fromDate:fromDate||"",toDate:toDate||""},
      pages,generatedAt:nowIso()
    };
  }
  employeeStatements(employeeIds,fromDate="",toDate="",includeMovements=true){
    if(fromDate && !isValidCustodyDate(fromDate)) fail("تاريخ بداية الكشف غير صحيح.");
    if(toDate && !isValidCustodyDate(toDate)) fail("تاريخ نهاية الكشف غير صحيح.");
    if(fromDate && toDate && fromDate>toDate) fail("تاريخ بداية الكشف يجب ألا يتجاوز تاريخ النهاية.");
    const ids=[...new Set((Array.isArray(employeeIds)?employeeIds:[]).map(id=>cleanText(id,100)).filter(Boolean))];
    if(!ids.length) fail("حدد موظفاً واحداً على الأقل لإعداد الكشف.");
    if(ids.length>1000) fail("عدد الموظفين المحدد يتجاوز الحد المتاح في تقرير واحد.");
    const employees=ids.map(id=>this.getRecord(id,"employees"));
    const employeeMap=new Map(employees.map(employee=>[employee.id,employee]));
    const itemRows=this.sql.exec("SELECT record_id,payload_json FROM custody_records WHERE entity_type='items'").toArray();
    const itemMap=new Map(itemRows.map(row=>[row.record_id,parseJson(row.payload_json,{})]));
    const docs=this.sql.exec("SELECT record_id,payload_json,created_at FROM custody_records WHERE entity_type='documents' AND status='approved' AND is_deleted=0").toArray()
      .map(row=>({id:row.record_id,createdAt:row.created_at,doc:parseJson(row.payload_json,{})}))
      .filter(entry=>entry.doc.date && (!toDate || entry.doc.date<=toDate))
      .sort((a,b)=>String(a.doc.date).localeCompare(String(b.doc.date)) ||
        String(a.createdAt).localeCompare(String(b.createdAt)) || a.id.localeCompare(b.id));
    const CURRENCIES=["YER","SAR","UNSPECIFIED"];
    const currencyLabels={YER:"الريال اليمني",SAR:"الريال السعودي",UNSPECIFIED:"غير محددة العملة"};
    const makeState=()=>({quantity:0,quantityByCurrency:{YER:0,SAR:0,UNSPECIFIED:0},values:{YER:0,SAR:0,UNSPECIFIED:0},unpricedQuantity:{YER:0,SAR:0,UNSPECIFIED:0}});
    const makeTotals=()=>({
      YER:{incomingQuantity:0,outgoingQuantity:0,incomingValue:0,outgoingValue:0,incomingUnpricedQuantity:0,outgoingUnpricedQuantity:0},
      SAR:{incomingQuantity:0,outgoingQuantity:0,incomingValue:0,outgoingValue:0,incomingUnpricedQuantity:0,outgoingUnpricedQuantity:0},
      UNSPECIFIED:{incomingQuantity:0,outgoingQuantity:0,incomingValue:0,outgoingValue:0,incomingUnpricedQuantity:0,outgoingUnpricedQuantity:0}
    });
    const states=new Map(ids.map(id=>[id,{balances:new Map(),totals:makeTotals(),movements:[]} ]));
    const getItemState=(employeeState,itemId,line,item)=>{
      if(!employeeState.balances.has(itemId)) employeeState.balances.set(itemId,{
        itemId,itemCode:line.itemCode||item.itemCode||itemId,
        itemName:line.itemName||item.itemName||"صنف محذوف",
        unit:line.unit||item.unit||"",...makeState()
      });
      return employeeState.balances.get(itemId);
    };
    const snapshot=()=>{
      const copy=new Map();
      for(const [employeeId,employeeState] of states){
        const items=new Map();
        for(const [itemId,item] of employeeState.balances) items.set(itemId,{
          ...item,quantityByCurrency:{...item.quantityByCurrency},values:{...item.values},unpricedQuantity:{...item.unpricedQuantity}
        });
        copy.set(employeeId,items);
      }
      return copy;
    };
    let opening=fromDate?null:snapshot();
    const employeeName=(id)=>{
      if(employeeMap.has(id))return employeeMap.get(id).employeeName;
      const record=this.getRecord(id,"employees");employeeMap.set(id,record);return record.employeeName;
    };
    for(const entry of docs){
      const d=entry.doc;
      if(fromDate && !opening && d.date>=fromDate) opening=snapshot();
      const inPeriod=(!fromDate || d.date>=fromDate) && (!toDate || d.date<=toDate);
      for(const line of Array.isArray(d.items)?d.items:[]){
        const item=itemMap.get(line.itemId)||{};
        const itemId=String(line.itemId||"");
        const quantity=Math.abs(Number(line.quantity||0));
        const rawValue=line.unitValue!==null && line.unitValue!==undefined && line.unitValue!=="" ? Number(line.unitValue) :
          (item.referenceValue!==null && item.referenceValue!==undefined && item.referenceValue!=="" ? Number(item.referenceValue) : null);
        const currencyText=String(line.currency||item.currency||"UNSPECIFIED").toUpperCase();
        const currency=CURRENCIES.includes(currencyText)?currencyText:"UNSPECIFIED";
        const amountKnown=rawValue!==null && Number.isFinite(rawValue);
        const valueSource=line.valuationSource || (line.unitValue!==null && line.unitValue!==undefined && line.unitValue!==""?"document":amountKnown?"item_reference":"unpriced");
        const impacts=[];
        if(d.docType==="issue" && states.has(String(d.employeeId||""))) impacts.push({employeeId:String(d.employeeId),direction:1,movementType:"صرف عهدة"});
        else if(d.docType==="return" && states.has(String(d.employeeId||""))) impacts.push({employeeId:String(d.employeeId),direction:-1,movementType:"توريد عهدة"});
        else if(d.docType==="disposal" && states.has(String(d.employeeId||""))) impacts.push({employeeId:String(d.employeeId),direction:-1,movementType:"إتلاف عهدة"});
        else if(d.docType==="transfer"){
          if(states.has(String(d.fromEmployeeId||""))) impacts.push({employeeId:String(d.fromEmployeeId),direction:-1,movementType:"نقل عهدة صادر",otherEmployeeId:String(d.toEmployeeId||"")});
          if(states.has(String(d.toEmployeeId||""))) impacts.push({employeeId:String(d.toEmployeeId),direction:1,movementType:"نقل عهدة وارد",otherEmployeeId:String(d.fromEmployeeId||"")});
        }
        for(const impact of impacts){
          const employeeState=states.get(impact.employeeId);
          const state=this.getStatementItemState(employeeState.balances,itemId,line,item,makeState);
          const signedQuantity=impact.direction*quantity;
          const signedValue=amountKnown?signedQuantity*rawValue:null;
          state.quantity+=signedQuantity;
          state.quantityByCurrency[currency]+=signedQuantity;
          if(amountKnown)state.values[currency]+=signedValue;
          else state.unpricedQuantity[currency]+=signedQuantity;
          if(inPeriod){
            const periodTotals=employeeState.totals[currency];
            if(impact.direction>0){
              periodTotals.incomingQuantity+=quantity;
              if(amountKnown)periodTotals.incomingValue+=quantity*rawValue;
              else periodTotals.incomingUnpricedQuantity+=quantity;
            }else{
              periodTotals.outgoingQuantity+=quantity;
              if(amountKnown)periodTotals.outgoingValue+=quantity*rawValue;
              else periodTotals.outgoingUnpricedQuantity+=quantity;
            }
            if(includeMovements){
              let narration=d.notes||"";
              if(d.docType==="transfer"){
                narration=(impact.direction>0?"عليكم مقابل نقل العهدة من ":"لكم مقابل نقل العهدة إلى ")+employeeName(impact.otherEmployeeId)+" - رقم المرجع: "+(d.referenceNo||"—");
              }else if(d.docType==="issue") narration="عليكم مقابل صرف عهدة عينية - رقم المرجع: "+(d.referenceNo||"—");
              else if(d.docType==="return") narration="لكم مقابل توريد عهدة عينية - رقم المرجع: "+(d.referenceNo||"—");
              else if(d.docType==="disposal") narration="لكم مقابل محضر إتلاف عهدة - رقم المرجع: "+(d.referenceNo||"—");
              employeeState.movements.push({
                date:d.date,documentNo:d.documentNo||entry.id.slice(0,14),referenceNo:d.referenceNo||"",narration,
                documentId:entry.id,movementType:impact.movementType,itemId,
                itemCode:state.itemCode,itemName:state.itemName,unit:state.unit,
                direction:impact.direction>0?"in":"out",quantity,signedQuantity,
                unitValue:amountKnown?rawValue:null,currency,currencyLabel:currencyLabels[currency],
                movementValue:signedValue,valueSource,currencyAmountKnown:amountKnown,
                balanceQuantity:state.quantityByCurrency[currency],balanceValue:state.values[currency],
                valueKnown:amountKnown,notes:d.notes||""
              });
            }
          }
        }
      }
    }
    if(!opening)opening=snapshot();
    const summarize=(map,currency)=>{
      const items=[];let quantity=0,totalValue=0,unpricedQuantity=0;
      for(const item of map.values()){
        const qty=Number(item.quantityByCurrency[currency]||0);
        if(qty<=0.000001)continue;
        const value=Number(item.values[currency]||0);
        const unpriced=Math.max(0,Number(item.unpricedQuantity[currency]||0));
        quantity+=qty;totalValue+=value;unpricedQuantity+=unpriced;
        items.push({itemId:item.itemId,itemCode:item.itemCode,itemName:item.itemName,unit:item.unit,
          quantity:qty,value,unitValue:qty>0?value/qty:null,unpricedQuantity:unpriced});
      }
      items.sort((a,b)=>String(a.itemCode).localeCompare(String(b.itemCode),"ar"));
      return {quantity,distinctItems:items.length,totalValue,unpricedQuantity,items};
    };
    return employees.map(employee=>{
      const employeeState=states.get(employee.id);
      const openingItems=opening.get(employee.id)||new Map();
      const pages=CURRENCIES.map(currency=>{
        const openingSummary=summarize(openingItems,currency);
        const closingSummary=summarize(employeeState.balances,currency);
        return {currency,currencyLabel:currencyLabels[currency],opening:openingSummary,
          totals:{...employeeState.totals[currency]},closing:closingSummary,
          movements:includeMovements?employeeState.movements.filter(movement=>movement.currency===currency):[],
          period:{fromDate:fromDate||"",toDate:toDate||""}};
      }).filter(page=>page.opening.quantity>0.000001||page.closing.quantity>0.000001||
        page.movements.length>0||page.opening.items.length>0);
      return {employee:{id:employee.id,employeeNo:employee.employeeNo,employeeName:employee.employeeName,
        department:employee.department||"",jobTitle:employee.jobTitle||""},
        period:{fromDate:fromDate||"",toDate:toDate||""},pages,generatedAt:nowIso()};
    });
  }
  getStatementItemState(balances,itemId,line,item,makeState){
    if(!balances.has(itemId)) balances.set(itemId,{
      itemId,itemCode:line.itemCode||item.itemCode||itemId,
      itemName:line.itemName||item.itemName||"صنف محذوف",
      unit:line.unit||item.unit||"",...makeState()
    });
    return balances.get(itemId);
  }
  async fetch(request){
    if(request.method!=="POST") return this.response({error:"Method not allowed"},405);
    let input; try{input=await request.json();}catch{return this.response({error:"بيانات الطلب غير صالحة."},400);}
    try{
      const actor=this.actor(input), perms=this.permissionsFor(actor);
      const command=String(input.command||"");
      if(command==="purge_preview"){
        if(!actor.isAdmin) fail("مسح بيانات وحدة العهد متاح لمدير النظام فقط.",403);
        return this.response({ok:true,summary:this.purgeSummary()},200);
      }
      if(command==="purge_all"){
        if(!actor.isAdmin) fail("مسح بيانات وحدة العهد متاح لمدير النظام فقط.",403);
        if(cleanText(input.confirmation,80)!=="مسح جميع بيانات العهد") fail("يرجى كتابة عبارة التأكيد «مسح جميع بيانات العهد» كما هي.");
        const reason=cleanText(input.reason,500);
        if(reason.length<3) fail("يرجى إدخال سبب لإعادة تهيئة وحدة العهد لا يقل عن 3 أحرف.");
        const before=this.purgeSummary(),now=nowIso();
        this.ctx.storage.transactionSync(()=>{
          this.sql.exec("DELETE FROM custody_records");
          this.sql.exec("DELETE FROM custody_permissions");
          this.sql.exec("DELETE FROM custody_audit");
          this.sql.exec("DELETE FROM custody_sequences");
          this.sql.exec("UPDATE custody_system_sequence SET last_number=0 WHERE sequence_key='custody'");
          this.audit("SYSTEM_RESET","system","purged",actor,before,
            {records:{employees:0,items:0,documents:0},auditHistory:"cleared",permissions:"reset",annualSequences:"reset",resetAt:now},
            "إعادة تهيئة شاملة لوحدة إدارة العهد: "+reason);
        });
        return this.response({ok:true,message:"تم مسح جميع بيانات وحدة العهد وإعادة ضبط التسلسلات السنوية.",
          deletedRecords:before.totalRecords,deletedAuditEvents:before.auditEvents,deletedPermissionGrants:before.permissionGrants,
          retainedAuditEvents:1,resetAt:now},200);
      }
      if(command==="bootstrap"){
        const employees=this.listRecords("employees"),items=this.listRecords("items"),documents=this.listRecords("documents");
        const summary=this.recordSummary();
        const visibleDocuments=actor.isAdmin||perms.includes("documents.approve")?documents:documents.filter(x=>x.createdBy===actor.key);
        return this.response({ok:true,actor:{key:actor.key,name:actor.name,isAdmin:actor.isAdmin},permissions:perms,summary,
          employees:perms.includes("employees.view")||actor.isAdmin?employees:[],
          items:perms.includes("items.view")||actor.isAdmin?items:[],
          documents:perms.includes("documents.view")||actor.isAdmin?visibleDocuments:[],
          canViewAudit:actor.isAdmin||perms.includes("audit.view"),canManagePermissions:actor.isAdmin,
          permissionCatalog:ALL_PERMISSIONS.map(id=>({id,label:id}))},200);
      }
      if(command==="preview_import" || command==="import"){
        const kind=String(input.entity||"");
        if(!["employees","items"].includes(kind)) fail("نوع قاعدة البيانات غير صالح.");
        this.require(actor,perms,kind+".import");
        const prepared=this.prepareImport(kind,input.records);
        const errors=prepared.errors.slice(0,50);
        if(command==="preview_import"){
          return this.response({ok:true,entity:kind,total:prepared.total,created:prepared.created,updated:prepared.updated,
            errorCount:prepared.errors.length,errors,preview:prepared.records.slice(0,20).map(x=>({row:x.row,key:x.key,action:x.action}))},200);
        }
        if(prepared.errors.length) fail("لا يمكن اعتماد الاستيراد؛ يوجد "+prepared.errors.length+" صف يحتاج إلى تصحيح. ارجع إلى ملف Excel وأعد رفعه.",422);
        let created=0,updated=0;
        const now=nowIso();
        this.ctx.storage.transactionSync(()=>{
          for(const entry of prepared.records){
            if(entry.action==="update"){
              const rows=this.sql.exec("SELECT * FROM custody_records WHERE record_id=? AND entity_type=? AND is_deleted=0",entry.recordId,kind).toArray();
              if(!rows.length) fail("تغير السجل أثناء الاستيراد؛ أعد المعاينة ثم حاول مرة أخرى.",409);
              const before=this.rowToRecord(rows[0]);
              const oldPayload=parseJson(rows[0].payload_json,{});
              const payload=this.mergeImportedPayload(kind,entry,oldPayload);
              this.sql.exec("UPDATE custody_records SET payload_json=?,updated_by=?,updated_by_name=?,updated_at=?,revision=revision+1 WHERE record_id=? AND is_deleted=0",
                JSON.stringify(payload),actor.key,actor.name,now,entry.recordId);
              this.audit(entry.recordId,kind,"imported_updated",actor,before,payload,"استيراد Excel - الصف "+entry.row);
              updated++;
            }else{
              const id=newId(kind==="employees"?"employee":"item");
              const payload=entry.payload;
              this.sql.exec("INSERT INTO custody_records(record_id,entity_type,payload_json,status,is_deleted,created_by,created_by_name,created_at,updated_by,updated_by_name,updated_at,revision) VALUES(?,?,?,'active',0,?,?,?,?,?,?,1)",
                id,kind,JSON.stringify(payload),actor.key,actor.name,now,actor.key,actor.name,now);
              this.audit(id,kind,"imported_created",actor,null,payload,"استيراد Excel - الصف "+entry.row);
              created++;
            }
          }
        });
        return this.response({ok:true,created,updated,total:prepared.total,message:"تم استيراد البيانات وتوثيق كل سجل."},200);
      }
      if(command==="available_items"){
        this.require(actor,perms,"documents.add");
        const employeeId=cleanText(input.employeeId,100);
        if(!employeeId) fail("حدد الموظف لمعرفة الأصناف الموجودة في عهدته.");
        this.getRecord(employeeId,"employees");
        const balances=this.balances();
        const availableItems=this.listAllRecords("items").map(item=>({
          ...item,
          availableQuantity:Number(balances.get(employeeId+"|"+item.id)||0)
        })).filter(item=>item.availableQuantity>0.000001);
        return this.response({ok:true,employeeId,items:availableItems},200);
      }
      if(command==="list"){
        const kind=String(input.entity||"");
        if(!["employees","items","documents"].includes(kind)) fail("نوع القائمة غير صالح.");
        this.require(actor,perms,kind+".view");
        const page=this.listRecordsPage(kind,input,actor,perms);
        return this.response({ok:true,...page},200);
      }
      if(command==="create"){
        const kind=String(input.entity||"");
        if(!["employees","items","documents"].includes(kind)) fail("نوع السجل غير صالح.");
        this.require(actor,perms,kind==="documents"?"documents.add":kind+".add");
        let payload=kind==="employees"?this.cleanEmployee(input.data):kind==="items"?this.cleanItem(input.data):this.cleanDocument(input.data);
        this.assertUnique(kind,payload);
        if(kind==="documents"){
          this.checkBalance(payload);
          const ids=payload.items.map(x=>x.itemId);
          for(const itemId of ids) this.getRecord(itemId,"items");
          if(payload.employeeId)this.getRecord(payload.employeeId,"employees");
          if(payload.fromEmployeeId)this.getRecord(payload.fromEmployeeId,"employees");
          if(payload.toEmployeeId)this.getRecord(payload.toEmployeeId,"employees");
        }
        const id=newId(kind.slice(0,-1)),now=nowIso(),status=kind==="documents"?"draft":"active";
        this.ctx.storage.transactionSync(()=>{
          if(kind==="documents"){
            const year=Number(payload.date.slice(0,4));
            this.sql.exec("INSERT INTO custody_sequences(sequence_year,last_number) VALUES(?,0) ON CONFLICT(sequence_year) DO NOTHING",year);
            const sequence=this.sql.exec("UPDATE custody_sequences SET last_number=last_number+1 WHERE sequence_year=? RETURNING last_number",year).toArray()[0];
            const annualNumber=String(sequence.last_number).padStart(6,"0");
            payload.systemSerial=annualNumber+" - "+String(year);
            payload.documentNo="CUS-"+year+"-"+annualNumber;
          }
          this.sql.exec("INSERT INTO custody_records(record_id,entity_type,payload_json,status,is_deleted,created_by,created_by_name,created_at,updated_by,updated_by_name,updated_at,revision) VALUES(?,?,?,?,0,?,?,?,?,?,?,1)",
            id,kind,JSON.stringify(payload),status,actor.key,actor.name,now,actor.key,actor.name,now);
          this.audit(id,kind,"created",actor,null,payload);
        });
        return this.response({ok:true,record:{...payload,id,entityType:kind,status,createdBy:actor.key,createdByName:actor.name,createdAt:now,updatedBy:actor.key,updatedByName:actor.name,updatedAt:now,revision:1}},201);
      }
      if(command==="update"){
        const id=cleanText(input.id,100),kind=String(input.entity||"");
        if(!["employees","items","documents"].includes(kind)) fail("نوع السجل غير صالح.");
        this.require(actor,perms,kind+".edit");
        if(!id) fail("تعذّر تحديد رقم السند الداخلي. يرجى إغلاق نافذة التعديل وتحديث القائمة ثم فتح السند من جديد.",400);
        const before=this.getRecord(id,kind);
        if(kind==="documents"){
          if(!["draft","returned"].includes(before.status)) fail("لا يمكن تعديل هذا السند في حالته الحالية.",409);
          if(!actor.isAdmin && before.createdBy!==actor.key) fail("لا يمكنك تعديل سند أنشأه مستخدم آخر.",403);
        }
        const payload=kind==="employees"?this.cleanEmployee(input.data):kind==="items"?this.cleanItem(input.data):this.cleanDocument(input.data);
        if(kind==="documents"){
          payload.documentNo=before.documentNo||payload.documentNo||"";
          payload.systemSerial=before.systemSerial||payload.systemSerial||"";
        }
        const submitAfterUpdate=kind==="documents" && input.submitAfterUpdate===true;
        if(submitAfterUpdate && before.status!=="returned") fail("إعادة الإرسال متاحة للسندات المعادة للتعديل فقط.",409);
        if(kind==="documents" && before.status==="returned" && !submitAfterUpdate) payload.returnReason=before.returnReason||"";
        this.assertUnique(kind,payload,id);
        if(kind==="documents"){
          this.checkBalance(payload);
          for(const line of payload.items) this.getRecord(line.itemId,"items");
          if(payload.employeeId)this.getRecord(payload.employeeId,"employees");
          if(payload.fromEmployeeId)this.getRecord(payload.fromEmployeeId,"employees");
          if(payload.toEmployeeId)this.getRecord(payload.toEmployeeId,"employees");
        }
        const now=nowIso();
        this.ctx.storage.transactionSync(()=>{
          const nextStatus=kind==="documents"?(submitAfterUpdate?"submitted":before.status==="returned"?"draft":before.status):before.status;
          if(submitAfterUpdate) payload.returnReason="";
          this.sql.exec("UPDATE custody_records SET payload_json=?,status=?,updated_by=?,updated_by_name=?,updated_at=?,revision=revision+1 WHERE record_id=? AND is_deleted=0",
            JSON.stringify(payload),nextStatus,actor.key,actor.name,now,id);
          this.audit(id,kind,"updated",actor,before,{...payload,status:nextStatus});
          if(submitAfterUpdate) this.audit(id,kind,"submitted",actor,{...before,status:"returned"},{...payload,status:"submitted"},"إعادة إرسال السند بعد التصحيح");
        });
        return this.response({ok:true,record:{...payload,id,entityType:kind,status:submitAfterUpdate?"submitted":before.status==="returned"?"draft":before.status,createdBy:before.createdBy,createdByName:before.createdByName,createdAt:before.createdAt,updatedBy:actor.key,updatedByName:actor.name,updatedAt:now,revision:before.revision+1}},200);
      }
      if(command==="delete_preview"){
        const id=cleanText(input.id,100),kind=String(input.entity||"");
        if(!["employees","items","documents"].includes(kind)) fail("نوع السجل غير صالح للمعاينة.");
        this.require(actor,perms,kind+".delete");
        const before=this.getRecord(id,kind);
        if(kind==="documents" && !actor.isAdmin && (before.createdBy!==actor.key || before.status!=="draft")){
          fail("يرجى طلب حذف هذا السند من مدير النظام؛ حذف المستخدم العادي متاح لمسوداته فقط.",403);
        }
        const linked=actor.isAdmin?this.relatedDocuments(kind,id):[];
        return this.response({ok:true,entity:kind,linkedCount:linked.length,documentCount:linked.length,
          documentNumbers:linked.map(doc=>doc.documentNo||doc.id),deletionOrder:"newest_to_oldest",
          requiresAdmin:!actor.isAdmin&&kind!=="documents"&&this.relatedDocuments(kind,id).length>0},200);
      }
      if(command==="delete"){
        const id=cleanText(input.id,100),kind=String(input.entity||""),reason=cleanText(input.reason,500);
        if(!["employees","items","documents"].includes(kind)) fail("نوع السجل لا يدعم الحذف.",409);
        if(reason.length<3) fail("يرجى إدخال سبب للحذف لا يقل عن 3 أحرف.");
        this.require(actor,perms,kind+".delete");
        const before=this.getRecord(id,kind);
        let linked=[];
        if(kind==="documents" && !actor.isAdmin){
          if(before.createdBy!==actor.key) fail("هذا السند ليس من إنشاء حسابك. يرجى طلب الحذف من مدير النظام.",403);
          if(before.status!=="draft") fail("يرجى طلب الحذف من مدير النظام؛ حذف المستخدم العادي متاح لمسوداته فقط.",403);
        }
        if(actor.isAdmin){
          linked=this.relatedDocuments(kind,id);
        }else if(kind!=="documents"){
          const attached=this.relatedDocuments(kind,id);
          if(attached.length) fail("يرجى طلب الحذف من مدير النظام؛ هذا السجل مرتبط بـ "+attached.length+" سند عهدة.",403);
        }
        const marker=newId("cascade");
        const markerText="[custody-cascade:"+marker+"]";
        const now=nowIso(),deletedDocumentNumbers=[];
        const documentsToDelete=actor.isAdmin?linked:[];
        this.ctx.storage.transactionSync(()=>{
          for(let index=0;index<documentsToDelete.length;index++){
            const doc=documentsToDelete[index];
            const childReason=cleanText(markerText+" "+reason+" | تسلسل الحذف "+(index+1)+"/"+documentsToDelete.length,500);
            this.sql.exec("UPDATE custody_records SET is_deleted=1,deleted_by=?,deleted_by_name=?,deleted_at=?,delete_reason=?,revision=revision+1 WHERE record_id=? AND entity_type='documents' AND is_deleted=0",
              actor.key,actor.name,now,childReason,doc.id);
            this.audit(doc.id,"documents","deleted",actor,doc,null,childReason);
            deletedDocumentNumbers.push(doc.documentNo||doc.id);
          }
          if(kind!=="documents"){
            const parentReason=cleanText(markerText+" "+reason,500);
            this.sql.exec("UPDATE custody_records SET is_deleted=1,deleted_by=?,deleted_by_name=?,deleted_at=?,delete_reason=?,revision=revision+1 WHERE record_id=? AND entity_type=? AND is_deleted=0",
              actor.key,actor.name,now,parentReason,id,kind);
            this.audit(id,kind,"deleted",actor,before,null,parentReason);
          }else if(!actor.isAdmin){
            const ownReason=cleanText(markerText+" "+reason,500);
            this.sql.exec("UPDATE custody_records SET is_deleted=1,deleted_by=?,deleted_by_name=?,deleted_at=?,delete_reason=?,revision=revision+1 WHERE record_id=? AND entity_type='documents' AND is_deleted=0",
              actor.key,actor.name,now,ownReason,id);
            this.audit(id,kind,"deleted",actor,before,null,ownReason);
            deletedDocumentNumbers.push(before.documentNo||id);
          }
        });
        const relatedCount=kind==="documents"?Math.max(0,documentsToDelete.length-1):documentsToDelete.length;
        return this.response({ok:true,message:"تم الحذف بنجاح مع الاحتفاظ بسجل التدقيق.",
          deletedLinkedDocuments:relatedCount,deletedDocuments:actor.isAdmin?documentsToDelete.length:(kind==="documents"?1:0),
          deletedDocumentNumbers,deletionOrder:"newest_to_oldest",cascadeMarker:markerText},200);
      }
      if(command==="restore"){
        if(!actor.isAdmin) fail("استعادة السجلات المحذوفة متاحة لمدير النظام فقط.",403);
        const id=cleanText(input.id,100),kind=String(input.entity||"");
        if(!["employees","items","documents"].includes(kind)) fail("نوع السجل لا يدعم الاستعادة.");
        const before=this.getRecord(id,kind,true);
        if(!before.isDeleted) fail("السجل غير محذوف.");
        const marker=this.cascadeMarker(before.deleteReason);
        const allDeleted=this.sql.exec("SELECT * FROM custody_records WHERE is_deleted=1").toArray().map(row=>this.rowToRecord(row));
        let group=marker?allDeleted.filter(record=>this.cascadeMarker(record.deleteReason)===marker):[before];
        if(!group.some(record=>record.id===id&&record.entityType===kind)) group.push(before);
        for(const record of group){
          if(record.entityType==="employees"||record.entityType==="items") this.assertUnique(record.entityType,record,record.id);
        }
        const docs=group.filter(record=>record.entityType==="documents").sort((a,b)=>this.compareDocumentSequence(a,b));
        const roots=group.filter(record=>record.entityType!=="documents");
        const now=nowIso();
        this.ctx.storage.transactionSync(()=>{
          for(const record of [...docs,...roots]){
            this.sql.exec("UPDATE custody_records SET is_deleted=0,deleted_by=NULL,deleted_by_name=NULL,deleted_at=NULL,delete_reason=NULL,updated_by=?,updated_by_name=?,updated_at=?,revision=revision+1 WHERE record_id=? AND is_deleted=1",
              actor.key,actor.name,now,record.id);
            this.audit(record.id,record.entityType,"restored",actor,record,{...record,isDeleted:false},"استعادة مجموعة حذف متسلسلة");
          }
        });
        return this.response({ok:true,message:"تمت الاستعادة بنجاح.",restoredDocuments:docs.length,restoredRecords:group.length},200);
      }
      if(command==="submit"){
        const id=cleanText(input.id,100);
        this.require(actor,perms,"documents.add");
        const before=this.getRecord(id,"documents");
        if(before.status!=="draft") fail("هذا السند ليس مسودة قابلة للإرسال. السند المعاد يجب تعديله ثم استخدام زر إعادة الإرسال.",409);
        if(!actor.isAdmin && before.createdBy!==actor.key) fail("لا يمكنك إرسال سند أنشأه مستخدم آخر.",403);
        const submittedDoc=this.cleanDocument(before);
        this.checkBalance(submittedDoc);
        const now=nowIso(),payload={...before,returnReason:""};
        this.ctx.storage.transactionSync(()=>{
          this.sql.exec("UPDATE custody_records SET payload_json=?,status='submitted',updated_by=?,updated_by_name=?,updated_at=?,revision=revision+1 WHERE record_id=?",
            JSON.stringify(payload),actor.key,actor.name,now,id);
          this.audit(id,"documents","submitted",actor,before,{...payload,status:"submitted"},"إرسال سند للاعتماد");
        });
        return this.response({ok:true,message:"تم إرسال السند إلى قائمة انتظار الاعتماد."},200);
      }
      if(command==="return_for_correction"){
        const id=cleanText(input.id,100),reason=cleanText(input.reason,500);
        if(reason.length<3) fail("سبب الإرجاع للتعديل إلزامي.");
        this.require(actor,perms,"documents.approve");
        const before=this.getRecord(id,"documents");
        if(before.status!=="submitted" && before.status!=="draft") fail("السند ليس في انتظار الاعتماد.",409);
        const now=nowIso(),payload={...before,returnReason:reason,returnedAt:now,returnedByName:actor.name};
        this.ctx.storage.transactionSync(()=>{
          this.sql.exec("UPDATE custody_records SET payload_json=?,status='returned',updated_by=?,updated_by_name=?,updated_at=?,revision=revision+1 WHERE record_id=?",
            JSON.stringify(payload),actor.key,actor.name,now,id);
          this.audit(id,"documents","returned_for_correction",actor,before,{...payload,status:"returned"},reason);
        });
        return this.response({ok:true,message:"تم إرجاع السند إلى منشئه مع سبب الإرجاع."},200);
      }
      if(command==="bulk_approve"){
        this.require(actor,perms,"documents.approve");
        const ids=Array.isArray(input.ids)?[...new Set(input.ids.map(x=>cleanText(x,100)).filter(Boolean))]:[];
        if(!ids.length || ids.length>500) fail("يمكن اعتماد من 1 إلى 500 سند في العملية الواحدة.");
        const now=nowIso(),approved=[];
        this.ctx.storage.transactionSync(()=>{
          for(const id of ids){
            const before=this.getRecord(id,"documents");
            if(before.status!=="submitted") fail("السند "+(before.documentNo||id)+" لم يرسله منشئه بعد للاعتماد.",409);
            const doc=this.cleanDocument(before);
            this.checkBalance(doc);
            this.sql.exec("UPDATE custody_records SET status='approved',updated_by=?,updated_by_name=?,updated_at=?,revision=revision+1 WHERE record_id=?",
              actor.key,actor.name,now,id);
            this.audit(id,"documents","approved",actor,before,{...before,status:"approved"},"اعتماد جماعي");
            approved.push(id);
          }
        });
        return this.response({ok:true,approved:approved.length,ids:approved,message:"تم اعتماد السندات المحددة."},200);
      }
      if(command==="approve"){
        const id=cleanText(input.id,100);
        this.require(actor,perms,"documents.approve");
        const before=this.getRecord(id,"documents");
        if(before.status!=="submitted") fail("المستند لم يرسله منشئه للاعتماد بعد.",409);
        const doc=this.cleanDocument(before);
        this.checkBalance(doc);
        const now=nowIso();
        this.ctx.storage.transactionSync(()=>{
          this.sql.exec("UPDATE custody_records SET status='approved',updated_by=?,updated_by_name=?,updated_at=?,revision=revision+1 WHERE record_id=?",
            actor.key,actor.name,now,id);
          this.audit(id,"documents","approved",actor,before,{...before,status:"approved"});
        });
        return this.response({ok:true,message:"تم اعتماد المستند وتحديث رصيد العهد."},200);
      }
      if(command==="revoke_approval_for_correction"){
        const id=cleanText(input.id,100),reason=cleanText(input.reason,500);
        if(reason.length<3) fail("سبب إلغاء الاعتماد وإعادة السند للتعديل إلزامي (3 أحرف على الأقل).");
        this.require(actor,perms,"documents.cancel");
        const before=this.getRecord(id,"documents");
        if(before.status!=="approved") fail("يمكن إلغاء الاعتماد للسندات المعتمدة فقط.",409);
        const balancesAfter=this.balances(id),affectedKeys=new Set();
        for(const line of Array.isArray(before.items)?before.items:[]){
          const itemId=String(line.itemId||"");
          if(!itemId)continue;
          if(before.docType==="transfer"){
            if(before.fromEmployeeId)affectedKeys.add(String(before.fromEmployeeId)+"|"+itemId);
            if(before.toEmployeeId)affectedKeys.add(String(before.toEmployeeId)+"|"+itemId);
          }else if(before.employeeId){
            affectedKeys.add(String(before.employeeId)+"|"+itemId);
          }
        }
        for(const key of affectedKeys){
          const quantity=Number(balancesAfter.get(key)||0);
          if(quantity < -0.000001){
            fail("لا يمكن إلغاء الاعتماد لأن حركة لاحقة استخدمت كمية من هذا السند. سوِّ الحركة اللاحقة أولاً ثم أعد المحاولة. الصنف/الموظف: "+key,409);
          }
        }
        const now=nowIso();
        const payload={
          ...before,
          returnReason:reason,
          returnedAt:now,
          returnedByName:actor.name,
          approvalRevokedAt:now,
          approvalRevokedByName:actor.name,
          approvalRevocationReason:reason
        };
        this.ctx.storage.transactionSync(()=>{
          this.sql.exec("UPDATE custody_records SET payload_json=?,status='returned',updated_by=?,updated_by_name=?,updated_at=?,revision=revision+1 WHERE record_id=? AND status='approved' AND is_deleted=0",
            JSON.stringify(payload),actor.key,actor.name,now,id);
          this.audit(id,"documents","approval_revoked_for_correction",actor,before,{...payload,status:"returned"},reason);
        });
        return this.response({ok:true,message:"تم إلغاء اعتماد السند وإعادته للتعديل، وعكس أثره على رصيد العهد."},200);
      }
      if(command==="cancel"){
        const id=cleanText(input.id,100),reason=cleanText(input.reason,500);
        if(!reason) fail("سبب الإلغاء إلزامي.");
        this.require(actor,perms,"documents.cancel");
        const before=this.getRecord(id,"documents");
        if(before.status!=="approved" && before.status!=="draft") fail("المستند ملغى مسبقاً.",409);
        if(before.status==="approved"){
          const balancesAfter=this.balances(id);
          for(const [key,quantity] of balancesAfter.entries()) {
            if(quantity < -0.000001) fail("لا يمكن إلغاء السند لأن كمياته استُخدمت في حركات لاحقة. نفّذ حركة عكسية أو سوِّ الحركات اللاحقة أولاً. الصنف/الموظف: "+key,409);
          }
        }
        const now=nowIso();
        this.ctx.storage.transactionSync(()=>{
          this.sql.exec("UPDATE custody_records SET status='cancelled',updated_by=?,updated_by_name=?,updated_at=?,revision=revision+1 WHERE record_id=?",
            actor.key,actor.name,now,id);
          this.audit(id,"documents","cancelled",actor,before,{...before,status:"cancelled"},reason);
        });
        return this.response({ok:true},200);
      }
      if(command==="audit"){
        this.require(actor,perms,"audit.view");
        const id=cleanText(input.id,100);
        const rows=id
          ? this.sql.exec("SELECT * FROM custody_audit WHERE record_id=? ORDER BY occurred_at DESC LIMIT 200",id).toArray()
          : this.sql.exec("SELECT * FROM custody_audit ORDER BY occurred_at DESC LIMIT 300").toArray();
        return this.response({ok:true,events:rows.map(r=>({id:r.audit_id,recordId:r.record_id,entity:r.entity_type,action:r.action,
          actorKey:r.actor_key,actorName:r.actor_name,at:r.occurred_at,reason:r.reason||"",
          before:parseJson(r.before_json,null),after:parseJson(r.after_json,null)}))},200);
      }
      if(command==="permissions"){
        if(!actor.isAdmin) fail("إدارة صلاحيات وحدة العهد متاحة لمدير النظام فقط.",403);
        const rows=this.sql.exec("SELECT actor_key,actor_name,permissions_json,updated_by,updated_at FROM custody_permissions ORDER BY actor_name").toArray();
        return this.response({ok:true,permissions:rows.map(r=>({actorKey:r.actor_key,actorName:r.actor_name,permissions:parseJson(r.permissions_json,[]),updatedBy:r.updated_by,updatedAt:r.updated_at})),catalog:ALL_PERMISSIONS},200);
      }
      if(command==="set_permissions"){
        if(!actor.isAdmin) fail("إدارة صلاحيات وحدة العهد متاحة لمدير النظام فقط.",403);
        const targetKey=cleanText(input.targetKey,180),targetName=cleanText(input.targetName,120),incoming=Array.isArray(input.permissions)?input.permissions:[];
        if(!/^(i:|f:)[^\s]{1,170}$/.test(targetKey)) fail("معرّف المستخدم المستهدف غير صالح.");
        const cleanSet=new Set(incoming.filter(p=>ALL_PERMISSIONS.includes(p) && p!=="permissions.manage"));
        if (["employees.add","employees.edit","employees.delete"].some(p=>cleanSet.has(p))) cleanSet.add("employees.view");
        if (["items.add","items.edit","items.delete"].some(p=>cleanSet.has(p))) cleanSet.add("items.view");
        if (["documents.add","documents.edit","documents.approve","documents.cancel","documents.delete"].some(p=>cleanSet.has(p))) {
          cleanSet.add("documents.view"); cleanSet.add("employees.view"); cleanSet.add("items.view");
        }
        if (cleanSet.has("documents.add")) cleanSet.add("documents.edit");
        if (cleanSet.has("reports.view")) cleanSet.add("employees.view");
        const clean=[...cleanSet];
        if(clean.length>ALL_PERMISSIONS.length) fail("عدد الصلاحيات غير صالح.");
        const now=nowIso();
        this.ctx.storage.transactionSync(()=>{
          this.sql.exec("INSERT INTO custody_permissions(actor_key,actor_name,permissions_json,updated_by,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(actor_key) DO UPDATE SET actor_name=excluded.actor_name,permissions_json=excluded.permissions_json,updated_by=excluded.updated_by,updated_at=excluded.updated_at",
            targetKey,targetName||targetKey,JSON.stringify(clean),actor.key,now);
          this.audit(targetKey,"permissions","permissions",actor,null,{permissions:clean},"تحديث صلاحيات مستخدم وحدة العهد");
        });
        return this.response({ok:true,permissions:clean},200);
      }
      if(command==="print_header_get"){
        this.require(actor,perms,"reports.view");
        return this.response({ok:true,printHeader:this.getPrintHeader()},200);
      }
      if(command==="print_header_save"){
        if(!actor.isAdmin) fail("تعديل ترويسة الطباعة متاح لمدير النظام فقط.",403);
        const printHeader=this.savePrintHeader(input.printHeader||{},actor);
        return this.response({ok:true,printHeader},200);
      }
      if(command==="employee_statement"){
        this.require(actor,perms,"reports.view");
        const employeeId=cleanText(input.employeeId,100);
        if(!employeeId) fail("حدد الموظف المطلوب إعداد كشف حسابه.");
        const statement=this.employeeStatement(employeeId,cleanText(input.fromDate,10),cleanText(input.toDate,10));
        return this.response({ok:true,statement},200);
      }
      if(command==="employee_statements"){
        this.require(actor,perms,"reports.view");
        const employees=input.allEmployees===true?this.listAllRecords("employees"):[];
        const employeeIds=input.allEmployees===true?employees.map(employee=>employee.id):
          (Array.isArray(input.employeeIds)?input.employeeIds.map(id=>cleanText(id,100)).filter(Boolean):[]);
        if(!employeeIds.length) fail("حدد موظفاً واحداً على الأقل أو اختر جميع الموظفين.");
        const statements=this.employeeStatements(employeeIds,cleanText(input.fromDate,10),cleanText(input.toDate,10),true);
        return this.response({ok:true,statements},200);
      }
      if(command==="employee_balance_summary"){
        this.require(actor,perms,"reports.view");
        const employees=this.listAllRecords("employees");
        const statements=this.employeeStatements(employees.map(employee=>employee.id),"","",false);
        const byId=new Map(statements.map(statement=>[statement.employee.id,statement]));
        const CURRENCIES=["YER","SAR","UNSPECIFIED"];
        const summary=employees.map(employee=>{
          const statement=byId.get(employee.id),currencies={};
          for(const currency of CURRENCIES){
            const page=statement&&statement.pages.find(item=>item.currency===currency);
            const closing=page?page.closing:{quantity:0,totalValue:0,unpricedQuantity:0,distinctItems:0};
            currencies[currency]={quantity:closing.quantity||0,totalValue:closing.totalValue||0,
              unpricedQuantity:closing.unpricedQuantity||0,distinctItems:closing.distinctItems||0};
          }
          return {employee:{id:employee.id,employeeNo:employee.employeeNo,employeeName:employee.employeeName,
            department:employee.department||"",jobTitle:employee.jobTitle||"",employmentStatus:employee.employmentStatus||""},currencies};
        });
        return this.response({ok:true,employees:summary,generatedAt:nowIso()},200);
      }
      if(command==="reports"){
        this.require(actor,perms,"reports.view");
        const counts=this.recordSummary(),balances=this.balances(),outstanding=[];
        for(const [key,quantity] of balances.entries()) if(quantity>0.000001){
          const [employeeId,itemId]=key.split("|");
          outstanding.push({employeeId,itemId,quantity});
        }
        return this.response({ok:true,summary:{employees:counts.employees,items:counts.items,documents:counts.documents,
          approved:counts.approvedDocuments,drafts:counts.draftDocuments,outstandingLines:outstanding.length}},200);
      }
      fail("الأمر غير معروف.",404);
    }catch(error){
      return this.response({error:error.message||"حدث خطأ في مخزن العهد."},error.status||400);
    }
  }
}
