import argon2 from "argon2";
import Decimal from "decimal.js";
import ExcelJS from "exceljs";
import {Temporal} from "@js-temporal/polyfill";
import {pool,withTransaction} from "./db.js";
import {calculateOvertimeSegments,localDateTimeToInstant,summarizeSegments} from "./domain/calculation.js";
import {isEditableBatch,transitionBatch} from "./domain/workflow.js";

const ROLES=["department_head","admin_affairs","auditor","system_admin"];
const err=message=>({error:{message}});
const txt=(v,label,max=500)=>{const s=String(v??"").trim();if(!s)throw new Error(label+" مطلوب.");if(s.length>max)throw new Error(label+" أطول من الحد المسموح.");return s;};
const date=(v,label)=>{try{const s=String(v);if(Temporal.PlainDate.from(s).toString()!==s)throw 0;return s;}catch{throw new Error(label+" غير صالح.");}};
const fail=(reply,e)=>reply.code(Number(e.statusCode||e.status)||400).send({error:{message:e.message||"تعذر إكمال العملية.",...(e.conflict?{conflict:e.conflict}:{})}});
function auth(app,roles=[]){return async(req,reply)=>{const token=String(req.headers["x-overtime-session"]||"");if(!token)return reply.code(401).send(err("سجّل الدخول أولاً."));let claims;try{claims=app.jwt.verify(token);}catch{return reply.code(401).send(err("انتهت جلسة الدخول."));}const r=await pool.query("SELECT user_id,company_id,department_id,username,full_name,role,is_active FROM users WHERE user_id=$1",[claims.sub]);const a=r.rows[0];if(!a||!a.is_active)return reply.code(401).send(err("الحساب غير نشط."));if(roles.length&&!roles.includes(a.role))return reply.code(403).send(err("ليس لديك صلاحية لتنفيذ هذا الإجراء."));req.actor=a;};}
async function audit(db,a,d){await db.query("INSERT INTO approval_logs(company_id,batch_id,shift_id,actor_id,actor_role,action,old_value,new_value,reason,request_ip) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10)",[a.company_id,d.batch||null,d.shift||null,a.user_id,a.role,d.action,d.old?JSON.stringify(d.old):null,d.next?JSON.stringify(d.next):null,d.reason||null,d.ip||null]);}
async function getBatch(db,id,company,lock=false){const r=await db.query("SELECT b.*,d.name AS department_name,c.name AS company_name,c.time_zone,c.default_currency FROM overtime_batches b JOIN departments d ON d.department_id=b.department_id JOIN companies c ON c.company_id=b.company_id WHERE b.batch_id=$1 AND b.company_id=$2"+(lock?" FOR UPDATE OF b":""),[id,company]);return r.rows[0]||null;}
async function policies(company,through){const r=await pool.query("SELECT settings_id,effective_from,regular_multiplier,friday_multiplier,holiday_multiplier,max_shift_hours,require_preapproval FROM overtime_settings WHERE company_id=$1 AND effective_from<=$2 ORDER BY effective_from",[company,through]);return r.rows;}
function policyAt(rows,day){let found=null;for(const p of rows)if(String(p.effective_from).slice(0,10)<=day)found=p;return found;}
async function getHolidays(company,from,to){const r=await pool.query("SELECT holiday_id,name,start_date,end_date,department_id FROM holidays WHERE company_id=$1 AND is_active=TRUE AND start_date<=$3 AND end_date>=$2",[company,from,to]);return r.rows;}
function endDate(instant,zone){return Temporal.Instant.from(instant).subtract({nanoseconds:1}).toZonedDateTimeISO(zone).toPlainDate().toString();}
async function insertSegments(db,id,segments){for(const s of segments)await db.query("INSERT INTO overtime_segments(shift_id,settings_id,work_date,started_at,ended_at,raw_hours,day_type,multiplier_snapshot,equivalent_hours,hourly_rate_snapshot,overtime_amount,currency_code,override_reason,override_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)",[id,s.settingsVersionId,s.workDate,s.startAt,s.endAt,s.rawHours,s.dayType,s.multiplierSnapshot,s.equivalentHours,s.hourlyRateSnapshot,s.overtimeAmount,s.currencyCode,s.overrideReason,s.overrideBy]);}
function conflict(row){const e=new Error("قد تم صرف أو تسجيل أيام الإضافي لهذا الموظف في هذه الفترة مسبقاً");e.statusCode=409;e.conflict=row?{employee:row.full_name,batchNo:String(row.batch_no),start:row.started_at,end:row.ended_at}:null;return e;}

async function enforceLimits(db,employeeId,startAt,endAt,timeZone,settings,segments,excludeShiftId=null){
  const periods=(day)=>{
    const date=Temporal.PlainDate.from(day);
    const weekStart=date.subtract({days:date.dayOfWeek-1});
    const monthStart=date.with({day:1});
    const monthEnd=monthStart.add({months:1}).subtract({days:1});
    return {week:weekStart.toString(),weekEnd:weekStart.add({days:6}).toString(),month:monthStart.toString(),monthEnd:monthEnd.toString()};
  };
  const periodRows=segments.map(x=>({segment:x,period:periods(x.workDate)}));
  const from=periodRows.reduce((v,x)=>x.period.week<v?x.period.week:v,periodRows[0].period.week);
  const to=periodRows.reduce((v,x)=>{const end=x.period.monthEnd>x.period.weekEnd?x.period.monthEnd:x.period.weekEnd;return end>v?end:v;},periodRows[0].period.monthEnd>periodRows[0].period.weekEnd?periodRows[0].period.monthEnd:periodRows[0].period.weekEnd);
  const existing=await db.query(
    "SELECT g.work_date::text AS work_date,SUM(g.raw_hours)::numeric(12,4)::text AS hours "+
    "FROM overtime_segments g JOIN overtime_shifts s ON s.shift_id=g.shift_id "+
    "JOIN overtime_batches b ON b.batch_id=s.batch_id "+
    "WHERE s.employee_id=$1 AND b.status<>'rejected' AND g.work_date BETWEEN $2 AND $3 "+
    "GROUP BY g.work_date",
    [employeeId,from,to,excludeShiftId]
  );
  const daily=new Map(),weekly=new Map(),monthly=new Map();
  const add=(map,key,value)=>map.set(key,(map.get(key)||new Decimal(0)).plus(value));
  for(const row of existing.rows){
    const day=String(row.work_date).slice(0,10),p=periods(day),hours=new Decimal(row.hours);
    add(daily,day,hours);add(weekly,p.week,hours);add(monthly,p.month,hours);
  }
  const newDaily=new Map(),newWeekly=new Map(),newMonthly=new Map();
  for(const item of periodRows){
    const raw=new Decimal(item.segment.rawHours),p=item.period;
    add(newDaily,item.segment.workDate,raw);add(newWeekly,p.week,raw);add(newMonthly,p.month,raw);
  }
  for(const item of periodRows){
    const seg=item.segment,p=item.period,policy=policyAt(settings,seg.workDate);
    if(policy.max_daily_hours!==null&&policy.max_daily_hours!==undefined&&
       (daily.get(seg.workDate)||new Decimal(0)).plus(newDaily.get(seg.workDate)||0).greaterThan(policy.max_daily_hours)){
      throw new Error("تتجاوز هذه الوردية الحد اليومي للساعات بتاريخ "+seg.workDate+".");
    }
    if(policy.max_weekly_hours!==null&&policy.max_weekly_hours!==undefined&&
       (weekly.get(p.week)||new Decimal(0)).plus(newWeekly.get(p.week)||0).greaterThan(policy.max_weekly_hours)){
      throw new Error("تتجاوز هذه الوردية الحد الأسبوعي للساعات للأسبوع الذي يبدأ "+p.week+".");
    }
    if(policy.max_monthly_hours!==null&&policy.max_monthly_hours!==undefined&&
       (monthly.get(p.month)||new Decimal(0)).plus(newMonthly.get(p.month)||0).greaterThan(policy.max_monthly_hours)){
      throw new Error("تتجاوز هذه الوردية الحد الشهري للساعات لشهر "+p.month+".");
    }
  }
  const minRest=Math.max(...periodRows.map(x=>Number(policyAt(settings,x.segment.workDate)?.min_rest_hours||0)));
  if(minRest>0){
    const [previous,next]=await Promise.all([
      db.query("SELECT s.ended_at FROM overtime_shifts s JOIN overtime_batches b ON b.batch_id=s.batch_id WHERE s.employee_id=$1 AND b.status<>'rejected' AND s.voided_at IS NULL AND ($3::uuid IS NULL OR s.shift_id<>$3) AND s.ended_at<=$2 ORDER BY s.ended_at DESC LIMIT 1",[employeeId,startAt,excludeShiftId]),
      db.query("SELECT s.started_at FROM overtime_shifts s JOIN overtime_batches b ON b.batch_id=s.batch_id WHERE s.employee_id=$1 AND b.status<>'rejected' AND s.voided_at IS NULL AND ($3::uuid IS NULL OR s.shift_id<>$3) AND s.started_at>=$2 ORDER BY s.started_at LIMIT 1",[employeeId,endAt,excludeShiftId])
    ]);
    const start=Temporal.Instant.from(startAt),end=Temporal.Instant.from(endAt);
    if(previous.rowCount){
      const gap=Number(start.epochNanoseconds-Temporal.Instant.from(previous.rows[0].ended_at).epochNanoseconds)/3600000000000;
      if(gap<minRest)throw new Error("الفاصل بين هذه الوردية والوردية السابقة أقل من الحد الأدنى للراحة ("+minRest+" ساعة).");
    }
    if(next.rowCount){
      const gap=Number(Temporal.Instant.from(next.rows[0].started_at).epochNanoseconds-end.epochNanoseconds)/3600000000000;
      if(gap<minRest)throw new Error("الفاصل بين هذه الوردية والوردية التالية أقل من الحد الأدنى للراحة ("+minRest+" ساعة).");
    }
  }
}

export async function registerRoutes(app){
 const admin=auth(app,["system_admin"]),head=auth(app,["department_head"]),adminAffairs=auth(app,["admin_affairs"]),auditor=auth(app,["auditor"]);
 app.post("/v1/auth/login",{config:{rateLimit:{max:8,timeWindow:"1 minute"}}},async(req,reply)=>{const username=String(req.body?.username||"").trim().toLowerCase(),password=String(req.body?.password||"");if(!username||!password)return reply.code(400).send(err("اسم المستخدم وكلمة المرور مطلوبان."));const r=await pool.query("SELECT user_id,username,full_name,password_hash,role,department_id,is_active FROM users WHERE username=$1",[username]);const u=r.rows[0];if(!u||!u.is_active||!(await argon2.verify(u.password_hash,password).catch(()=>false)))return reply.code(401).send(err("اسم المستخدم أو كلمة المرور غير صحيحة."));return {token:app.jwt.sign({sub:u.user_id},{expiresIn:"12h"}),expiresIn:43200,user:{user_id:u.user_id,username:u.username,full_name:u.full_name,role:u.role,department_id:u.department_id}};});
 app.get("/v1/auth/me",{preHandler:auth(app)},async req=>({user:{user_id:req.actor.user_id,username:req.actor.username,full_name:req.actor.full_name,role:req.actor.role,department_id:req.actor.department_id}}));
 app.get("/v1/company",{preHandler:auth(app)},async req=>{const r=await pool.query("SELECT company_id,code,name,time_zone,default_currency FROM companies WHERE company_id=$1",[req.actor.company_id]);return {company:r.rows[0]||null};});

 app.get("/v1/departments",{preHandler:auth(app)},async req=>{const p=[req.actor.company_id];let w="company_id=$1";if(req.actor.role==="department_head"){p.push(req.actor.department_id);w+=" AND department_id=$2";}const r=await pool.query("SELECT department_id,code,name,is_active FROM departments WHERE "+w+" ORDER BY name",p);return {departments:r.rows};});
 app.post("/v1/departments",{preHandler:admin},async(req,reply)=>{try{const r=await pool.query("INSERT INTO departments(company_id,code,name) VALUES($1,$2,$3) RETURNING department_id,code,name,is_active",[req.actor.company_id,txt(req.body?.code,"رمز القسم",30).toUpperCase(),txt(req.body?.name,"اسم القسم",160)]);return reply.code(201).send({department:r.rows[0]});}catch(e){return fail(reply,e);}});

 app.get("/v1/employees",{preHandler:auth(app)},async(req,reply)=>{const dept=req.query?.departmentId||req.actor.department_id;if(req.actor.role==="department_head"&&dept!==req.actor.department_id)return reply.code(403).send(err("رئيس القسم لا يمكنه عرض موظفي قسم آخر."));const p=[req.actor.company_id];let w="e.company_id=$1";if(dept){p.push(dept);w+=" AND e.department_id=$2";}const r=await pool.query("SELECT e.employee_id,e.employee_no,e.full_name,e.job_title,e.department_id,e.hourly_rate::text,e.currency_code,e.is_active,e.cost_center_code,d.name AS department_name FROM employees e JOIN departments d ON d.department_id=e.department_id WHERE "+w+" ORDER BY e.full_name",p);return {employees:r.rows};});
 app.post("/v1/employees",{preHandler:admin},async(req,reply)=>{try{const rate=String(req.body?.hourlyRate??"");if(!/^\d+(?:\.\d{1,4})?$/.test(rate))throw new Error("أجر الساعة غير صالح.");const x=await withTransaction(async db=>{const r=await db.query("INSERT INTO employees(company_id,department_id,employee_no,full_name,job_title,cost_center_code,hourly_rate,currency_code) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING employee_id,employee_no,full_name,department_id,hourly_rate::text,currency_code,is_active",[req.actor.company_id,txt(req.body?.departmentId,"القسم",80),txt(req.body?.employeeNo,"الرقم الوظيفي",40),txt(req.body?.fullName,"اسم الموظف",160),String(req.body?.jobTitle||"").trim().slice(0,120),String(req.body?.costCenterCode||"").trim().slice(0,80)||null,rate,String(req.body?.currency||"YER").toUpperCase()]);await db.query("INSERT INTO employee_department_history(employee_id,company_id,department_id,valid_from,changed_by) VALUES($1,$2,$3,CURRENT_DATE,$4)",[r.rows[0].employee_id,req.actor.company_id,r.rows[0].department_id,req.actor.user_id]);await audit(db,req.actor,{action:"employee_created",next:r.rows[0],ip:req.ip});return r.rows[0];});return reply.code(201).send({employee:x});}catch(e){return fail(reply,e);}});
 app.put("/v1/employees/:id",{preHandler:admin},async(req,reply)=>{try{const x=await withTransaction(async db=>{const oldR=await db.query("SELECT * FROM employees WHERE employee_id=$1 AND company_id=$2 FOR UPDATE",[req.params.id,req.actor.company_id]);if(!oldR.rowCount)throw new Error("الموظف غير موجود.");const old=oldR.rows[0],dept=req.body?.departmentId||old.department_id,eff=date(req.body?.effectiveFrom||new Date().toISOString().slice(0,10),"تاريخ السريان"),rate=String(req.body?.hourlyRate??old.hourly_rate);if(!/^\d+(?:\.\d{1,4})?$/.test(rate))throw new Error("أجر الساعة غير صالح.");if(dept!==old.department_id){await db.query("UPDATE employee_department_history SET valid_to=$1 WHERE employee_id=$2 AND valid_to IS NULL",[Temporal.PlainDate.from(eff).subtract({days:1}).toString(),old.employee_id]);await db.query("INSERT INTO employee_department_history(employee_id,company_id,department_id,valid_from,changed_by) VALUES($1,$2,$3,$4,$5)",[old.employee_id,req.actor.company_id,dept,eff,req.actor.user_id]);}const r=await db.query("UPDATE employees SET department_id=$1,full_name=$2,job_title=$3,cost_center_code=$4,hourly_rate=$5,is_active=$6,updated_at=now() WHERE employee_id=$7 RETURNING employee_id,employee_no,full_name,department_id,hourly_rate::text,currency_code,is_active",[dept,txt(req.body?.fullName??old.full_name,"اسم الموظف",160),String(req.body?.jobTitle??old.job_title??"").trim().slice(0,120),String(req.body?.costCenterCode??old.cost_center_code??"").trim().slice(0,80)||null,rate,req.body?.isActive===undefined?old.is_active:Boolean(req.body.isActive),old.employee_id]);await audit(db,req.actor,{action:"employee_updated",old,next:r.rows[0],ip:req.ip});return r.rows[0];});return {employee:x};}catch(e){return fail(reply,e);}});

 app.get("/v1/users",{preHandler:admin},async req=>{const r=await pool.query("SELECT user_id,username,full_name,role,department_id,is_active,created_at FROM users WHERE company_id=$1 ORDER BY full_name",[req.actor.company_id]);return {users:r.rows};});
 app.post("/v1/users",{preHandler:admin},async(req,reply)=>{try{const username=txt(req.body?.username,"اسم المستخدم",64).toLowerCase(),fullName=txt(req.body?.fullName,"الاسم",160),password=String(req.body?.password||""),role=String(req.body?.role||""),dept=req.body?.departmentId||null;if(password.length<12)throw new Error("كلمة المرور يجب ألا تقل عن 12 حرفاً.");if(!ROLES.includes(role))throw new Error("الدور المحدد غير صالح.");if(role==="department_head"&&!dept)throw new Error("يجب تحديد قسم لرئيس القسم.");if(role!=="department_head"&&dept)throw new Error("القسم يحدد فقط لرئيس القسم.");const hash=await argon2.hash(password,{type:argon2.argon2id});const r=await pool.query("INSERT INTO users(company_id,department_id,username,full_name,password_hash,role) VALUES($1,$2,$3,$4,$5,$6) RETURNING user_id,username,full_name,role,department_id,is_active",[req.actor.company_id,dept,username,fullName,hash,role]);await pool.query("INSERT INTO approval_logs(company_id,actor_id,actor_role,action,new_value,request_ip) VALUES($1,$2,$3,'user_created',$4::jsonb,$5)",[req.actor.company_id,req.actor.user_id,req.actor.role,JSON.stringify(r.rows[0]),req.ip]);return reply.code(201).send({user:r.rows[0]});}catch(e){return fail(reply,e);}});
 app.put("/v1/users/:id",{preHandler:admin},async(req,reply)=>{try{const r=await pool.query("UPDATE users SET is_active=$1,updated_at=now() WHERE user_id=$2 AND company_id=$3 RETURNING user_id,username,full_name,role,department_id,is_active",[Boolean(req.body?.isActive),req.params.id,req.actor.company_id]);if(!r.rowCount)throw new Error("المستخدم غير موجود.");return {user:r.rows[0]};}catch(e){return fail(reply,e);}});

 app.get("/v1/settings",{preHandler:admin},async req=>{const r=await pool.query("SELECT settings_id,version_no,effective_from,regular_multiplier::text,friday_multiplier::text,holiday_multiplier::text,max_daily_hours::text,max_weekly_hours::text,max_monthly_hours::text,max_shift_hours::text,min_rest_hours::text,require_preapproval,reason,created_at FROM overtime_settings WHERE company_id=$1 ORDER BY effective_from DESC",[req.actor.company_id]);return {settings:r.rows};});
 app.post("/v1/settings",{preHandler:admin},async(req,reply)=>{try{const eff=date(req.body?.effectiveFrom,"تاريخ السريان"),factors=["regularMultiplier","fridayMultiplier","holidayMultiplier"].map(k=>String(req.body?.[k]??""));if(factors.some(v=>!/^([1-4](?:\.\d{1,2})?|5(?:\.0{1,2})?)$/.test(v)||Number(v)<1||Number(v)>5))throw new Error("كل معامل يجب أن يكون بين 1.0 و5.0.");const reason=txt(req.body?.reason,"سبب تعديل السياسة",500);const saved=await withTransaction(async db=>{await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[req.actor.company_id]);const latest=await db.query("SELECT COALESCE(MAX(effective_from),'1900-01-01'::date)::text AS d FROM overtime_settings WHERE company_id=$1",[req.actor.company_id]);if(eff<=String(latest.rows[0].d).slice(0,10))throw new Error("تاريخ السريان يجب أن يكون بعد آخر إصدار؛ الإصدارات السابقة لا تعدّل.");const v=await db.query("SELECT COALESCE(MAX(version_no),0)+1 AS n FROM overtime_settings WHERE company_id=$1",[req.actor.company_id]);const r=await db.query("INSERT INTO overtime_settings(company_id,version_no,effective_from,regular_multiplier,friday_multiplier,holiday_multiplier,max_daily_hours,max_weekly_hours,max_monthly_hours,max_shift_hours,min_rest_hours,require_preapproval,reason,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING settings_id,version_no,effective_from,regular_multiplier::text,friday_multiplier::text,holiday_multiplier::text",[req.actor.company_id,v.rows[0].n,eff,...factors,req.body?.maxDailyHours||null,req.body?.maxWeeklyHours||null,req.body?.maxMonthlyHours||null,req.body?.maxShiftHours||12,req.body?.minRestHours||0,Boolean(req.body?.requirePreapproval),reason,req.actor.user_id]);await audit(db,req.actor,{action:"policy_version_created",next:r.rows[0],reason,ip:req.ip});return r.rows[0];});return reply.code(201).send({settings:saved});}catch(e){return fail(reply,e);}});

 app.get("/v1/holidays",{preHandler:auth(app)},async req=>{const r=await pool.query("SELECT holiday_id,name,start_date,end_date,department_id,is_active,notes FROM holidays WHERE company_id=$1 ORDER BY start_date DESC",[req.actor.company_id]);return {holidays:r.rows};});
 app.post("/v1/holidays",{preHandler:admin},async(req,reply)=>{try{const name=txt(req.body?.name,"اسم العطلة",160),from=date(req.body?.startDate,"بداية العطلة"),to=date(req.body?.endDate,"نهاية العطلة");if(to<from)throw new Error("نهاية العطلة تسبق بدايتها.");const r=await pool.query("INSERT INTO holidays(company_id,department_id,name,start_date,end_date,notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING holiday_id,name,start_date,end_date,department_id,is_active,notes",[req.actor.company_id,req.body?.departmentId||null,name,from,to,String(req.body?.notes||"").trim().slice(0,500),req.actor.user_id]);await pool.query("INSERT INTO approval_logs(company_id,actor_id,actor_role,action,new_value,request_ip) VALUES($1,$2,$3,'holiday_created',$4::jsonb,$5)",[req.actor.company_id,req.actor.user_id,req.actor.role,JSON.stringify(r.rows[0]),req.ip]);return reply.code(201).send({holiday:r.rows[0]});}catch(e){return fail(reply,e);}});

 app.get("/v1/batches",{preHandler:auth(app)},async req=>{const p=[req.actor.company_id];let w="b.company_id=$1";if(req.actor.role==="department_head"){p.push(req.actor.department_id);w+=" AND b.department_id=$2";}const r=await pool.query("SELECT b.batch_id,b.batch_no,b.period_type,b.from_date,b.to_date,b.status,b.created_at,d.name AS department_name,(SELECT COUNT(*)::int FROM overtime_shifts s WHERE s.batch_id=b.batch_id AND s.voided_at IS NULL) AS shift_count,COALESCE((SELECT SUM(g.overtime_amount) FROM overtime_segments g JOIN overtime_shifts s ON s.shift_id=g.shift_id WHERE s.batch_id=b.batch_id),0)::numeric(14,2)::text AS total_amount FROM overtime_batches b JOIN departments d ON d.department_id=b.department_id WHERE "+w+" ORDER BY b.created_at DESC LIMIT 250",p);return {batches:r.rows};});
 app.post("/v1/batches",{preHandler:head},async(req,reply)=>{try{const kind=String(req.body?.periodType||"");if(!["daily","weekly","monthly","custom"].includes(kind))throw new Error("نوع الفترة غير صالح.");const from=date(req.body?.fromDate,"من تاريخ"),to=date(req.body?.toDate,"إلى تاريخ");if(to<from)throw new Error("نهاية الفترة تسبق بدايتها.");if(kind==="daily"&&from!==to)throw new Error("الفترة اليومية يجب أن تكون يوماً واحداً.");if(kind==="weekly"&&Temporal.PlainDate.from(from).until(Temporal.PlainDate.from(to)).days>6)throw new Error("الفترة الأسبوعية لا تتجاوز سبعة أيام.");if(kind==="monthly"&&from.slice(0,7)!==to.slice(0,7))throw new Error("الفترة الشهرية يجب أن تقع داخل شهر واحد.");const r=await pool.query("INSERT INTO overtime_batches(company_id,department_id,period_type,from_date,to_date,purpose,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING batch_id,batch_no,period_type,from_date,to_date,status",[req.actor.company_id,req.actor.department_id,kind,from,to,String(req.body?.purpose||"").trim().slice(0,1000)||null,req.actor.user_id]);return reply.code(201).send({batch:r.rows[0]});}catch(e){return fail(reply,e);}});
 app.get("/v1/batches/:id/shifts",{preHandler:auth(app)},async(req,reply)=>{const b=await getBatch(pool,req.params.id,req.actor.company_id);if(!b)return reply.code(404).send(err("الدفعة غير موجودة."));if(req.actor.role==="department_head"&&req.actor.department_id!==b.department_id)return reply.code(403).send(err("لا تملك صلاحية عرض هذه الدفعة."));const r=await pool.query("SELECT s.shift_id,s.employee_id,s.started_at,s.ended_at,s.purpose,s.notes,s.multiplier_override::text,s.override_reason,e.employee_no,e.full_name,e.job_title,COALESCE(json_agg(json_build_object('work_date',g.work_date,'raw_hours',g.raw_hours::text,'day_type',g.day_type,'multiplier_snapshot',g.multiplier_snapshot::text,'equivalent_hours',g.equivalent_hours::text,'overtime_amount',g.overtime_amount::text) ORDER BY g.work_date) FILTER(WHERE g.segment_id IS NOT NULL),'[]'::json) AS segments FROM overtime_shifts s JOIN employees e ON e.employee_id=s.employee_id LEFT JOIN overtime_segments g ON g.shift_id=s.shift_id WHERE s.batch_id=$1 AND s.voided_at IS NULL GROUP BY s.shift_id,e.employee_no,e.full_name,e.job_title ORDER BY s.started_at,e.full_name",[b.batch_id]);return {shifts:r.rows};});

 app.post("/v1/batches/:id/shifts",{preHandler:head},async(req,reply)=>{try{const saved=await withTransaction(async db=>{const b=await getBatch(db,req.params.id,req.actor.company_id,true);if(!b)throw new Error("الدفعة غير موجودة.");if(b.department_id!==req.actor.department_id)throw Object.assign(new Error("لا يمكنك تسجيل موظفي قسم آخر."),{statusCode:403});if(!isEditableBatch(b.status))throw new Error("الدفعة مقفلة عن التعديل في مرحلتها الحالية.");const er=await db.query("SELECT employee_id,department_id,hourly_rate::text,currency_code,is_active FROM employees WHERE employee_id=$1 AND company_id=$2",[req.body?.employeeId,req.actor.company_id]);const emp=er.rows[0];if(!emp||!emp.is_active)throw new Error("الموظف غير نشط أو غير موجود.");const purpose=txt(req.body?.purpose,"غرض العمل الإضافي",1000),company=await db.query("SELECT time_zone FROM companies WHERE company_id=$1",[req.actor.company_id]),zone=company.rows[0].time_zone;const start=localDateTimeToInstant(req.body?.startLocal,zone),end=localDateTimeToInstant(req.body?.endLocal,zone);const from=Temporal.Instant.from(start).toZonedDateTimeISO(zone).toPlainDate().toString(),to=date(Temporal.Instant.from(end).subtract({nanoseconds:1}).toZonedDateTimeISO(zone).toPlainDate().toString(),"تاريخ النهاية");if(from<String(b.from_date).slice(0,10)||to>String(b.to_date).slice(0,10))throw new Error("تاريخ الوردية يجب أن يقع داخل فترة الدفعة.");const hist=await db.query("SELECT department_id FROM employee_department_history WHERE employee_id=$1 AND valid_from<=$2 AND (valid_to IS NULL OR valid_to>=$2) ORDER BY valid_from DESC LIMIT 1",[emp.employee_id,from]);if((hist.rows[0]?.department_id||emp.department_id)!==b.department_id)throw new Error("الموظف لم يكن تابعاً لهذا القسم في تاريخ تنفيذ العمل.");await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[emp.employee_id]);const overlap=await db.query("SELECT s.started_at,s.ended_at,ob.batch_no,e.full_name FROM overtime_shifts s JOIN overtime_batches ob ON ob.batch_id=s.batch_id JOIN employees e ON e.employee_id=s.employee_id WHERE s.employee_id=$1 AND s.started_at<$3 AND s.ended_at>$2 AND ob.status<>'rejected' AND s.voided_at IS NULL ORDER BY s.started_at LIMIT 1",[emp.employee_id,start,end,b.batch_id]);if(overlap.rowCount)throw conflict(overlap.rows[0]);const settings=await policies(req.actor.company_id,to),first=policyAt(settings,from);if(!first)throw new Error("لا توجد سياسة أجر إضافي سارية في تاريخ العمل.");const hours=Number(Temporal.Instant.from(end).epochNanoseconds-Temporal.Instant.from(start).epochNanoseconds)/3600000000000;if(first.max_shift_hours&&hours>Number(first.max_shift_hours))throw new Error("مدة الوردية تتجاوز الحد الأقصى المحدد في سياسة الشركة.");if(first.require_preapproval){const approved=await db.query("SELECT request_id FROM overtime_requests WHERE employee_id=$1 AND status='approved' AND requested_start<=$2 AND requested_end>=$3 LIMIT 1",[emp.employee_id,start,end]);if(!approved.rowCount)throw new Error("تتطلب سياسة الشركة طلب تكليف مسبقاً معتمداً لهذه الوردية.");}const hol=await db.query("SELECT holiday_id,name,start_date,end_date,department_id FROM holidays WHERE company_id=$1 AND is_active=TRUE AND start_date<=$3 AND end_date>=$2",[req.actor.company_id,from,to]);const segments=calculateOvertimeSegments({startAt:start,endAt:end,timeZone:zone,holidays:hol.rows,settingsForDate:d=>policyAt(settings,d),hourlyRate:emp.hourly_rate,currencyCode:emp.currency_code,departmentId:b.department_id,purpose});await enforceLimits(db,emp.employee_id,start,end,zone,settings,segments);const ins=await db.query("INSERT INTO overtime_shifts(batch_id,company_id,department_id,employee_id,started_at,ended_at,time_zone_snapshot,purpose,notes,hourly_rate_snapshot,currency_code) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING shift_id",[b.batch_id,req.actor.company_id,b.department_id,emp.employee_id,start,end,zone,purpose,String(req.body?.notes||"").trim().slice(0,1000),emp.hourly_rate,emp.currency_code]);await insertSegments(db,ins.rows[0].shift_id,segments);await audit(db,req.actor,{batch:b.batch_id,shift:ins.rows[0].shift_id,action:"shift_created",next:{employeeId:emp.employee_id,start,end,purpose,segments},ip:req.ip});return {shiftId:ins.rows[0].shift_id,segments,totals:summarizeSegments(segments)};});return reply.code(201).send({shift:saved});}catch(e){return fail(reply,e);}});

 app.post("/v1/shifts/:id/override",{preHandler:adminAffairs},async(req,reply)=>{try{const saved=await withTransaction(async db=>{const r=await db.query("SELECT s.*,b.status,b.batch_id FROM overtime_shifts s JOIN overtime_batches b ON b.batch_id=s.batch_id WHERE s.shift_id=$1 AND s.company_id=$2 FOR UPDATE OF s,b",[req.params.id,req.actor.company_id]);const s=r.rows[0];if(!s)throw new Error("الوردية غير موجودة.");if(s.status!=="pending_admin")throw new Error("يمكن تجاوز المعامل أثناء المراجعة الإدارية فقط.");const factor=String(req.body?.multiplier||"");if(!/^(?:[1-4](?:\.\d{1,2})?|5(?:\.0{1,2})?)$/.test(factor)||Number(factor)<1||Number(factor)>5)throw new Error("المعامل يجب أن يكون بين 1.0 و5.0.");const reason=txt(req.body?.reason,"سبب تجاوز المعامل",500),from=Temporal.Instant.from(s.started_at).toZonedDateTimeISO(s.time_zone_snapshot).toPlainDate().toString(),to=Temporal.Instant.from(s.ended_at).subtract({nanoseconds:1}).toZonedDateTimeISO(s.time_zone_snapshot).toPlainDate().toString(),settings=await policies(req.actor.company_id,to),hol=await getHolidays(req.actor.company_id,from,to),old=await db.query("SELECT * FROM overtime_segments WHERE shift_id=$1 ORDER BY work_date",[s.shift_id]);const segments=calculateOvertimeSegments({startAt:Temporal.Instant.from(s.started_at).toString(),endAt:Temporal.Instant.from(s.ended_at).toString(),timeZone:s.time_zone_snapshot,holidays:hol,settingsForDate:d=>policyAt(settings,d),hourlyRate:s.hourly_rate_snapshot,currencyCode:s.currency_code,departmentId:s.department_id,purpose:s.purpose,multiplierOverride:factor,overrideReason:reason,overrideBy:req.actor.user_id});await db.query("UPDATE overtime_shifts SET multiplier_override=$1,override_reason=$2,override_by=$3,updated_at=now() WHERE shift_id=$4",[factor,reason,req.actor.user_id,s.shift_id]);await db.query("DELETE FROM overtime_segments WHERE shift_id=$1",[s.shift_id]);await insertSegments(db,s.shift_id,segments);await audit(db,req.actor,{batch:s.batch_id,shift:s.shift_id,action:"multiplier_override",old:old.rows,next:segments,reason,ip:req.ip});return {shiftId:s.shift_id,segments,totals:summarizeSegments(segments)};});return {shift:saved};}catch(e){return fail(reply,e);}});

 app.post("/v1/batches/:id/submit",{preHandler:head},async(req,reply)=>{try{const saved=await withTransaction(async db=>{const b=await getBatch(db,req.params.id,req.actor.company_id,true);if(!b)throw new Error("الدفعة غير موجودة.");if(b.department_id!==req.actor.department_id)throw Object.assign(new Error("لا يمكنك ترحيل دفعة تخص قسماً آخر."),{statusCode:403});if(!isEditableBatch(b.status))throw new Error("الدفعة لا تسمح بالترحيل في حالتها الحالية.");const c=await db.query("SELECT COUNT(*)::int AS n FROM overtime_shifts WHERE batch_id=$1",[b.batch_id]);if(!c.rows[0].n)throw new Error("لا يمكن ترحيل دفعة فارغة.");const r=await db.query("UPDATE overtime_batches SET status='pending_admin',submitted_at=now(),updated_at=now() WHERE batch_id=$1 RETURNING batch_id,batch_no,status",[b.batch_id]);await audit(db,req.actor,{batch:b.batch_id,action:"submitted",old:{status:b.status},next:r.rows[0],ip:req.ip});return r.rows[0];});return {batch:saved};}catch(e){if(e.code==="23P01"){const r=await pool.query("SELECT e.full_name,other_batch.batch_no,other.started_at,other.ended_at FROM overtime_shifts current_shift JOIN overtime_shifts other ON other.employee_id=current_shift.employee_id AND other.shift_id<>current_shift.shift_id AND other.started_at<current_shift.ended_at AND other.ended_at>current_shift.started_at JOIN overtime_batches other_batch ON other_batch.batch_id=other.batch_id JOIN employees e ON e.employee_id=current_shift.employee_id WHERE current_shift.batch_id=$1 AND other.is_reserved=TRUE LIMIT 1",[req.params.id]).catch(()=>({rows:[]}));return reply.code(409).send({error:{message:"قد تم صرف أو تسجيل أيام الإضافي لهذا الموظف في هذه الفترة مسبقاً",conflict:r.rows[0]?{employee:r.rows[0].full_name,batchNo:String(r.rows[0].batch_no),start:r.rows[0].started_at,end:r.rows[0].ended_at}:null}});}return fail(reply,e);}});

 app.post("/v1/batches/:id/review",{preHandler:auth(app,["admin_affairs","auditor"])},async(req,reply)=>{try{const saved=await withTransaction(async db=>{const b=await getBatch(db,req.params.id,req.actor.company_id,true);if(!b)throw new Error("الدفعة غير موجودة.");const action=String(req.body?.action||""),reason=String(req.body?.reason||"").trim(),t=transitionBatch({status:b.status,action,role:req.actor.role,reason}),field=t.status==="pending_audit"?"admin_approved_at":t.status==="approved_for_print"?"audit_approved_at":t.status==="returned_for_edit"?"returned_at":t.status==="rejected"?"rejected_at":null;const r=await db.query("UPDATE overtime_batches SET status=$1,admin_approved_at=CASE WHEN $2='admin_approved_at' THEN now() ELSE admin_approved_at END,audit_approved_at=CASE WHEN $2='audit_approved_at' THEN now() ELSE audit_approved_at END,returned_at=CASE WHEN $2='returned_at' THEN now() ELSE returned_at END,rejected_at=CASE WHEN $2='rejected_at' THEN now() ELSE rejected_at END,updated_at=now() WHERE batch_id=$3 RETURNING batch_id,batch_no,status",[t.status,field,req.params.id]);await audit(db,req.actor,{batch:b.batch_id,action:t.logAction,old:{status:b.status},next:r.rows[0],reason:reason||null,ip:req.ip});return r.rows[0];});return {batch:saved};}catch(e){return fail(reply,e);}});

 app.post("/v1/batches/:id/payment",{preHandler:auditor},async(req,reply)=>{try{const payment=await withTransaction(async db=>{const b=await getBatch(db,req.params.id,req.actor.company_id,true);if(!b||b.status!=="approved_for_print")throw new Error("لا يمكن صرف هذه الدفعة قبل اعتمادها نهائياً.");const ref=txt(req.body?.reference,"رقم سند الصرف",100),s=await db.query("SELECT COALESCE(SUM(g.overtime_amount),0)::numeric(14,2)::text AS amount,MIN(g.currency_code) AS currency,COUNT(DISTINCT g.currency_code)::int AS n FROM overtime_segments g JOIN overtime_shifts s ON s.shift_id=g.shift_id WHERE s.batch_id=$1",[b.batch_id]);if(s.rows[0].n>1)throw new Error("تحتوي الدفعة على أكثر من عملة؛ افصلها حسب العملة قبل الصرف.");const r=await db.query("INSERT INTO payment_records(batch_id,payment_reference,amount,currency_code,paid_by,notes) VALUES($1,$2,$3,$4,$5,$6) RETURNING payment_id,payment_reference,amount::text,currency_code,paid_at",[b.batch_id,ref,s.rows[0].amount,s.rows[0].currency||b.default_currency,req.actor.user_id,String(req.body?.notes||"").trim().slice(0,500)]);await db.query("UPDATE overtime_batches SET status='paid',paid_at=now(),updated_at=now() WHERE batch_id=$1",[b.batch_id]);await audit(db,req.actor,{batch:b.batch_id,action:"payment_recorded",old:{status:b.status},next:r.rows[0],reason:ref,ip:req.ip});return r.rows[0];});return {payment};}catch(e){return fail(reply,e);}});

 app.get("/v1/batches/:id/report",{preHandler:auth(app)},async(req,reply)=>{const b=await getBatch(pool,req.params.id,req.actor.company_id);if(!b)return reply.code(404).send(err("الدفعة غير موجودة."));if(req.actor.role==="department_head"&&req.actor.department_id!==b.department_id)return reply.code(403).send(err("لا تملك صلاحية عرض هذه الدفعة."));const r=await pool.query("SELECT e.employee_id,e.employee_no,e.full_name,e.job_title,g.work_date::text AS work_date,SUM(g.raw_hours)::numeric(12,4)::text AS raw_hours,SUM(g.equivalent_hours)::numeric(12,4)::text AS equivalent_hours,SUM(g.overtime_amount)::numeric(14,2)::text AS overtime_amount,string_agg(DISTINCT g.day_type,',') AS day_types,string_agg(DISTINCT s.purpose,'؛ ' ORDER BY s.purpose) AS purposes,MIN(g.currency_code) AS currency_code FROM overtime_shifts s JOIN employees e ON e.employee_id=s.employee_id JOIN overtime_segments g ON g.shift_id=s.shift_id WHERE s.batch_id=$1 AND s.voided_at IS NULL GROUP BY e.employee_id,e.employee_no,e.full_name,e.job_title,g.work_date ORDER BY e.full_name,g.work_date",[b.batch_id]);const days=[];let cursor=Temporal.PlainDate.from(String(b.from_date).slice(0,10)),last=Temporal.PlainDate.from(String(b.to_date).slice(0,10));while(Temporal.PlainDate.compare(cursor,last)<=0){days.push(cursor.toString());cursor=cursor.add({days:1});}const people=new Map();for(const row of r.rows){if(!people.has(row.employee_id))people.set(row.employee_id,{employeeId:row.employee_id,employeeNo:row.employee_no,fullName:row.full_name,jobTitle:row.job_title,cells:{},purposes:new Set(),raw:new Decimal(0),equivalent:new Decimal(0),amount:new Decimal(0),currencyCode:row.currency_code});const p=people.get(row.employee_id),day=String(row.work_date).slice(0,10);p.cells[day]={rawHours:row.raw_hours,equivalentHours:row.equivalent_hours,amount:row.overtime_amount,dayTypes:row.day_types};p.raw=p.raw.plus(row.raw_hours);p.equivalent=p.equivalent.plus(row.equivalent_hours);p.amount=p.amount.plus(row.overtime_amount);if(row.purposes)p.purposes.add(row.purposes);}return {batch:{batchId:b.batch_id,batchNo:String(b.batch_no),companyName:b.company_name,departmentName:b.department_name,fromDate:String(b.from_date).slice(0,10),toDate:String(b.to_date).slice(0,10),status:b.status,timeZone:b.time_zone},days,employees:[...people.values()].map(p=>({employeeId:p.employeeId,employeeNo:p.employeeNo,fullName:p.fullName,jobTitle:p.jobTitle,cells:p.cells,purposes:[...p.purposes],currencyCode:p.currencyCode,rawHours:p.raw.toFixed(4),equivalentHours:p.equivalent.toFixed(4),amount:p.amount.toFixed(2)}))};});

 app.get("/v1/batches/:id/report.xlsx",{preHandler:auth(app)},async(req,reply)=>{
  const b=await getBatch(pool,req.params.id,req.actor.company_id);
  if(!b)return reply.code(404).send(err("الدفعة غير موجودة."));
  if(req.actor.role==="department_head"&&req.actor.department_id!==b.department_id)return reply.code(403).send(err("لا تملك صلاحية عرض هذه الدفعة."));
  const summary=await pool.query(
    "SELECT e.employee_id,e.employee_no,e.full_name,e.job_title,g.work_date::text AS work_date,"+
    "SUM(g.raw_hours)::numeric(12,4)::text AS raw_hours,SUM(g.equivalent_hours)::numeric(12,4)::text AS equivalent_hours,"+
    "SUM(g.overtime_amount)::numeric(14,2)::text AS overtime_amount,string_agg(DISTINCT s.purpose,'؛ ' ORDER BY s.purpose) AS purposes,"+
    "MIN(g.currency_code) AS currency_code "+
    "FROM overtime_shifts s JOIN employees e ON e.employee_id=s.employee_id JOIN overtime_segments g ON g.shift_id=s.shift_id "+
    "WHERE s.batch_id=$1 GROUP BY e.employee_id,e.employee_no,e.full_name,e.job_title,g.work_date ORDER BY e.full_name,g.work_date",
    [b.batch_id]
  );
  const days=[];
  let cursor=Temporal.PlainDate.from(String(b.from_date).slice(0,10));
  const last=Temporal.PlainDate.from(String(b.to_date).slice(0,10));
  while(Temporal.PlainDate.compare(cursor,last)<=0){days.push(cursor.toString());cursor=cursor.add({days:1});}
  const employees=new Map();
  for(const row of summary.rows){
    if(!employees.has(row.employee_id)){
      employees.set(row.employee_id,{
        employeeNo:row.employee_no,fullName:row.full_name,jobTitle:row.job_title,cells:{},
        raw:new Decimal(0),equivalent:new Decimal(0),amount:new Decimal(0),
        purposes:new Set(),currency:row.currency_code
      });
    }
    const item=employees.get(row.employee_id),workDate=String(row.work_date).slice(0,10);
    item.cells[workDate]=Number(row.raw_hours);
    item.raw=item.raw.plus(row.raw_hours);
    item.equivalent=item.equivalent.plus(row.equivalent_hours);
    item.amount=item.amount.plus(row.overtime_amount);
    if(row.purposes)item.purposes.add(row.purposes);
  }
  const workbook=new ExcelJS.Workbook();
  workbook.creator="مركز الأدوات";
  workbook.subject="تقرير العمل الإضافي";
  workbook.title="كشف العمل الإضافي رقم "+b.batch_no;
  workbook.created=new Date();
  const sheet=workbook.addWorksheet("ملخص الإضافي",{views:[{rightToLeft:true,state:"frozen",ySplit:1}]});
  const columns=[
    {header:"الرقم الوظيفي",key:"employeeNo",width:16},
    {header:"اسم الموظف",key:"fullName",width:24},
    {header:"المسمى الوظيفي",key:"jobTitle",width:18},
    ...days.map(day=>({header:day,key:"d_"+day,width:12})),
    {header:"الساعات الفعلية",key:"raw",width:16},
    {header:"الساعات المعادلة",key:"equivalent",width:17},
    {header:"المبلغ المستحق",key:"amount",width:17},
    {header:"غرض العمل الإضافي",key:"purpose",width:42}
  ];
  sheet.columns=columns;
  for(const employee of employees.values()){
    const row={
      employeeNo:employee.employeeNo,fullName:employee.fullName,jobTitle:employee.jobTitle,
      raw:Number(employee.raw.toFixed(4)),equivalent:Number(employee.equivalent.toFixed(4)),
      amount:Number(employee.amount.toFixed(2)),purpose:[...employee.purposes].join("؛ ")
    };
    for(const day of days)row["d_"+day]=employee.cells[day]||0;
    sheet.addRow(row);
  }
  sheet.autoFilter={from:"A1",to:sheet.getRow(1).getCell(columns.length).address};
  sheet.getRow(1).font={bold:true,color:{argb:"FFFFFFFF"}};
  sheet.getRow(1).fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF17465A"}};
  sheet.getRow(1).alignment={vertical:"middle",horizontal:"center",wrapText:true};
  sheet.eachRow((row,index)=>{if(index>1)row.alignment={vertical:"middle",horizontal:"right",wrapText:true};});
  sheet.pageSetup={paperSize:9,orientation:"landscape",fitToPage:true,fitToWidth:1,fitToHeight:0};
  sheet.pageSetup.printTitlesRow="1:1";

  const detail=workbook.addWorksheet("تفاصيل الورديات",{views:[{rightToLeft:true,state:"frozen",ySplit:1}]});
  detail.columns=[
    {header:"الرقم الوظيفي",key:"employeeNo",width:16},
    {header:"اسم الموظف",key:"fullName",width:23},
    {header:"تاريخ العمل",key:"workDate",width:14},
    {header:"بداية الجزء",key:"start",width:25},
    {header:"نهاية الجزء",key:"end",width:25},
    {header:"الساعات الفعلية",key:"raw",width:15},
    {header:"نوع اليوم",key:"dayType",width:16},
    {header:"المعامل",key:"multiplier",width:12},
    {header:"الساعات المعادلة",key:"equivalent",width:16},
    {header:"أجر الساعة",key:"hourlyRate",width:15},
    {header:"المبلغ",key:"amount",width:16},
    {header:"العملة",key:"currency",width:10},
    {header:"غرض العمل",key:"purpose",width:44},
    {header:"سبب التجاوز",key:"override",width:35}
  ];
  const details=await pool.query(
    "SELECT e.employee_no,e.full_name,g.work_date::text AS work_date,g.started_at,g.ended_at,g.raw_hours::text,"+
    "g.day_type,g.multiplier_snapshot::text,g.equivalent_hours::text,g.hourly_rate_snapshot::text,"+
    "g.overtime_amount::text,g.currency_code,s.purpose,g.override_reason "+
    "FROM overtime_shifts s JOIN employees e ON e.employee_id=s.employee_id "+
    "JOIN overtime_segments g ON g.shift_id=s.shift_id WHERE s.batch_id=$1 "+
    "ORDER BY e.full_name,g.work_date,g.started_at",
    [b.batch_id]
  );
  for(const row of details.rows)detail.addRow({
    employeeNo:row.employee_no,fullName:row.full_name,workDate:String(row.work_date).slice(0,10),
    start:row.started_at,end:row.ended_at,raw:Number(row.raw_hours),dayType:row.day_type,
    multiplier:Number(row.multiplier_snapshot),equivalent:Number(row.equivalent_hours),
    hourlyRate:Number(row.hourly_rate_snapshot),amount:Number(row.overtime_amount),
    currency:row.currency_code,purpose:row.purpose,override:row.override_reason||""
  });
  detail.getRow(1).font={bold:true,color:{argb:"FFFFFFFF"}};
  detail.getRow(1).fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF17465A"}};
  detail.getRow(1).alignment={vertical:"middle",horizontal:"center",wrapText:true};
  detail.eachRow((row,index)=>{if(index>1)row.alignment={vertical:"middle",horizontal:"right",wrapText:true};});
  detail.autoFilter={from:"A1",to:detail.getRow(1).getCell(detail.columnCount).address};
  detail.pageSetup={paperSize:9,orientation:"landscape",fitToPage:true,fitToWidth:1,fitToHeight:0};
  detail.pageSetup.printTitlesRow="1:1";

  const buffer=await workbook.xlsx.writeBuffer();
  const filename="overtime-batch-"+String(b.batch_no)+".xlsx";
  return reply
    .header("Content-Type","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    .header("Content-Disposition",'attachment; filename="'+filename+'"')
    .header("Cache-Control","no-store")
    .send(Buffer.from(buffer));
});

app.get("/v1/requests",{preHandler:auth(app)},async req=>{const p=[req.actor.company_id];let w="r.company_id=$1";if(req.actor.role==="department_head"){p.push(req.actor.department_id);w+=" AND r.department_id=$2";}const r=await pool.query("SELECT r.request_id,e.employee_no,e.full_name,d.name AS department_name,r.requested_start,r.requested_end,r.purpose,r.justification,r.estimated_hours::text,r.status,r.review_reason,r.created_at FROM overtime_requests r JOIN employees e ON e.employee_id=r.employee_id JOIN departments d ON d.department_id=r.department_id WHERE "+w+" ORDER BY r.created_at DESC LIMIT 250",p);return {requests:r.rows};});
 app.post("/v1/requests",{preHandler:head},async(req,reply)=>{try{const purpose=txt(req.body?.purpose,"غرض التكليف",1000),justification=txt(req.body?.justification,"مبرر التكليف",1500),e=await pool.query("SELECT employee_id FROM employees WHERE employee_id=$1 AND company_id=$2 AND department_id=$3 AND is_active=TRUE",[req.body?.employeeId,req.actor.company_id,req.actor.department_id]);if(!e.rowCount)throw new Error("الموظف لا يتبع قسمك أو سجله غير نشط.");const c=await pool.query("SELECT time_zone FROM companies WHERE company_id=$1",[req.actor.company_id]),start=localDateTimeToInstant(req.body?.startLocal,c.rows[0].time_zone),end=localDateTimeToInstant(req.body?.endLocal,c.rows[0].time_zone);if(end<=start)throw new Error("نهاية الفترة يجب أن تأتي بعد بدايتها.");const hours=new Decimal((Temporal.Instant.from(end).epochNanoseconds-Temporal.Instant.from(start).epochNanoseconds).toString()).div("3600000000000").toDecimalPlaces(4).toFixed(4),r=await pool.query("INSERT INTO overtime_requests(company_id,department_id,employee_id,requested_start,requested_end,purpose,justification,estimated_hours,requested_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING request_id,status,estimated_hours::text",[req.actor.company_id,req.actor.department_id,e.rows[0].employee_id,start,end,purpose,justification,hours,req.actor.user_id]);return reply.code(201).send({request:r.rows[0]});}catch(e){return fail(reply,e);}});
 app.post("/v1/requests/:id/review",{preHandler:adminAffairs},async(req,reply)=>{try{const action=String(req.body?.action||"");if(!["approve","reject"].includes(action))throw new Error("الإجراء غير صالح.");const reason=action==="reject"?txt(req.body?.reason,"سبب الرفض",500):String(req.body?.reason||"").trim().slice(0,500),r=await pool.query("UPDATE overtime_requests SET status=$1,reviewed_by=$2,review_reason=$3,reviewed_at=now() WHERE request_id=$4 AND company_id=$5 AND status='pending' RETURNING request_id,status,review_reason,reviewed_at",[action==="approve"?"approved":"rejected",req.actor.user_id,reason||null,req.params.id,req.actor.company_id]);if(!r.rowCount)throw new Error("الطلب غير موجود أو تمت مراجعته مسبقاً.");return {request:r.rows[0]};}catch(e){return fail(reply,e);}});

 app.get("/v1/dashboard",{preHandler:auth(app)},async req=>{const p=[req.actor.company_id];let w="company_id=$1";if(req.actor.role==="department_head"){p.push(req.actor.department_id);w+=" AND department_id=$2";}const r=await pool.query("SELECT status,COUNT(*)::int AS count,COALESCE(SUM((SELECT COALESCE(SUM(g.overtime_amount),0) FROM overtime_shifts s JOIN overtime_segments g ON g.shift_id=s.shift_id WHERE s.batch_id=overtime_batches.batch_id)),0)::numeric(14,2)::text AS amount FROM overtime_batches WHERE "+w+" GROUP BY status",p);const totals={batches:0,pending:0,approved:0,paid:0,amount:new Decimal(0)};for(const x of r.rows){totals.batches+=x.count;if(["pending_admin","pending_audit"].includes(x.status))totals.pending+=x.count;if(["approved_for_print","paid"].includes(x.status))totals.approved+=x.count;if(x.status==="paid")totals.paid+=x.count;totals.amount=totals.amount.plus(x.amount);}return {totals:{...totals,amount:totals.amount.toFixed(2)},byStatus:r.rows};});
 app.get("/v1/audit-logs",{preHandler:auth(app,["auditor","system_admin"])},async req=>{const r=await pool.query("SELECT l.log_id,l.batch_id,l.shift_id,l.actor_role,l.action,l.old_value,l.new_value,l.reason,l.created_at,u.full_name AS actor_name FROM approval_logs l LEFT JOIN users u ON u.user_id=l.actor_id WHERE l.company_id=$1 ORDER BY l.created_at DESC LIMIT 500",[req.actor.company_id]);return {logs:r.rows};});
}