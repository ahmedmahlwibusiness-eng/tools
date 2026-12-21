import test from "node:test";
import assert from "node:assert/strict";

test("PostgreSQL excludes exact and partial overlaps when shifts are reserved",{
  skip:!process.env.DATABASE_URL
},async()=>{
  const {pool}=await import("../server/db.js");
  const company=await pool.query("INSERT INTO companies(code,name) VALUES($1,$2) RETURNING company_id",["T"+crypto.randomUUID().replace(/-/g,"").slice(0,20),"اختبار قيد التداخل"]);
  const companyId=company.rows[0].company_id;
  try{
    const dept=await pool.query("INSERT INTO departments(company_id,code,name) VALUES($1,'TEST','قسم اختبار') RETURNING department_id",[companyId]);
    const user=await pool.query("INSERT INTO users(company_id,username,full_name,password_hash,role) VALUES($1,$2,'اختبار','not-used','department_head') RETURNING user_id",
      [companyId,"test-"+crypto.randomUUID()]);
    const emp=await pool.query("INSERT INTO employees(company_id,department_id,employee_no,full_name,hourly_rate) VALUES($1,$2,'E-01','موظف الاختبار',100) RETURNING employee_id",
      [companyId,dept.rows[0].department_id]);
    const createBatch=async(code)=> (await pool.query(
      "INSERT INTO overtime_batches(company_id,department_id,period_type,from_date,to_date,created_by) VALUES($1,$2,'custom','2026-12-24','2026-12-26',$3) RETURNING batch_id",
      [companyId,dept.rows[0].department_id,user.rows[0].user_id])).rows[0].batch_id;
    const b1=await createBatch("A"),b2=await createBatch("B"),b3=await createBatch("C"),b4=await createBatch("D");
    const addShift=async(batchId,start,end)=>pool.query(
      "INSERT INTO overtime_shifts(batch_id,company_id,department_id,employee_id,started_at,ended_at,time_zone_snapshot,purpose,hourly_rate_snapshot,currency_code) VALUES($1,$2,$3,$4,$5,$6,'Asia/Aden','اختبار قيد التداخل',100,'YER')",
      [batchId,companyId,dept.rows[0].department_id,emp.rows[0].employee_id,start,end]);
    await addShift(b1,"2026-12-24T19:00:00Z","2026-12-24T23:00:00Z");
    await pool.query("UPDATE overtime_batches SET status='pending_admin' WHERE batch_id=$1",[b1]);

    await addShift(b2,"2026-12-24T20:00:00Z","2026-12-25T00:00:00Z");
    await assert.rejects(
      pool.query("UPDATE overtime_batches SET status='pending_admin' WHERE batch_id=$1",[b2]),
      error=>error&&error.code==="23P01"
    );

    await addShift(b3,"2026-12-24T19:00:00Z","2026-12-24T23:00:00Z");
    await assert.rejects(
      pool.query("UPDATE overtime_batches SET status='pending_admin' WHERE batch_id=$1",[b3]),
      error=>error&&error.code==="23P01"
    );

    await addShift(b4,"2026-12-24T23:00:00Z","2026-12-25T00:00:00Z");
    await pool.query("UPDATE overtime_batches SET status='pending_admin' WHERE batch_id=$1",[b4]);
    const ok=await pool.query("SELECT status FROM overtime_batches WHERE batch_id=$1",[b4]);
    assert.equal(ok.rows[0].status,"pending_admin");
  }finally{
    await pool.query("DELETE FROM companies WHERE company_id=$1",[companyId]);
    await pool.end();
  }
});