const READ_PERMISSIONS = ["employees.view","items.view","documents.view","reports.view"];
const ALL_PERMISSIONS = [
  ...READ_PERMISSIONS,
  "employees.add","employees.edit","employees.delete",
  "items.add","items.edit","items.delete",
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
  if(typeof value!=="string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;
  const date=new Date(value+"T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===value;
}
function newId(prefix){ return prefix + "-" + crypto.randomUUID(); }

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
    if (["employees.add","employees.edit","employees.delete"].some(p=>granted.has(p))) granted.add("employees.view");
    if (["items.add","items.edit","items.delete"].some(p=>granted.has(p))) granted.add("items.view");
    if (["documents.add","documents.edit","documents.approve","documents.cancel","documents.delete"].some(p=>granted.has(p))) {
      granted.add("documents.view"); granted.add("employees.view"); granted.add("items.view");
    }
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
    if(!rows.length || (!includeDeleted && Number(rows[0].is_deleted)===1)) fail("السجل غير موجود أو غير متاح.",404);
    return this.rowToRecord(rows[0]);
  }
  listRecords(kind,includeDeleted=false){
    const rows=includeDeleted
      ? this.sql.exec("SELECT * FROM custody_records WHERE entity_type = ? ORDER BY created_at DESC LIMIT 1000",kind).toArray()
      : this.sql.exec("SELECT * FROM custody_records WHERE entity_type = ? AND is_deleted = 0 ORDER BY created_at DESC LIMIT 1000",kind).toArray();
    return rows.map(row=>this.rowToRecord(row));
  }
  audit(recordId,kind,action,actor,before,after,reason=""){
    this.sql.exec(
      "INSERT INTO custody_audit(audit_id,record_id,entity_type,action,actor_key,actor_name,occurred_at,reason,before_json,after_json) VALUES(?,?,?,?,?,?,?,?,?,?)",
      newId("audit"),recordId,kind,action,actor.key,actor.name,nowIso(),cleanText(reason,500),
      before==null?null:JSON.stringify(before),after==null?null:JSON.stringify(after)
    );
  }
  cleanEmployee(raw){
    const d=raw && typeof raw==="object"?raw:{};
    const employeeNo=cleanText(d.employeeNo,40), employeeName=cleanText(d.employeeName,180);
    if(!employeeNo || !employeeName) fail("رقم الموظف واسم الموظف مطلوبان.");
    return {employeeNo,employeeName,department:cleanText(d.department,120),jobTitle:cleanText(d.jobTitle,120),
      branch:cleanText(d.branch,120),employmentStatus:cleanText(d.employmentStatus || "على رأس العمل",30),
      hireDate:cleanText(d.hireDate,10),phone:cleanText(d.phone,40),notes:cleanText(d.notes,800)};
  }
  cleanItem(raw){
    const d=raw && typeof raw==="object"?raw:{};
    const itemCode=cleanText(d.itemCode,50), itemName=cleanText(d.itemName,180), unit=cleanText(d.unit,40);
    if(!itemCode || !itemName || !unit) fail("كود الصنف واسم الصنف ووحدة القياس مطلوبة.");
    const value=d.referenceValue==="" || d.referenceValue==null ? null : Number(d.referenceValue);
    if(value!==null && (!Number.isFinite(value) || value<0)) fail("القيمة المرجعية غير صحيحة.");
    const currency=cleanText(d.currency,3).toUpperCase();
    if(currency && !["YER","SAR"].includes(currency)) fail("العملة يجب أن تكون YER أو SAR.");
    return {itemCode,itemName,category:cleanText(d.category,100),unit,referenceValue:value,currency:currency||null,
      requiresSerial:d.requiresSerial===true,description:cleanText(d.description,600),notes:cleanText(d.notes,500)};
  }
  cleanDocument(raw){
    const d=raw && typeof raw==="object"?raw:{};
    const type=String(d.docType||"");
    if(!["issue","return","transfer"].includes(type)) fail("نوع مستند العهد غير صحيح.");
    const date=cleanText(d.date,10);
    if(!isValidCustodyDate(date)) fail("تاريخ المستند غير صحيح.");
    const items=Array.isArray(d.items)?d.items:[];
    if(!items.length || items.length>200) fail("يجب إدخال صنف واحد على الأقل وبحد أقصى 200 صنف.");
    const lines=items.map((line,index)=>{
      const itemId=cleanText(line && line.itemId,80), quantity=Number(line && line.quantity);
      const unitValue=line && line.unitValue!=null && line.unitValue!=="" ? Number(line.unitValue) : null;
      const currency=cleanText(line && line.currency,3).toUpperCase();
      if(!itemId || !Number.isFinite(quantity) || quantity<=0) fail("راجع الصنف والكمية في السطر "+(index+1)+".");
      if(unitValue!==null && (!Number.isFinite(unitValue)||unitValue<0)) fail("قيمة الوحدة غير صحيحة في السطر "+(index+1)+".");
      if(currency && !["YER","SAR"].includes(currency)) fail("عملة السطر يجب أن تكون YER أو SAR.");
      return {itemId,quantity,unitValue,currency:currency||null,serialNo:cleanText(line.serialNo,100),condition:cleanText(line.condition,40),notes:cleanText(line.notes,300)};
    });
    const employeeId=cleanText(d.employeeId,80),fromEmployeeId=cleanText(d.fromEmployeeId,80),toEmployeeId=cleanText(d.toEmployeeId,80);
    if(type==="issue" || type==="return"){
      if(!employeeId) fail("حدد الموظف في المستند.");
    }
    if(type==="transfer" && (!fromEmployeeId || !toEmployeeId || fromEmployeeId===toEmployeeId)) fail("حدد الموظف السابق والجديد بشكل صحيح.");
    return {docType:type,date,employeeId,fromEmployeeId,toEmployeeId,items:lines,notes:cleanText(d.notes,1000),reason:cleanText(d.reason,500)};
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
        else if(d.docType==="return") add(String(d.employeeId||""),id,-qty);
        else if(d.docType==="transfer"){add(String(d.fromEmployeeId||""),id,-qty);add(String(d.toEmployeeId||""),id,qty);}
      }
    }
    return map;
  }
  checkBalance(doc){
    if(doc.docType!=="return" && doc.docType!=="transfer") return;
    const balances=this.balances();
    const employeeId=doc.docType==="return"?doc.employeeId:doc.fromEmployeeId;
    const requested=new Map();
    for(const line of doc.items) requested.set(line.itemId,(requested.get(line.itemId)||0)+line.quantity);
    for(const [itemId,quantity] of requested){
      const current=balances.get(employeeId+"|"+itemId)||0;
      if(quantity>current+0.000001) fail("الكمية المطلوبة أكبر من الرصيد المتاح للصنف "+itemId+". الرصيد الحالي: "+current,409);
    }
  }
  async fetch(request){
    if(request.method!=="POST") return this.response({error:"Method not allowed"},405);
    let input; try{input=await request.json();}catch{return this.response({error:"بيانات الطلب غير صالحة."},400);}
    try{
      const actor=this.actor(input), perms=this.permissionsFor(actor);
      const command=String(input.command||"");
      if(command==="bootstrap"){
        const employees=this.listRecords("employees"),items=this.listRecords("items"),documents=this.listRecords("documents");
        const summary={employees:employees.length,items:items.length,documents:documents.length,
          draftDocuments:documents.filter(x=>x.status==="draft").length,
          approvedDocuments:documents.filter(x=>x.status==="approved").length};
        return this.response({ok:true,actor:{name:actor.name,isAdmin:actor.isAdmin},permissions:perms,summary,
          employees:perms.includes("employees.view")||actor.isAdmin?employees:[],
          items:perms.includes("items.view")||actor.isAdmin?items:[],
          documents:perms.includes("documents.view")||actor.isAdmin?documents:[],
          canViewAudit:actor.isAdmin||perms.includes("audit.view"),canManagePermissions:actor.isAdmin,
          permissionCatalog:ALL_PERMISSIONS.map(id=>({id,label:id}))},200);
      }
      if(command==="list"){
        const kind=String(input.entity||"");
        if(!["employees","items","documents"].includes(kind)) fail("نوع القائمة غير صالح.");
        this.require(actor,perms,kind+".view");
        const includeDeleted=input.includeDeleted===true && actor.isAdmin;
        return this.response({ok:true,records:this.listRecords(kind,includeDeleted)},200);
      }
      if(command==="create"){
        const kind=String(input.entity||"");
        if(!["employees","items","documents"].includes(kind)) fail("نوع السجل غير صالح.");
        this.require(actor,perms,kind==="documents"?"documents.add":kind+".add");
        let payload=kind==="employees"?this.cleanEmployee(input.data):kind==="items"?this.cleanItem(input.data):this.cleanDocument(input.data);
        this.assertUnique(kind,payload);
        if(kind==="documents"){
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
            payload.documentNo="CUS-"+year+"-"+String(sequence.last_number).padStart(6,"0");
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
        const before=this.getRecord(id,kind);
        if(kind==="documents" && before.status!=="draft") fail("لا يمكن تعديل مستند معتمد أو ملغى؛ استخدم إجراء التصحيح المعتمد.",409);
        const payload=kind==="employees"?this.cleanEmployee(input.data):kind==="items"?this.cleanItem(input.data):this.cleanDocument(input.data);
        this.assertUnique(kind,payload,id);
        if(kind==="documents"){
          for(const line of payload.items) this.getRecord(line.itemId,"items");
          if(payload.employeeId)this.getRecord(payload.employeeId,"employees");
          if(payload.fromEmployeeId)this.getRecord(payload.fromEmployeeId,"employees");
          if(payload.toEmployeeId)this.getRecord(payload.toEmployeeId,"employees");
        }
        const now=nowIso();
        this.ctx.storage.transactionSync(()=>{
          this.sql.exec("UPDATE custody_records SET payload_json=?,updated_by=?,updated_by_name=?,updated_at=?,revision=revision+1 WHERE record_id=? AND is_deleted=0",
            JSON.stringify(payload),actor.key,actor.name,now,id);
          this.audit(id,kind,"updated",actor,before,payload);
        });
        return this.response({ok:true,record:{...payload,id,entityType:kind,status:before.status,createdBy:before.createdBy,createdByName:before.createdByName,createdAt:before.createdAt,updatedBy:actor.key,updatedByName:actor.name,updatedAt:now,revision:before.revision+1}},200);
      }
      if(command==="delete"){
        const id=cleanText(input.id,100),kind=String(input.entity||""),reason=cleanText(input.reason,500);
        if(!["employees","items","documents"].includes(kind)) fail("نوع السجل لا يدعم الحذف.",409);
        if(!reason) fail("سبب الحذف إلزامي.");
        this.require(actor,perms,kind+".delete");
        const before=this.getRecord(id,kind);
        if(kind==="documents" && before.status!=="draft") fail("لا يمكن حذف سند معتمد أو ملغى؛ استخدم الإلغاء الموثق.",409);
        if(kind==="employees" || kind==="items"){
          const linked=this.sql.exec("SELECT payload_json FROM custody_records WHERE entity_type='documents'").toArray().some(row=>{
            const doc=parseJson(row.payload_json,{});
            if(kind==="employees") return doc.employeeId===id || doc.fromEmployeeId===id || doc.toEmployeeId===id;
            return Array.isArray(doc.items) && doc.items.some(line=>line.itemId===id);
          });
          if(linked) fail("لا يمكن حذف سجل مرتبط بحركات عهد سابقة. احتفظ به لتاريخ المراجعة واستخدم حالة غير نشط عند الحاجة.",409);
        }
        const now=nowIso();
        this.ctx.storage.transactionSync(()=>{
          this.sql.exec("UPDATE custody_records SET is_deleted=1,deleted_by=?,deleted_by_name=?,deleted_at=?,delete_reason=?,revision=revision+1 WHERE record_id=?",
            actor.key,actor.name,now,reason,id);
          this.audit(id,kind,"deleted",actor,before,null,reason);
        });
        return this.response({ok:true,message:"تم حذف السجل من القوائم التشغيلية مع الاحتفاظ به وسجل تدقيقه."},200);
      }
      if(command==="restore"){
        if(!actor.isAdmin) fail("استعادة السجلات المحذوفة متاحة لمدير النظام فقط.",403);
        const id=cleanText(input.id,100),kind=String(input.entity||"");
        if(!["employees","items","documents"].includes(kind)) fail("نوع السجل لا يدعم الاستعادة.");
        const before=this.getRecord(id,kind,true); if(!before.isDeleted) fail("السجل غير محذوف.");
        if(kind==="employees" || kind==="items") this.assertUnique(kind,before,id);
        if(kind==="documents" && before.status!=="draft") fail("لا يمكن استعادة مستند معتمد أو ملغى.");
        const now=nowIso();
        this.ctx.storage.transactionSync(()=>{
          this.sql.exec("UPDATE custody_records SET is_deleted=0,deleted_by=NULL,deleted_by_name=NULL,deleted_at=NULL,delete_reason=NULL,updated_by=?,updated_by_name=?,updated_at=?,revision=revision+1 WHERE record_id=?",
            actor.key,actor.name,now,id);
          this.audit(id,kind,"restored",actor,before,{...before,isDeleted:false});
        });
        return this.response({ok:true},200);
      }
      if(command==="approve"){
        const id=cleanText(input.id,100);
        this.require(actor,perms,"documents.approve");
        const before=this.getRecord(id,"documents");
        if(before.status!=="draft") fail("المستند ليس مسودة.",409);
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
      if(command==="reports"){
        this.require(actor,perms,"reports.view");
        const employees=this.listRecords("employees"),items=this.listRecords("items"),documents=this.listRecords("documents");
        const approved=documents.filter(x=>x.status==="approved"),drafts=documents.filter(x=>x.status==="draft");
        const balances=this.balances(),outstanding=[];
        for(const [key,quantity] of balances.entries()) if(quantity>0.000001){
          const [employeeId,itemId]=key.split("|");
          outstanding.push({employeeId,itemId,quantity});
        }
        return this.response({ok:true,summary:{employees:employees.length,items:items.length,documents:documents.length,
          approved:approved.length,drafts:drafts.length,outstandingLines:outstanding.length}},200);
      }
      fail("الأمر غير معروف.",404);
    }catch(error){
      return this.response({error:error.message||"حدث خطأ في مخزن العهد."},error.status||400);
    }
  }
}
